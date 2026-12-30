import { HardcodedTerminal } from "@/data/terminals";
import { BrowserSqliteManager, LockerEventRecord } from "./browserSqlite";
import { Client, IMessage } from "@stomp/stompjs";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "https://d1vjqm9so2wovt.cloudfront.net";
const WS_BASE = process.env.NEXT_PUBLIC_WS_URL || 
  (API_BASE.startsWith("https") ? API_BASE.replace("https://", "wss://") : API_BASE.replace("http://", "ws://")) + "/ws-notifications";

export type LockerStatus =
  | "UNAVAILABLE" | "AVAILABLE" | "RESERVED"
  | "STORE_PENDING_OPEN" | "STORE_PENDING_CLOSE"
  | "OCCUPIED"
  | "COLLECT_PENDING_OPEN" | "COLLECT_PENDING_CLOSE";

export interface LockerState {
  id: string;
  lockerNumber: number;
  lockerName: string;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  size: string;
  isScreen: boolean;
  status: LockerStatus;
  isDoorOpen: boolean;
  openedAt?: number;
}

export type TelemetrySource = "WEBSOCKET" | "HEARTBEAT";
export type TelemetryType = 
  | "WS_OPEN_EVENT" 
  | "WS_OPEN_ACK" 
  | "WS_CLOSE_ACK" 
  | "WS_CONNECTION"
  | "HEARTBEAT_SYNC"
  | "IDEMPOTENT_DUPLICATE";

export interface HeartbeatLog {
  id?: string;
  time: Date;
  source?: TelemetrySource;
  type?: TelemetryType;
  title?: string;
  openSent: number;
  openCmd: number;
  openCmdNames: string[];
  latencyMs: number;
  ok: boolean;
  err?: string;
  rawRequest?: Record<string, unknown>;
  rawResponse?: Record<string, unknown>;
  sqliteRecord?: LockerEventRecord | Record<string, unknown>;
}

// ── localStorage for locker state snapshot ──────────────────────────
const STORAGE_KEY = "vt_locker_states_v2";
function loadStates(): Record<string, { isDoorOpen: boolean; status: LockerStatus; openedAt?: number }> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch { return {}; }
}
function saveStates(states: Record<string, { isDoorOpen: boolean; status: LockerStatus; openedAt?: number }>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(states));
}

// ── LockerService (Hybrid: WebSocket + 30s Heartbeat + SQLite) ──────

export class LockerService {
  private terminal: HardcodedTerminal;
  private lockers: Map<string, LockerState> = new Map();
  private interval: ReturnType<typeof setInterval> | null = null;
  private hbCount = 0;
  private _lastLatencyMs = -1;
  private _intervalMs: number;
  private isRunning = false;

  // Browser Native SQLite Engine
  public sqlite: BrowserSqliteManager;

  // STOMP WebSocket Client
  private stompClient: Client | null = null;
  private _isWsConnected = false;
  private _wsReconnectCount = 0;

  // Active event mapping: lockerId -> eventId
  private activeLockerEvents: Map<string, string> = new Map();

  onChange: ((lockers: LockerState[]) => void) | null = null;
  onLog: ((log: HeartbeatLog) => void) | null = null;
  onConnection: ((ok: boolean) => void) | null = null;
  onWsStatusChange: ((connected: boolean) => void) | null = null;

  constructor(terminal: HardcodedTerminal, intervalMs = 30000) {
    this.terminal = terminal;
    this._intervalMs = intervalMs;
    this.sqlite = new BrowserSqliteManager(terminal.id);

    const saved = loadStates();
    for (const l of terminal.lockers) {
      const savedItem = saved[l.id];
      const isDoorOpen = savedItem?.isDoorOpen ?? false;
      this.lockers.set(l.id, {
        ...l,
        status: savedItem?.status ?? (l.isScreen ? "UNAVAILABLE" : "AVAILABLE"),
        isDoorOpen: isDoorOpen,
        openedAt: isDoorOpen ? (savedItem?.openedAt ?? Date.now()) : undefined,
      });
    }
  }

  get heartbeatCount() { return this.hbCount; }
  get lastLatencyMs() { return this._lastLatencyMs; }
  get intervalMs() { return this._intervalMs; }
  get isWsConnected() { return this._isWsConnected; }

  /** Change heartbeat frequency on the fly */
  setInterval(ms: number) {
    this._intervalMs = ms;
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = setInterval(() => this.heartbeat(), this._intervalMs);
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;

    // 1. Connect WebSocket STOMP transport
    this.connectWebSocket();

    // 2. Start Hybrid 30s Heartbeat polling (safety net & telemetry keepalive)
    this.heartbeat();
    this.interval = setInterval(() => this.heartbeat(), this._intervalMs);
  }

  stop() {
    this.isRunning = false;
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    this.disconnectWebSocket();
  }

  // ── WebSocket (STOMP) Transport ─────────────────────────────────────
  private connectWebSocket() {
    if (this.stompClient && this.stompClient.active) return;

    console.log(`[WS-HYBRID] Initializing STOMP connection to ${WS_BASE} with Terminal-Id: ${this.terminal.id}`);

    this.stompClient = new Client({
      brokerURL: WS_BASE,
      connectHeaders: {
        "Terminal-Id": this.terminal.id,
      },
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      reconnectDelay: 5000,
    });

    this.stompClient.onConnect = (frame) => {
      this._isWsConnected = true;
      this._wsReconnectCount = 0;
      this.onWsStatusChange?.(true);
      console.log(`[WS-HYBRID] Connected successfully! Principal identified as: ${this.terminal.id}`);

      this.logTelemetry({
        time: new Date(),
        source: "WEBSOCKET",
        type: "WS_CONNECTION",
        title: "STOMP Connection Established",
        openSent: 0,
        openCmd: 0,
        openCmdNames: [],
        latencyMs: 12,
        ok: true,
        rawRequest: { brokerUrl: WS_BASE, terminalId: this.terminal.id },
        rawResponse: { connected: true, serverHeaders: frame.headers },
      });

      // 1. Subscribe to locker-open commands pushed by server
      this.stompClient?.subscribe("/user/queue/locker-open-events", (msg: IMessage) => {
        this.handleInboundLockerOpen(msg);
      });

      // 2. Also subscribe to alternative destination for compatibility
      this.stompClient?.subscribe("/user/queue/locker-events", (msg: IMessage) => {
        this.handleInboundLockerOpen(msg);
      });

      // 3. Subscribe to server ACK replies
      this.stompClient?.subscribe("/user/queue/locker-acks", (msg: IMessage) => {
        try {
          const ack = JSON.parse(msg.body);
          console.log(`[WS-HYBRID] Received server ACK handshake:`, ack);
        } catch {}
      });
    };

    this.stompClient.onDisconnect = () => {
      this._isWsConnected = false;
      this.onWsStatusChange?.(false);
      console.log(`[WS-HYBRID] Disconnected from STOMP broker.`);
    };

    this.stompClient.onStompError = (frame) => {
      this._isWsConnected = false;
      this.onWsStatusChange?.(false);
      console.error(`[WS-HYBRID] STOMP Protocol Error:`, frame.headers["message"]);

      this.logTelemetry({
        time: new Date(),
        source: "WEBSOCKET",
        type: "WS_CONNECTION",
        title: "STOMP Protocol Error",
        openSent: 0,
        openCmd: 0,
        openCmdNames: [],
        latencyMs: -1,
        ok: false,
        err: frame.headers["message"] || "STOMP error",
        rawRequest: { terminalId: this.terminal.id },
        rawResponse: frame.headers,
      });
    };

    this.stompClient.activate();
  }

  private disconnectWebSocket() {
    if (this.stompClient) {
      try { this.stompClient.deactivate(); } catch {}
      this.stompClient = null;
      this._isWsConnected = false;
      this.onWsStatusChange?.(false);
    }
  }

  // ── Handle Inbound WebSocket Locker Open Push ────────────────────────
  private async handleInboundLockerOpen(msg: IMessage) {
    const t0 = performance.now();
    try {
      const payload = JSON.parse(msg.body);
      const {
        action,
        eventId,
        lockerId,
        lockerNumber,
        openType,
        bookingId,
      } = payload;

      if (action !== "OPEN_LOCKER" || !eventId || !lockerId) {
        console.warn("[WS-HYBRID] Unknown or malformed locker payload:", payload);
        return;
      }

      console.log(`[WS-HYBRID] Inbound OPEN_LOCKER event: ${eventId} for Locker #${lockerNumber} (${openType})`);

      // ── Step 1: Check SQLite for Idempotence ──
      const { isDuplicate, event } = await this.sqlite.recordOpenEvent(
        eventId,
        lockerId,
        lockerNumber,
        openType || "STORE",
        bookingId
      );

      // Track active eventId for door close acknowledgment
      this.activeLockerEvents.set(lockerId, eventId);

      const targetLocker = this.lockers.get(lockerId);
      const lockerName = targetLocker?.lockerName ?? `D${lockerNumber}`;

      if (isDuplicate) {
        // IDEMPOTENCE DETECTED: Do not re-pop door or pulse relay!
        console.warn(`[IDEMPOTENCE-GUARD] Event ${eventId} for Locker #${lockerNumber} was ALREADY processed! Suppressing relay.`);

        // Re-publish Open ACK with original openedAt so server stops retrying
        const ackPayload = {
          eventId,
          status: "OPENED",
          openedAt: new Date(event.opened_at || Date.now()).toISOString(),
          error: null,
        };

        this.stompClient?.publish({
          destination: "/app/locker-open-ack",
          body: JSON.stringify(ackPayload),
        });

        const latency = Math.round(performance.now() - t0);
        this.logTelemetry({
          time: new Date(),
          source: "WEBSOCKET",
          type: "IDEMPOTENT_DUPLICATE",
          title: `[IDEMPOTENT] Duplicate Open Ignored (${lockerName})`,
          openSent: 0,
          openCmd: 1,
          openCmdNames: [lockerName],
          latencyMs: latency,
          ok: true,
          rawRequest: ackPayload,
          rawResponse: payload,
          sqliteRecord: event,
        });
        return;
      }

      // ── Step 2: First-Time Open Execution ──
      const now = Date.now();
      const nextStatus: LockerStatus =
        openType === "COLLECT" ? "COLLECT_PENDING_CLOSE" : "STORE_PENDING_CLOSE";

      if (targetLocker) {
        this.lockers.set(lockerId, {
          ...targetLocker,
          isDoorOpen: true,
          openedAt: now,
          status: nextStatus,
        });
        this.persist();
        this.emit();
      }

      // ── Step 3: Send Channel 2 Open ACK back to Server ──
      const openAckPayload = {
        eventId,
        status: "OPENED",
        openedAt: new Date(now).toISOString(),
        error: null,
      };

      this.stompClient?.publish({
        destination: "/app/locker-open-ack",
        body: JSON.stringify(openAckPayload),
      });

      const latency = Math.round(performance.now() - t0);
      this._lastLatencyMs = latency;

      this.logTelemetry({
        time: new Date(),
        source: "WEBSOCKET",
        type: "WS_OPEN_EVENT",
        title: `⚡ [WS] Open Command: ${lockerName} (#${lockerNumber})`,
        openSent: 0,
        openCmd: 1,
        openCmdNames: [lockerName],
        latencyMs: latency,
        ok: true,
        rawRequest: openAckPayload,
        rawResponse: payload,
        sqliteRecord: event,
      });

    } catch (e: any) {
      console.error("[WS-HYBRID] Error processing inbound locker event:", e);
      this.logTelemetry({
        time: new Date(),
        source: "WEBSOCKET",
        type: "WS_OPEN_EVENT",
        title: "[WS] Open Processing Error",
        openSent: 0,
        openCmd: 0,
        openCmdNames: [],
        latencyMs: -1,
        ok: false,
        err: e?.message || "Unknown error",
        rawRequest: {},
        rawResponse: { error: String(e) },
      });
    }
  }

  // ── Door Close Loop (Channel 3 Closed ACK Handshake) ─────────────────
  async closeDoor(lockerId: string) {
    const l = this.lockers.get(lockerId);
    if (!l || !l.isDoorOpen) return;

    const t0 = performance.now();
    let eventId = this.activeLockerEvents.get(lockerId);

    // If not in active map, check SQLite for currently open record
    if (!eventId) {
      const activeRecord = this.sqlite.getActiveOpenEventForLocker(lockerId);
      if (activeRecord) eventId = activeRecord.event_id;
    }

    let closedEventRecord: LockerEventRecord | undefined;

    // Record door close in SQLite idempotently
    if (eventId) {
      const { success, event } = await this.sqlite.recordCloseEvent(eventId);
      closedEventRecord = event;

      if (success) {
        const closedAtIso = new Date(event?.closed_at || Date.now()).toISOString();

        // 1. Send Channel 3 Closed ACK over WebSocket
        const closedAckPayload = {
          eventId,
          status: "CLOSED",
          isManualKey: false,
          closedAt: closedAtIso,
        };

        if (this.stompClient && this.stompClient.connected) {
          this.stompClient.publish({
            destination: "/app/locker-closed-ack",
            body: JSON.stringify(closedAckPayload),
          });

          const latency = Math.round(performance.now() - t0);
          this.logTelemetry({
            time: new Date(),
            source: "WEBSOCKET",
            type: "WS_CLOSE_ACK",
            title: `🔒 [WS] Closed Handshake: ${l.lockerName}`,
            openSent: 0,
            openCmd: 0,
            openCmdNames: [l.lockerName],
            latencyMs: latency,
            ok: true,
            rawRequest: closedAckPayload,
            rawResponse: { eventId, status: "CLOSED_ACK_DISPATCHED", destination: "/app/locker-closed-ack" },
            sqliteRecord: closedEventRecord,
          });
        }

        this.activeLockerEvents.delete(lockerId);
      }
    }

    // Update Virtual UI Door State
    let nextStatus: LockerStatus = l.status;
    if (l.status === "STORE_PENDING_CLOSE") nextStatus = "OCCUPIED";
    else if (l.status === "COLLECT_PENDING_CLOSE") nextStatus = "AVAILABLE";

    this.lockers.set(lockerId, {
      ...l,
      isDoorOpen: false,
      openedAt: undefined,
      status: nextStatus,
    });

    this.persist();
    this.emit();
  }

  async closeAll() {
    for (const lid of this.lockers.keys()) {
      await this.closeDoor(lid);
    }
  }

  list(): LockerState[] {
    return [...this.lockers.values()].sort((a, b) => a.lockerNumber - b.lockerNumber);
  }

  // ── Heartbeat (Safety Net / Keepalive Telemetry) ─────────────────────
  private async heartbeat() {
    const openIds = [...this.lockers.values()]
      .filter(l => l.isDoorOpen && !l.isScreen)
      .map(l => l.id);

    const t0 = performance.now();

    const rawRequest = {
      terminalId: this.terminal.id,
      locPin: this.terminal.locPin,
      openLockers: openIds,
    };

    try {
      const res = await fetch(`${API_BASE}/api/v1/terminals/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rawRequest),
      });

      const latency = Math.round(performance.now() - t0);
      this._lastLatencyMs = latency;

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      this.hbCount++;

      const toOpen: string[] = data.lockersToOpen ?? [];

      let openedAny = false;
      for (const lid of toOpen) {
        const lk = this.lockers.get(lid);
        if (lk && !lk.isDoorOpen) {
          this.lockers.set(lid, { ...lk, isDoorOpen: true, openedAt: Date.now() });
          openedAny = true;
        }
      }

      if (openedAny) {
        this.persist();
        this.emit();
      }

      this.inferStatuses(openIds, toOpen);

      const openCmdNames = toOpen.map(id => this.lockers.get(id)?.lockerName ?? id.slice(0, 6));
      this.logTelemetry({
        time: new Date(),
        source: "HEARTBEAT",
        type: "HEARTBEAT_SYNC",
        title: `Heartbeat Pulse #${this.hbCount} (${this._intervalMs / 1000}s)`,
        openSent: openIds.length,
        openCmd: toOpen.length,
        openCmdNames,
        latencyMs: latency,
        ok: true,
        rawRequest,
        rawResponse: data,
      });

      this.onConnection?.(true);
    } catch (e) {
      const latency = Math.round(performance.now() - t0);
      this._lastLatencyMs = latency;
      this.logTelemetry({
        time: new Date(),
        source: "HEARTBEAT",
        type: "HEARTBEAT_SYNC",
        title: `Heartbeat Pulse #${this.hbCount} Failed`,
        openSent: openIds.length,
        openCmd: 0,
        openCmdNames: [],
        latencyMs: latency,
        ok: false,
        err: e instanceof Error ? e.message : "unknown",
        rawRequest,
      });
      this.onConnection?.(false);
    }
  }

  private inferStatuses(reportedOpen: string[], serverToOpen: string[]) {
    const openSet = new Set(reportedOpen);
    const toOpenSet = new Set(serverToOpen);

    let changed = false;
    for (const l of this.lockers.values()) {
      if (l.isScreen) continue;

      let nextStatus = l.status;
      if (toOpenSet.has(l.id)) {
        if (l.status !== "STORE_PENDING_OPEN" && l.status !== "COLLECT_PENDING_OPEN") nextStatus = "STORE_PENDING_OPEN";
      } else if (l.isDoorOpen && openSet.has(l.id)) {
        if (l.status === "STORE_PENDING_OPEN") nextStatus = "STORE_PENDING_CLOSE";
        else if (l.status === "COLLECT_PENDING_OPEN") nextStatus = "COLLECT_PENDING_CLOSE";
        else if (l.status !== "STORE_PENDING_CLOSE" && l.status !== "COLLECT_PENDING_CLOSE") nextStatus = "STORE_PENDING_CLOSE";
      } else if (!l.isDoorOpen) {
        if (l.status === "STORE_PENDING_CLOSE") nextStatus = "OCCUPIED";
        else if (l.status === "COLLECT_PENDING_CLOSE") nextStatus = "AVAILABLE";
      }

      if (nextStatus !== l.status) {
        this.lockers.set(l.id, { ...l, status: nextStatus });
        changed = true;
      }
    }

    if (changed) {
      this.persist();
      this.emit();
    }
  }

  private logTelemetry(entry: HeartbeatLog) {
    this.onLog?.(entry);
  }

  private persist() {
    const states = loadStates();
    for (const l of this.lockers.values()) {
      states[l.id] = { isDoorOpen: l.isDoorOpen, status: l.status, openedAt: l.openedAt };
    }
    saveStates(states);
  }

  private emit() {
    this.onChange?.(this.list());
  }
}

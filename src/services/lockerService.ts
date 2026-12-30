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

/**
 * Formats an epoch timestamp as ISO-8601 local date-time without trailing 'Z',
 * matching Java's LocalDateTime.now().toString() expected by Spring Boot DTOs.
 */
function toLocalDateTimeString(ms: number = Date.now()): string {
  const d = new Date(ms);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  );
}

/** Maps connection link name to backend TerminalHeartbeatRequest.active (1=LAN, 2=WIFI, 3=SIM). */
function connectionToActiveCode(conn?: string): number {
  switch ((conn || "").toUpperCase()) {
    case "LAN": return 1;
    case "SIM": return 3;
    case "WIFI":
    default: return 2;
  }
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

// ── LockerService (Device-Aligned: TouchScreenApp WS + TuckitMock Heartbeat + SQLite) ──

export class LockerService {
  private terminal: HardcodedTerminal;
  private lockers: Map<string, LockerState> = new Map();
  private interval: ReturnType<typeof setInterval> | null = null;
  private stateHbTimer: ReturnType<typeof setTimeout> | null = null;
  private hbCount = 0;
  private _lastLatencyMs = -1;
  private _intervalMs: number;
  private _activeConnection: string;
  private isRunning = false;
  private hbInFlight = false;

  // Browser Native SQLite Engine
  public sqlite: BrowserSqliteManager;

  // STOMP WebSocket Client
  private stompClient: Client | null = null;
  private _isWsConnected = false;

  // Active event mapping: lockerId -> eventId
  private activeLockerEvents: Map<string, string> = new Map();

  onChange: ((lockers: LockerState[]) => void) | null = null;
  onLog: ((log: HeartbeatLog) => void) | null = null;
  onConnection: ((ok: boolean) => void) | null = null;
  onWsStatusChange: ((connected: boolean) => void) | null = null;
  onSqliteChange: (() => void) | null = null;

  constructor(terminal: HardcodedTerminal, intervalMs = 30000) {
    this.terminal = terminal;
    this._intervalMs = intervalMs;
    this._activeConnection = terminal.activeConnection || "WIFI";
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
    this.resetHeartbeatTimer();
  }

  /** Update active connection type (LAN / WIFI / SIM) and report to server like TuckitMock */
  setActiveConnection(conn: string) {
    const normalized = (conn || "WIFI").toUpperCase();
    if (this._activeConnection === normalized) return;
    this._activeConnection = normalized;
    if (this.isRunning) {
      this.scheduleStateChangeHeartbeat(150);
    }
  }

  private resetHeartbeatTimer() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    if (this.isRunning) {
      this.interval = setInterval(() => this.heartbeat(), this._intervalMs);
    }
  }

  /**
   * Mirrors TuckitMock HeartBeat.java: triggers an immediate heartbeat shortly after
   * a door state (or link) change rather than waiting for the 30s idle timer.
   */
  private scheduleStateChangeHeartbeat(delayMs = 500) {
    if (!this.isRunning) return;
    if (this.stateHbTimer) clearTimeout(this.stateHbTimer);
    this.stateHbTimer = setTimeout(() => {
      this.stateHbTimer = null;
      if (this.isRunning) {
        this.heartbeat();
      }
    }, delayMs);
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;

    // 1. Connect WebSocket STOMP transport
    this.connectWebSocket();

    // 2. Start Hybrid Heartbeat polling (30s idle + immediate on state change, like TuckitMock)
    this.heartbeat();
    this.resetHeartbeatTimer();
  }

  stop() {
    this.isRunning = false;
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    if (this.stateHbTimer) {
      clearTimeout(this.stateHbTimer);
      this.stateHbTimer = null;
    }
    this.disconnectWebSocket();
  }

  // ── WebSocket (STOMP) Transport (Matches TouchScreenApp WebSocketService.java) ──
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

      // 1. Subscribe ONLY to /user/queue/locker-open-events (matches TouchScreenApp WebSocketService.java)
      this.stompClient?.subscribe("/user/queue/locker-open-events", (msg: IMessage) => {
        this.handleInboundLockerOpen(msg);
      });

      // 2. Subscribe to server ACK handshake replies (/user/queue/locker-acks) and mark NOTED in SQLite
      this.stompClient?.subscribe("/user/queue/locker-acks", (msg: IMessage) => {
        this.handleServerAckReply(msg);
      });

      // 3. Flush any pending unacknowledged open/close ACKs on reconnect (matches TouchScreenApp)
      this.flushPendingAcks();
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

  // ── Handle Server ACK Handshake ("NOTED") ───────────────────────────
  private async handleServerAckReply(msg: IMessage) {
    try {
      const ack = JSON.parse(msg.body) as { eventId?: string; status?: string };
      const eventId = ack.eventId ? String(ack.eventId) : "";
      const status = ack.status ? String(ack.status) : "";
      console.log(`[WS-HYBRID] Received server ACK handshake: eventId=${eventId}, status=${status}`);

      if (eventId && status.toUpperCase() === "NOTED") {
        const existing = this.sqlite.getEventById(eventId);
        if (existing?.status === "CLOSED") {
          await this.sqlite.markCloseAckNoted(eventId);
        } else {
          await this.sqlite.markOpenAckNoted(eventId);
        }
        this.onSqliteChange?.();
      }
    } catch (e) {
      console.warn("[WS-HYBRID] Error parsing server ACK reply:", e);
    }
  }

  // ── Flush Unacknowledged Events on Reconnect ────────────────────────
  private async flushPendingAcks() {
    try {
      const pending = this.sqlite.getPendingUnacknowledgedEvents();
      if (!pending.length) return;
      console.log(`[WS-HYBRID] Reconnected: Flushing ${pending.length} pending unacknowledged event(s)`);
      for (const ev of pending) {
        if (ev.open_ack_status !== "NOTED" && (ev.status === "OPENED" || ev.status === "CLOSED")) {
          await this.sendLockerOpenAck(ev.event_id, "OPENED", ev.opened_at ?? Date.now(), null);
        }
        if (ev.status === "CLOSED" && ev.close_ack_status !== "NOTED") {
          await this.sendLockerClosedAck(ev.event_id, "CLOSED", false, ev.closed_at ?? Date.now());
        }
      }
    } catch (e) {
      console.error("[WS-HYBRID] Error flushing pending ACKs:", e);
    }
  }

  // ── Send Channel 2 Open ACK (WS primary, REST fallback) ─────────────
  private async sendLockerOpenAck(
    eventId: string,
    status: "OPENED" | "FAILED",
    openedAtMs: number,
    error: string | null
  ): Promise<{ transport: "WS" | "REST_FALLBACK"; payload: Record<string, unknown> }> {
    const payload: Record<string, unknown> = {
      eventId,
      status,
      openedAt: toLocalDateTimeString(openedAtMs),
      ...(error ? { error } : { error: null }),
    };

    if (this.stompClient && this.stompClient.connected) {
      try {
        this.stompClient.publish({
          destination: "/app/locker-open-ack",
          body: JSON.stringify(payload),
        });
        return { transport: "WS", payload };
      } catch (e) {
        console.warn("[WS-HYBRID] Failed to send open ACK via WS, falling back to REST:", e);
      }
    }

    // REST Fallback (matches TouchScreenApp WebSocketService.sendLockerOpenAck)
    try {
      const res = await fetch(`${API_BASE}/api/v1/terminals/locker-open-ack`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Terminal-Id": this.terminal.id,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (String(data?.status || "").toUpperCase() === "NOTED") {
          await this.sqlite.markOpenAckNoted(eventId);
          this.onSqliteChange?.();
        }
      }
    } catch (e) {
      console.error("[WS-HYBRID] REST fallback open ACK failed:", e);
    }
    return { transport: "REST_FALLBACK", payload };
  }

  // ── Send Channel 3 Closed ACK (WS primary, REST fallback) ───────────
  private async sendLockerClosedAck(
    eventId: string,
    status: "CLOSED",
    isManualKey: boolean,
    closedAtMs: number
  ): Promise<{ transport: "WS" | "REST_FALLBACK"; payload: Record<string, unknown> }> {
    const payload: Record<string, unknown> = {
      eventId,
      status,
      isManualKey,
      closedAt: toLocalDateTimeString(closedAtMs),
    };

    if (this.stompClient && this.stompClient.connected) {
      try {
        this.stompClient.publish({
          destination: "/app/locker-closed-ack",
          body: JSON.stringify(payload),
        });
        return { transport: "WS", payload };
      } catch (e) {
        console.warn("[WS-HYBRID] Failed to send closed ACK via WS, falling back to REST:", e);
      }
    }

    // REST Fallback (matches TouchScreenApp WebSocketService.sendLockerClosedAck)
    try {
      const res = await fetch(`${API_BASE}/api/v1/terminals/locker-closed-ack`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Terminal-Id": this.terminal.id,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (String(data?.status || "").toUpperCase() === "NOTED") {
          await this.sqlite.markCloseAckNoted(eventId);
          this.onSqliteChange?.();
        }
      }
    } catch (e) {
      console.error("[WS-HYBRID] REST fallback closed ACK failed:", e);
    }
    return { transport: "REST_FALLBACK", payload };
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

      const targetLocker = this.lockers.get(lockerId);
      const resolvedNumber = targetLocker?.lockerNumber ?? Number(lockerNumber ?? 0);
      const lockerName = targetLocker?.lockerName ?? `D${resolvedNumber}`;

      console.log(`[WS-HYBRID] Inbound OPEN_LOCKER event: ${eventId} for Locker #${resolvedNumber} (${openType})`);

      // ── Step 1: Atomic SQLite Claim (OPENING) for Idempotency ──
      const { claimed, event } = await this.sqlite.tryClaimEvent(
        eventId,
        lockerId,
        resolvedNumber,
        openType || "STORE",
        bookingId,
        "VIRTUAL_WS"
      );

      if (!claimed) {
        // IDEMPOTENCE DETECTED: Do not re-pop door or pulse relay!
        console.warn(`[IDEMPOTENCE-GUARD] Event ${eventId} for Locker #${resolvedNumber} already in status=${event.status}`);

        let ackPayload: Record<string, unknown> = { eventId, status: event.status };
        if (event.status === "OPENED" || event.status === "CLOSED") {
          this.activeLockerEvents.set(lockerId, eventId);
          const ack = await this.sendLockerOpenAck(
            eventId,
            "OPENED",
            event.opened_at ?? Date.now(),
            null
          );
          ackPayload = ack.payload;
        } else if (event.status === "FAILED") {
          const ack = await this.sendLockerOpenAck(
            eventId,
            "FAILED",
            Date.now(),
            "Previous hardware relay attempt failed"
          );
          ackPayload = ack.payload;
        }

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

      // ── Step 2: Simulate Hardware Relay Open ──
      if (!targetLocker || targetLocker.isScreen) {
        const errMsg = !targetLocker
          ? `Locker ${lockerId} not found on terminal ${this.terminal.terminalCode}`
          : `Locker ${lockerName} is a screen panel`;
        const failedRecord = await this.sqlite.markFailed(eventId, errMsg);
        const ack = await this.sendLockerOpenAck(eventId, "FAILED", Date.now(), errMsg);
        const latency = Math.round(performance.now() - t0);

        this.logTelemetry({
          time: new Date(),
          source: "WEBSOCKET",
          type: "WS_OPEN_EVENT",
          title: `[WS] Open Failed: ${lockerName}`,
          openSent: 0,
          openCmd: 0,
          openCmdNames: [lockerName],
          latencyMs: latency,
          ok: false,
          err: errMsg,
          rawRequest: ack.payload,
          rawResponse: payload,
          sqliteRecord: failedRecord ?? event,
        });
        return;
      }

      const now = Date.now();
      const nextStatus: LockerStatus =
        openType === "COLLECT" ? "COLLECT_PENDING_CLOSE" : "STORE_PENDING_CLOSE";

      this.lockers.set(lockerId, {
        ...targetLocker,
        isDoorOpen: true,
        openedAt: now,
        status: nextStatus,
      });
      this.activeLockerEvents.set(lockerId, eventId);
      this.persist();
      this.emit();

      // ── Step 3: Mark OPENED in SQLite and Send Channel 2 Open ACK ──
      const openedRecord = await this.sqlite.markOpened(eventId);
      const ack = await this.sendLockerOpenAck(eventId, "OPENED", now, null);

      // ── Step 4: Trigger immediate heartbeat on door state change (matches TuckitMock) ──
      this.scheduleStateChangeHeartbeat(500);

      const latency = Math.round(performance.now() - t0);
      this._lastLatencyMs = latency;

      this.logTelemetry({
        time: new Date(),
        source: "WEBSOCKET",
        type: "WS_OPEN_EVENT",
        title: `⚡ [WS] Open Command: ${lockerName} (#${resolvedNumber})`,
        openSent: 0,
        openCmd: 1,
        openCmdNames: [lockerName],
        latencyMs: latency,
        ok: true,
        rawRequest: ack.payload,
        rawResponse: payload,
        sqliteRecord: openedRecord ?? event,
      });
    } catch (e: unknown) {
      const msgErr = e instanceof Error ? e.message : "Unknown error";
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
        err: msgErr,
        rawRequest: {},
        rawResponse: { error: String(e) },
      });
    }
  }

  // ── Door Close Loop (Channel 3 Closed ACK Handshake + State-Change Heartbeat) ──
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

    // Update Virtual UI Door State first (physical latch closed)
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

    // Record door close in SQLite idempotently and send Channel 3 ACK (WS or REST fallback)
    if (eventId) {
      const { success, event } = await this.sqlite.recordCloseEvent(eventId);
      if (success) {
        const closedAtMs = event?.closed_at || Date.now();
        const ack = await this.sendLockerClosedAck(eventId, "CLOSED", false, closedAtMs);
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
          rawRequest: ack.payload,
          rawResponse: {
            eventId,
            status: "CLOSED_ACK_DISPATCHED",
            destination: ack.transport === "WS" ? "/app/locker-closed-ack" : "POST /api/v1/terminals/locker-closed-ack",
            transport: ack.transport,
          },
          sqliteRecord: event,
        });

        this.activeLockerEvents.delete(lockerId);
      }
    }

    // Report updated openLockers immediately (matches TuckitMock HeartBeat.java)
    this.scheduleStateChangeHeartbeat(300);
  }

  async closeAll() {
    for (const lid of this.lockers.keys()) {
      await this.closeDoor(lid);
    }
  }

  list(): LockerState[] {
    return [...this.lockers.values()].sort((a, b) => a.lockerNumber - b.lockerNumber);
  }

  // ── Heartbeat (Matches TuckitMock HeartBeat.java: Fallback + State Sync) ──
  private async heartbeat() {
    if (this.hbInFlight) return;
    this.hbInFlight = true;

    const openIds = [...this.lockers.values()]
      .filter(l => l.isDoorOpen && !l.isScreen)
      .map(l => l.id);

    const t0 = performance.now();

    const rawRequest: Record<string, unknown> = {
      terminalId: this.terminal.id,
      locPin: this.terminal.locPin,
      openLockers: openIds,
      active: connectionToActiveCode(this._activeConnection),
      boardHealthy: true,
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

      // Map lockerId -> eventId from lockerOpenEvents (matches TuckitMock HeartBeat.processResponse)
      const lockerIdToEventId = new Map<string, string>();
      const lockerOpenEvents = Array.isArray(data.lockerOpenEvents) ? data.lockerOpenEvents : [];
      for (const evt of lockerOpenEvents) {
        if (evt?.eventId && evt?.lockerId) {
          lockerIdToEventId.set(String(evt.lockerId), String(evt.eventId));
        }
      }

      const toOpen: string[] = data.lockersToOpen ?? [];
      let openedAny = false;
      let sqliteUpdated = false;

      for (const lid of toOpen) {
        const lk = this.lockers.get(lid);
        if (!lk || lk.isScreen) continue;

        const eventId = lockerIdToEventId.get(lid);

        // Inter-process SQLite dedupe (matches TuckitMock: skip relay if WS already opened it)
        const alreadyOpened =
          (eventId ? this.sqlite.isEventAlreadyOpened(eventId) : false) ||
          this.sqlite.isLockerRecentlyOpened(lk.lockerNumber, 60);

        if (alreadyOpened) {
          console.log(`[HEARTBEAT] Locker #${lk.lockerNumber} (event ${eventId ?? "none"}) already opened via WS. Skipping duplicate relay trigger.`);
          if (!lk.isDoorOpen) {
            this.lockers.set(lid, { ...lk, isDoorOpen: true, openedAt: Date.now() });
            openedAny = true;
          }
          continue;
        }

        // WS did not open it — execute Heartbeat Fallback
        const fallbackEventId = eventId || `hb-${lid}-${Date.now()}`;
        const evtMeta = lockerOpenEvents.find((e: { lockerId?: string }) => e?.lockerId === lid);
        const openType = String(evtMeta?.openType || (lk.status === "OCCUPIED" ? "COLLECT" : "STORE"));

        await this.sqlite.tryClaimEvent(
          fallbackEventId,
          lid,
          lk.lockerNumber,
          openType,
          evtMeta?.bookingId ? String(evtMeta.bookingId) : undefined,
          "VIRTUAL_HEARTBEAT"
        );
        await this.sqlite.markOpened(fallbackEventId);
        this.activeLockerEvents.set(lid, fallbackEventId);
        sqliteUpdated = true;

        if (!lk.isDoorOpen) {
          this.lockers.set(lid, {
            ...lk,
            isDoorOpen: true,
            openedAt: Date.now(),
            status: openType === "COLLECT" ? "COLLECT_PENDING_CLOSE" : "STORE_PENDING_CLOSE",
          });
          openedAny = true;
        }
      }

      if (openedAny) {
        this.persist();
        this.emit();
      }
      if (sqliteUpdated) {
        this.onSqliteChange?.();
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
    } finally {
      this.hbInFlight = false;
      this.resetHeartbeatTimer();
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

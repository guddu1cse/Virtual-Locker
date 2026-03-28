import { HardcodedTerminal } from "@/data/terminals";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "https://d1vjqm9so2wovt.cloudfront.net";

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

export interface HeartbeatLog {
  time: Date;
  openSent: number;
  openCmd: number;
  openCmdNames: string[];
  latencyMs: number;
  ok: boolean;
  err?: string;
  rawRequest?: Record<string, unknown>;
  rawResponse?: Record<string, unknown>;
}

// ── localStorage ────────────────────────────────────────────────────
const STORAGE_KEY = "vt_locker_states_v2";
function loadStates(): Record<string, { isDoorOpen: boolean; status: LockerStatus; openedAt?: number }> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch { return {}; }
}
function saveStates(states: Record<string, { isDoorOpen: boolean; status: LockerStatus; openedAt?: number }>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(states));
}

// ── LockerService ───────────────────────────────────────────────────

export class LockerService {
  private terminal: HardcodedTerminal;
  private lockers: Map<string, LockerState> = new Map();
  private interval: ReturnType<typeof setInterval> | null = null;
  private hbCount = 0;
  private _lastLatencyMs = -1;
  private _intervalMs: number;

  onChange: ((lockers: LockerState[]) => void) | null = null;
  onLog: ((log: HeartbeatLog) => void) | null = null;
  onConnection: ((ok: boolean) => void) | null = null;

  constructor(terminal: HardcodedTerminal, intervalMs = 2000) {
    this.terminal = terminal;
    this._intervalMs = intervalMs;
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

  /** Change heartbeat frequency on the fly */
  setInterval(ms: number) {
    this._intervalMs = ms;
    // restart loop if already running
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = setInterval(() => this.heartbeat(), this._intervalMs);
    }
  }

  start() {
    if (this.interval) return;
    this.heartbeat();
    this.interval = setInterval(() => this.heartbeat(), this._intervalMs);
  }

  stop() {
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
  }

  closeDoor(lockerId: string) {
    const l = this.lockers.get(lockerId);
    if (l && l.isDoorOpen) {
      const updated = { ...l, isDoorOpen: false, openedAt: undefined };
      if (updated.status === "STORE_PENDING_CLOSE") updated.status = "OCCUPIED";
      else if (updated.status === "COLLECT_PENDING_CLOSE") updated.status = "AVAILABLE";
      
      this.lockers.set(lockerId, updated);
      this.persist();
      this.emit();
    }
  }

  closeAll() {
    let changed = false;
    for (const l of this.lockers.values()) {
      if (l.isDoorOpen) {
        const updated = { ...l, isDoorOpen: false, openedAt: undefined };
        if (updated.status === "STORE_PENDING_CLOSE") updated.status = "OCCUPIED";
        else if (updated.status === "COLLECT_PENDING_CLOSE") updated.status = "AVAILABLE";
        
        this.lockers.set(updated.id, updated);
        changed = true;
      }
    }
    if (changed) {
      this.persist();
      this.emit();
    }
  }

  list(): LockerState[] {
    return [...this.lockers.values()].sort((a, b) => a.lockerNumber - b.lockerNumber);
  }

  // ── heartbeat ─────────────────────────────────────────────────────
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
      this.onLog?.({ time: new Date(), openSent: openIds.length, openCmd: toOpen.length, openCmdNames, latencyMs: latency, ok: true, rawRequest, rawResponse: data });
      this.onConnection?.(true);
    } catch (e) {
      const latency = Math.round(performance.now() - t0);
      this._lastLatencyMs = latency;
      this.onLog?.({ time: new Date(), openSent: openIds.length, openCmd: 0, openCmdNames: [], latencyMs: latency, ok: false, err: e instanceof Error ? e.message : "unknown", rawRequest });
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
    }
    this.emit();
  }

  private persist() {
    const states = loadStates();
    for (const l of this.lockers.values()) {
      states[l.id] = { isDoorOpen: l.isDoorOpen, status: l.status, openedAt: l.openedAt };
    }
    saveStates(states);
  }

  private emit() { this.onChange?.(this.list()); }
}

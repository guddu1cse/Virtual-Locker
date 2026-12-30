/**
 * Presentation helpers for the debugging UI.
 *
 * Everything here is derived from the events LockerService already emits.
 * Nothing in this file talks to the network, the socket or SQLite.
 */
import type { HeartbeatLog, LockerStatus } from "@/services/lockerService";

/** Events kept on screen per terminal. In memory only. */
export const HISTORY_LIMIT = 500;

export interface TelemetryEvent extends HeartbeatLog {
  uid: number;
  /** Completion time in epoch ms. */
  t: number;
  /** Changes each time the terminal is powered on, so gaps are not measured across power cycles. */
  session: number;
  /** Heartbeat interval that was in force when the event arrived. */
  intervalMs: number;
  sentBytes: number;
  receivedBytes: number;
}

export interface LinkChange {
  uid: number;
  t: number;
  session: number;
  /**
   * "dropped" is inferred: the service reported a second connect with no
   * disconnect in between, which means the socket closed without notice.
   */
  kind: "connected" | "disconnected" | "dropped";
}

export type EventKind = "heartbeat" | "open" | "close" | "duplicate" | "connection";

export const KIND_LABEL: Record<EventKind, string> = {
  heartbeat: "Heartbeat",
  open: "Open command",
  close: "Door closed",
  duplicate: "Duplicate open ignored",
  connection: "Connection",
};

let uidSeq = 0;
export const nextUid = () => ++uidSeq;

export function byteSize(value: unknown): number {
  if (value === undefined || value === null) return 0;
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return 0;
  }
}

export function toEvent(log: HeartbeatLog, session: number, intervalMs: number): TelemetryEvent {
  return {
    ...log,
    uid: nextUid(),
    t: log.time.getTime(),
    session,
    intervalMs,
    sentBytes: byteSize(log.rawRequest),
    receivedBytes: byteSize(log.rawResponse),
  };
}

export function kindOf(e: HeartbeatLog): EventKind {
  switch (e.type) {
    case "WS_OPEN_EVENT":
    case "WS_OPEN_ACK":
      return "open";
    case "WS_CLOSE_ACK":
      return "close";
    case "IDEMPOTENT_DUPLICATE":
      return "duplicate";
    case "WS_CONNECTION":
      return "connection";
    default:
      return "heartbeat";
  }
}

export const isHeartbeat = (e: HeartbeatLog) => e.source !== "WEBSOCKET";

/** One line describing what happened, without repeating the kind. */
export function describe(e: TelemetryEvent): string {
  if (!e.ok) return e.err || "Unknown error";
  switch (kindOf(e)) {
    case "heartbeat": {
      const told = e.openCmd > 0 ? `, told to open ${e.openCmdNames.join(", ")}` : "";
      return `reported ${e.openSent} open${told}`;
    }
    case "connection":
      return "STOMP session established";
    default:
      return e.openCmdNames.join(", ");
  }
}

/** The service logs a fixed 12 ms on connect. That is a placeholder, not a measurement. */
export const hasMeasuredLatency = (e: TelemetryEvent) => e.latencyMs >= 0 && kindOf(e) !== "connection";

/** When the request left the browser. */
export const startedAt = (e: TelemetryEvent) => e.t - Math.max(e.latencyMs, 0);

export interface LatencyStats {
  count: number;
  last: number | null;
  p50: number | null;
  p95: number | null;
  max: number | null;
}

export function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

/** Stats over successful, measured events. Expects newest first. */
export function latencyStats(events: TelemetryEvent[]): LatencyStats {
  const values = events.filter((e) => e.ok && hasMeasuredLatency(e)).map((e) => e.latencyMs);
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: values.length,
    last: values[0] ?? null,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: sorted[sorted.length - 1] ?? null,
  };
}

/** "Slow" is relative: more than twice the median, once there are enough samples to have one. */
export function slowThreshold(stats: LatencyStats): number | null {
  return stats.count >= 5 && stats.p50 !== null ? Math.max(stats.p50 * 2, stats.p50 + 20) : null;
}

export interface HeartbeatRow {
  event: TelemetryEvent;
  /** Time since the previous heartbeat started, or null for the first of a power cycle. */
  gapMs: number | null;
  /** Heartbeats that should have been sent in that gap but were not. */
  missedBefore: number;
}

/** Heartbeats newest first, each with the gap to the one before it. */
export function heartbeatRows(events: TelemetryEvent[]): HeartbeatRow[] {
  const beats = events.filter(isHeartbeat).sort((a, b) => startedAt(b) - startedAt(a));
  return beats.map((event, i) => {
    const prev = beats[i + 1];
    if (!prev || prev.session !== event.session) return { event, gapMs: null, missedBefore: 0 };
    const gapMs = startedAt(event) - startedAt(prev);
    const expected = Math.max(prev.intervalMs, event.intervalMs);
    return { event, gapMs, missedBefore: Math.max(0, Math.round(gapMs / expected) - 1) };
  });
}

export type Health = "off" | "starting" | "ok" | "degraded" | "failing";

export const HEALTH_LABEL: Record<Health, string> = {
  off: "Off",
  starting: "Connecting",
  ok: "Healthy",
  degraded: "WebSocket down",
  failing: "Heartbeat failing",
};

export interface TerminalSummary {
  health: Health;
  openCount: number;
  lastLatencyMs: number | null;
  recent: { uid: number; ms: number; ok: boolean }[];
}

/* ── Formatting ─────────────────────────────────────────────── */

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms < 0) return "–";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 10_000) return `${(ms / 1000).toFixed(2)} s`;
  return formatDuration(ms);
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return `${s.toFixed(1)} s`;
  if (s < 60) return `${Math.floor(s)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${Math.floor(s % 60)}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function formatInterval(ms: number): string {
  return `${ms / 1000} s`;
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} kB`;
}

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23",
});
const clockShort = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const clockMinute = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateClock = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export const formatClock = (t: number) => clock.format(t);
export const formatClockShort = (t: number) => clockShort.format(t);
export const formatClockMinute = (t: number) => clockMinute.format(t);
export const formatDateClock = (t: number) => dateClock.format(t);

export const LOCKER_STATUS_SHORT: Record<LockerStatus, string> = {
  UNAVAILABLE: "Unavailable",
  AVAILABLE: "Free",
  RESERVED: "Reserved",
  STORE_PENDING_OPEN: "Opening",
  STORE_PENDING_CLOSE: "Storing",
  OCCUPIED: "Occupied",
  COLLECT_PENDING_OPEN: "Opening",
  COLLECT_PENDING_CLOSE: "Collecting",
};

/** Smallest "nice" axis maximum at or above the value. */
export function niceMax(value: number): number {
  if (value <= 0) return 10;
  const pow = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (value <= step * pow) return step * pow;
  return 10 * pow;
}

/** Clock-aligned ticks for a time axis, about `target` of them. */
export function timeTicks(from: number, to: number, target: number): number[] {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400].map((s) => s * 1000);
  const raw = (to - from) / Math.max(1, target);
  const step = steps.find((s) => s >= raw) ?? steps[steps.length - 1];
  const ticks: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) ticks.push(t);
  return ticks;
}

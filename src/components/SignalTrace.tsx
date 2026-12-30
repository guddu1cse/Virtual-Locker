"use client";

import { memo, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  KIND_LABEL, describe, formatClock, formatClockMinute, formatClockShort, formatDuration, formatMs, heartbeatRows, isHeartbeat,
  kindOf, latencyStats, niceMax, slowThreshold, startedAt, timeTicks, type LinkChange, type TelemetryEvent,
} from "@/lib/telemetry";
import { Segmented, useElementWidth, useNow } from "./ui";

const WINDOWS = { auto: 0, "1m": 60_000, "5m": 300_000, "15m": 900_000, "1h": 3_600_000 } as const;
type WindowId = keyof typeof WINDOWS;

const TOP = 6;          // room for failure marks
const BEATS = 52;       // heartbeat lane height
const LANE = 20;        // WebSocket lane height
const AXIS = 16;
const LEFT = 52;
const RIGHT = 10;
const HEIGHT = TOP + BEATS + LANE + AXIS;

interface Tip { x: number; title: string; lines: string[] }

function Mark({ kind, x, y }: { kind: string; x: number; y: number }) {
  switch (kind) {
    case "open": return <path d={`M${x - 5} ${y - 4}H${x + 5}L${x} ${y + 5}Z`} className="fill-door" />;
    case "close": return <rect x={x - 3.5} y={y - 3.5} width="7" height="7" fill="none" strokeWidth="1.75" className="stroke-door" />;
    case "duplicate": return <path d={`M${x} ${y - 5}L${x + 5} ${y}L${x} ${y + 5}L${x - 5} ${y}Z`} className="fill-warn" />;
    case "connected": return <circle cx={x} cy={y} r="4" className="fill-ws" />;
    default: return <path d={`M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}`} className="stroke-fail" strokeWidth="2" strokeLinecap="round" />;
  }
}

function LegendItem({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <li className="flex items-center gap-1">
      <svg width="12" height="12" aria-hidden className="shrink-0">{children}</svg>
      {label}
    </li>
  );
}

/**
 * Heartbeats and WebSocket messages on one clock.
 * Bar height is round-trip time, so a slow patch, a failure or a silence is
 * visible next to the door commands that happened around it.
 */
export default memo(function SignalTrace({
  events, links, isOn, heartbeatMs, nextDue, selectedUid, onSelect,
}: {
  events: TelemetryEvent[];
  links: LinkChange[];
  isOn: boolean;
  heartbeatMs: number;
  nextDue: number | null;
  selectedUid: number | null;
  onSelect: (uid: number) => void;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [windowId, setWindowId] = useState<WindowId>("auto");
  const [tip, setTip] = useState<Tip | null>(null);
  const clockNow = useNow(1000);

  const now = Math.max(clockNow, events[0]?.t ?? 0);
  const span = WINDOWS[windowId] || Math.max(60_000, heartbeatMs * 40);
  const from = now - span;
  const plot = Math.max(0, width - LEFT - RIGHT);
  const x = (t: number) => LEFT + ((t - from) / span) * plot;

  const rows = useMemo(() => heartbeatRows(events), [events]);
  const threshold = useMemo(() => slowThreshold(latencyStats(events.filter(isHeartbeat))), [events]);

  const beats = rows.filter((r) => startedAt(r.event) >= from);
  const messages = events.filter((e) => !isHeartbeat(e) && kindOf(e) !== "connection" && e.t >= from);
  const changes = links.filter((l) => l.t >= from);
  const yMax = niceMax(Math.max(10, ...beats.map((r) => r.event.latencyMs)));
  const base = TOP + BEATS;
  const laneY = base + LANE / 2 + 1;
  const slot = (heartbeatMs / span) * plot;
  const barW = Math.min(8, Math.max(2, slot * 0.6));
  const ticks = timeTicks(from, now, Math.max(2, Math.floor(plot / 110)));
  const overdue = isOn && nextDue !== null && now > nextDue + 1000;
  const longSpan = span >= 600_000;

  // The legend names what this terminal has produced so far, so it grows but never flickers.
  const seen = useMemo(() => new Set<string>([
    ...events.map((e) => (isHeartbeat(e) ? (e.ok ? "beat" : "failed") : e.ok ? kindOf(e) : "error")),
    ...links.map((l) => (l.kind === "connected" ? "connected" : "dropped")),
    ...(threshold !== null && events.some((e) => isHeartbeat(e) && e.ok && e.latencyMs > threshold) ? ["slow"] : []),
    ...(rows.some((r) => r.missedBefore > 0) ? ["missed"] : []),
  ]), [events, links, threshold, rows]);

  const show = (at: number, title: string, lines: string[]) => setTip({ x: at, title, lines });

  return (
    <section aria-label="Signal trace" className="border-b border-line bg-panel px-3 pt-2 pb-1">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h3 className="text-xs font-semibold">Signal trace</h3>
        <ul className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted max-sm:order-last max-sm:basis-full">
          <LegendItem label="Heartbeat"><rect x="4" y="2" width="4" height="9" rx="1" className="fill-data" /></LegendItem>
          {seen.has("slow") && <LegendItem label="Slow"><rect x="4" y="2" width="4" height="9" rx="1" className="fill-warn" /></LegendItem>}
          {seen.has("failed") && <LegendItem label="Failed"><rect x="4" y="2" width="4" height="9" rx="1" className="fill-fail" /></LegendItem>}
          {seen.has("missed") && <LegendItem label="Missed"><rect x="0" y="9" width="12" height="2" className="fill-warn" /></LegendItem>}
          {seen.has("connected") && <LegendItem label="Connected"><Mark kind="connected" x={6} y={6} /></LegendItem>}
          {(seen.has("dropped") || seen.has("error")) && <LegendItem label="Lost or error"><Mark kind="dropped" x={6} y={6} /></LegendItem>}
          {seen.has("open") && <LegendItem label="Open command"><Mark kind="open" x={6} y={6} /></LegendItem>}
          {seen.has("close") && <LegendItem label="Door closed"><Mark kind="close" x={6} y={6} /></LegendItem>}
          {seen.has("duplicate") && <LegendItem label="Duplicate"><Mark kind="duplicate" x={6} y={6} /></LegendItem>}
        </ul>
        <Segmented
          className="ml-auto"
          label="Time window"
          value={windowId}
          onChange={setWindowId}
          options={[{ id: "auto", label: "Auto", title: "About 40 heartbeats" }, { id: "1m", label: "1m" }, { id: "5m", label: "5m" }, { id: "15m", label: "15m" }, { id: "1h", label: "1h" }]}
        />
      </div>

      <div ref={ref} className="relative mt-1" style={{ height: HEIGHT }} onPointerLeave={() => setTip(null)}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={`${beats.length} heartbeats and ${messages.length} WebSocket messages in the last ${formatDuration(span)}. The Traffic tab lists the same events.`}>
            {/* Round-trip scale */}
            {[1, 0.5].map((f) => (
              <g key={f}>
                <line x1={LEFT} x2={width - RIGHT} y1={base - f * BEATS} y2={base - f * BEATS} className="stroke-line" strokeWidth="1" />
                <text x={LEFT - 6} y={base - f * BEATS + 4} textAnchor="end" className="num fill-muted text-[11px]">{formatMs(yMax * f)}</text>
              </g>
            ))}
            <line x1={LEFT} x2={width - RIGHT} y1={base + 0.5} y2={base + 0.5} className="stroke-line-strong" strokeWidth="1" />
            <line x1={LEFT} x2={width - RIGHT} y1={base + LANE + 0.5} y2={base + LANE + 0.5} className="stroke-line" strokeWidth="1" />
            <text x={LEFT - 6} y={laneY + 4} textAnchor="end" className="fill-muted text-[11px]">Socket</text>

            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={base + LANE} y2={base + LANE + 4} className="stroke-line-strong" />
                {x(t) > LEFT + 14 && x(t) < width - 24 && (
                  <text x={x(t)} y={HEIGHT - 2} textAnchor="middle" className="num fill-muted text-[11px]">{longSpan ? formatClockMinute(t) : formatClockShort(t)}</text>
                )}
              </g>
            ))}

            {/* Silences: heartbeats that were due but never sent */}
            {beats.filter((r) => r.missedBefore > 0 && r.gapMs !== null).map((r) => {
              const end = startedAt(r.event);
              const x0 = Math.max(LEFT, x(end - r.gapMs! + r.event.intervalMs * 0.5));
              const x1 = x(end) - barW;
              return x1 - x0 < 2 ? null : (
                <g key={`gap-${r.event.uid}`} onPointerEnter={() => show((x0 + x1) / 2, `${r.missedBefore} missed`, [`No heartbeat for ${formatDuration(r.gapMs!)}`])}>
                  <rect x={x0} y={TOP} width={x1 - x0} height={BEATS} className="fill-warn/10" />
                  <line x1={x0} x2={x1} y1={base - 1} y2={base - 1} className="stroke-warn" strokeWidth="2" />
                </g>
              );
            })}
            {overdue && <rect x={Math.max(LEFT, x(nextDue))} y={TOP} width={Math.max(0, x(now) - Math.max(LEFT, x(nextDue)))} height={BEATS} className="fill-warn/15" />}

            {beats.map(({ event: e }) => {
              const bx = x(startedAt(e));
              const h = Math.max(3, (Math.max(0, e.latencyMs) / yMax) * BEATS);
              const slow = e.ok && threshold !== null && e.latencyMs > threshold;
              const selected = e.uid === selectedUid;
              return (
                <g key={e.uid} className="cursor-pointer" onClick={() => onSelect(e.uid)}
                  onPointerEnter={() => show(bx, `${formatMs(e.latencyMs)}${e.ok ? (slow ? ", slow" : "") : ", failed"}`, [formatClock(startedAt(e)), describe(e)])}>
                  <rect x={bx - Math.max(slot, 6) / 2} y={0} width={Math.max(slot, 6)} height={base} fill="transparent" />
                  {selected && <rect x={bx - barW / 2 - 2} y={TOP - 4} width={barW + 4} height={BEATS + 4} rx="2" className="fill-fg/15" />}
                  <rect x={bx - barW / 2} y={base - h} width={barW} height={h} rx={Math.min(2, barW / 2)} className={cn(e.ok ? (slow ? "fill-warn" : "fill-data") : "fill-fail")} />
                </g>
              );
            })}

            {changes.map((l) => (
              <g key={l.uid} onPointerEnter={() => show(x(l.t), l.kind === "connected" ? "Socket connected" : l.kind === "dropped" ? "Socket had dropped" : "Socket disconnected", [formatClock(l.t)])}>
                <rect x={x(l.t) - 8} y={base + 1} width="16" height={LANE} fill="transparent" />
                {/* A silent drop is only known at reconnect, so it sits just before that mark. */}
                <Mark kind={l.kind} x={l.kind === "dropped" ? x(l.t) - 11 : x(l.t)} y={laneY} />
              </g>
            ))}
            {messages.map((e) => (
              <g key={e.uid} className="cursor-pointer" onClick={() => onSelect(e.uid)}
                onPointerEnter={() => show(x(e.t), `${e.ok ? KIND_LABEL[kindOf(e)] : "WebSocket error"}`, [formatClock(e.t), describe(e)])}>
                <rect x={x(e.t) - 10} y={base + 1} width="20" height={LANE} fill="transparent" />
                {e.uid === selectedUid && <circle cx={x(e.t)} cy={laneY} r="9" className="fill-fg/15" />}
                <Mark kind={e.ok ? kindOf(e) : "error"} x={x(e.t)} y={laneY} />
              </g>
            ))}
          </svg>
        )}

        {events.length === 0 && links.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center pb-9 text-xs text-muted">
            {isOn ? "Waiting for the first heartbeat." : "No activity yet. Turn the terminal on to start recording."}
          </p>
        )}

        {tip && (
          <div
            className="pointer-events-none absolute top-0 z-20 max-w-56 rounded border border-line-strong bg-raised px-2 py-1 text-xs"
            style={tip.x > width / 2 ? { right: width - tip.x + 10 } : { left: tip.x + 10 }}
          >
            <p className="font-medium">{tip.title}</p>
            {tip.lines.map((l) => <p key={l} className="num text-[11px] break-words text-muted">{l}</p>)}
          </div>
        )}
      </div>
    </section>
  );
});

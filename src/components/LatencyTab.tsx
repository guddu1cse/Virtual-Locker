"use client";

import { useMemo, useState } from "react";
import {
  describe, formatClock, formatClockMinute, formatClockShort, formatMs, hasMeasuredLatency, heartbeatRows, isHeartbeat, KIND_LABEL, kindOf, latencyStats, niceMax,
  slowThreshold, startedAt, timeTicks, type HeartbeatRow, type LatencyStats, type TelemetryEvent,
} from "@/lib/telemetry";
import { Empty, SectionTitle, Stat, useElementWidth } from "./ui";

const H = 190;
const M = { top: 10, right: 62, bottom: 20, left: 52 };

/** Splits the line wherever heartbeats were missed, failed or belong to another power cycle. */
function segments(rows: HeartbeatRow[]): HeartbeatRow[][] {
  const out: HeartbeatRow[][] = [];
  let current: HeartbeatRow[] = [];
  for (const row of [...rows].reverse()) {
    if (row.gapMs === null || row.missedBefore > 0) { if (current.length) out.push(current); current = []; }
    if (row.event.ok) current.push(row);
    else { if (current.length) out.push(current); current = []; }
  }
  if (current.length) out.push(current);
  return out;
}

function TrendChart({ rows, stats, onSelect }: { rows: HeartbeatRow[]; stats: LatencyStats; onSelect: (uid: number) => void }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const newest = startedAt(rows[0].event);
  const oldest = startedAt(rows[rows.length - 1].event);
  const span = Math.max(newest - oldest, 10_000);
  const from = newest - span;
  const plotW = Math.max(1, width - M.left - M.right);
  const plotH = H - M.top - M.bottom;
  const yMax = niceMax(Math.max(10, ...rows.map((r) => r.event.latencyMs)));
  const x = (t: number) => M.left + ((t - from) / span) * plotW;
  const y = (ms: number) => M.top + plotH - (Math.max(0, ms) / yMax) * plotH;
  const lines = segments(rows);
  const ticks = timeTicks(from, newest, Math.max(2, Math.floor(plotW / 100)));
  const active = hover === null ? null : rows[hover];

  const pick = (clientX: number, left: number) => {
    const px = clientX - left;
    let best = 0;
    rows.forEach((r, i) => { if (Math.abs(x(startedAt(r.event)) - px) < Math.abs(x(startedAt(rows[best].event)) - px)) best = i; });
    return best;
  };

  // Reference labels share the right margin, so keep them apart when p50 and p95 are close.
  const p50y = stats.p50 === null ? 0 : y(stats.p50);
  const p95y = stats.p95 === null ? 0 : y(stats.p95);
  const p95Label = Math.min(p95y, p50y - 13);

  return (
    <div ref={ref} className="relative" style={{ height: H }}>
      {width > 0 && (
        <svg
          width={width} height={H} role="img"
          aria-label={`Heartbeat round trip over time. Median ${formatMs(stats.p50)}, 95th percentile ${formatMs(stats.p95)}, slowest ${formatMs(stats.max)}.`}
          className="cursor-crosshair"
          onPointerMove={(e) => setHover(pick(e.clientX, e.currentTarget.getBoundingClientRect().left))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => onSelect(rows[pick(e.clientX, e.currentTarget.getBoundingClientRect().left)].event.uid)}
        >
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={M.left} x2={width - M.right} y1={y(yMax * f)} y2={y(yMax * f)} className={f === 0 ? "stroke-line-strong" : "stroke-line"} />
              <text x={M.left - 6} y={y(yMax * f) + 4} textAnchor="end" className="num fill-muted text-[11px]">{f === 0 ? "0" : formatMs(yMax * f)}</text>
            </g>
          ))}
          {ticks.map((t) => x(t) > M.left + 20 && x(t) < width - M.right - 10 && (
            <text key={t} x={x(t)} y={H - 4} textAnchor="middle" className="num fill-muted text-[11px]">{span > 600_000 ? formatClockMinute(t) : formatClockShort(t)}</text>
          ))}

          {lines.map((seg) => {
            const pts = seg.map((r) => `${x(startedAt(r.event))},${y(r.event.latencyMs)}`);
            const x0 = x(startedAt(seg[0].event)), x1 = x(startedAt(seg[seg.length - 1].event));
            return seg.length === 1 ? (
              <circle key={seg[0].event.uid} cx={x0} cy={y(seg[0].event.latencyMs)} r="2.5" className="fill-data" />
            ) : (
              <g key={seg[0].event.uid}>
                <path d={`M${x0},${y(0)}L${pts.join("L")}L${x1},${y(0)}Z`} className="fill-data/10" />
                <polyline points={pts.join(" ")} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="stroke-data" />
              </g>
            );
          })}

          {stats.count >= 5 && stats.p50 !== null && stats.p95 !== null && (
            <>
              <line x1={M.left} x2={width - M.right} y1={p50y} y2={p50y} strokeWidth="1.5" strokeDasharray="6 4" className="stroke-muted" />
              <line x1={M.left} x2={width - M.right} y1={p95y} y2={p95y} strokeWidth="1.5" strokeDasharray="6 4" className="stroke-muted" />
              <text x={width - M.right + 6} y={p50y + 4} className="num fill-muted text-[11px]">p50 {Math.round(stats.p50)}</text>
              <text x={width - M.right + 6} y={p95Label + 4} className="num fill-muted text-[11px]">p95 {Math.round(stats.p95)}</text>
            </>
          )}

          {rows.filter((r) => !r.event.ok).map((r) => {
            const fx = x(startedAt(r.event)), fy = y(0) - 6;
            return <path key={r.event.uid} d={`M${fx - 4} ${fy - 4}L${fx + 4} ${fy + 4}M${fx + 4} ${fy - 4}L${fx - 4} ${fy + 4}`} strokeWidth="2" strokeLinecap="round" className="stroke-fail" />;
          })}

          {active && (
            <>
              <line x1={x(startedAt(active.event))} x2={x(startedAt(active.event))} y1={M.top} y2={y(0)} className="stroke-line-strong" />
              {active.event.ok && <circle cx={x(startedAt(active.event))} cy={y(active.event.latencyMs)} r="4" strokeWidth="2" className="fill-data stroke-ground" />}
            </>
          )}
        </svg>
      )}
      {active && (
        <div className="pointer-events-none absolute top-1 z-10 rounded border border-line-strong bg-raised px-2 py-1 text-xs"
          style={x(startedAt(active.event)) > width / 2 ? { right: width - x(startedAt(active.event)) + 10 } : { left: x(startedAt(active.event)) + 10 }}>
          <p className="num font-medium">{active.event.ok ? formatMs(active.event.latencyMs) : `Failed after ${formatMs(active.event.latencyMs)}`}</p>
          <p className="num text-[11px] text-muted">{formatClock(startedAt(active.event))}</p>
        </div>
      )}
    </div>
  );
}

function Slowest({ events, threshold, onSelect }: { events: TelemetryEvent[]; threshold: number | null; onSelect: (uid: number) => void }) {
  const top = [...events].sort((a, b) => b.latencyMs - a.latencyMs).slice(0, 5);
  const max = Math.max(1, top[0]?.latencyMs ?? 1);
  return (
    <ul className="divide-y divide-line border-y border-line">
      {top.map((e) => (
        <li key={e.uid}>
          <button type="button" onClick={() => onSelect(e.uid)} className="grid w-full grid-cols-[5.75rem_minmax(0,1fr)_4.5rem] items-center gap-3 px-1 py-1.5 text-left text-xs hover:bg-raised/60 max-lg:py-2.5">
            <span className="num text-muted">{formatClock(startedAt(e))}</span>
            <span className="min-w-0">
              <span className="block truncate">{isHeartbeat(e) ? describe(e) : `${KIND_LABEL[kindOf(e)]} ${describe(e)}`}</span>
              <span aria-hidden className={`mt-1 block h-1 rounded-r-sm ${threshold !== null && e.latencyMs > threshold ? "bg-warn" : "bg-data"}`} style={{ width: `${Math.max(1, (e.latencyMs / max) * 100)}%` }} />
            </span>
            <span className="num text-right font-medium">{formatMs(e.latencyMs)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function StatRow({ stats }: { stats: LatencyStats }) {
  return (
    <dl className="grid grid-cols-3 border-y border-line @lg:grid-cols-5 @lg:divide-x @lg:divide-line">
      <Stat label="Last" value={formatMs(stats.last)} />
      <Stat label="Median (p50)" value={formatMs(stats.p50)} />
      <Stat label="p95" value={formatMs(stats.p95)} />
      <Stat label="Slowest" value={formatMs(stats.max)} />
      <Stat label="Samples" value={stats.count} />
    </dl>
  );
}

export default function LatencyTab({ events, onSelect }: { events: TelemetryEvent[]; onSelect: (uid: number) => void }) {
  const rows = useMemo(() => heartbeatRows(events), [events]);
  const beats = useMemo(() => events.filter((e) => isHeartbeat(e) && e.ok), [events]);
  const socket = useMemo(() => events.filter((e) => !isHeartbeat(e) && e.ok && hasMeasuredLatency(e)), [events]);
  const httpStats = useMemo(() => latencyStats(beats), [beats]);
  const wsStats = useMemo(() => latencyStats(socket), [socket]);
  const threshold = slowThreshold(httpStats);
  const slowCount = threshold === null ? 0 : beats.filter((e) => e.latencyMs > threshold).length;

  if (rows.length === 0) return <Empty title="No latency samples yet">Each heartbeat adds one round-trip measurement.</Empty>;

  return (
    <div className="@container min-h-0 flex-1 space-y-5 p-3 xl:overflow-y-auto">
      <section className="space-y-2">
        <SectionTitle aside={threshold !== null ? `${slowCount} of ${httpStats.count} slower than ${formatMs(threshold)}, twice the median` : "Slow requests are flagged after 5 samples"}>
          Heartbeat round trip (HTTP)
        </SectionTitle>
        <StatRow stats={httpStats} />
        <TrendChart rows={rows} stats={httpStats} onSelect={onSelect} />
        {beats.length > 0 && (
          <>
            <SectionTitle>Slowest heartbeats</SectionTitle>
            <Slowest events={beats} threshold={threshold} onSelect={onSelect} />
          </>
        )}
      </section>

      <section className="space-y-2">
        <SectionTitle>WebSocket handling time</SectionTitle>
        <p className="max-w-prose text-xs text-muted">
          Time this browser spent between receiving a message and sending the acknowledgement. It does not include network travel, so do not compare it with the round trip above.
        </p>
        {socket.length === 0 ? (
          <p className="border-y border-line py-3 text-xs text-muted">No door commands received yet.</p>
        ) : (
          <>
            <StatRow stats={wsStats} />
            <SectionTitle>Slowest messages</SectionTitle>
            <Slowest events={socket} threshold={slowThreshold(wsStats)} onSelect={onSelect} />
          </>
        )}
      </section>
    </div>
  );
}

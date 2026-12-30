"use client";

import { Fragment, useMemo } from "react";
import { cn } from "@/lib/utils";
import { describe, formatClock, formatDuration, formatInterval, formatMs, heartbeatRows, startedAt, type TelemetryEvent } from "@/lib/telemetry";
import { Empty, ResultTag, SectionTitle, Stat, useNow } from "./ui";

const COLUMNS = "@lg:grid-cols-[6.5rem_5.5rem_5rem_minmax(0,1fr)_4rem]";

export default function HeartbeatsTab({
  events, isOn, heartbeatMs, nextDue, timerBase, hbCount, onSelect,
}: {
  events: TelemetryEvent[];
  isOn: boolean;
  heartbeatMs: number;
  nextDue: number | null;
  timerBase: number;
  hbCount: number;
  onSelect: (uid: number) => void;
}) {
  const now = useNow(heartbeatMs < 2000 ? 250 : 500);
  const rows = useMemo(() => heartbeatRows(events), [events]);

  const failed = rows.filter((r) => !r.event.ok).length;
  const missed = rows.reduce((sum, r) => sum + r.missedBefore, 0);
  const streakEnd = rows.findIndex((r) => !r.event.ok);
  const streak = streakEnd === -1 ? rows.length : streakEnd;
  const last = rows[0]?.event;

  const remaining = nextDue === null ? 0 : nextDue - now;
  const overdue = isOn && nextDue !== null && remaining < -1000;
  const lastStart = last ? Math.max(startedAt(last), timerBase) : timerBase;
  const progress = nextDue === null ? 0 : Math.min(1, Math.max(0, (now - lastStart) / Math.max(1, nextDue - lastStart)));

  return (
    <div className="@container flex min-h-0 flex-1 flex-col xl:overflow-y-auto">
      <section className="border-b border-line p-3" aria-label="Heartbeat schedule">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className={cn("text-[13px] font-medium", overdue && "text-warn")}>
            {!isOn ? "Terminal is off, no heartbeats are being sent"
              : nextDue === null ? "Sending the first heartbeat"
              : overdue ? `No response, due ${formatDuration(-remaining)} ago`
              : <>Next heartbeat in <span className="num">{formatDuration(remaining)}</span></>}
          </p>
          <p className="num text-xs text-muted">every {formatInterval(heartbeatMs)}</p>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised">
          <div className={cn("h-full rounded-full", overdue ? "bg-warn" : "bg-data")} style={{ width: `${isOn ? progress * 100 : 0}%` }} />
        </div>
      </section>

      <dl className="grid grid-cols-3 border-b border-line @lg:grid-cols-5 @lg:divide-x @lg:divide-line">
        <Stat label="Succeeded" value={hbCount} note="since power on" />
        <Stat label="Failed" value={failed} note="in history" tone={failed ? "fail" : undefined} />
        <Stat label="Missed" value={missed} note="in history" tone={missed ? "warn" : undefined} />
        <Stat label="Success streak" value={streak} />
        <Stat label="Last sent" value={last ? `${formatDuration(now - startedAt(last))} ago` : "–"} />
      </dl>

      {rows.length === 0 ? (
        <Empty title="No heartbeats yet">{isOn ? "The first one is on its way." : "Turn the terminal on to start the heartbeat."}</Empty>
      ) : (
        <section>
          <div className="px-3 pt-1"><SectionTitle aside="Select a heartbeat to see its payloads">History</SectionTitle></div>
          <div aria-hidden className={cn("hidden gap-x-3 border-b border-line px-3 py-1 text-[11px] text-muted @lg:grid", COLUMNS)}>
            <span>Sent at</span><span className="text-right">Since previous</span><span className="text-right">Round trip</span><span>Doors</span><span className="text-right">Result</span>
          </div>
          <ul>
            {rows.map(({ event: e, gapMs, missedBefore }) => {
              return (
                <Fragment key={e.uid}>
                  <li>
                    <button type="button" onClick={() => onSelect(e.uid)} className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 border-b border-line px-3 py-2 text-left text-xs hover:bg-raised/60 @lg:py-1 pointer-coarse:py-3", COLUMNS, !e.ok && "bg-fail/5")}>
                      <span className="num">{formatClock(startedAt(e))}</span>
                      <span className="num text-right text-muted @max-lg:hidden">{gapMs === null ? "first" : formatDuration(gapMs)}</span>
                      <span className="num text-right">{formatMs(e.latencyMs)}</span>
                      <span className={cn("truncate @max-lg:order-last @max-lg:col-span-3", e.ok ? "text-muted" : "text-fail")}>{describe(e)}</span>
                      <span className="text-right"><ResultTag ok={e.ok} /></span>
                    </button>
                  </li>
                  {missedBefore > 0 && (
                    <li className="border-b border-line bg-warn/10 px-3 py-1 text-xs text-warn">
                      {missedBefore} missed, nothing was sent for {formatDuration(gapMs ?? 0)}. Browsers slow timers in background tabs.
                    </li>
                  )}
                </Fragment>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

"use client";

import { memo, useMemo, useState } from "react";
import { Pause, Play, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  HISTORY_LIMIT, KIND_LABEL, describe, formatBytes, formatClock, formatMs, hasMeasuredLatency, isHeartbeat, kindOf, latencyStats, slowThreshold,
  type EventKind, type TelemetryEvent,
} from "@/lib/telemetry";
import EventDetail from "./EventDetail";
import { Button, Empty, ResultTag, Segmented, SourceTag } from "./ui";

type SourceFilter = "all" | "http" | "ws";

const COLUMNS = "@xl:grid-cols-[6.5rem_2.75rem_minmax(0,1fr)_4.5rem_4rem] @2xl:grid-cols-[6.5rem_2.75rem_minmax(0,1fr)_8rem_4.5rem_4rem]";

const Row = memo(function Row({ event: e, selected, slow, onSelect }: { event: TelemetryEvent; selected: boolean; slow: boolean; onSelect: (uid: number) => void }) {
  return (
    <li>
      <button
        type="button"
        data-uid={e.uid}
        aria-pressed={selected}
        onClick={() => onSelect(e.uid)}
        className={cn(
          "grid w-full grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-line px-3 py-2 text-left text-xs @xl:py-1 pointer-coarse:py-3",
          COLUMNS,
          selected ? "bg-raised" : "hover:bg-raised/60",
          !e.ok && !selected && "bg-fail/5"
        )}
      >
        <span className="num text-muted @max-xl:order-4 @max-xl:col-start-2">{formatClock(e.t)}</span>
        <span className="@max-xl:order-1"><SourceTag source={e.source} /></span>
        <span className="min-w-0 truncate @max-xl:order-2">
          <span className="font-medium">{KIND_LABEL[kindOf(e)]}</span>{" "}
          <span className={e.ok ? "text-muted" : "text-fail"}>{describe(e)}</span>
        </span>
        <span className="num text-right text-muted @max-2xl:hidden">{formatBytes(e.sentBytes)} / {formatBytes(e.receivedBytes)}</span>
        <span className={cn("num text-right @max-xl:order-5", slow ? "font-medium text-warn" : "text-fg")} title={slow ? "Slower than twice the median" : undefined}>
          {hasMeasuredLatency(e) ? formatMs(e.latencyMs) : "–"}
        </span>
        <span className="text-right @max-xl:order-3"><ResultTag ok={e.ok} /></span>
      </button>
    </li>
  );
});

export default function TrafficTab({
  events, isOn, selectedUid, onSelect, query, onQuery, onOpenSqlite,
}: {
  events: TelemetryEvent[];
  isOn: boolean;
  selectedUid: number | null;
  onSelect: (uid: number | null) => void;
  query: string;
  onQuery: (q: string) => void;
  onOpenSqlite: () => void;
}) {
  const [source, setSource] = useState<SourceFilter>("all");
  const [kind, setKind] = useState<EventKind | "any">("any");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [showPayloads, setShowPayloads] = useState(true);
  /** Newest event at the moment of pausing; later ones are held back, not lost. */
  const [pausedAt, setPausedAt] = useState<number | null>(null);

  const thresholds = useMemo(() => ({
    http: slowThreshold(latencyStats(events.filter(isHeartbeat))),
    ws: slowThreshold(latencyStats(events.filter((e) => !isHeartbeat(e)))),
  }), [events]);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => events.filter((e) => {
    if (pausedAt !== null && e.uid > pausedAt) return false;
    if (source === "http" && !isHeartbeat(e)) return false;
    if (source === "ws" && isHeartbeat(e)) return false;
    if (kind !== "any" && kindOf(e) !== kind) return false;
    if (errorsOnly && e.ok) return false;
    if (!q) return true;
    return `${KIND_LABEL[kindOf(e)]} ${describe(e)} ${JSON.stringify(e.rawRequest ?? "")} ${JSON.stringify(e.rawResponse ?? "")}`.toLowerCase().includes(q);
  }), [events, source, kind, errorsOnly, q, pausedAt]);

  const held = pausedAt === null ? 0 : events.filter((e) => e.uid > pausedAt).length;
  const failures = events.filter((e) => !e.ok).length;
  const selected = showPayloads && selectedUid !== null ? events.find((e) => e.uid === selectedUid) ?? null : null;
  const filtered = source !== "all" || kind !== "any" || errorsOnly || q !== "";

  const step = (direction: 1 | -1) => {
    const at = visible.findIndex((e) => e.uid === selectedUid);
    const next = visible[at === -1 ? 0 : at + direction];
    if (!next) return;
    onSelect(next.uid);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-uid="${next.uid}"]`)?.scrollIntoView({ block: "nearest" }));
  };

  // Below 1280px the detail replaces the list, so coming back returns to the row that was open.
  const close = () => {
    const uid = selectedUid;
    onSelect(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-uid="${uid}"]`)?.scrollIntoView({ block: "nearest" }));
  };

  const clearFilters = () => { setSource("all"); setKind("any"); setErrorsOnly(false); onQuery(""); };

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className={cn("flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2", selected && "max-xl:hidden")}>
        <label className="ctl flex min-w-24 flex-1 max-sm:basis-full items-center gap-2 rounded border border-line-strong bg-ground px-2 focus-within:border-ws">
          <Search className="size-3.5 shrink-0 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Filter"
            aria-label="Filter events by locker, ID or payload text"
            className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-muted max-lg:text-base"
          />
        </label>
        <Segmented label="Source" value={source} onChange={setSource} options={[{ id: "all", label: "All" }, { id: "http", label: "HTTP" }, { id: "ws", label: "WS" }]} />
        <select
          aria-label="Event type"
          value={kind}
          onChange={(e) => setKind(e.target.value as EventKind | "any")}
          className="ctl w-28 rounded border border-line-strong bg-panel px-1.5 text-xs"
        >
          <option value="any">Any type</option>
          {(Object.keys(KIND_LABEL) as EventKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <Button aria-pressed={errorsOnly} onClick={() => setErrorsOnly(!errorsOnly)} className={cn(errorsOnly && "border-fail bg-fail/10 text-fail")}>
          Failed <span className="num">{failures}</span>
        </Button>
        <Button
          aria-pressed={showPayloads}
          onClick={() => setShowPayloads(!showPayloads)}
          title="Show the payload panel when an event is selected"
          className={cn(showPayloads ? "bg-raised" : "text-muted")}
        >
          Payloads {showPayloads ? "on" : "off"}
        </Button>
        <Button onClick={() => setPausedAt(pausedAt === null ? events[0]?.uid ?? 0 : null)} title="Hold the list still. The terminal keeps running.">
          {pausedAt === null ? <><Pause className="size-3.5" /> Pause</> : <><Play className="size-3.5" /> Resume{held > 0 && <span className="num">+{held}</span>}</>}
        </Button>
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col", selected && "max-xl:hidden")}>
        <div aria-hidden className={cn("hidden shrink-0 gap-x-3 border-b border-line bg-panel px-3 py-1 text-[11px] text-muted @xl:grid", COLUMNS)}>
          <span>Finished at</span><span>Source</span><span>Event</span><span className="text-right @max-2xl:hidden">Sent / received</span><span className="text-right">Latency</span><span className="text-right">Result</span>
        </div>
        <ul
          aria-label="Events, newest first"
          className="min-h-0 flex-1 xl:overflow-y-auto"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            step(e.key === "ArrowDown" ? 1 : -1);
          }}
        >
          {visible.map((e) => {
            const limit = isHeartbeat(e) ? thresholds.http : thresholds.ws;
            return (
              <Row key={e.uid} event={e} selected={e.uid === selectedUid} onSelect={onSelect}
                slow={e.ok && hasMeasuredLatency(e) && limit !== null && e.latencyMs > limit} />
            );
          })}
        </ul>
        {visible.length === 0 && (
          <div className="xl:absolute xl:mt-7">
            {events.length === 0 ? (
              <Empty title="No events yet">{isOn ? "The first heartbeat appears here as soon as it returns." : "Turn the terminal on to connect it and start recording."}</Empty>
            ) : (
              <Empty title="No events match">
                <p className="mb-2">{events.length} {events.length === 1 ? "event is" : "events are"} hidden by the filters.</p>
                {filtered && <Button onClick={clearFilters}>Clear filters</Button>}
              </Empty>
            )}
          </div>
        )}
        <p className="num shrink-0 border-t border-line px-3 py-1 text-[11px] text-muted">
          {visible.length} of {events.length} events{events.length >= HISTORY_LIMIT && `, oldest dropped after ${HISTORY_LIMIT}`}
        </p>
      </div>

      {selected && (
        <div className="flex min-h-0 flex-col border-t-2 border-line-strong xl:h-[58%] xl:shrink-0">
          <EventDetail key={selected.uid} event={selected} onClose={close} onStep={step} onOpenSqlite={onOpenSqlite} />
        </div>
      )}
    </div>
  );
}

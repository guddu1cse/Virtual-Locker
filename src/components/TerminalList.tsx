"use client";

import { memo, useState } from "react";
import { CardSim, Network, Search, Wifi } from "lucide-react";
import type { HardcodedTerminal } from "@/data/terminals";
import { cn } from "@/lib/utils";
import { HEALTH_LABEL, formatMs, type TerminalSummary } from "@/lib/telemetry";
import { Button, Empty, HealthMark, PowerSwitch } from "./ui";

type Filter = "all" | "on" | "problems" | "open";

export const OFF_SUMMARY: TerminalSummary = { health: "off", openCount: 0, lastLatencyMs: null, recent: [] };
const LINK_ICON = { LAN: Network, WIFI: Wifi, SIM: CardSim } as const;

/** Last 20 heartbeats, scaled to this terminal's own slowest. */
function MiniHistory({ recent }: { recent: TerminalSummary["recent"] }) {
  const max = Math.max(1, ...recent.map((r) => r.ms));
  return (
    <svg width="78" height="14" aria-hidden className="shrink-0">
      {recent.map((r, i) => {
        const h = Math.max(2, (r.ms / max) * 14);
        return <rect key={r.uid} x={78 - (i + 1) * 4 + 1} y={14 - h} width="3" height={h} className={r.ok ? "fill-data" : "fill-fail"} />;
      })}
    </svg>
  );
}

const Row = memo(function Row({ terminal, summary, isOn, selected, onSelect, onToggle }: {
  terminal: HardcodedTerminal; summary: TerminalSummary; isOn: boolean; selected: boolean; onSelect: (id: string) => void; onToggle: (id: string) => void;
}) {
  const Link = LINK_ICON[terminal.activeConnection as keyof typeof LINK_ICON];
  const trouble = summary.health === "failing" || summary.health === "degraded";
  return (
    <li className={cn("flex items-center border-b border-line pr-1", selected ? "bg-raised" : "hover:bg-raised/50")}>
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(terminal.id)}
        className={cn("min-w-0 flex-1 border-l-2 py-2 pl-2.5 text-left", selected ? "border-fg" : "border-transparent")}
      >
        <span className="flex items-center gap-2">
          <HealthMark health={summary.health} />
          <span className={cn("num truncate text-[13px] font-medium", !isOn && "text-muted")}>{terminal.terminalCode}</span>
          {Link && <Link aria-label={terminal.activeConnection} className="size-3 shrink-0 text-faint" />}
          {summary.openCount > 0 && <span className="num ml-auto shrink-0 text-[11px] font-medium text-door">{summary.openCount} open</span>}
        </span>
        {isOn ? (
          <span className="mt-1 flex items-center gap-2 pl-5">
            <MiniHistory recent={summary.recent} />
            <span className={cn("num truncate text-[11px]", summary.health === "failing" ? "text-fail" : summary.health === "degraded" ? "text-warn" : "text-muted")}>
              {trouble ? HEALTH_LABEL[summary.health] : formatMs(summary.lastLatencyMs)}
            </span>
          </span>
        ) : (
          <span className="block pl-5 text-[11px] text-muted">Off, {terminal.lockers.filter((l) => !l.isScreen).length} lockers</span>
        )}
      </button>
      <PowerSwitch on={isOn} label={`${isOn ? "Turn off" : "Turn on"} ${terminal.terminalCode}`} onToggle={() => onToggle(terminal.id)} />
    </li>
  );
});

export default function TerminalList({
  terminals, summaries, power, selectedId, onSelect, onToggle,
}: {
  terminals: HardcodedTerminal[];
  summaries: Record<string, TerminalSummary>;
  power: Record<string, boolean>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const of = (id: string) => summaries[id] ?? OFF_SUMMARY;
  const tests: Record<Filter, (t: HardcodedTerminal) => boolean> = {
    all: () => true,
    on: (t) => !!power[t.id],
    problems: (t) => ["failing", "degraded"].includes(of(t.id).health),
    open: (t) => of(t.id).openCount > 0,
  };
  const labels: Record<Filter, string> = { all: "All", on: "On", problems: "Failing", open: "Open" };
  const q = query.trim().toLowerCase();
  const visible = terminals.filter((t) => tests[filter](t) && (!q || `${t.terminalCode} ${t.id} ${t.locPin}`.toLowerCase().includes(q)));

  return (
    <nav aria-label="Terminals" className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-2 border-b border-line p-2">
        <label className="ctl flex items-center gap-2 rounded border border-line-strong bg-ground px-2 focus-within:border-ws">
          <Search className="size-3.5 shrink-0 text-muted" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find by code, ID or PIN" aria-label="Find a terminal" className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-muted max-lg:text-base" />
        </label>
        <div role="group" aria-label="Filter terminals" className="grid grid-cols-4 gap-1">
          {(Object.keys(labels) as Filter[]).map((f) => {
            const n = terminals.filter(tests[f]).length;
            const alert = f === "problems" && n > 0 ? "text-fail" : f === "open" && n > 0 ? "text-door" : "";
            return (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={cn("ctl flex items-center justify-center gap-1 rounded border text-[11px]", filter === f ? "border-line-strong bg-raised text-fg" : "border-transparent text-muted hover:text-fg")}>
                {labels[f]} <span className={cn("num font-medium", alert)}>{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {visible.map((t) => (
          <Row key={t.id} terminal={t} summary={of(t.id)} isOn={!!power[t.id]} selected={t.id === selectedId} onSelect={onSelect} onToggle={onToggle} />
        ))}
        {visible.length === 0 && (
          <li><Empty title={terminals.length ? "No terminals match" : "No terminals in the database"}>
            {terminals.length > 0 && <Button onClick={() => { setQuery(""); setFilter("all"); }}>Clear filters</Button>}
          </Empty></li>
        )}
      </ul>
    </nav>
  );
}

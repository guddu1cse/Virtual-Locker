"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CardSim, Network, Power, Wifi } from "lucide-react";
import type { HardcodedTerminal } from "@/data/terminals";
import { cn } from "@/lib/utils";
import {
  formatDuration, formatInterval, formatMs, heartbeatRows, isHeartbeat, latencyStats, startedAt,
  type Health, type TerminalSummary,
} from "@/lib/telemetry";
import HeartbeatsTab from "./HeartbeatsTab";
import LatencyTab from "./LatencyTab";
import LockerMap from "./LockerMap";
import SignalTrace from "./SignalTrace";
import SqliteTab from "./SqliteTab";
import TrafficTab from "./TrafficTab";
import WebSocketTab, { SOCKET_LABEL, socketTone, type SocketState } from "./WebSocketTab";
import { Button, CopyButton, Empty, Segmented, Stat, useMediaQuery, useNow } from "./ui";
import { useTerminalSession, type TerminalSession } from "./useTerminalSession";

export type TabId = "lockers" | "traffic" | "latency" | "heartbeats" | "websocket" | "sqlite";

interface Props {
  terminal: HardcodedTerminal;
  isOn: boolean;
  onToggle: (id: string) => void;
  heartbeatMs: number;
  selected: boolean;
  tab: TabId | null;
  onTab: (tab: TabId) => void;
  onSummary: (id: string, summary: TerminalSummary) => void;
}

/**
 * One terminal. Always mounted so its service keeps running in the background;
 * only the selected one draws a workspace.
 */
export default memo(function TerminalCard({ terminal, isOn, onToggle, heartbeatMs, selected, tab, onTab, onSummary }: Props) {
  const s = useTerminalSession(terminal, isOn, heartbeatMs);

  const beats = useMemo(() => s.events.filter(isHeartbeat), [s.events]);
  const current = s.session ? beats.filter((e) => e.session === s.session!.id) : [];
  const lastBeat = current[0];

  const health: Health = !isOn ? "off" : !lastBeat ? "starting" : !s.connected ? "failing" : !s.wsConnected ? "degraded" : "ok";
  const openCount = s.openLockers.length;

  const summary = useMemo<TerminalSummary>(() => ({
    health,
    openCount,
    lastLatencyMs: beats[0]?.latencyMs ?? null,
    recent: beats.slice(0, 19).map((e) => ({ uid: e.uid, ms: Math.max(0, e.latencyMs), ok: e.ok })),
  }), [health, openCount, beats]);

  useEffect(() => { onSummary(terminal.id, summary); }, [onSummary, terminal.id, summary]);

  // The timer restarts on power-on and on interval changes, so the later of the two counts.
  const lastStart = lastBeat ? startedAt(lastBeat) : null;
  const nextDue = !isOn || lastStart === null ? null : Math.max(lastStart, s.timerBase) + heartbeatMs;

  if (!selected) return null;
  return <Workspace terminal={terminal} isOn={isOn} onToggle={onToggle} heartbeatMs={heartbeatMs} s={s} tab={tab} onTab={onTab} nextDue={nextDue} />;
});

function Vitals({ s, isOn, heartbeatMs, nextDue, socket }: { s: TerminalSession; isOn: boolean; heartbeatMs: number; nextDue: number | null; socket: SocketState }) {
  const now = useNow(heartbeatMs < 2000 ? 500 : 1000);
  const rows = useMemo(() => heartbeatRows(s.events), [s.events]);
  const stats = useMemo(() => latencyStats(s.events.filter(isHeartbeat)), [s.events]);
  const last = rows[0]?.event;
  const failed = rows.filter((r) => !r.event.ok).length;
  const missed = rows.reduce((n, r) => n + r.missedBefore, 0);
  const overdue = nextDue !== null && now > nextDue + 1000;
  const open = s.openLockers.length;

  return (
    <dl className="grid grid-cols-3 border-b border-line bg-panel sm:grid-cols-5 sm:divide-x sm:divide-line [&_dd+dd]:max-sm:hidden">
      <Stat label="WebSocket" value={SOCKET_LABEL[socket]} tone={socketTone(socket)} note={s.links[0] ? `for ${formatDuration(now - s.links[0].t)}` : isOn ? "waiting for handshake" : "not connected"} />
      <Stat
        label="Last heartbeat"
        value={last ? `${formatDuration(now - startedAt(last))} ago` : "None yet"}
        tone={last && !last.ok && isOn ? "fail" : overdue ? "warn" : undefined}
        note={!isOn ? "stopped" : nextDue === null ? "sending" : overdue ? "overdue" : `next in ${formatDuration(nextDue - now)}`}
      />
      <Stat label="Round trip" value={formatMs(stats.last)} note={stats.count ? `p50 ${formatMs(stats.p50)}, p95 ${formatMs(stats.p95)}` : "no samples"} />
      <Stat label="Failed / missed" value={<><span className={cn(failed > 0 && "text-fail")}>{failed}</span> / <span className={cn(missed > 0 && "text-warn")}>{missed}</span></>} note={`of ${rows.length} heartbeats, every ${formatInterval(heartbeatMs)}`} />
      <Stat label="Doors open" value={open} tone={open ? "door" : undefined} note={`${s.realLockers.length - open} closed`} />
    </dl>
  );
}

function Workspace({ terminal, isOn, onToggle, heartbeatMs, s, tab, onTab, nextDue }: {
  terminal: HardcodedTerminal; isOn: boolean; onToggle: (id: string) => void; heartbeatMs: number;
  s: TerminalSession; tab: TabId | null; onTab: (tab: TabId) => void; nextDue: number | null;
}) {
  const wide = useMediaQuery("(min-width: 1280px)");
  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [query, setQuery] = useState("");

  // On wide screens the locker map has its own column, so it is not a tab there.
  const active: TabId = tab === null ? (wide ? "traffic" : "lockers") : wide && tab === "lockers" ? "traffic" : tab;

  const everConnected = s.session !== null && s.links.some((l) => l.session === s.session!.id);
  const socket: SocketState = !isOn ? "off" : s.wsConnected ? "connected" : everConnected ? "disconnected" : "connecting";

  // On small screens the page scrolls as one, so bring the tab content up when it changes.
  const tabsTop = useRef<HTMLDivElement>(null);
  const reveal = () => { if (!wide) requestAnimationFrame(() => tabsTop.current?.scrollIntoView({ block: "start" })); };
  const go = (id: TabId) => { onTab(id); reveal(); };
  const selectEvent = (uid: number | null) => { setSelectedUid(uid); if (uid !== null) reveal(); };
  const openEvent = (uid: number) => { setSelectedUid(uid); go("traffic"); };
  const showTraffic = (name: string) => { setQuery(name); setSelectedUid(null); go("traffic"); };
  const failures = s.events.filter((e) => !e.ok).length;

  const map = (
    <LockerMap lockers={s.lockers} openLockers={s.openLockers} isOn={isOn} onClose={s.closeDoor} onCloseAll={s.closeAll} onShowTraffic={showTraffic} />
  );

  const tabs: { id: TabId; label: string; count?: number; tone?: string }[] = [
    ...(wide ? [] : [{ id: "lockers" as const, label: "Lockers", count: s.openLockers.length || undefined, tone: "text-door" }]),
    { id: "traffic", label: "Traffic", count: failures || undefined, tone: "text-fail" },
    { id: "latency", label: "Latency" },
    { id: "heartbeats", label: "Heartbeats" },
    { id: "websocket", label: "WebSocket" },
    { id: "sqlite", label: "SQLite" },
  ];

  return (
    <div className="flex flex-col xl:h-full xl:min-h-0">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:gap-x-2 border-b border-line bg-panel px-3 py-2">
        <h2 className="num text-base font-semibold max-lg:sr-only">{terminal.terminalCode}</h2>
        <Button tone={isOn ? "default" : "primary"} onClick={() => onToggle(terminal.id)} className="ml-auto max-lg:order-1 lg:order-last">
          <Power className="size-3.5" /> {isOn ? "Turn off" : "Turn on"}
        </Button>
        <div aria-hidden className="order-1 basis-full lg:hidden" />
        <div className="flex items-center gap-1 text-xs">
          <span className="text-muted">PIN</span>
          <span className="num font-medium">{terminal.locPin}</span>
          <CopyButton text={() => terminal.locPin} label="Copy PIN" />
        </div>
        <div className="flex min-w-0 items-center gap-1 text-xs">
          <span className="text-muted">ID</span>
          <span className="num truncate" title={terminal.id}>{terminal.id.length > 14 ? `${terminal.id.slice(0, 8)}…${terminal.id.slice(-4)}` : terminal.id}</span>
          <CopyButton text={() => terminal.id} label="Copy terminal ID" />
        </div>
        <div className="flex items-center gap-2 text-xs max-lg:order-1" title="Changes this screen only. It is not sent to the server.">
          <span className="text-muted">Link type <span className="max-xl:hidden">(local)</span></span>
          <Segmented
            label="Link type, local to this screen"
            value={s.activeConnection}
            onChange={s.setActiveConnection}
            options={[
              { id: "LAN", label: <><Network className="size-3.5" /> LAN</> },
              { id: "WIFI", label: <><Wifi className="size-3.5" /> WIFI</> },
              { id: "SIM", label: <><CardSim className="size-3.5" /> SIM</> },
            ]}
          />
        </div>
      </header>

      {!isOn && s.events.length === 0 ? (
        <Empty title={`${terminal.terminalCode} is off`}>
          <p className="mb-3">Turn it on to open its WebSocket, start sending heartbeats and see its {s.realLockers.length} lockers.</p>
          <Button tone="primary" onClick={() => onToggle(terminal.id)}><Power className="size-3.5" /> Turn on {terminal.terminalCode}</Button>
        </Empty>
      ) : (
        <>
          <Vitals s={s} isOn={isOn} heartbeatMs={heartbeatMs} nextDue={nextDue} socket={socket} />
          <SignalTrace events={s.events} links={s.links} isOn={isOn} heartbeatMs={heartbeatMs} nextDue={nextDue} selectedUid={active === "traffic" ? selectedUid : null} onSelect={openEvent} />

          <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
            {wide && <div className="flex w-[min(38%,460px)] shrink-0 flex-col border-r border-line">{map}</div>}

            <div className="relative flex min-w-0 flex-1 flex-col xl:min-h-0">
              <div ref={tabsTop} />
              <div role="tablist" aria-label="Inspect" className="flex h-10 shrink-0 overflow-x-auto border-b border-line bg-panel max-xl:sticky max-xl:top-0 max-xl:z-20">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`tab-${t.id}`}
                    aria-selected={active === t.id}
                    aria-controls="tab-panel"
                    onClick={() => go(t.id)}
                    className={cn("flex shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs -outline-offset-2", active === t.id ? "border-fg font-medium text-fg" : "border-transparent text-muted hover:text-fg")}
                  >
                    {t.label}
                    {t.count !== undefined && <span className={cn("num text-[11px] font-medium", t.tone)}>{t.count}</span>}
                  </button>
                ))}
              </div>

              <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${active}`} className="flex min-h-0 flex-1 flex-col">
                {active === "lockers" && map}
                {active === "traffic" && (
                  <TrafficTab events={s.events} isOn={isOn} selectedUid={selectedUid} onSelect={selectEvent} query={query} onQuery={setQuery} onOpenSqlite={() => go("sqlite")} />
                )}
                {active === "latency" && <LatencyTab events={s.events} onSelect={openEvent} />}
                {active === "heartbeats" && (
                  <HeartbeatsTab events={s.events} isOn={isOn} heartbeatMs={heartbeatMs} nextDue={nextDue} timerBase={s.timerBase} hbCount={s.hbCount} onSelect={openEvent} />
                )}
                {active === "websocket" && <WebSocketTab events={s.events} links={s.links} state={socket} onSelect={openEvent} />}
                {active === "sqlite" && <SqliteTab records={s.sqliteEvents} ready={s.sqliteReady} onRefresh={s.refreshSqliteRecords} onClear={s.clearSqlite} />}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

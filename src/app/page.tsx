"use client";

import { useState, useEffect, useCallback } from "react";
import { List } from "lucide-react";
import { HardcodedTerminal } from "@/data/terminals";
import IntervalControl from "@/components/IntervalControl";
import TerminalCard, { type TabId } from "@/components/TerminalCard";
import TerminalList from "@/components/TerminalList";
import ThemeToggle from "@/components/ThemeToggle";
import { Button, Drawer } from "@/components/ui";
import type { TerminalSummary } from "@/lib/telemetry";
import { cn } from "@/lib/utils";

const POWER_KEY = "vt_power_states";
const FREQ_KEY = "vt_hb_freq";
const SELECTED_KEY = "vt_ui_selected";

function loadPower(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(POWER_KEY) || "{}"); } catch { return {}; }
}
function savePower(states: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(POWER_KEY, JSON.stringify(states));
}
function loadFreq(): number {
  if (typeof window === "undefined") return 30000;
  const v = parseInt(localStorage.getItem(FREQ_KEY) || "30000", 10);
  return isNaN(v) || v < 500 ? 30000 : v;
}
function saveFreq(ms: number) {
  if (typeof window === "undefined") return;
  localStorage.setItem(FREQ_KEY, String(ms));
}

export default function Home() {
  const [terminals, setTerminals] = useState<HardcodedTerminal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [power, setPower] = useState<Record<string, boolean>>({});
  const [freqMs, setFreqMs] = useState(30000);

  // View state only: which terminal and tab are showing, and what the list says about each.
  const [picked, setPicked] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, TerminalSummary>>({});

  const fetchTerminalStatus = useCallback(() => {
    fetch("/api/terminals")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: HardcodedTerminal[]) => {
        setTerminals(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to fetch terminal status:", err);
        setError(err.message);
        setLoading(false);
      });
  }, []);

  useEffect(() => { fetchTerminalStatus(); }, [fetchTerminalStatus]);
  useEffect(() => { setPower(loadPower()); setFreqMs(loadFreq()); }, []);

  const toggle = useCallback((id: string) => {
    setPower(prev => { 
      const next = { ...prev, [id]: !prev[id] }; 
      savePower(next); 
      return next; 
    });
  }, []);

  const allOn = useCallback(() => {
    const next: Record<string, boolean> = {};
    terminals.forEach(t => { next[t.id] = true; });
    savePower(next); setPower(next);
  }, [terminals]);

  const allOff = useCallback(() => { 
    savePower({}); 
    setPower({}); 
  }, []);

  const handleFreqChange = useCallback((val: string) => {
    const ms = parseInt(val, 10);
    if (!isNaN(ms) && ms >= 500 && ms <= 30000) {
      setFreqMs(ms); 
      saveFreq(ms);
    }
  }, []);

  const handleSummary = useCallback((id: string, summary: TerminalSummary) => {
    setSummaries(prev => ({ ...prev, [id]: summary }));
  }, []);

  const closeList = useCallback(() => setListOpen(false), []);

  const select = useCallback((id: string) => {
    setPicked(id);
    setListOpen(false);
    try { localStorage.setItem(SELECTED_KEY, id); } catch {}
  }, []);

  if (loading) {
    return (
      <div className="flex h-dvh flex-col" aria-busy="true">
        <div className="flex h-12 items-center border-b border-line bg-panel px-3 text-sm font-semibold">Virtual Terminal</div>
        <p className="p-4 text-muted" role="status">Loading terminals…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-dvh flex-col">
        <div className="flex h-12 items-center border-b border-line bg-panel px-3 text-sm font-semibold">Virtual Terminal</div>
        <div role="alert" className="max-w-prose space-y-3 p-4">
          <h1 className="text-base font-semibold">Could not load the terminals</h1>
          <p className="num rounded border border-fail/50 bg-fail/10 px-3 py-2 text-xs break-all text-fail">GET /api/terminals: {error}</p>
          <p className="text-muted">The list comes from the database. Check that it is reachable and that the DB settings in your environment file are correct, then reload.</p>
          <Button tone="primary" onClick={() => window.location.reload()}>Reload page</Button>
        </div>
      </div>
    );
  }

  const onCount = terminals.filter(t => power[t.id]).length;
  const failing = terminals.filter(t => summaries[t.id]?.health === "failing").length;
  const doorsOpen = terminals.reduce((n, t) => n + (power[t.id] ? summaries[t.id]?.openCount ?? 0 : 0), 0);

  // Until something is picked, show the last one viewed, then the first that is on, then the first.
  const remembered = picked ?? localStorage.getItem(SELECTED_KEY);
  const selected = terminals.find(t => t.id === remembered) ?? terminals.find(t => power[t.id]) ?? terminals[0];

  const fleetControls = (
    <>
      <IntervalControl valueMs={freqMs} onChange={handleFreqChange} />
      <div className="flex gap-2">
        <Button className="max-lg:flex-1" onClick={allOn} disabled={onCount === terminals.length}>Turn all on</Button>
        <Button className="max-lg:flex-1" onClick={allOff} disabled={onCount === 0}>Turn all off</Button>
      </div>
    </>
  );

  const list = (
    <TerminalList terminals={terminals} summaries={summaries} power={power} selectedId={selected?.id ?? null} onSelect={select} onToggle={toggle} />
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
        <Button className="lg:hidden" aria-haspopup="dialog" aria-label={`Choose terminal, showing ${selected?.terminalCode ?? "none"}`} onClick={() => setListOpen(true)}>
          <List className="size-4" /> <span className="num">{selected?.terminalCode ?? "Terminals"}</span>
        </Button>
        <h1 className="text-sm font-semibold whitespace-nowrap max-lg:hidden">Virtual Terminal</h1>
        <p className="flex min-w-0 gap-x-4 truncate text-xs text-muted tabular-nums">
          <span><span className="text-fg">{onCount}</span> of {terminals.length} on</span>
          <span className={cn("max-sm:hidden", failing > 0 && "font-medium text-fail")}>{failing} failing</span>
          <span className={cn("max-[420px]:hidden", doorsOpen > 0 && "font-medium text-door")}>{doorsOpen} {doorsOpen === 1 ? "door" : "doors"} open</span>
        </p>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center gap-2 max-lg:hidden">{fleetControls}</div>
          <ThemeToggle />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-panel max-lg:hidden">{list}</aside>

        {listOpen && (
          <Drawer title="Terminals" onClose={closeList}>
            <div className="shrink-0 space-y-2 border-b border-line p-2">{fleetControls}</div>
            {list}
          </Drawer>
        )}

        <main className="min-w-0 flex-1 overflow-y-auto xl:overflow-hidden">
          {terminals.map(t => (
            <TerminalCard
              key={t.id}
              terminal={t}
              isOn={!!power[t.id]}
              onToggle={toggle}
              heartbeatMs={freqMs}
              selected={t.id === selected?.id}
              tab={tab}
              onTab={setTab}
              onSummary={handleSummary}
            />
          ))}
        </main>
      </div>
    </div>
  );
}

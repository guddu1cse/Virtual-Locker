"use client";

import { useState, useEffect, useCallback } from "react";
import { HardcodedTerminal } from "@/data/terminals";
import TerminalCard from "@/components/TerminalCard";
import { cn } from "@/lib/utils";

const POWER_KEY = "vt_power_states";
const FREQ_KEY = "vt_hb_freq";

function loadPower(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(POWER_KEY) || "{}"); } catch { return {}; }
}
function savePower(states: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(POWER_KEY, JSON.stringify(states));
}
function loadFreq(): number {
  if (typeof window === "undefined") return 2000;
  const v = parseInt(localStorage.getItem(FREQ_KEY) || "2000", 10);
  return isNaN(v) || v < 500 ? 2000 : v;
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
  const [freqMs, setFreqMs] = useState(2000);

  // Initial fetch and polling for status updates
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

  useEffect(() => {
    fetchTerminalStatus();
  }, [fetchTerminalStatus]);

  useEffect(() => { setPower(loadPower()); setFreqMs(loadFreq()); }, []);

  const toggle = useCallback((id: string) => {
    setPower(prev => { const next = { ...prev, [id]: !prev[id] }; savePower(next); return next; });
  }, []);

  const allOn = useCallback(() => {
    const next: Record<string, boolean> = {};
    terminals.forEach(t => { next[t.id] = true; });
    savePower(next); setPower(next);
  }, [terminals]);

  const allOff = useCallback(() => { savePower({}); setPower({}); }, []);

  const handleFreqChange = useCallback((val: string) => {
    const ms = parseInt(val, 10);
    if (!isNaN(ms) && ms >= 500 && ms <= 30000) {
      setFreqMs(ms); saveFreq(ms);
    }
  }, []);

  const onCount = terminals.filter(t => power[t.id]).length;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090909] text-[#EDEDED] flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border border-terminal-orange border-t-transparent animate-spin mx-auto" />
          <p className="text-[10px] uppercase font-bold tracking-[0.3em] text-terminal-orange/60">Initializing_Relay_Nodes...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#090909] text-[#EDEDED] flex items-center justify-center p-6">
        <div className="text-center space-y-6 max-w-md border border-red-900/50 bg-red-900/5 p-10">
          <div className="w-12 h-12 border border-red-600 flex items-center justify-center mx-auto">
            <span className="text-red-500 text-lg font-bold">!</span>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-red-500 uppercase tracking-widest">Uplink_Failure</p>
            <p className="text-[10px] text-[#616161] font-mono leading-relaxed uppercase">{error}</p>
          </div>
          <button 
            onClick={() => window.location.reload()} 
            className="px-8 py-3 text-[10px] font-bold bg-[#0D0D0D] border border-[#1A1A1A] hover:border-red-500/50 text-[#EDEDED] transition-all uppercase tracking-[0.2em]"
          >
            Retry_Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090909] text-[#EDEDED] font-mono selection:bg-terminal-orange/30 selection:text-white">
      <header className="border-b border-[#1A1A1A] bg-[#0D0D0D] sticky top-0 z-30">
        <div className="max-w-[1920px] mx-auto px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-6 min-w-0">
            <div className="w-12 h-12 bg-terminal-orange flex items-center justify-center text-xs font-black text-white flex-shrink-0 shadow-[0_0_20px_rgba(255,77,0,0.2)]">VT</div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg md:text-xl font-bold tracking-tighter text-[#EDEDED] flex items-wrap items-center gap-4 uppercase">
                <span className="truncate">Virtual_Terminal_Relay</span>
                <span className="px-3 py-1 bg-terminal-orange/5 text-terminal-orange text-[9px] font-bold uppercase tracking-[0.2em] border border-terminal-orange/30 whitespace-nowrap">Live_Uplink</span>
              </h1>
              <div className="text-[10px] text-[#616161] truncate flex items-center gap-4 mt-1.5 uppercase tracking-tight">
                <span className="flex items-center gap-2 font-bold text-[#EDEDED]">
                    <span className="w-1 h-1 bg-green-500 rounded-none"></span> 
                    Node_Registry: {onCount}/{terminals.length}_Active
                </span>
                <span className="text-[#1A1A1A]">|</span>
                <span className="font-bold">Freq: {freqMs}ms</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 flex-shrink-0 w-full md:w-auto">
            {/* Frequency input */}
            <div className="flex items-center gap-4 bg-[#090909] border border-[#1A1A1A] px-4 py-2 w-full sm:w-auto">
              <label className="text-[9px] font-bold text-[#616161] uppercase tracking-[0.2em] whitespace-nowrap">Pulse_Interval</label>
              <div className="flex items-center gap-2">
                <input
                    type="number"
                    min={500}
                    max={30000}
                    step={500}
                    value={freqMs}
                    onChange={e => handleFreqChange(e.target.value)}
                    className="w-20 bg-[#0D0D0D] text-terminal-orange text-xs font-bold text-center border border-[#1A1A1A] px-2 py-1 outline-none focus:border-terminal-orange/50 transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="text-[9px] text-[#616161] font-bold">MS</span>
              </div>
            </div>

            {/* All ON / OFF */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={allOn}
                disabled={onCount === terminals.length}
                className="flex-1 sm:flex-none px-6 py-3 text-[10px] font-bold uppercase tracking-[0.2em] transition-all bg-terminal-orange text-white hover:bg-terminal-orange/90 disabled:opacity-20 disabled:grayscale disabled:cursor-not-allowed"
              >
                Ignite_All_Nodes
              </button>
              <button
                onClick={allOff}
                disabled={onCount === 0}
                className="flex-1 sm:flex-none px-6 py-3 text-[10px] font-bold uppercase tracking-[0.2em] transition-all bg-[#0D0D0D] border border-[#1A1A1A] text-[#EDEDED] hover:border-red-500/50 hover:text-red-500 disabled:opacity-20 disabled:grayscale disabled:cursor-not-allowed"
              >
                Global_Shutdown
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-[1920px] mx-auto px-6 py-6 space-y-8 flex-1">
        {terminals.map(t => (
          <TerminalCard key={t.id} terminal={t} isOn={!!power[t.id]} onToggle={toggle} heartbeatMs={freqMs} />
        ))}
      </main>
    </div>
  );
}

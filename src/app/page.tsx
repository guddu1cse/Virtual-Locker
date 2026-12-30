"use client";

import { useState, useEffect, useCallback } from "react";
import { HardcodedTerminal } from "@/data/terminals";
import TerminalCard from "@/components/TerminalCard";
import { Settings, Zap, Power, Wifi, Shield, RefreshCw } from "lucide-react";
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

  const onCount = terminals.filter(t => power[t.id]).length;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#EDEDED] flex items-center justify-center font-sans">
        <div className="text-center space-y-6">
          <div className="relative w-16 h-16 mx-auto">
            <div className="absolute inset-0 border-2 border-terminal-orange/20 rounded-full" />
            <div className="absolute inset-0 border-2 border-terminal-orange border-t-transparent rounded-full animate-spin" />
          </div>
          <div className="space-y-1">
             <p className="text-[10px] uppercase font-black tracking-[0.4em] text-terminal-orange animate-pulse">Initializing_Relay</p>
             <p className="text-[9px] text-white/40 font-mono uppercase">Secure Uplink Pattern: Active</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#EDEDED] flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full glass p-8 md:p-12 text-center space-y-8 animate-entry">
          <div className="w-16 h-16 bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto rounded-full">
            <Shield className="h-8 w-8 text-red-500" />
          </div>
          <div className="space-y-3">
            <h2 className="text-xl font-bold text-white uppercase tracking-wider">Uplink Failure</h2>
            <p className="text-xs text-white/40 font-mono leading-relaxed uppercase">{error}</p>
          </div>
          <button 
            onClick={() => window.location.reload()} 
            className="w-full py-4 text-[10px] font-black bg-white text-black hover:bg-terminal-orange hover:text-white transition-all uppercase tracking-[0.2em] rounded-sm"
          >
            Reconnect System
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#EDEDED] font-sans selection:bg-terminal-orange/30 selection:text-white pb-20">
      {/* Premium Header */}
      <header className="sticky top-0 z-50 glass border-b border-white/5">
        <div className="max-w-[2000px] mx-auto px-4 md:px-8 py-4 flex flex-col lg:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-6 group">
            <div className="w-12 h-12 bg-terminal-orange flex items-center justify-center text-sm font-black text-white shadow-[0_0_30px_rgba(255,77,0,0.3)] transition-transform group-hover:scale-105">
              VT
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-xl font-black tracking-tight text-white uppercase">Relay_Node_Manager</h1>
                <div className="flex items-center gap-2 px-2 py-0.5 bg-terminal-orange/5 border border-terminal-orange/20 text-terminal-orange text-[9px] font-black uppercase tracking-widest">
                  <Wifi className="h-2.5 w-2.5" />
                  Hybrid_Engine
                </div>
              </div>
              <div className="flex items-center gap-4 mt-1 font-mono text-[9px] uppercase font-bold text-white/40">
                <span className="flex items-center gap-1.5 text-white/80">
                  <span className={cn("w-1.5 h-1.5 rounded-full", onCount > 0 ? "bg-green-500 animate-pulse" : "bg-white/20")} />
                  {onCount} / {terminals.length} Active Nodes
                </span>
                <span className="w-px h-2 bg-white/10" />
                <span className="text-cyan-400">WS Push: &lt;50ms</span>
                <span className="w-px h-2 bg-white/10" />
                <span>Heartbeat: {freqMs / 1000}s</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
            <div className="flex items-center gap-4 bg-white/5 border border-white/5 hover:border-white/10 transition-colors px-4 py-2.5 w-full sm:w-auto rounded-sm">
              <span className="text-[9px] font-black text-white/40 uppercase tracking-widest flex items-center gap-2">
                <RefreshCw className="h-3 w-3" /> Interval
              </span>
              <div className="flex items-center gap-2">
                <input
                    type="number"
                    min={500}
                    max={30000}
                    step={500}
                    value={freqMs}
                    onChange={e => handleFreqChange(e.target.value)}
                    className="w-16 bg-transparent text-terminal-orange text-xs font-black text-right outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="text-[9px] text-white/20 font-black">MS</span>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={allOn}
                disabled={onCount === terminals.length}
                className="flex-1 sm:flex-none px-8 py-3 text-[10px] font-black uppercase tracking-widest bg-terminal-orange text-white hover:brightness-110 active:scale-95 transition-all disabled:opacity-20 disabled:grayscale disabled:cursor-not-allowed shadow-[0_0_20px_rgba(255,77,0,0.1)]"
              >
                Ignite All
              </button>
              <button
                onClick={allOff}
                disabled={onCount === 0}
                className="flex-1 sm:flex-none px-8 py-3 text-[10px] font-black uppercase tracking-widest bg-white/5 border border-white/10 text-white/60 hover:text-red-500 hover:border-red-500/20 hover:bg-red-500/5 active:scale-95 transition-all disabled:opacity-20 disabled:grayscale disabled:cursor-not-allowed"
              >
                Shutdown
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Responsive Terminal Grid */}
      <main className="max-w-[2200px] mx-auto px-4 md:px-8 py-8 md:py-12">
        <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-2 gap-8 lg:gap-12">
          {terminals.map((t, idx) => (
            <div key={t.id} className="animate-entry" style={{ animationDelay: `${idx * 0.1}s` }}>
              <TerminalCard 
                terminal={t} 
                isOn={!!power[t.id]} 
                onToggle={toggle} 
                heartbeatMs={freqMs} 
              />
            </div>
          ))}
        </div>
      </main>
      
      {/* Footer Info */}
      <footer className="fixed bottom-0 left-0 w-full glass border-t border-white/5 py-3 px-8 z-40 hidden md:block">
        <div className="flex items-center justify-between text-[8px] font-mono text-white/20 uppercase tracking-[0.3em]">
          <div className="flex items-center gap-6">
            <span>© 2026 Tuckit Hardware Labs</span>
            <span>Uplink Protocol v2.4.0</span>
          </div>
          <div className="flex items-center gap-6">
             <span className="flex items-center gap-1.5"><span className="w-1 h-1 bg-terminal-orange rounded-full" /> Hardware Encryption: Active</span>
             <span className="text-white/40">Latent Relay: Operational</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

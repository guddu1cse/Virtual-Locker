"use client";

import React, { useEffect, useRef, useState, useCallback, memo, useMemo } from "react";
import { HardcodedTerminal } from "@/data/terminals";
import { LockerService, LockerState, HeartbeatLog } from "@/services/lockerService";
import { Cpu, Power, Activity, ShieldAlert, CheckCircle2, XCircle, Clock, Zap, Monitor, Wifi, Network, CardSim, Eye, EyeOff, ChevronDown, ChevronUp, Terminal as TerminalIcon, Info } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  terminal: HardcodedTerminal;
  isOn: boolean;
  onToggle: (id: string) => void;
  heartbeatMs: number;
}

export default memo(function TerminalCard({ terminal, isOn, onToggle, heartbeatMs }: Props) {
  const svcRef = useRef<LockerService | null>(null);
  const [lockers, setLockers] = useState<LockerState[]>([]);
  const [logs, setLogs] = useState<HeartbeatLog[]>([]);
  const [connected, setConnected] = useState(false);
  const [hbCount, setHbCount] = useState(0);
  const [latency, setLatency] = useState(-1);
  const [activeConnection, setActiveConnection] = useState(terminal.activeConnection || 'WIFI');
  const [expandedLog, setExpandedLog] = useState<number | null>(null);
  const [showLogs, setShowLogs] = useState(true); // Collapsible logs
  const [showRawLogs, setShowRawLogs] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("vt_show_raw_hb") === "true";
  });

  useEffect(() => {
    const svc = new LockerService(terminal, heartbeatMs);
    svcRef.current = svc;
    svc.onChange = (list) => { 
        setLockers([...list]); 
        setHbCount(svc.heartbeatCount); 
        setLatency(svc.lastLatencyMs); 
    };
    svc.onLog = (log) => { 
        setLogs(prev => [log, ...prev].slice(0, 15)); 
        setLatency(log.latencyMs); 
    };
    svc.onConnection = setConnected;
    setLockers(svc.list());
    if (isOn) svc.start();
    return () => svc.stop();
  }, [terminal, isOn]);

  useEffect(() => {
    svcRef.current?.setInterval(heartbeatMs);
  }, [heartbeatMs]);

  const closeDoor = useCallback((id: string) => svcRef.current?.closeDoor(id), []);
  const closeAll = useCallback(() => svcRef.current?.closeAll(), []);
  
  const handleToggle = useCallback(() => onToggle(terminal.id), [onToggle, terminal.id]);

  const realLockers = useMemo(() => lockers.filter(l => !l.isScreen), [lockers]);
  const openCount = useMemo(() => realLockers.filter(l => l.isDoorOpen).length, [realLockers]);
  const closedCount = useMemo(() => realLockers.length - openCount, [realLockers, openCount]);

  const maxCol = useMemo(() => Math.max(...lockers.map(l => l.col + l.colSpan), 4), [lockers]);

  return (
    <div className={cn(
        "group/card flex flex-col bg-terminal-card border border-white/5 overflow-hidden transition-all duration-700 relative",
        isOn ? "opacity-100 shadow-[0_0_50px_rgba(255,77,0,0.03)]" : "opacity-40 grayscale blur-[1px]"
    )}>
      
      {/* Scanline Effect */}
      {isOn && <div className="absolute inset-0 scanline pointer-events-none z-10 opacity-30"></div>}

      {/* ── 1. Header (Premium Industrial Style) ────────────────────────── */}
      <div className="flex flex-col sm:flex-row border-b border-white/5 relative z-20">
        <div className="flex-1 flex items-center gap-5 p-5 bg-white/[0.02] border-r border-white/5 relative group">
          <div className={cn(
            "w-12 h-12 border flex items-center justify-center transition-all duration-500",
            isOn ? "border-terminal-orange bg-terminal-orange/10 shadow-[0_0_20px_rgba(255,77,0,0.15)]" : "border-white/10"
          )}>
            <Cpu className={cn("h-6 w-6", isOn ? "text-terminal-orange scale-110" : "text-white/20")} />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[9px] font-black text-white/30 uppercase tracking-[0.3em]">Hardware_Node</span>
            <h3 className="text-xl font-black text-white tracking-tight uppercase truncate">
                {terminal.terminalCode}
            </h3>
          </div>
          {isOn && <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-terminal-orange to-transparent"></div>}
        </div>
        
        <div className="flex items-center justify-between sm:justify-end gap-6 px-6 py-4 sm:py-0 bg-black/40">
            <div className="flex flex-col items-end gap-1.5">
                <button 
                    onClick={handleToggle}
                    className={cn(
                        "flex items-center gap-3 px-4 py-1.5 border font-black text-[10px] transition-all duration-500 tracking-widest active:scale-95",
                        isOn ? "border-terminal-orange text-terminal-orange bg-terminal-orange/5" : "border-white/10 text-white/20 hover:text-white/40 hover:border-white/20"
                    )}
                >
                    <Power className={cn("h-3.5 w-3.5 transition-transform", isOn && "rotate-[-90deg]")} />
                    {isOn ? "SYSTEM_ACTIVE" : "SYSTEM_OFFLINE"}
                </button>
                {isOn && (
                     <div className="flex items-center gap-3 mr-1">
                        <div className="flex items-center gap-1.5">
                            <span className={cn("w-1.5 h-1.5 rounded-full", connected ? "bg-green-500 animate-pulse" : "bg-red-500")}></span>
                            <span className="text-[8px] font-black text-white/40 uppercase tracking-tighter">
                                {connected ? "Link Stable" : "Connection Error"}
                            </span>
                        </div>
                        {activeConnection && (
                            <div className="flex items-center gap-1.5 px-2 py-0.5 border border-white/5 bg-white/[0.03] text-white/60">
                                {activeConnection === 'LAN' && <Network className="h-2.5 w-2.5" />}
                                {activeConnection === 'WIFI' && <Wifi className="h-2.5 w-2.5" />}
                                {activeConnection === 'SIM' && <CardSim className="h-2.5 w-2.5" />}
                                <span className="text-[8px] font-black uppercase tracking-widest">{activeConnection}</span>
                            </div>
                        )}
                     </div>
                )}
            </div>
        </div>
      </div>

      {/* ── 2. Information Bar ──────────────────── */}
      <div className="flex flex-col md:flex-row border-b border-white/5 bg-black/20 text-[10px] items-stretch z-20">
         <div className="px-6 py-3 border-b md:border-b-0 md:border-r border-white/5 flex items-center gap-4 min-w-0 flex-1">
            <ShieldAlert className="h-3.5 w-3.5 text-terminal-orange/40 flex-shrink-0" />
            <div className="flex flex-col">
                <span className="text-white/20 text-[8px] font-black uppercase tracking-widest">Auth_Key_Vault</span>
                <span className="text-white/80 font-black tracking-[0.3em] truncate">{terminal.locPin}</span>
            </div>
         </div>
         {isOn && (
            <div className="px-6 py-3 flex items-center gap-8 border-b md:border-b-0 md:border-r border-white/5 bg-white/[0.01]">
                <div className="flex flex-col">
                    <span className="text-white/20 text-[8px] font-black uppercase tracking-widest mb-0.5">Ready</span>
                    <div className="flex items-center gap-2 text-green-500/80 font-black text-xs">
                        <span className="w-1.5 h-1.5 bg-green-500 rounded-none shadow-[0_0_10px_rgba(34,197,94,0.3)]"></span>
                        {closedCount}
                    </div>
                </div>
                <div className="flex flex-col">
                    <span className="text-white/20 text-[8px] font-black uppercase tracking-widest mb-0.5">Active</span>
                    <div className="flex items-center gap-2 text-terminal-orange font-black text-xs">
                        <span className="w-1.5 h-1.5 bg-terminal-orange rounded-none animate-pulse shadow-[0_0_10px_rgba(255,77,0,0.3)]"></span>
                        {openCount}
                    </div>
                </div>
            </div>
         )}
         <div className="flex items-center justify-between md:justify-end px-6 py-3 gap-6 flex-1">
            {isOn && (
               <div className="flex items-center gap-4 w-full md:w-auto">
                   <span className="text-white/20 uppercase text-[9px] tracking-widest font-black hidden lg:block">Radio_Uplink:</span>
                   <div className="flex items-center gap-1.5 bg-black/40 p-1 border border-white/5 w-full md:w-auto overflow-x-auto">
                       {[
                           { id: 'LAN', icon: <Network className="h-4 w-4" /> },
                           { id: 'WIFI', icon: <Wifi className="h-4 w-4" /> },
                           { id: 'SIM', icon: <CardSim className="h-4 w-4" /> }
                       ].map((item) => (
                           <button
                               key={item.id}
                               title={item.id}
                                onClick={(e) => {
                                   e.stopPropagation();
                                   setActiveConnection(item.id as any);
                               }}
                               className={cn(
                                   "p-2 transition-all border flex-1 md:flex-none",
                                   activeConnection === item.id 
                                       ? "border-terminal-orange/50 text-terminal-orange bg-terminal-orange/10" 
                                       : "border-transparent text-white/20 hover:text-white/40 hover:border-white/10"
                               )}
                           >
                               {item.icon}
                           </button>
                       ))}
                   </div>
               </div>
            )}
         </div>
      </div>

      {/* ── 3. Main Workspace Split (Responsive Grid) ────────────────────────── */}
      {isOn ? (
        <div className="flex flex-col min-h-0 relative z-20">
          
          {/* Locker Grid Panel */}
          <div className="flex-1 p-6 md:p-8 bg-[#070707] overflow-auto custom-scrollbar min-h-[400px]">
            <div
              className="grid gap-3 md:gap-4 mx-auto w-full"
              style={{
                gridTemplateColumns: `repeat(${maxCol}, minmax(0, 1fr))`,
                maxWidth: `${maxCol * 160}px`
              }}
            >
              {lockers.map(l => <LockerCell key={l.id} locker={l} onClose={closeDoor} />)}
            </div>
          </div>

          {/* Collapsible Telemetry Logs (Floating-style Desktop / Drawer-style Mobile) */}
          <div className={cn(
              "border-t border-white/5 bg-black transition-all duration-500",
              showLogs ? "h-[300px]" : "h-12"
          )}>
            <div className="px-6 h-12 flex items-center justify-between bg-white/[0.02] border-b border-white/5 cursor-pointer hover:bg-white/[0.04]" onClick={() => setShowLogs(!showLogs)}>
               <div className="flex items-center gap-3 text-[9px] font-black uppercase tracking-[0.3em] text-white/40">
                  <Activity className={cn("h-3.5 w-3.5 transition-colors", showLogs ? "text-terminal-orange" : "text-white/20")} />
                  Live_Telemetry_Feed
                  {latency >= 0 && (
                    <span className="text-terminal-orange/60 font-mono ml-2">
                        {latency}ms_Latency
                    </span>
                  )}
               </div>
               <div className="flex items-center gap-4">
                  {openCount > 0 && showLogs && (
                    <button 
                        onClick={(e) => { e.stopPropagation(); closeAll(); }}
                        className="px-4 py-1.5 bg-terminal-orange text-white text-[9px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all"
                    >
                        Emergency_Shut_All ({openCount})
                    </button>
                  )}
                  <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => {
                            e.stopPropagation();
                            const next = !showRawLogs;
                            setShowRawLogs(next);
                            setExpandedLog(null);
                            localStorage.setItem("vt_show_raw_hb", String(next));
                        }}
                        className={cn(
                            "p-1.5 border transition-all",
                            showRawLogs ? "border-terminal-orange/50 text-terminal-orange" : "border-white/10 text-white/20"
                        )}
                        title="Toggle RAW Inspect"
                      >
                         <TerminalIcon className="h-3 w-3" />
                      </button>
                      {showLogs ? <ChevronDown className="h-4 w-4 text-white/40" /> : <ChevronUp className="h-4 w-4 text-white/40" />}
                  </div>
               </div>
            </div>

            {showLogs && (
                <div className="h-[252px] overflow-y-auto p-4 space-y-1 font-mono text-[10px] custom-scrollbar bg-black/60">
                    {logs.length === 0 && (
                        <div className="h-full flex flex-col items-center justify-center text-white/10 italic py-10 border border-dashed border-white/5 mx-2 uppercase tracking-[0.4em] text-[8px]">
                            <Zap className="h-8 w-8 mb-4 opacity-10" />
                            Awaiting Signal...
                        </div>
                    )}
                    {logs.map((log, i) => (
                      <div key={i} className={cn(
                        "border border-white/5 bg-white/[0.02] flex flex-col transition-colors",
                        !log.ok && "border-red-900/40 bg-red-950/20",
                        showRawLogs && "cursor-pointer hover:bg-white/[0.05] hover:border-terminal-orange/20"
                      )}
                      onClick={() => showRawLogs && setExpandedLog(expandedLog === i ? null : i)}
                      >
                        <div className="py-2 px-3 flex items-center justify-between">
                          <div className="flex items-center gap-4">
                             <span className="text-white/20 text-[8px] font-black">{log.time.toLocaleTimeString([], { hour12: false, fractionalSecondDigits: 3 })}</span>
                             <div className="flex items-center gap-3">
                                <Zap className={cn("h-3 w-3", log.openCmd > 0 ? "text-terminal-orange shadow-[0_0_10px_rgba(255,77,0,0.5)]" : "text-white/10")} />
                                <span className="text-white/80 font-black tracking-tighter">CMD_SIG: {log.openSent} &rarr; {log.openCmd}</span>
                             </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={cn("font-black px-2 py-0.5 text-[8px] tracking-widest", log.ok ? "text-green-500 bg-green-500/10" : "text-red-500 bg-red-500/10")}>
                               {log.ok ? "SUCCESS" : "ERROR"}
                            </span>
                            {showRawLogs && (
                              expandedLog === i
                                ? <ChevronUp className="h-3 w-3 text-terminal-orange" />
                                : <ChevronDown className="h-3 w-3 text-white/20" />
                            )}
                          </div>
                        </div>
                        {showRawLogs && expandedLog === i && (
                          <div className="border-t border-white/5 bg-black/60 p-4 animate-entry" onClick={e => e.stopPropagation()}>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <div className="text-[8px] font-black text-white/20 uppercase tracking-[0.2em] flex items-center gap-2">
                                      <div className="w-1 h-1 bg-terminal-orange"></div> Outgoing Payload
                                  </div>
                                  <pre className="text-[9px] text-white/60 bg-white/[0.02] p-3 border border-white/5 whitespace-pre-wrap break-all leading-relaxed max-h-[150px] overflow-y-auto custom-scrollbar">
                                    {JSON.stringify(log.rawRequest ?? {}, null, 2)}
                                  </pre>
                                </div>
                                <div className="space-y-2">
                                  <div className="text-[8px] font-black text-white/20 uppercase tracking-[0.2em] flex items-center gap-2">
                                      <div className="w-1 h-1 bg-green-500"></div> Receiver Response
                                  </div>
                                  <pre className={cn(
                                    "text-[9px] p-3 border border-white/5 whitespace-pre-wrap break-all leading-relaxed max-h-[150px] overflow-y-auto custom-scrollbar",
                                    log.ok ? "text-white/60 bg-white/[0.02]" : "text-red-400 bg-red-950/20"
                                  )}>
                                    {log.ok ? JSON.stringify(log.rawResponse ?? {}, null, 2) : log.err}
                                  </pre>
                                </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
            )}
            
            <div className="px-6 py-2 bg-black border-t border-white/5 flex items-center justify-between">
                <span className="text-[8px] font-black text-white/20 uppercase tracking-widest">System Pulse: {hbCount}</span>
                <div className="flex items-center gap-2 opacity-20">
                    <div className="h-1 w-8 bg-white/20"></div>
                    <div className="h-1 w-2 bg-terminal-orange"></div>
                </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-20 text-center gap-8 bg-black/20 min-h-[500px] z-20">
            <div className="relative">
                <div className="absolute inset-0 bg-terminal-orange/20 blur-2xl rounded-full scale-150 animate-pulse-subtle"></div>
                <div className="relative w-24 h-24 border border-white/5 flex items-center justify-center text-white/10 group-hover/card:border-terminal-orange/20 transition-colors duration-1000">
                    <Power className="h-12 w-12 opacity-20 transition-all duration-1000" />
                </div>
            </div>
            <div className="space-y-3">
                <h2 className="text-2xl font-black text-white uppercase tracking-[0.5em]">Standby</h2>
                <div className="flex flex-col gap-1 items-center">
                    <p className="text-[10px] text-white/40 font-black uppercase tracking-widest">
                       Relay Node {terminal.terminalCode}: Disconnected
                    </p>
                    <div className="w-40 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent my-2"></div>
                    <p className="text-[9px] text-white/20 font-mono uppercase">
                       Awaiting High-Priority Authorization Pulse
                    </p>
                </div>
            </div>
            <button 
                onClick={handleToggle}
                className="px-10 py-4 border border-white/10 text-[10px] font-black text-white/40 uppercase tracking-[0.4em] hover:text-terminal-orange hover:border-terminal-orange/40 hover:bg-terminal-orange/5 transition-all"
            >
                Initialize Power
            </button>
        </div>
      )}

      {/* Decorative Corner */}
      <div className="absolute top-0 right-0 w-16 h-16 border-t-2 border-r-2 border-white/5 pointer-events-none transition-colors group-hover/card:border-terminal-orange/10"></div>
      
      {/* Bottom Progress Bar */}
      <div className="absolute bottom-0 left-0 w-full h-1 bg-white/[0.02]">
        <div className={cn(
            "h-full bg-terminal-orange transition-all duration-1000 ease-in-out origin-left",
            isOn ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
        )}></div>
      </div>
    </div>
  );
});

/* ── LockerCell (Premium Industrial Design) ────────────────────────────────── */

const LockerCell = memo(function LockerCell({ locker, onClose }: { locker: LockerState; onClose: (id: string) => void }) {
  const open = locker.isDoorOpen;
  const cellRef = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState<string>("");

  useEffect(() => {
    if (open) {
        cellRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [open]);

  useEffect(() => {
    if (!open || !locker.openedAt) { setDuration(""); return; }
    const updateTimer = () => {
      const diff = Math.floor((Date.now() - locker.openedAt!) / 1000);
      setDuration(diff < 60 ? `${diff}s` : `${Math.floor(diff / 60)}m ${diff % 60}s`);
    };
    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [open, locker.openedAt]);

  const gridStyle = {
    gridRow: `${locker.row + 1} / span ${locker.rowSpan}`,
    gridColumn: `${locker.col + 1} / span ${locker.colSpan}`,
  };

  if (locker.isScreen) {
    return (
      <div
        ref={cellRef}
        className="bg-black/40 border border-white/5 flex flex-col items-center justify-center text-white/10 relative overflow-hidden group/screen"
        style={{ ...gridStyle, aspectRatio: `${locker.colSpan} / ${locker.rowSpan}` }}
      >
        <div className="absolute inset-0 bg-terminal-orange/[0.02] transition-colors group-hover/screen:bg-terminal-orange/[0.05]"></div>
        <Monitor className="h-10 w-10 mb-3 opacity-20 text-terminal-orange" />
        <span className="text-[10px] tracking-[0.4em] font-black uppercase text-white/20">Frame-X9</span>
        <div className="flex gap-2 mt-4 opacity-10">
            <div className="w-8 h-1 bg-white"></div>
            <div className="w-2 h-1 bg-white"></div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={cellRef}
      className={cn(
        "relative border transition-all duration-500 overflow-hidden group/locker flex flex-col",
        open 
            ? "border-terminal-orange bg-terminal-orange/[0.03] z-10 shadow-[0_0_30px_rgba(255,77,0,0.1)]" 
            : "bg-white/[0.01] border-white/5 hover:border-white/20"
      )}
      style={{ ...gridStyle, aspectRatio: `${locker.colSpan} / ${locker.rowSpan}` }}
    >
      <div className="p-4 flex-1 flex flex-col">
          <div className="flex items-start justify-between mb-4">
            <div className="flex flex-col">
                <span className={cn(
                    "text-xl font-black tracking-tighter uppercase transition-colors",
                    open ? "text-terminal-orange" : "text-white/80"
                )}>
                    {locker.lockerName}
                </span>
                <span className="text-[8px] font-black text-white/20 uppercase tracking-widest">Unit_Identifier</span>
            </div>
            <span className="text-[10px] font-black text-white/40 bg-white/[0.03] px-2 py-0.5 border border-white/5 uppercase">
                {locker.size}
            </span>
          </div>

          <div className="mt-auto space-y-3">
            {open ? (
                <div className="bg-terminal-orange/5 border border-terminal-orange/20 p-3 flex flex-col gap-1.5 animate-entry">
                    <div className="flex items-center gap-2">
                        <XCircle className="h-3.5 w-3.5 text-terminal-orange" />
                        <span className="text-[10px] font-black text-terminal-orange uppercase tracking-widest">Door_Open</span>
                    </div>
                    <div className="flex items-center justify-between text-[9px] font-mono text-terminal-orange/60">
                        <span className="uppercase">Latent_Time:</span>
                        <span className="font-black">{duration || "0s"}</span>
                    </div>
                </div>
            ) : (
                <div className="bg-white/[0.02] border border-white/5 p-3 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-green-600/60" />
                        <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">Secured</span>
                    </div>
                    <div className="flex items-center justify-between text-[9px] font-mono text-white/10 uppercase">
                        <span>Status:</span>
                        <span className="font-black">Ready</span>
                    </div>
                </div>
            )}
          </div>

          {open && (
            <button
              onClick={() => onClose(locker.id)}
              className="mt-4 w-full py-3 bg-terminal-orange text-white text-[10px] font-black uppercase tracking-[0.2em] hover:brightness-110 transition-all active:scale-95 shadow-[0_0_15px_rgba(255,77,0,0.2)]"
            >
              Close_Loop
            </button>
          )}
      </div>

      {/* Industrial Bar Visualization */}
      <div className="h-1.5 w-full bg-black relative">
        <div 
            className={cn(
                "absolute inset-0 transition-all duration-1000 ease-in-out",
                open ? "bg-terminal-orange translate-x-full" : "bg-white/10 translate-x-0"
            )}
        />
        {open && <div className="absolute inset-0 bg-terminal-orange/40 animate-pulse"></div>}
      </div>
    </div>
  );
});

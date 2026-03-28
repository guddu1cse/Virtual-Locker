"use client";

import React, { useEffect, useRef, useState, useCallback, memo, useMemo } from "react";
import { HardcodedTerminal } from "@/data/terminals";
import { LockerService, LockerState, HeartbeatLog } from "@/services/lockerService";
import { Cpu, Power, Activity, ShieldAlert, CheckCircle2, XCircle, Clock, Zap, Monitor, Wifi, Network, CardSim, Eye, EyeOff, ChevronDown, ChevronUp } from "lucide-react";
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
  const [showRawLogs, setShowRawLogs] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("vt_show_raw_hb") === "true";
  });

  useEffect(() => {
    const svc = new LockerService(terminal, heartbeatMs);
    svcRef.current = svc;
    svc.onChange = (list) => { setLockers([...list]); setHbCount(svc.heartbeatCount); setLatency(svc.lastLatencyMs); };
    svc.onLog = (log) => { setLogs(prev => [log, ...prev].slice(0, 10)); setLatency(log.latencyMs); };
    svc.onConnection = setConnected;
    setLockers(svc.list());
    
    // Auto-start heartbeat if already powered on
    if (isOn) svc.start();
    
    return () => svc.stop();
  }, [terminal, isOn]); // Added isOn to dependencies so it can start/stop correctly

  useEffect(() => {
    svcRef.current?.setInterval(heartbeatMs);
  }, [heartbeatMs]);

  const closeDoor = useCallback((id: string) => svcRef.current?.closeDoor(id), []);
  const closeAll = useCallback(() => svcRef.current?.closeAll(), []);
  
  // Periodic network status report (every 4 minutes)
  useEffect(() => {
    if (!isOn || !activeConnection) return;

    const sendStatus = () => {
        const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "https://d1vjqm9so2wovt.cloudfront.net";
        fetch(`${apiBase}/api/v1/terminals/network_status?tid=${terminal.id}`, {
            method: "POST",
            headers: { "Content-Type": "text/plain" },
            body: activeConnection,
        }).catch(err => console.error("[Periodic] Failed to update terminal network status:", err));
    };

    // Send immediately on start/change
    sendStatus();

    const interval = setInterval(sendStatus, 4 * 60 * 1000);
    return () => clearInterval(interval);
  }, [isOn, terminal.id, activeConnection]);

  const handleToggle = useCallback(() => onToggle(terminal.id), [onToggle, terminal.id]);

  const realLockers = useMemo(() => lockers.filter(l => !l.isScreen), [lockers]);
  const openCount = useMemo(() => realLockers.filter(l => l.isDoorOpen).length, [realLockers]);
  const closedCount = useMemo(() => realLockers.length - openCount, [realLockers, openCount]);

  const maxCol = useMemo(() => Math.max(...lockers.map(l => l.col + l.colSpan), 4), [lockers]);
  const maxRow = useMemo(() => Math.max(...lockers.map(l => l.row + l.rowSpan), 4), [lockers]);

  return (
    <div className={cn(
        "flex flex-col bg-[#090909] border border-[#1A1A1A] rounded-none overflow-hidden transition-all duration-500",
        isOn ? "shadow-[0_0_40px_rgba(255,77,0,0.05)] border-terminal-orange/20" : "opacity-60 grayscale"
    )}>

      {/* ── 1. Header (Redesigned Tab Style) ────────────────────────── */}
      <div className="flex border-b border-[#1A1A1A]">
        <div className="flex-1 flex items-center gap-4 p-4 bg-[#0D0D0D] border-r border-[#1A1A1A] relative">
          <div className="w-10 h-10 border border-terminal-orange/30 flex items-center justify-center bg-terminal-orange/5 flex-shrink-0">
            <Cpu className="h-5 w-5 text-terminal-orange" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[9px] font-bold text-[#616161] uppercase tracking-[0.2em]">Hardware_Link</span>
            <h3 className="text-lg font-bold text-[#EDEDED] tracking-tight uppercase truncate">
                {terminal.terminalCode}
            </h3>
          </div>
          {isOn && <div className="absolute top-0 left-0 w-full h-[1px] bg-terminal-orange"></div>}
        </div>
        
        <div className="flex items-center gap-6 px-6 bg-[#090909]">
            <div className="flex flex-col items-end gap-1">
                <button 
                    onClick={handleToggle}
                    className={cn(
                        "flex items-center gap-2 px-3 py-1 border transition-all duration-300",
                        isOn ? "border-terminal-orange text-terminal-orange bg-terminal-orange/5" : "border-[#1A1A1A] text-[#616161]"
                    )}
                >
                    <Power className="h-3 w-3" />
                    <span className="text-[9px] font-bold uppercase tracking-widest">{isOn ? "SYS_ON" : "SYS_OFF"}</span>
                </button>
                {isOn && (
                     <div className="flex flex-col items-end gap-1.5 mr-1">
                        <div className="flex items-center gap-1.5">
                            <span className={cn("w-1 h-1 rounded-full animate-pulse", connected ? "bg-green-500" : "bg-red-500")}></span>
                            <span className="text-[8px] font-mono text-[#616161] uppercase tracking-tighter">
                                {connected ? "LINK_STABLE" : "LINK_ERROR"}
                            </span>
                        </div>
                        {activeConnection && (
                            <div className="flex items-center gap-1 px-2 py-0.5 border border-terminal-orange/20 bg-terminal-orange/5 text-terminal-orange">
                                {activeConnection === 'LAN' && <Network className="h-2 w-2" />}
                                {activeConnection === 'WIFI' && <Wifi className="h-2 w-2" />}
                                {activeConnection === 'SIM' && <CardSim className="h-2 w-2" />}
                                <span className="text-[8px] font-bold uppercase tracking-widest">{activeConnection}</span>
                            </div>
                        )}
                     </div>
                )}
            </div>
        </div>
      </div>

      {/* ── 2. Sub-Header (Security Pin / Summary) ──────────────────── */}
      <div className="flex border-b border-[#1A1A1A] bg-[#0D0D0D]/30 text-[10px] font-mono overflow-hidden">
         <div className="px-5 py-2.5 border-r border-[#1A1A1A] flex items-center gap-3 min-w-0">
            <ShieldAlert className="h-3 w-3 text-terminal-orange/60 flex-shrink-0" />
            <span className="text-[#616161] flex-shrink-0 uppercase">Auth_Key:</span>
            <span className="text-[#EDEDED] font-bold tracking-[0.2em] truncate">{terminal.locPin}</span>
         </div>
         {isOn && (
            <div className="px-5 py-2.5 flex items-center gap-6 border-r border-[#1A1A1A]">
                <div className="flex items-center gap-2 text-green-500/80 font-bold">
                    <span className="w-1 h-1 bg-green-500 rounded-none"></span>
                    {closedCount}_READY
                </div>
                <div className="flex items-center gap-2 text-terminal-orange font-bold">
                    <span className="w-1 h-1 bg-terminal-orange rounded-none animate-pulse"></span>
                    {openCount}_ACTIVE
                </div>
            </div>
         )}
         <div className="flex-1 flex items-center justify-end px-5 gap-4">
            {isOn && (
               <div className="flex items-center gap-2">
                   <span className="text-[#616161] uppercase text-[9px] tracking-widest font-bold">Uplink:</span>
                   <div className="flex items-center gap-1 bg-black/40 p-0.5 border border-[#1A1A1A]">
                       {[
                           { id: 'LAN', icon: <Network className="h-3 w-3" /> },
                           { id: 'WIFI', icon: <Wifi className="h-3 w-3" /> },
                           { id: 'SIM', icon: <CardSim className="h-3 w-3" /> }
                       ].map((item) => (
                           <button
                               key={item.id}
                               title={item.id}
                                onClick={(e) => {
                                   e.stopPropagation();
                                   setActiveConnection(item.id as any);
                                    const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "https://d1vjqm9so2wovt.cloudfront.net";
                                    fetch(`${apiBase}/api/v1/terminals/network_status?tid=${terminal.id}`, {
                                        method: "POST",
                                        headers: { "Content-Type": "text/plain" },
                                        body: item.id,
                                    }).catch(err => console.error("Failed to update terminal network status:", err));
                               }}
                               className={cn(
                                   "p-1.5 transition-all border",
                                   activeConnection === item.id 
                                       ? "border-terminal-orange/50 text-terminal-orange bg-terminal-orange/10" 
                                       : "border-transparent text-[#424242] hover:text-[#888] hover:border-[#1F1F1F]"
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

      {/* ── 3. Main Body Split (Grid + Logs) ────────────────────────── */}
      {isOn ? (
        <div className="flex flex-col lg:flex-row flex-1 min-h-0">
          
          {/* Locker Grid Panel */}
          <div className="flex-1 p-6 bg-[#090909] overflow-auto custom-scrollbar">
            <div
              className="grid gap-4 justify-center"
              style={{
                gridTemplateColumns: `repeat(${maxCol}, 120px)`,
                gridAutoRows: "120px",
              }}
            >
              {lockers.map(l => <LockerCell key={l.id} locker={l} onClose={closeDoor} />)}
            </div>
          </div>

          {/* Logs Panel (LatentGraph Split Style) */}
          <div className="w-full lg:w-[320px] bg-[#0D0D0D] border-l border-[#1A1A1A] flex flex-col">
            <div className="p-4 border-b border-[#1A1A1A] bg-[#090909]/80">
               <div className="flex items-center justify-between mb-3 text-[9px] font-bold uppercase tracking-[0.2em]">
                 <div className="flex items-center gap-2 text-[#616161]">
                    <Activity className="h-3 w-3 text-terminal-orange" />
                    Live_Telemetry
                    <button
                      onClick={() => {
                        const next = !showRawLogs;
                        setShowRawLogs(next);
                        setExpandedLog(null);
                        localStorage.setItem("vt_show_raw_hb", String(next));
                      }}
                      title={showRawLogs ? "Hide raw responses" : "Show raw responses"}
                      className={cn(
                        "ml-1 p-0.5 border transition-all",
                        showRawLogs
                          ? "border-terminal-orange/50 text-terminal-orange bg-terminal-orange/10"
                          : "border-[#1A1A1A] text-[#616161] hover:text-[#888] hover:border-[#1F1F1F]"
                      )}
                    >
                      {showRawLogs ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                    </button>
                 </div>
                 {latency >= 0 && (
                    <div className="text-terminal-orange/80 font-mono">
                        {latency}ms_LTC
                    </div>
                 )}
               </div>
               {openCount > 0 && (
                 <button 
                    onClick={closeAll}
                    className="w-full py-2 bg-terminal-orange text-white text-[10px] font-bold uppercase tracking-widest transition-opacity hover:opacity-90 active:scale-[0.98]"
                 >
                    Force_Global_Close ({openCount})
                 </button>
               )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1 font-mono text-[10px] custom-scrollbar bg-[#090909]/40">
                {logs.length === 0 && <div className="text-[#616161] italic text-center py-6 border border-dashed border-[#1A1A1A] mx-2 uppercase tracking-widest text-[8px]">Link_Idle</div>}
                {logs.map((log, i) => (
                  <div key={i} className={cn(
                    "border border-[#1A1A1A] bg-[#0D0D0D] flex flex-col",
                    !log.ok && "border-red-900/40 bg-red-950/10",
                    showRawLogs && "cursor-pointer hover:border-terminal-orange/30"
                  )}
                  onClick={() => showRawLogs && setExpandedLog(expandedLog === i ? null : i)}
                  >
                    <div className="py-1 px-2 flex flex-col gap-0.5">
                      <div className="flex justify-between items-center opacity-50 text-[8px]">
                          <span>{log.time.toLocaleTimeString([], { hour12: false })}</span>
                          <div className="flex items-center gap-1.5">
                            <span className={log.ok ? "text-green-500" : "text-red-500"}>
                               {log.ok ? "OK" : "ERR"}
                            </span>
                            {showRawLogs && (
                              expandedLog === i
                                ? <ChevronUp className="h-2 w-2 text-terminal-orange" />
                                : <ChevronDown className="h-2 w-2 text-[#616161]" />
                            )}
                          </div>
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                           <Zap className={cn("h-2.5 w-2.5 flex-shrink-0", log.openCmd > 0 ? "text-terminal-orange" : "text-[#616161]/50")} />
                           <span className="text-[#EDEDED]/90 truncate tracking-tight">{log.openSent} &rarr; {log.openCmd}</span>
                      </div>
                    </div>
                    {showRawLogs && expandedLog === i && (
                      <div className="border-t border-[#1A1A1A] bg-[#060606]" onClick={e => e.stopPropagation()}>
                        <div className="px-2 py-1.5">
                          <div className="text-[7px] font-bold text-terminal-orange/60 uppercase tracking-widest mb-1">REQ &rarr;</div>
                          <pre className="text-[8px] text-[#EDEDED]/70 whitespace-pre-wrap break-all leading-relaxed select-text max-h-[100px] overflow-y-auto custom-scrollbar">
{JSON.stringify(log.rawRequest ?? {}, null, 2)}
                          </pre>
                        </div>
                        <div className="px-2 py-1.5 border-t border-[#1A1A1A]">
                          <div className="text-[7px] font-bold text-green-500/60 uppercase tracking-widest mb-1">&larr; RES</div>
                          <pre className={cn(
                            "text-[8px] whitespace-pre-wrap break-all leading-relaxed select-text max-h-[120px] overflow-y-auto custom-scrollbar",
                            log.ok ? "text-[#EDEDED]/70" : "text-red-400/80"
                          )}>
{log.ok ? JSON.stringify(log.rawResponse ?? {}, null, 2) : log.err}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
            </div>
            
            {/* Status Footer */}
            <div className="p-3 border-t border-[#1A1A1A] bg-[#090909] flex items-center justify-between">
                <span className="text-[10px] font-mono text-[#616161]">PULSE_COUNT: {hbCount}</span>
                <Clock className="h-3 w-3 text-[#616161]" />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-20 text-center gap-6 bg-[#090909]">
            <div className="w-16 h-16 border border-[#1A1A1A] flex items-center justify-center text-[#616161]">
                <Power className="h-8 w-8 opacity-20" />
            </div>
            <div className="space-y-2">
                <h2 className="text-xl font-bold text-[#EDEDED] uppercase tracking-widest">System_Standby</h2>
                <p className="text-xs text-[#616161] font-mono uppercase tracking-tighter">
                   Unit {terminal.terminalCode} is currently in low-power mode.<br/>
                   Uplink disconnected.
                </p>
            </div>
        </div>
      )}

      {/* Hover Line */}
      <div className="absolute bottom-0 left-0 w-full h-[2px] bg-terminal-orange scale-x-0 transition-transform duration-700 origin-left"></div>
    </div>
  );
});

/* ── LockerCell (Brutalist Redesign) ────────────────────────────────── */

const LockerCell = memo(function LockerCell({ locker, onClose }: { locker: LockerState; onClose: (id: string) => void }) {
  const open = locker.isDoorOpen;
  const cellRef = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState<string>("");

  useEffect(() => {
    if (open) cellRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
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
        className="bg-[#0D0D0D] border border-[#1A1A1A] rounded-none flex flex-col items-center justify-center text-[#616161] relative"
        style={gridStyle}
      >
        <Monitor className="h-8 w-8 mb-2 opacity-40 text-terminal-orange" />
        <span className="text-[10px] tracking-[0.3em] font-bold uppercase">Main_Frame</span>
        <div className="absolute inset-0 bg-terminal-orange/5 pointer-events-none"></div>
      </div>
    );
  }

  return (
    <div
      ref={cellRef}
      className={cn(
        "relative rounded-none border border-[#1A1A1A] p-4 transition-all duration-300 group/locker",
        open 
            ? "border-terminal-orange bg-terminal-orange/5 z-10" 
            : "bg-[#0D0D0D] hover:border-terminal-orange/40"
      )}
      style={gridStyle}
    >
      <div className="flex items-baseline justify-between mb-3 gap-2">
        <span className={cn(
            "text-base font-bold tracking-tight uppercase transition-colors truncate",
            open ? "text-terminal-orange" : "text-[#EDEDED]"
        )}>
            {locker.lockerName}
        </span>
        <span className="text-[8px] font-mono text-[#616161]/80 bg-[#090909] px-1.5 py-0.5 border border-[#1A1A1A] flex-shrink-0 uppercase">
            {locker.size}
        </span>
      </div>

      <div className="space-y-2">
        {open ? (
            <div className="flex items-start gap-2">
                <XCircle className="h-3.5 w-3.5 text-terminal-orange flex-shrink-0 mt-0.5" />
                <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-terminal-orange uppercase tracking-tight">Active_Open</span>
                    <span className="text-[9px] font-mono text-terminal-orange/60">{duration || "---"}</span>
                </div>
            </div>
        ) : (
            <div className="flex items-start gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-600 flex-shrink-0 mt-0.5" />
                <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-[#EDEDED] uppercase tracking-tight">Secured</span>
                    <span className="text-[9px] font-mono text-[#616161]">READY</span>
                </div>
            </div>
        )}
      </div>

      {/* Door Visualization */}
      <div className="h-2 w-full bg-[#090909] border border-[#1A1A1A] mt-4 relative overflow-hidden">
        <div 
            className={cn(
                "absolute inset-0 transition-all duration-700 ease-in-out",
                open ? "bg-terminal-orange translate-x-full" : "bg-green-600/20 translate-x-0"
            )}
        />
      </div>

      {open && (
        <button
          onClick={() => onClose(locker.id)}
          className="mt-4 w-full py-2 bg-terminal-orange text-white text-[10px] font-bold uppercase tracking-widest hover:bg-terminal-orange/90 transition-all active:scale-[0.98]"
        >
          Initialize_Close
        </button>
      )}
    </div>
  );
});

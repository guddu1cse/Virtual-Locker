"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HardcodedTerminal } from "@/data/terminals";
import { LockerService, type LockerState } from "@/services/lockerService";
import type { LockerEventRecord } from "@/services/browserSqlite";
import { HISTORY_LIMIT, nextUid, toEvent, type LinkChange, type TelemetryEvent } from "@/lib/telemetry";

let sessionSeq = 0;

/**
 * Owns one LockerService and exposes what it reports as React state.
 * It starts, stops and re-times the service exactly as the old card did;
 * the service itself is untouched.
 */
export function useTerminalSession(terminal: HardcodedTerminal, isOn: boolean, heartbeatMs: number) {
  const svcRef = useRef<LockerService | null>(null);
  const intervalRef = useRef(heartbeatMs);

  const [lockers, setLockers] = useState<LockerState[]>([]);
  const [events, setEvents] = useState<TelemetryEvent[]>([]);
  const [links, setLinks] = useState<LinkChange[]>([]);
  const [connected, setConnected] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [hbCount, setHbCount] = useState(0);
  const [activeConnection, setActiveConnection] = useState(terminal.activeConnection || "WIFI");
  const [sqliteEvents, setSqliteEvents] = useState<LockerEventRecord[]>([]);
  const [sqliteReady, setSqliteReady] = useState(false);
  /** When the current power cycle began, and when the heartbeat timer was last (re)started. */
  const [session, setSession] = useState<{ id: number; since: number } | null>(null);
  const [timerBase, setTimerBase] = useState(0);

  const refreshSqliteRecords = useCallback(() => {
    if (svcRef.current) {
      setSqliteEvents(svcRef.current.sqlite.getAllEvents());
      setSqliteReady(svcRef.current.sqlite.isReady);
    }
  }, []);

  useEffect(() => {
    const svc = new LockerService(terminal, heartbeatMs);
    svcRef.current = svc;
    const sessionId = ++sessionSeq;
    let wsUp = false;

    const noteLink = (kind: LinkChange["kind"]) => {
      const change: LinkChange = { uid: nextUid(), t: Date.now(), session: sessionId, kind };
      setLinks((prev) => [change, ...prev].slice(0, HISTORY_LIMIT));
    };

    svc.onChange = (list) => {
      setLockers([...list]);
      setHbCount(svc.heartbeatCount);
    };

    svc.onLog = (log) => {
      const event = toEvent(log, sessionId, intervalRef.current);
      setEvents((prev) => [event, ...prev].slice(0, HISTORY_LIMIT));
      setHbCount(svc.heartbeatCount);
      if (log.sqliteRecord) refreshSqliteRecords();
    };

    svc.onConnection = setConnected;
    svc.onSqliteChange = refreshSqliteRecords;
    svc.onWsStatusChange = (up) => {
      setWsConnected(up);
      if (up) {
        if (wsUp) noteLink("dropped");
        noteLink("connected");
      } else if (wsUp) {
        noteLink("disconnected");
      }
      wsUp = up;
    };

    setLockers(svc.list());
    if (isOn) svc.start();
    const mark = setTimeout(() => setSession(isOn ? { id: sessionId, since: Date.now() } : null), 0);

    return () => {
      clearTimeout(mark);
      svc.stop();
    };
  }, [terminal, isOn, refreshSqliteRecords]);

  useEffect(() => {
    intervalRef.current = heartbeatMs;
    svcRef.current?.setInterval(heartbeatMs);
  }, [heartbeatMs]);

  useEffect(() => {
    svcRef.current?.setActiveConnection(activeConnection);
  }, [activeConnection]);

  useEffect(() => {
    const mark = setTimeout(() => setTimerBase(Date.now()), 0);
    return () => clearTimeout(mark);
  }, [heartbeatMs, isOn]);

  const closeDoor = useCallback((id: string) => svcRef.current?.closeDoor(id), []);
  const closeAll = useCallback(() => svcRef.current?.closeAll(), []);
  const clearSqlite = useCallback(async () => {
    if (svcRef.current) {
      await svcRef.current.sqlite.clearDatabase();
      refreshSqliteRecords();
    }
  }, [refreshSqliteRecords]);

  const realLockers = useMemo(() => lockers.filter((l) => !l.isScreen), [lockers]);
  const openLockers = useMemo(() => realLockers.filter((l) => l.isDoorOpen), [realLockers]);

  return {
    lockers, realLockers, openLockers, events, links, connected, wsConnected, hbCount,
    activeConnection, setActiveConnection, session, timerBase,
    closeDoor, closeAll,
    sqliteEvents, sqliteReady, refreshSqliteRecords, clearSqlite,
  };
}

export type TerminalSession = ReturnType<typeof useTerminalSession>;

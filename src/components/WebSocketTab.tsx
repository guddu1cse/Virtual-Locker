"use client";

import { useMemo } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  byteSize, formatBytes, formatClock, formatDateClock, formatDuration, isHeartbeat, kindOf, type LinkChange, type TelemetryEvent,
} from "@/lib/telemetry";
import { Empty, Fields, SectionTitle, Stat, useNow } from "./ui";

export type SocketState = "off" | "connecting" | "connected" | "disconnected";

export const SOCKET_LABEL: Record<SocketState, string> = {
  off: "Off", connecting: "Connecting", connected: "Connected", disconnected: "Reconnecting",
};
export const socketTone = (s: SocketState) => (s === "connected" ? "ok" : s === "disconnected" ? "warn" : undefined) as "ok" | "warn" | undefined;

interface Message { key: string; uid: number; t: number; dir: "in" | "out"; label: string; destination: string; body: unknown; ok: boolean }

/** One telemetry event can carry an inbound command and the acknowledgement sent back. Newest first. */
function toMessages(e: TelemetryEvent): Message[] {
  const base = { uid: e.uid, t: e.t, ok: e.ok };
  const into = (label: string, destination: string): Message => ({ ...base, key: `${e.uid}-in`, dir: "in", label, destination, body: e.rawResponse });
  const out = (label: string, destination: string): Message => ({ ...base, key: `${e.uid}-out`, dir: "out", label, destination, body: e.rawRequest });
  switch (kindOf(e)) {
    case "open":
      return e.ok ? [out("Opened ACK", "/app/locker-open-ack"), into("OPEN_LOCKER", "locker open queue")] : [into(e.err || "Processing error", "locker open queue")];
    case "duplicate":
      return [out("Opened ACK, repeated", "/app/locker-open-ack"), into("OPEN_LOCKER, duplicate", "locker open queue")];
    case "close":
      return [out("Closed ACK", "/app/locker-closed-ack")];
    default:
      return [into(e.ok ? "CONNECTED" : `ERROR ${e.err ?? ""}`, "broker")];
  }
}

const LINK_LABEL: Record<LinkChange["kind"], string> = {
  connected: "Connected", disconnected: "Disconnected", dropped: "Dropped without notice, found at reconnect",
};

export default function WebSocketTab({
  events, links, state, onSelect,
}: {
  events: TelemetryEvent[];
  links: LinkChange[];
  state: SocketState;
  onSelect: (uid: number) => void;
}) {
  const now = useNow(1000);
  const socket = useMemo(() => events.filter((e) => !isHeartbeat(e)), [events]);
  const messages = useMemo(() => socket.flatMap(toMessages), [socket]);
  const handshake = socket.find((e) => kindOf(e) === "connection" && e.ok);
  const headers = (handshake?.rawResponse?.serverHeaders ?? {}) as Record<string, unknown>;
  const count = (k: string) => socket.filter((e) => e.ok && kindOf(e) === k).length;
  const drops = links.filter((l) => l.kind === "dropped").length;
  const errors = socket.filter((e) => !e.ok).length;
  const since = links[0]?.t;

  return (
    <div className="@container min-h-0 flex-1 xl:overflow-y-auto">
      <dl className="grid grid-cols-3 border-b border-line @xl:grid-cols-6 @xl:divide-x @xl:divide-line">
        <Stat label="State" value={SOCKET_LABEL[state]} tone={socketTone(state)} note={since ? `for ${formatDuration(now - since)}` : undefined} />
        <Stat label="Open commands" value={count("open")} />
        <Stat label="Doors closed" value={count("close")} />
        <Stat label="Duplicates" value={count("duplicate")} tone={count("duplicate") ? "warn" : undefined} note={count("duplicate") ? "ignored safely" : undefined} />
        <Stat label="Drops" value={drops} tone={drops ? "warn" : undefined} />
        <Stat label="Errors" value={errors} tone={errors ? "fail" : undefined} />
      </dl>

      <div className="grid gap-x-6 gap-y-3 border-b border-line p-3 @2xl:grid-cols-2">
        <section>
          <SectionTitle>Connection</SectionTitle>
          {handshake ? (
            <Fields rows={[
              ["Broker", String(handshake.rawRequest?.brokerUrl ?? "–")],
              ["Terminal-Id", String(handshake.rawRequest?.terminalId ?? "–")],
              ...Object.entries(headers).map(([k, v]) => [k, String(v)] as [string, string]),
            ]} />
          ) : (
            <p className="text-xs text-muted">{state === "off" ? "The terminal is off." : "No handshake yet. The client retries every 5 seconds."}</p>
          )}
        </section>
        <section>
          <SectionTitle>Connection history</SectionTitle>
          {links.length === 0 ? <p className="text-xs text-muted">No connection changes yet.</p> : (
            <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
              {links.map((l) => (
                <li key={l.uid} className="flex gap-3">
                  <span className="num shrink-0 text-muted">{formatDateClock(l.t)}</span>
                  <span className={cn(l.kind === "connected" ? "text-ok" : "text-warn")}>{LINK_LABEL[l.kind]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <div className="px-3 pt-1">
          <SectionTitle aside="Server replies to acknowledgements are only logged to the browser console">Messages</SectionTitle>
        </div>
        {messages.length === 0 ? (
          <Empty title="No messages yet">Door commands pushed by the server and the acknowledgements sent back are listed here.</Empty>
        ) : (
          <ul className="border-t border-line">
            {messages.map((m) => (
              <li key={m.key}>
                <button type="button" onClick={() => onSelect(m.uid)} className="grid w-full grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 border-b border-line px-3 py-2 text-left text-xs hover:bg-raised/60 @xl:grid-cols-[1rem_6.5rem_11rem_minmax(0,1fr)_4rem] @xl:py-1 pointer-coarse:py-3">
                  {m.dir === "in"
                    ? <ArrowDownLeft aria-label="Received" className={cn("size-3.5", m.ok ? "text-ws" : "text-fail")} />
                    : <ArrowUpRight aria-label="Sent" className="size-3.5 text-muted" />}
                  <span className="num text-muted @max-xl:order-3 @max-xl:col-start-2">{formatClock(m.t)}</span>
                  <span className={cn("truncate font-medium", !m.ok && "text-fail")}>{m.label}</span>
                  <span className="num truncate text-muted @max-xl:hidden" title={m.destination}>{m.destination}</span>
                  <span className="num text-right text-muted">{formatBytes(byteSize(m.body))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

"use client";

import { ArrowLeft, ChevronDown, ChevronUp, X } from "lucide-react";
import {
  KIND_LABEL, describe, formatBytes, formatClock, formatMs, hasMeasuredLatency, isHeartbeat, kindOf, startedAt, type TelemetryEvent,
} from "@/lib/telemetry";
import JsonView from "./JsonView";
import { Button, CopyButton, Fields, IconButton, ResultTag, SourceTag } from "./ui";

/** What each payload actually is. The service reuses the same two slots for very different things. */
function payloadTitles(e: TelemetryEvent): { sent: [string, string?]; received: [string, string?]; receivedFirst: boolean } {
  switch (kindOf(e)) {
    case "heartbeat":
      return { sent: ["Request body"], received: ["Response body", e.ok ? undefined : "The app does not keep the body of a failed response."], receivedFirst: false };
    case "open":
    case "duplicate":
      return { sent: ["ACK sent"], received: ["Command received"], receivedFirst: true };
    case "close":
      return { sent: ["ACK sent"], received: ["Dispatch note", "Written by this client when it sent the message. Server NOTED replies update the SQLite table."], receivedFirst: false };
    case "connection":
      return { sent: ["Connection settings"], received: [e.ok ? "Handshake" : "Error frame"], receivedFirst: false };
  }
}

function headerRows(e: TelemetryEvent): [string, React.ReactNode][] {
  if (isHeartbeat(e)) {
    return [
      ["Request", "POST /api/v1/terminals/heartbeat"],
      ["Content-Type", "application/json"],
      ["Status", e.ok ? "2xx" : e.err || "No response"],
      ["Response headers", <span key="n" className="font-sans text-muted">Not captured by the app</span>],
    ];
  }
  const kind = kindOf(e);
  if (kind === "connection") {
    return [
      ["Broker", String(e.rawRequest?.brokerUrl ?? "–")],
      ["Terminal-Id", String(e.rawRequest?.terminalId ?? "–")],
    ];
  }
  if (kind === "close" && e.rawResponse?.destination) {
    return [["Reply sent to", String(e.rawResponse.destination)]];
  }
  return [["Reply sent to", kind === "close" ? "/app/locker-closed-ack" : "/app/locker-open-ack"]];
}

export default function EventDetail({
  event, onClose, onStep, onOpenSqlite,
}: {
  event: TelemetryEvent;
  onClose: () => void;
  onStep: (direction: 1 | -1) => void;
  onOpenSqlite: () => void;
}) {
  const titles = payloadTitles(event);
  const facts: [string, React.ReactNode][] = [
    ["Result", <ResultTag key="r" ok={event.ok} />],
    ["Started", formatClock(hasMeasuredLatency(event) ? startedAt(event) : event.t)],
    [isHeartbeat(event) ? "Round trip" : "Handling time", hasMeasuredLatency(event) ? formatMs(event.latencyMs) : "Not measured"],
    ["Sent / received", `${formatBytes(event.sentBytes)} / ${formatBytes(event.receivedBytes)}`],
    ...headerRows(event),
  ];
  const half = Math.ceil(facts.length / 2);
  const sent = <JsonView key="sent" title={titles.sent[0]} note={titles.sent[1]} value={event.rawRequest} />;
  const received = <JsonView key="received" title={titles.received[0]} note={titles.received[1]} value={event.rawResponse} tone={event.ok ? undefined : "fail"} />;

  return (
    <div className="@container flex min-h-0 flex-col">
      <header className="flex min-h-10 shrink-0 items-center gap-2 border-b border-line bg-panel px-2 max-xl:sticky max-xl:top-10 max-xl:z-10">
        <Button tone="quiet" onClick={onClose} className="xl:hidden"><ArrowLeft className="size-4" /> List</Button>
        <SourceTag source={event.source} />
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold">
          {KIND_LABEL[kindOf(event)]}
          {event.ok && <span className="font-normal text-muted"> {describe(event)}</span>}
        </h3>
        <IconButton label="Newer event" onClick={() => onStep(-1)}><ChevronUp className="size-4" /></IconButton>
        <IconButton label="Older event" onClick={() => onStep(1)}><ChevronDown className="size-4" /></IconButton>
        <CopyButton text={() => JSON.stringify({ time: event.time, source: event.source, type: event.type, ok: event.ok, error: event.err, latencyMs: event.latencyMs, sent: event.rawRequest, received: event.rawResponse, sqliteRecord: event.sqliteRecord }, null, 2)} label="Copy whole event" />
        <IconButton label="Close details" onClick={onClose} className="max-xl:hidden"><X className="size-4" /></IconButton>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {!event.ok && (
          <div role="alert" className="rounded border border-fail/50 bg-fail/10 px-3 py-2">
            <p className="text-xs font-semibold text-fail">{isHeartbeat(event) ? "Heartbeat failed" : "WebSocket error"}</p>
            <p className="num text-xs break-all">{event.err || "Unknown error"}</p>
          </div>
        )}

        <div className="grid gap-x-6 gap-y-1 @lg:grid-cols-2">
          <Fields rows={facts.slice(0, half)} />
          <Fields rows={facts.slice(half)} />
        </div>

        <div className="grid items-start gap-3 @xl:grid-cols-2">
          {titles.receivedFirst ? [received, sent] : [sent, received]}
        </div>

        {event.sqliteRecord && (
          <div className="space-y-2">
            <JsonView title="SQLite record" note="The locker_events row as it was when this event was handled." value={event.sqliteRecord} />
            <Button onClick={onOpenSqlite}>Open SQLite table</Button>
          </div>
        )}
      </div>
    </div>
  );
}

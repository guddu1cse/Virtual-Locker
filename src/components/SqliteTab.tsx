"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, RefreshCw, Search, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateClock, formatDuration } from "@/lib/telemetry";
import type { LockerEventRecord } from "@/services/browserSqlite";
import { Button, CopyButton, Empty, Fields, IconButton } from "./ui";

type Column = keyof LockerEventRecord;
type StatusFilter = "any" | LockerEventRecord["status"];

/** Column order puts what people look for first; all 12 columns are shown. */
const COLUMNS: Column[] = [
  "event_id", "locker_number", "open_type", "status", "opened_by", "open_ack_status", "close_ack_status",
  "opened_at", "closed_at", "open_ack_sent", "closed_ack_sent", "booking_id", "locker_id", "terminal_id", "created_at",
];
const TIMES = new Set<Column>(["opened_at", "closed_at", "created_at"]);
const NUMERIC = new Set<Column>(["locker_number", "open_ack_sent", "closed_ack_sent"]);
const ROW_LIMIT = 50;

function Status({ value }: { value: string }) {
  const tone =
    value === "OPENED" ? "border-door/60 text-door"
    : value === "OPENING" ? "border-ws/60 text-ws"
    : value === "FAILED" ? "border-fail/60 text-fail"
    : "border-line-strong text-muted";
  return <span className={cn("inline-block rounded-[3px] border px-1.5 text-[11px]", tone)}>{value}</span>;
}

function Cell({ column, value }: { column: Column; value: LockerEventRecord[Column] }) {
  if (value === null || value === undefined) return <span className="text-muted italic">NULL</span>;
  if (column === "status") return <Status value={String(value)} />;
  if (TIMES.has(column)) return <span title={String(value)}>{formatDateClock(Number(value))}</span>;
  return <>{String(value)}</>;
}

function RecordDetail({ record, onClose }: { record: LockerEventRecord; onClose: () => void }) {
  return (
    <section aria-label="Selected row" className="shrink-0 border-t-2 border-line-strong bg-panel xl:max-h-[50%] xl:overflow-y-auto">
      <header className="sticky top-0 flex min-h-10 items-center gap-2 border-b border-line bg-panel px-3">
        <h3 className="num min-w-0 flex-1 truncate text-xs font-semibold">{record.event_id}</h3>
        <CopyButton text={() => JSON.stringify(record, null, 2)} label="Copy row as JSON" />
        <IconButton label="Close row" onClick={onClose}><X className="size-4" /></IconButton>
      </header>
      <div className="grid gap-x-8 gap-y-1 p-3 @2xl:grid-cols-2">
        {[COLUMNS.slice(0, 8), COLUMNS.slice(8)].map((cols, i) => (
          <Fields key={i} rows={cols.map((c) => [c, (
            <span key={c}>
              <Cell column={c} value={record[c]} />
              {TIMES.has(c) && record[c] !== null && <span className="text-muted"> ({String(record[c])})</span>}
            </span>
          )])} />
        ))}
        {record.opened_at !== null && record.closed_at !== null && (
          <p className="text-xs text-muted">Door was open for <span className="num text-fg">{formatDuration(record.closed_at - record.opened_at)}</span>.</p>
        )}
      </div>
    </section>
  );
}

export default function SqliteTab({
  records, ready, onRefresh, onClear,
}: {
  records: LockerEventRecord[];
  ready: boolean;
  onRefresh: () => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("any");
  const [sort, setSort] = useState<{ column: Column; desc: boolean }>({ column: "created_at", desc: true });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => { onRefresh(); }, [onRefresh]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = records.filter((r) => (status === "any" || r.status === status) && (!q || Object.values(r).some((v) => String(v).toLowerCase().includes(q))));
    return list.sort((a, b) => {
      const x = a[sort.column], y = b[sort.column];
      if (x === y) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return (x < y ? -1 : 1) * (sort.desc ? -1 : 1);
    });
  }, [records, query, status, sort]);

  const selected = records.find((r) => r.event_id === selectedId);
  const sortBy = (column: Column) => setSort((s) => ({ column, desc: s.column === column ? !s.desc : true }));

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <div className="mr-1">
          <p className="num text-xs font-medium">locker_events</p>
          <p className="text-[11px] text-muted">{ready ? "sql.js, saved to IndexedDB" : "SQLite did not load, using localStorage"}</p>
        </div>
        <label className="ctl flex min-w-36 flex-1 max-sm:basis-full items-center gap-2 rounded border border-line-strong bg-ground px-2 focus-within:border-ws">
          <Search className="size-3.5 shrink-0 text-muted" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter any column" aria-label="Filter rows" className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-muted max-lg:text-base" />
        </label>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="ctl rounded border border-line-strong bg-panel px-1.5 text-xs">
          <option value="any">Any status</option>
          <option value="OPENING">OPENING</option>
          <option value="OPENED">OPENED</option>
          <option value="CLOSED">CLOSED</option>
          <option value="FAILED">FAILED</option>
        </select>
        <Button onClick={onRefresh}><RefreshCw className="size-3.5" /> Refresh</Button>
        {confirming ? (
          <div role="alertdialog" aria-label="Confirm clearing the table" className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-fail">Delete every row and the audit log?</span>
            <Button tone="danger" autoFocus onClick={() => { onClear(); setConfirming(false); setSelectedId(null); }}>Clear table</Button>
            <Button tone="quiet" onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        ) : (
          <Button tone="danger" disabled={records.length === 0} onClick={() => setConfirming(true)}><Trash2 className="size-3.5" /> Clear table</Button>
        )}
      </div>

      {records.length === 0 ? (
        <Empty title="No rows in locker_events">A row is added when the server opens a door over the WebSocket. The same event ID is never stored twice, which is how repeat commands are ignored.</Empty>
      ) : rows.length === 0 ? (
        <Empty title="No rows match"><Button onClick={() => { setQuery(""); setStatus("any"); }}>Clear filters</Button></Empty>
      ) : (
        <>
          {/* Wide panels: a real table with every column */}
          <div className="hidden min-h-0 flex-1 overflow-auto @lg:block">
            <table className="num w-full border-separate border-spacing-0 text-left text-xs whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-panel">
                <tr>
                  {COLUMNS.map((c) => (
                    <th key={c} scope="col" aria-sort={sort.column === c ? (sort.desc ? "descending" : "ascending") : "none"} className={cn("border-b border-line p-0 font-normal", c === "event_id" && "sticky left-0 bg-panel")}>
                      <button type="button" onClick={() => sortBy(c)} className={cn("flex w-full items-center gap-1 px-3 py-1.5 text-[11px] pointer-coarse:py-3 hover:text-fg", NUMERIC.has(c) && "justify-end", sort.column === c ? "text-fg" : "text-muted")}>
                        {c}
                        {sort.column === c && (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const on = r.event_id === selectedId;
                  return (
                    <tr key={r.event_id} onClick={() => setSelectedId(on ? null : r.event_id)} className={cn("group cursor-pointer", on ? "bg-raised" : "hover:bg-raised")}>
                      {COLUMNS.map((c) => (
                        <td key={c} className={cn("max-w-44 truncate border-b border-line px-3 py-1.5 pointer-coarse:py-2.5", NUMERIC.has(c) && "text-right", c === "event_id" && cn("sticky left-0 border-r", on ? "bg-raised" : "bg-ground group-hover:bg-raised"))}>
                          {c === "event_id" ? (
                            <button type="button" aria-expanded={on} title={r.event_id} className="hover:underline">{r.event_id.length > 14 ? `${r.event_id.slice(0, 8)}…${r.event_id.slice(-4)}` : r.event_id}</button>
                          ) : <Cell column={c} value={r[c]} />}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Narrow panels: one stacked block per row */}
          <ul className="@lg:hidden">
            {rows.map((r) => (
              <li key={r.event_id}>
                <button type="button" aria-expanded={r.event_id === selectedId} onClick={() => setSelectedId(r.event_id === selectedId ? null : r.event_id)} className={cn("w-full space-y-1 border-b border-line px-3 py-2.5 text-left text-xs", r.event_id === selectedId && "bg-raised")}>
                  <span className="flex items-center gap-2">
                    <span className="num font-medium">#{r.locker_number}</span>
                    <span className="num text-muted">{r.open_type}</span>
                    <span className="num ml-auto"><Status value={r.status} /></span>
                  </span>
                  <span className="num block truncate text-muted">{r.event_id}</span>
                  <span className="num block text-muted">
                    {r.opened_at ? formatDateClock(r.opened_at) : "Not opened"}{r.closed_at ? ` to ${formatDateClock(r.closed_at)}` : ", not closed"}
                  </span>
                </button>
                {selected && r.event_id === selectedId && <RecordDetail record={selected} onClose={() => setSelectedId(null)} />}
              </li>
            ))}
          </ul>
        </>
      )}

      {selected && <div className="contents @max-lg:hidden"><RecordDetail record={selected} onClose={() => setSelectedId(null)} /></div>}

      <p className="num mt-auto shrink-0 border-t border-line px-3 py-1 text-[11px] text-muted">
        {rows.length} of {records.length} rows{records.length >= ROW_LIMIT && `, latest ${ROW_LIMIT} only`}
      </p>
    </div>
  );
}

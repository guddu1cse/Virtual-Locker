"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { byteSize, formatBytes } from "@/lib/telemetry";
import { CopyButton, Segmented } from "./ui";

const pretty = (value: unknown) => JSON.stringify(value ?? {}, null, 2);

function Primitive({ value }: { value: unknown }) {
  if (typeof value === "string") return <span className="break-all text-[var(--syn-string)]">&quot;{value}&quot;</span>;
  if (typeof value === "number") return <span className="text-[var(--syn-number)]">{value}</span>;
  return <span className="text-[var(--syn-literal)]">{String(value)}</span>;
}

function Node({ name, value, depth }: { name?: string; value: unknown; depth: number }) {
  const [open, setOpen] = useState(depth < 3);
  const key = name !== undefined && <span className="text-[var(--syn-key)]">{name}: </span>;

  if (value === null || typeof value !== "object") {
    return <div className="pl-4">{key}<Primitive value={value} /></div>;
  }

  const isArray = Array.isArray(value);
  const entries = Object.entries(value);
  const [l, r] = isArray ? ["[", "]"] : ["{", "}"];
  if (entries.length === 0) return <div className="pl-4">{key}<span className="text-muted">{l}{r}</span></div>;

  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center rounded-[2px] text-left hover:bg-raised pointer-coarse:min-h-10">
        <ChevronRight className={cn("size-3 w-4 shrink-0 text-muted transition-transform", open && "rotate-90")} />
        {key || <span className="text-muted">{isArray ? "array" : "object"}&nbsp;</span>}
        <span className="text-muted">{l}{!open && `…${r}`} {entries.length} {entries.length === 1 ? (isArray ? "item" : "key") : isArray ? "items" : "keys"}</span>
      </button>
      {open && (
        <div className="ml-[7px] border-l border-line pl-1.5">
          {entries.map(([k, v]) => <Node key={k} name={k} value={v} depth={depth + 1} />)}
        </div>
      )}
    </div>
  );
}

/** A titled payload with size, copy, and tree or raw rendering. */
export default function JsonView({ title, note, value, tone }: { title: string; note?: string; value: unknown; tone?: "fail" }) {
  const [mode, setMode] = useState<"tree" | "raw">("tree");
  const empty = value === undefined || value === null;
  return (
    <section className={cn("flex min-w-0 flex-col rounded border bg-ground", tone === "fail" ? "border-fail/50" : "border-line")}>
      <header className="flex min-h-9 flex-wrap items-center gap-x-2 border-b border-line pr-1 pl-3">
        <h4 className="text-xs font-semibold">{title}</h4>
        <span className="num text-[11px] text-muted">{empty ? "empty" : formatBytes(byteSize(value))}</span>
        <div className="ml-auto flex items-center">
          {!empty && (
            <>
              <Segmented label={`${title} format`} value={mode} onChange={setMode} options={[{ id: "tree", label: "Tree" }, { id: "raw", label: "Raw" }]} className="border-transparent" />
              <CopyButton text={() => pretty(value)} label={`Copy ${title.toLowerCase()}`} />
            </>
          )}
        </div>
      </header>
      {note && <p className="px-3 pt-2 text-[11px] text-muted">{note}</p>}
      <div className="num max-h-80 overflow-auto px-2 py-2 text-xs leading-5">
        {empty ? (
          <p className="px-1 text-muted">Nothing was recorded.</p>
        ) : mode === "tree" ? (
          <Node value={value} depth={0} />
        ) : (
          <pre className="px-1 break-all whitespace-pre-wrap">{pretty(value)}</pre>
        )}
      </div>
    </section>
  );
}

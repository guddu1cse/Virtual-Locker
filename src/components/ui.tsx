"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { HEALTH_LABEL, type Health } from "@/lib/telemetry";

/* ── Hooks ──────────────────────────────────────────────────── */

/** Wall clock that re-renders on a steady tick. */
export function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    [query]
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/* ── Controls ───────────────────────────────────────────────── */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "default" | "primary" | "door" | "danger" | "quiet";
};

export function Button({ tone = "default", className, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "ctl inline-flex shrink-0 items-center justify-center gap-1.5 rounded border px-2.5 text-xs font-medium whitespace-nowrap",
        "disabled:cursor-not-allowed disabled:opacity-45",
        tone === "default" && "border-line-strong bg-panel text-fg enabled:hover:bg-raised",
        tone === "primary" && "border-fg bg-fg text-ground enabled:hover:opacity-90",
        tone === "door" && "border-door bg-door text-on-door enabled:hover:opacity-90",
        tone === "danger" && "border-fail/60 bg-panel text-fail enabled:hover:bg-fail/10",
        tone === "quiet" && "border-transparent text-muted enabled:hover:bg-raised enabled:hover:text-fg",
        className
      )}
      {...props}
    />
  );
}

export function IconButton({ label, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "ctl-square inline-flex shrink-0 items-center justify-center rounded text-muted enabled:hover:bg-raised enabled:hover:text-fg disabled:opacity-40",
        className
      )}
      {...props}
    />
  );
}

export function Segmented<T extends string>({
  label, options, value, onChange, className,
}: {
  label: string;
  options: { id: T; label: React.ReactNode; title?: string }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex shrink-0 rounded border border-line-strong bg-ground p-px", className)}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          title={o.title}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "inline-flex h-6 items-center gap-1.5 rounded-[3px] px-2 text-xs whitespace-nowrap max-lg:h-10 max-lg:px-3 pointer-coarse:h-10",
            value === o.id ? "bg-raised font-medium text-fg" : "text-muted hover:text-fg"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PowerSwitch({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={onToggle}
      className="flex size-10 shrink-0 items-center justify-center lg:h-8"
    >
      <span className={cn("flex h-4 w-7 items-center rounded-full border px-0.5 transition-colors", on ? "border-ok bg-ok/25" : "border-line-strong bg-ground")}>
        <span className={cn("size-2.5 rounded-full transition-transform", on ? "translate-x-2.75 bg-ok" : "bg-faint")} />
      </span>
    </button>
  );
}

export function CopyButton({ text, label, showLabel = false, className }: { text: () => string; label: string; showLabel?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(text());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const Icon = copied ? Check : Copy;
  const said = copied ? "Copied" : label;
  return showLabel ? (
    <Button tone="quiet" onClick={copy} className={className}>
      <Icon className={cn("size-3.5", copied && "text-ok")} /> {said}
    </Button>
  ) : (
    <IconButton label={said} onClick={copy} className={className}>
      <Icon className={cn("size-3.5", copied && "text-ok")} />
    </IconButton>
  );
}

/* ── Status ─────────────────────────────────────────────────── */

/** Shape carries the state as well as colour, so it survives colour blindness and greyscale. */
export function HealthMark({ health, className }: { health: Health; className?: string }) {
  return (
    <svg viewBox="0 0 12 12" role="img" aria-label={HEALTH_LABEL[health]} className={cn("size-3 shrink-0", className)}>
      <title>{HEALTH_LABEL[health]}</title>
      {health === "ok" && <circle cx="6" cy="6" r="4.5" className="fill-ok" />}
      {health === "degraded" && <path d="M6 1 11.5 11H.5Z" className="fill-warn" />}
      {health === "failing" && <path d="M2 2 10 10M10 2 2 10" className="stroke-fail" strokeWidth="2.5" strokeLinecap="round" />}
      {health === "starting" && <circle cx="6" cy="6" r="4" fill="none" className="stroke-ws" strokeWidth="2" strokeDasharray="4 2.3" />}
      {health === "off" && <circle cx="6" cy="6" r="4" fill="none" className="stroke-faint" strokeWidth="1.5" />}
    </svg>
  );
}

export function SourceTag({ source }: { source?: string }) {
  const ws = source === "WEBSOCKET";
  return (
    <span className={cn("num inline-flex h-4.5 w-10 shrink-0 items-center justify-center rounded-[3px] border text-[11px]", ws ? "border-ws/50 text-ws" : "border-line-strong text-muted")}>
      {ws ? "WS" : "HTTP"}
    </span>
  );
}

export function ResultTag({ ok }: { ok: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", ok ? "text-ok" : "font-medium text-fail")}>
      <span aria-hidden>{ok ? "✓" : "✕"}</span>
      {ok ? "OK" : "Failed"}
    </span>
  );
}

/* ── Layout pieces ──────────────────────────────────────────── */

export function Stat({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: "ok" | "warn" | "fail" | "door" | "ws" }) {
  return (
    <div className="min-w-0 px-3 py-2 max-sm:py-1.5">
      <dt className="truncate text-[11px] text-muted">{label}</dt>
      <dd className={cn(
        "num truncate text-sm font-medium max-sm:text-[13px]",
        tone === "ok" && "text-ok", tone === "warn" && "text-warn", tone === "fail" && "text-fail", tone === "door" && "text-door", tone === "ws" && "text-ws"
      )}>
        {value}
      </dd>
      {note && <dd className="truncate text-[11px] text-muted">{note}</dd>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 px-4 py-8">
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-prose text-muted">{children}</div>}
    </div>
  );
}

/** Label/value pairs, monospace values that wrap instead of overflowing. */
export function Fields({ rows, className }: { rows: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] content-start gap-x-4 gap-y-1 text-xs", className)}>
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="num break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h3 className="text-xs font-semibold">{children}</h3>
      {aside && <div className="text-[11px] text-muted">{aside}</div>}
    </div>
  );
}

/** Side panel for small screens. A native modal dialog, so focus is trapped, Escape closes it and focus returns. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="m-0 h-dvh max-h-none w-[min(100%,22rem)] max-w-none border-r border-line-strong bg-panel p-0 text-fg backdrop:bg-black/50"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-line pr-1 pl-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <IconButton label={`Close ${title.toLowerCase()}`} onClick={onClose}><X className="size-4" /></IconButton>
        </div>
        {children}
      </div>
    </dialog>
  );
}

"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { formatInterval } from "@/lib/telemetry";

const MIN = 500;
const MAX = 30000;
const PRESETS = [500, 1000, 5000, 10000, 30000];

/**
 * Heartbeat interval. Typing edits a draft; Enter or leaving the field applies it
 * through the same handler and limits as before.
 */
export default function IntervalControl({ valueMs, onChange }: { valueMs: number; onChange: (val: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const id = useId();

  const parsed = draft === null ? valueMs : parseInt(draft, 10);
  const invalid = isNaN(parsed) || parsed < MIN || parsed > MAX;
  const dirty = draft !== null && parsed !== valueMs;

  const apply = () => {
    if (draft !== null && !invalid) onChange(draft);
    if (!invalid) setDraft(null);
  };

  return (
    <div
      className="relative"
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        apply();
        setDraft(null);
        setOpen(false);
      }}
    >
      <div className={cn("ctl flex items-center gap-2 rounded border bg-panel pr-2 pl-2.5", invalid ? "border-fail" : open ? "border-ws" : "border-line-strong")}>
        <label htmlFor={id} className="text-xs whitespace-nowrap text-muted">Heartbeat every</label>
        <input
          id={id}
          type="number"
          min={MIN}
          max={MAX}
          step={500}
          value={draft ?? valueMs}
          aria-invalid={invalid}
          aria-describedby={`${id}-help`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") apply();
            if (e.key === "Escape") setDraft(null);
          }}
          className="num w-12 [appearance:textfield] bg-transparent text-right text-xs font-medium outline-none max-lg:flex-1 max-lg:text-base [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="num text-xs text-muted">ms</span>
      </div>

      {open && (
        <div className="absolute top-full right-0 z-30 mt-1 w-64 rounded border border-line-strong bg-panel p-2 max-lg:left-0 max-lg:w-auto">
          <div className="flex gap-1" role="group" aria-label="Interval presets">
            {PRESETS.map((ms) => (
              <button
                key={ms}
                type="button"
                aria-pressed={valueMs === ms}
                onClick={() => { onChange(String(ms)); setDraft(null); }}
                className={cn("num ctl flex-1 rounded border text-xs", valueMs === ms ? "border-fg bg-raised" : "border-line text-muted hover:text-fg")}
              >
                {formatInterval(ms)}
              </button>
            ))}
          </div>
          <p id={`${id}-help`} className={cn("mt-2 text-[11px]", invalid ? "text-fail" : "text-muted")}>
            {invalid ? "Enter a value from 500 to 30000 ms." : dirty ? "Press Enter to apply." : "Applies to every terminal that is on."}
          </p>
        </div>
      )}
    </div>
  );
}

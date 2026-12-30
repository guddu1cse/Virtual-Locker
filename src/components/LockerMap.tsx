"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Monitor } from "lucide-react";
import { cn } from "@/lib/utils";
import { LOCKER_STATUS_SHORT, formatClock, formatDuration } from "@/lib/telemetry";
import type { LockerState } from "@/services/lockerService";
import { Button, CopyButton, Fields, useNow } from "./ui";

const LockerCell = memo(function LockerCell({ locker, selected, dense, now, onSelect }: { locker: LockerState; selected: boolean; dense: boolean; now: number; onSelect: (id: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const open = locker.isDoorOpen;

  // Bring a door into view the moment it opens, but do not jump to doors that were open already.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    wasOpen.current = open;
  }, [open]);

  const area = {
    gridRow: `${locker.row + 1} / span ${locker.rowSpan}`,
    gridColumn: `${locker.col + 1} / span ${locker.colSpan}`,
  };

  if (locker.isScreen) {
    return (
      <div style={area} className="flex flex-col items-center justify-center gap-1 rounded-[3px] border border-dashed border-line-strong text-[11px] text-muted">
        <Monitor className="size-4" /> Screen
      </div>
    );
  }

  const occupied = locker.status === "OCCUPIED";
  return (
    <button
      ref={ref}
      type="button"
      style={area}
      aria-pressed={selected}
      title={`${locker.lockerName}: ${open ? "door open" : "door closed"}, ${locker.status}`}
      onClick={() => onSelect(locker.id)}
      className={cn(
        "flex min-w-0 flex-col items-start justify-between overflow-hidden rounded-[3px] border text-left",
        dense ? "px-1.5 py-1" : "p-2",
        open ? "border-door bg-door/15" : occupied ? "border-line-strong bg-raised" : "border-line bg-panel hover:border-line-strong",
        selected && "outline-2 outline-offset-1 outline-fg"
      )}
    >
      <span className="flex w-full items-baseline justify-between gap-1">
        <span className={cn("num truncate font-medium", dense ? "text-[11px] sm:text-xs" : "text-[13px]", open && "text-door")}>{locker.lockerName}</span>
        <span className={cn("text-[11px] text-muted", dense && "hidden @lg:inline")}>{locker.size}</span>
      </span>
      <span className={cn("w-full truncate text-[11px]", open ? "num text-door" : occupied ? "text-fg" : "text-muted")}>
        {open ? formatDuration(now - (locker.openedAt ?? now)) : LOCKER_STATUS_SHORT[locker.status]}
      </span>
    </button>
  );
});

/** The cabinet as it is physically laid out, with every open door listed underneath. */
export default function LockerMap({
  lockers, openLockers, isOn, onClose, onCloseAll, onShowTraffic,
}: {
  lockers: LockerState[];
  openLockers: LockerState[];
  isOn: boolean;
  onClose: (id: string) => void;
  onCloseAll: () => void;
  onShowTraffic: (lockerName: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const now = useNow(1000);
  const maxCol = useMemo(() => Math.max(...lockers.map((l) => l.col + l.colSpan), 4), [lockers]);
  const dense = maxCol > 6;
  const selected = lockers.find((l) => l.id === selectedId);
  const usable = lockers.length - lockers.filter((l) => l.isScreen).length;

  return (
    <section aria-label="Lockers" className="@container flex min-h-0 flex-1 flex-col">
      <header className="flex min-h-10 shrink-0 items-center gap-3 border-b border-line px-3">
        <h3 className="text-xs font-semibold">Lockers</h3>
        <p className="text-xs text-muted tabular-nums">{usable - openLockers.length} closed</p>
        <p className={cn("text-xs tabular-nums", openLockers.length ? "font-medium text-door" : "text-muted")}>{openLockers.length} open</p>
        {openLockers.length > 0 && (
          <Button tone="door" className="ml-auto" disabled={!isOn} onClick={onCloseAll}>Close all doors ({openLockers.length})</Button>
        )}
      </header>

      <div className="min-h-0 flex-1 p-3 xl:overflow-auto">
        <div
          className="mx-auto grid w-full gap-1"
          style={{ gridTemplateColumns: `repeat(${maxCol}, minmax(0, 1fr))`, gridAutoRows: dense ? "minmax(42px, auto)" : "minmax(64px, auto)", maxWidth: `${maxCol * (dense ? 84 : 150)}px` }}
        >
          {lockers.map((l) => (
            <LockerCell key={l.id} locker={l} selected={l.id === selectedId} dense={dense} now={l.isDoorOpen ? now : 0} onSelect={(id) => setSelectedId(id === selectedId ? null : id)} />
          ))}
        </div>
      </div>

      {openLockers.length > 0 && (
        <div className="shrink-0 border-t border-line bg-panel max-xl:sticky max-xl:bottom-0">
          <ul className="max-h-44 divide-y divide-line overflow-y-auto">
            {openLockers.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-3 py-1.5">
                <span className="num text-[13px] font-medium text-door">{l.lockerName}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted">
                  open <span className="num text-fg">{formatDuration(now - (l.openedAt ?? now))}</span>, {LOCKER_STATUS_SHORT[l.status].toLowerCase()}
                </span>
                <Button disabled={!isOn} onClick={() => onClose(l.id)} title={isOn ? "Closes the door and sends the closed acknowledgement" : "Turn the terminal on first"}>Close door</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {selected && (
        <div className="shrink-0 space-y-2 border-t border-line bg-panel p-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="num text-[13px] font-semibold">{selected.lockerName}</h4>
            <div className="flex items-center gap-1">
              <CopyButton text={() => selected.id} label="Copy locker ID" />
              <Button onClick={() => onShowTraffic(selected.lockerName)}>Show traffic</Button>
            </div>
          </div>
          <Fields rows={[
            ["Status", selected.status],
            ["Door", selected.isDoorOpen ? `Open since ${selected.openedAt ? formatClock(selected.openedAt) : "–"}` : "Closed"],
            ["Number / size", `${selected.lockerNumber} / ${selected.size}`],
            ["Position", `row ${selected.row}, col ${selected.col}, ${selected.rowSpan}×${selected.colSpan}`],
            ["Locker ID", selected.id],
          ]} />
        </div>
      )}
    </section>
  );
}

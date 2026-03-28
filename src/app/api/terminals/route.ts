import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    const { rows: terminals } = await pool.query(
      `SELECT id, terminal_code, loc_pin, active_connection FROM terminals ORDER BY created_at`
    );

    const { rows: lockers } = await pool.query(
      `SELECT l.id, l.terminal_id, l.locker_number, l.locker_name,
              l."row", l."col", l.rowspan, l.colspan, l.category_id,
              COALESCE(lc.size, 'S') AS size
       FROM lockers l
       LEFT JOIN locker_categories lc ON l.category_id = lc.id
       ORDER BY l.locker_number`
    );

    const lockersByTerminal = new Map<string, typeof lockers>();
    for (const locker of lockers) {
      const tid = locker.terminal_id;
      if (!lockersByTerminal.has(tid)) lockersByTerminal.set(tid, []);
      lockersByTerminal.get(tid)!.push(locker);
    }

    const result = terminals.map((t) => ({
      id: t.id,
      terminalCode: t.terminal_code,
      locPin: t.loc_pin,
      activeConnection: t.active_connection,
      lockers: (lockersByTerminal.get(t.id) || []).map((l) => ({
        id: l.id,
        lockerNumber: l.locker_number,
        lockerName: l.locker_name,
        row: l.row ?? 0,
        col: l.col ?? 0,
        rowSpan: l.rowspan ?? 1,
        colSpan: l.colspan ?? 1,
        size: l.size,
        isScreen: l.size === "SC",
      })),
    }));

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to fetch terminals:", error);
    return NextResponse.json(
      { error: "Failed to fetch terminals from database" },
      { status: 500 }
    );
  }
}

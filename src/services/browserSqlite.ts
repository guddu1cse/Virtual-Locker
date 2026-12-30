/**
 * Browser-Native SQLite Database for Virtual Terminal
 *
 * Uses sql.js (WebAssembly SQLite) with IndexedDB binary persistence.
 * Implements the same schema, 2-step claim lifecycle (OPENING -> OPENED/FAILED -> CLOSED),
 * ACK handshake tracking (PENDING -> NOTED), 7-day pruning, and idempotence enforcement
 * as the physical Tuckit kiosk hardware (TouchScreenApp & TuckitMock).
 */

export type LockerEventStatus = "OPENING" | "OPENED" | "CLOSED" | "FAILED";
export type AckHandshakeStatus = "PENDING" | "NOTED";

export interface LockerEventRecord {
  event_id: string;
  terminal_id: string;
  locker_id: string;
  locker_number: number;
  booking_id: string | null;
  open_type: string;
  status: LockerEventStatus;
  opened_by: string;
  opened_at: number | null;
  closed_at: number | null;
  open_ack_sent: number;
  closed_ack_sent: number;
  open_ack_status: AckHandshakeStatus;
  close_ack_status: AckHandshakeStatus;
  created_at: number;
}

export interface AuditRecord {
  id: number;
  event_type: string;
  details: string;
  timestamp: number;
}

const IDB_NAME = "TuckitVirtualTerminalDB";
const IDB_STORE = "sqlite_binary";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// Helper for IndexedDB persistence of raw SQLite binary
async function saveSqliteBinary(terminalId: string, data: Uint8Array): Promise<void> {
  if (typeof window === "undefined") return;
  return new Promise((resolve) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(data, `db_${terminalId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    };
    req.onerror = () => resolve();
  });
}

async function loadSqliteBinary(terminalId: string): Promise<Uint8Array | null> {
  if (typeof window === "undefined") return null;
  return new Promise((resolve) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, "readonly");
      const getReq = tx.objectStore(IDB_STORE).get(`db_${terminalId}`);
      getReq.onsuccess = () => {
        resolve(getReq.result instanceof Uint8Array ? getReq.result : null);
      };
      getReq.onerror = () => resolve(null);
    };
    req.onerror = () => resolve(null);
  });
}

function normalizeRecord(raw: Record<string, unknown>): LockerEventRecord {
  return {
    event_id: String(raw.event_id ?? ""),
    terminal_id: String(raw.terminal_id ?? ""),
    locker_id: String(raw.locker_id ?? ""),
    locker_number: Number(raw.locker_number ?? 0),
    booking_id: raw.booking_id ? String(raw.booking_id) : null,
    open_type: String(raw.open_type ?? "STORE"),
    status: (raw.status as LockerEventStatus) || "OPENED",
    opened_by: String(raw.opened_by ?? "VIRTUAL_WS"),
    opened_at: raw.opened_at !== null && raw.opened_at !== undefined ? Number(raw.opened_at) : null,
    closed_at: raw.closed_at !== null && raw.closed_at !== undefined ? Number(raw.closed_at) : null,
    open_ack_sent: Number(raw.open_ack_sent ?? 0),
    closed_ack_sent: Number(raw.closed_ack_sent ?? 0),
    open_ack_status: (raw.open_ack_status as AckHandshakeStatus) || (Number(raw.open_ack_sent) ? "NOTED" : "PENDING"),
    close_ack_status: (raw.close_ack_status as AckHandshakeStatus) || (Number(raw.closed_ack_sent) ? "NOTED" : "PENDING"),
    created_at: Number(raw.created_at ?? Date.now()),
  };
}

export class BrowserSqliteManager {
  private terminalId: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private db: any = null;
  private initPromise: Promise<void> | null = null;
  private isWasmReady = false;

  // In-memory mirror / fallback if sql.js fails or while WASM is loading
  private memoryEvents: Map<string, LockerEventRecord> = new Map();

  constructor(terminalId: string) {
    this.terminalId = terminalId;
    this.initPromise = this.init();
  }

  async init(): Promise<void> {
    if (typeof window === "undefined") return;

    try {
      const initSqlJs = (await import("sql.js")).default;
      const SQL = await initSqlJs({
        locateFile: (file: string) => `/${file}`,
      });

      const existingBinary = await loadSqliteBinary(this.terminalId);
      if (existingBinary && existingBinary.length > 0) {
        this.db = new SQL.Database(existingBinary);
        console.log(`[BrowserSQLite] Loaded existing database for ${this.terminalId} (${existingBinary.length} bytes)`);
      } else {
        this.db = new SQL.Database();
        console.log(`[BrowserSQLite] Initialized new SQLite database in WebAssembly for ${this.terminalId}`);
      }

      this.createTables();
      this.cleanOldEvents();
      this.isWasmReady = true;
      this.syncFromDbToMemory();
    } catch (err) {
      console.warn(`[BrowserSQLite] WASM SQLite initialization notice, using local memory fallback:`, err);
      this.loadFromLocalStorageFallback();
      this.cleanOldEventsMemory();
    }
  }

  private createTables() {
    if (!this.db) return;
    this.db.run(`
      CREATE TABLE IF NOT EXISTS device_config (
        key TEXT PRIMARY KEY,
        value TEXT
      );

      CREATE TABLE IF NOT EXISTS locker_events (
        event_id TEXT PRIMARY KEY,
        terminal_id TEXT NOT NULL,
        locker_id TEXT NOT NULL,
        locker_number INTEGER NOT NULL,
        booking_id TEXT,
        open_type TEXT NOT NULL,
        status TEXT NOT NULL,
        opened_by TEXT DEFAULT 'VIRTUAL_WS',
        opened_at INTEGER,
        closed_at INTEGER,
        open_ack_sent INTEGER DEFAULT 0,
        closed_ack_sent INTEGER DEFAULT 0,
        open_ack_status TEXT DEFAULT 'PENDING',
        close_ack_status TEXT DEFAULT 'PENDING',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        details TEXT,
        timestamp INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_locker_status ON locker_events(locker_id, status);
      CREATE INDEX IF NOT EXISTS idx_locker_number_status ON locker_events(locker_number, status);
    `);

    // Migrate older IndexedDB databases smoothly
    try {
      const info = this.db.exec("PRAGMA table_info(locker_events)");
      const existingCols = new Set<string>();
      if (info && info.length > 0 && info[0].values) {
        for (const row of info[0].values) {
          existingCols.add(String(row[1]));
        }
      }
      if (!existingCols.has("opened_by")) {
        this.db.run("ALTER TABLE locker_events ADD COLUMN opened_by TEXT DEFAULT 'VIRTUAL_WS'");
      }
      if (!existingCols.has("open_ack_status")) {
        this.db.run("ALTER TABLE locker_events ADD COLUMN open_ack_status TEXT DEFAULT 'PENDING'");
      }
      if (!existingCols.has("close_ack_status")) {
        this.db.run("ALTER TABLE locker_events ADD COLUMN close_ack_status TEXT DEFAULT 'PENDING'");
      }
    } catch (e) {
      console.warn("[BrowserSQLite] Migration check notice:", e);
    }

    this.persist();
  }

  /**
   * Purge events older than 7 days to prevent unbounded SQLite growth (matches physical kiosk).
   */
  cleanOldEvents() {
    if (!this.db) return;
    try {
      const cutoff = Date.now() - SEVEN_DAYS_MS;
      this.db.run("DELETE FROM locker_events WHERE created_at < ?", [cutoff]);
      this.db.run("DELETE FROM sync_audit_log WHERE timestamp < ?", [cutoff]);
      this.persist();
    } catch (e) {
      console.error("[BrowserSQLite] Error cleaning old events:", e);
    }
  }

  private cleanOldEventsMemory() {
    const cutoff = Date.now() - SEVEN_DAYS_MS;
    let changed = false;
    for (const [id, ev] of this.memoryEvents.entries()) {
      if (ev.created_at < cutoff) {
        this.memoryEvents.delete(id);
        changed = true;
      }
    }
    if (changed) this.saveToLocalStorageFallback();
  }

  private persist() {
    if (!this.db || typeof window === "undefined") return;
    try {
      const binary = this.db.export();
      saveSqliteBinary(this.terminalId, binary);
    } catch (e) {
      console.error("[BrowserSQLite] Failed to export SQLite binary:", e);
    }
  }

  private syncFromDbToMemory() {
    if (!this.db) return;
    try {
      const res = this.db.exec("SELECT * FROM locker_events");
      if (res && res.length > 0 && res[0].values) {
        const cols = res[0].columns;
        for (const row of res[0].values) {
          const obj: Record<string, unknown> = {};
          cols.forEach((col: string, idx: number) => {
            obj[col] = row[idx];
          });
          const rec = normalizeRecord(obj);
          this.memoryEvents.set(rec.event_id, rec);
        }
      }
    } catch (e) {
      console.error("[BrowserSQLite] Sync to memory error:", e);
    }
  }

  private loadFromLocalStorageFallback() {
    try {
      const raw = localStorage.getItem(`vt_events_${this.terminalId}`);
      if (raw) {
        const list = JSON.parse(raw);
        for (const ev of list) {
          const rec = normalizeRecord(ev);
          this.memoryEvents.set(rec.event_id, rec);
        }
      }
    } catch {}
  }

  private saveToLocalStorageFallback() {
    try {
      const list = Array.from(this.memoryEvents.values());
      localStorage.setItem(`vt_events_${this.terminalId}`, JSON.stringify(list));
    } catch {}
  }

  getEventById(eventId: string): LockerEventRecord | null {
    if (!eventId) return null;
    if (this.db) {
      try {
        const stmt = this.db.prepare("SELECT * FROM locker_events WHERE event_id = ?");
        stmt.bind([eventId]);
        if (stmt.step()) {
          const row = normalizeRecord(stmt.getAsObject() as Record<string, unknown>);
          stmt.free();
          return row;
        }
        stmt.free();
      } catch (e) {
        console.error("[BrowserSQLite] Query error:", e);
      }
    }
    return this.memoryEvents.get(eventId) || null;
  }

  /**
   * Atomic 2-step claim (matches TouchScreenApp LockerEventSqliteManager.tryClaimEvent):
   * Inserts row in status='OPENING' if absent. Returns { claimed: false, event } if duplicate.
   */
  async tryClaimEvent(
    eventId: string,
    lockerId: string,
    lockerNumber: number,
    openType: string,
    bookingId?: string,
    openedBy: string = "VIRTUAL_WS"
  ): Promise<{ claimed: boolean; event: LockerEventRecord }> {
    if (this.initPromise) await this.initPromise;

    const existing = this.getEventById(eventId);
    if (existing) {
      return { claimed: false, event: existing };
    }

    const now = Date.now();
    const newRecord: LockerEventRecord = {
      event_id: eventId,
      terminal_id: this.terminalId,
      locker_id: lockerId,
      locker_number: lockerNumber,
      booking_id: bookingId || null,
      open_type: openType,
      status: "OPENING",
      opened_by: openedBy,
      opened_at: null,
      closed_at: null,
      open_ack_sent: 0,
      closed_ack_sent: 0,
      open_ack_status: "PENDING",
      close_ack_status: "PENDING",
      created_at: now,
    };

    if (this.db) {
      try {
        this.db.run(
          `INSERT OR IGNORE INTO locker_events (
            event_id, terminal_id, locker_id, locker_number, booking_id,
            open_type, status, opened_by, opened_at, closed_at,
            open_ack_sent, closed_ack_sent, open_ack_status, close_ack_status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newRecord.event_id,
            newRecord.terminal_id,
            newRecord.locker_id,
            newRecord.locker_number,
            newRecord.booking_id,
            newRecord.open_type,
            newRecord.status,
            newRecord.opened_by,
            newRecord.opened_at,
            newRecord.closed_at,
            newRecord.open_ack_sent,
            newRecord.closed_ack_sent,
            newRecord.open_ack_status,
            newRecord.close_ack_status,
            newRecord.created_at,
          ]
        );
        this.logAudit("EVENT_CLAIMED", `Locker #${lockerNumber} claimed via ${openedBy} (${openType}, Event: ${eventId})`);
        this.persist();
      } catch (err) {
        console.error("[BrowserSQLite] INSERT error:", err);
      }
    }

    this.memoryEvents.set(eventId, newRecord);
    this.saveToLocalStorageFallback();

    return { claimed: true, event: newRecord };
  }

  async markOpened(eventId: string): Promise<LockerEventRecord | null> {
    if (this.initPromise) await this.initPromise;
    const now = Date.now();
    if (this.db) {
      try {
        this.db.run(
          `UPDATE locker_events SET status = 'OPENED', opened_at = ?, open_ack_sent = 1 WHERE event_id = ?`,
          [now, eventId]
        );
        this.logAudit("DOOR_OPENED", `Event ${eventId} marked OPENED`);
        this.persist();
      } catch (e) {
        console.error("[BrowserSQLite] markOpened error:", e);
      }
    }
    const ev = this.memoryEvents.get(eventId);
    if (ev) {
      ev.status = "OPENED";
      ev.opened_at = now;
      ev.open_ack_sent = 1;
      this.saveToLocalStorageFallback();
      return { ...ev };
    }
    return this.getEventById(eventId);
  }

  async markFailed(eventId: string, reason?: string): Promise<LockerEventRecord | null> {
    if (this.initPromise) await this.initPromise;
    if (this.db) {
      try {
        this.db.run(
          `UPDATE locker_events SET status = 'FAILED', open_ack_sent = 1 WHERE event_id = ?`,
          [eventId]
        );
        this.logAudit("DOOR_OPEN_FAILED", `Event ${eventId} FAILED${reason ? `: ${reason}` : ""}`);
        this.persist();
      } catch (e) {
        console.error("[BrowserSQLite] markFailed error:", e);
      }
    }
    const ev = this.memoryEvents.get(eventId);
    if (ev) {
      ev.status = "FAILED";
      ev.open_ack_sent = 1;
      this.saveToLocalStorageFallback();
      return { ...ev };
    }
    return this.getEventById(eventId);
  }

  async markOpenAckNoted(eventId: string): Promise<void> {
    if (this.initPromise) await this.initPromise;
    if (this.db) {
      try {
        this.db.run(
          `UPDATE locker_events SET open_ack_status = 'NOTED', open_ack_sent = 1 WHERE event_id = ?`,
          [eventId]
        );
        this.persist();
      } catch (e) {
        console.error("[BrowserSQLite] markOpenAckNoted error:", e);
      }
    }
    const ev = this.memoryEvents.get(eventId);
    if (ev) {
      ev.open_ack_status = "NOTED";
      ev.open_ack_sent = 1;
      this.saveToLocalStorageFallback();
    }
  }

  async markCloseAckNoted(eventId: string): Promise<void> {
    if (this.initPromise) await this.initPromise;
    if (this.db) {
      try {
        this.db.run(
          `UPDATE locker_events SET close_ack_status = 'NOTED', closed_ack_sent = 1 WHERE event_id = ?`,
          [eventId]
        );
        this.persist();
      } catch (e) {
        console.error("[BrowserSQLite] markCloseAckNoted error:", e);
      }
    }
    const ev = this.memoryEvents.get(eventId);
    if (ev) {
      ev.close_ack_status = "NOTED";
      ev.closed_ack_sent = 1;
      this.saveToLocalStorageFallback();
    }
  }

  /**
   * Idempotent Record Close Event:
   * Sets status = 'CLOSED' and records closed_at timestamp.
   * Drops duplicate close events if already CLOSED.
   */
  async recordCloseEvent(eventId: string): Promise<{ success: boolean; event?: LockerEventRecord }> {
    if (this.initPromise) await this.initPromise;

    const targetEvent = this.getEventById(eventId);
    if (!targetEvent) return { success: false };

    if (targetEvent.status === "CLOSED") {
      return { success: false, event: targetEvent };
    }

    const now = Date.now();
    targetEvent.status = "CLOSED";
    targetEvent.closed_at = now;
    targetEvent.closed_ack_sent = 1;

    if (this.db) {
      try {
        this.db.run(
          `UPDATE locker_events SET status = 'CLOSED', closed_at = ?, closed_ack_sent = 1 WHERE event_id = ?`,
          [now, eventId]
        );
        this.logAudit("DOOR_CLOSE_UPDATE", `Locker #${targetEvent.locker_number} door closed (Event: ${eventId})`);
        this.persist();
      } catch (err) {
        console.error("[BrowserSQLite] UPDATE error:", err);
      }
    }

    this.memoryEvents.set(eventId, targetEvent);
    this.saveToLocalStorageFallback();

    return { success: true, event: targetEvent };
  }

  /**
   * Check if event was already opened (used by heartbeat fallback dedupe, matching TuckitMock).
   */
  isEventAlreadyOpened(eventId: string): boolean {
    const ev = this.getEventById(eventId);
    if (!ev) return false;
    return ev.status === "OPENING" || ev.status === "OPENED" || ev.status === "CLOSED";
  }

  /**
   * Check if locker was recently opened within N seconds (matching TuckitMock & TouchScreenApp).
   */
  isLockerRecentlyOpened(lockerNumber: number, withinSeconds: number = 60): boolean {
    const cutoff = Date.now() - withinSeconds * 1000;
    if (this.db) {
      try {
        const stmt = this.db.prepare(
          "SELECT COUNT(*) AS cnt FROM locker_events WHERE locker_number = ? AND status IN ('OPENING', 'OPENED') AND opened_at >= ?"
        );
        stmt.bind([lockerNumber, cutoff]);
        if (stmt.step()) {
          const row = stmt.getAsObject() as { cnt?: number };
          stmt.free();
          return Number(row.cnt ?? 0) > 0;
        }
        stmt.free();
      } catch {}
    }
    for (const ev of this.memoryEvents.values()) {
      if (
        ev.locker_number === lockerNumber &&
        (ev.status === "OPENING" || ev.status === "OPENED") &&
        (ev.opened_at ?? 0) >= cutoff
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns events whose open or close ACK has not yet been confirmed NOTED by the server.
   * Flushed automatically on WebSocket reconnect (matching TouchScreenApp).
   */
  getPendingUnacknowledgedEvents(): LockerEventRecord[] {
    const all = this.getAllEvents(200);
    return all.filter(
      (ev) =>
        (ev.open_ack_status !== "NOTED" && (ev.status === "OPENED" || ev.status === "CLOSED")) ||
        (ev.status === "CLOSED" && ev.close_ack_status !== "NOTED")
    );
  }

  /**
   * Find active open event for a locker
   */
  getActiveOpenEventForLocker(lockerId: string): LockerEventRecord | null {
    if (this.db) {
      try {
        const stmt = this.db.prepare(
          "SELECT * FROM locker_events WHERE locker_id = ? AND status IN ('OPENING', 'OPENED') ORDER BY created_at DESC LIMIT 1"
        );
        stmt.bind([lockerId]);
        if (stmt.step()) {
          const res = normalizeRecord(stmt.getAsObject() as Record<string, unknown>);
          stmt.free();
          return res;
        }
        stmt.free();
      } catch {}
    }

    for (const ev of this.memoryEvents.values()) {
      if (ev.locker_id === lockerId && (ev.status === "OPENING" || ev.status === "OPENED")) {
        return ev;
      }
    }
    return null;
  }

  /**
   * Get all SQLite event rows for UI inspection
   */
  getAllEvents(limit: number = 50): LockerEventRecord[] {
    if (this.db) {
      try {
        const res = this.db.exec(`SELECT * FROM locker_events ORDER BY created_at DESC LIMIT ${limit}`);
        if (res.length > 0 && res[0].values) {
          const cols = res[0].columns;
          return res[0].values.map((row: unknown[]) => {
            const obj: Record<string, unknown> = {};
            cols.forEach((col: string, idx: number) => {
              obj[col] = row[idx];
            });
            return normalizeRecord(obj);
          });
        }
      } catch {}
    }
    return Array.from(this.memoryEvents.values())
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, limit);
  }

  /**
   * Audit Logger into SQLite sync_audit_log
   */
  logAudit(eventType: string, details: string) {
    if (!this.db) return;
    try {
      this.db.run(
        "INSERT INTO sync_audit_log (event_type, details, timestamp) VALUES (?, ?, ?)",
        [eventType, details, Date.now()]
      );
    } catch {}
  }

  /**
   * Reset the local SQLite database
   */
  async clearDatabase(): Promise<void> {
    this.memoryEvents.clear();
    if (this.db) {
      try {
        this.db.run("DELETE FROM locker_events; DELETE FROM sync_audit_log;");
        this.persist();
      } catch {}
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem(`vt_events_${this.terminalId}`);
    }
  }

  get isReady(): boolean {
    return this.isWasmReady;
  }
}

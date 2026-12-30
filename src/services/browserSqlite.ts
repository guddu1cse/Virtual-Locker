/**
 * Browser-Native SQLite Database for Virtual Terminal
 * 
 * Uses sql.js (WebAssembly SQLite) with IndexedDB binary persistence.
 * Implements the exact same schema and idempotence enforcement as the
 * physical Tuckit kiosk hardware (tuckit-offline-qr-service & touchscreen).
 */

export interface LockerEventRecord {
  event_id: string;
  terminal_id: string;
  locker_id: string;
  locker_number: number;
  booking_id: string | null;
  open_type: string;
  status: "OPENED" | "CLOSED" | "FAILED";
  opened_at: number | null;
  closed_at: number | null;
  open_ack_sent: number;
  closed_ack_sent: number;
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

export class BrowserSqliteManager {
  private terminalId: string;
  private db: any = null;
  private initPromise: Promise<void> | null = null;
  private isWasmReady = false;

  // In-memory fallback if sql.js fails or while WASM is loading
  private memoryEvents: Map<string, LockerEventRecord> = new Map();

  constructor(terminalId: string) {
    this.terminalId = terminalId;
    this.initPromise = this.init();
  }

  async init(): Promise<void> {
    if (typeof window === "undefined") return;

    try {
      // Dynamic import of sql.js to avoid SSR issues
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
      this.isWasmReady = true;
      this.syncFromDbToMemory();
    } catch (err) {
      console.warn(`[BrowserSQLite] WASM SQLite initialization notice, using local memory fallback:`, err);
      this.loadFromLocalStorageFallback();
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
        opened_at INTEGER,
        closed_at INTEGER,
        open_ack_sent INTEGER DEFAULT 0,
        closed_ack_sent INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        details TEXT,
        timestamp INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_locker_status ON locker_events(locker_id, status);
    `);
    this.persist();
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
          const obj: any = {};
          cols.forEach((col: string, idx: number) => {
            obj[col] = row[idx];
          });
          this.memoryEvents.set(obj.event_id, obj as LockerEventRecord);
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
          this.memoryEvents.set(ev.event_id, ev);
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

  /**
   * Idempotent Record Open Event:
   * Returns { isDuplicate: true } if event_id already exists in SQLite.
   * If new, executes INSERT and returns { isDuplicate: false }.
   */
  async recordOpenEvent(
    eventId: string,
    lockerId: string,
    lockerNumber: number,
    openType: string,
    bookingId?: string
  ): Promise<{ isDuplicate: boolean; event: LockerEventRecord }> {
    if (this.initPromise) await this.initPromise;

    // 1. Check idempotency in SQLite
    if (this.db) {
      try {
        const stmt = this.db.prepare("SELECT * FROM locker_events WHERE event_id = ?");
        stmt.bind([eventId]);
        if (stmt.step()) {
          const row = stmt.getAsObject() as unknown as LockerEventRecord;
          stmt.free();
          return { isDuplicate: true, event: row };
        }
        stmt.free();
      } catch (e) {
        console.error("[BrowserSQLite] Query error:", e);
      }
    } else {
      const existing = this.memoryEvents.get(eventId);
      if (existing) {
        return { isDuplicate: true, event: existing };
      }
    }

    // 2. Insert new record
    const now = Date.now();
    const newRecord: LockerEventRecord = {
      event_id: eventId,
      terminal_id: this.terminalId,
      locker_id: lockerId,
      locker_number: lockerNumber,
      booking_id: bookingId || null,
      open_type: openType,
      status: "OPENED",
      opened_at: now,
      closed_at: null,
      open_ack_sent: 1,
      closed_ack_sent: 0,
      created_at: now,
    };

    if (this.db) {
      try {
        this.db.run(
          `INSERT INTO locker_events (
            event_id, terminal_id, locker_id, locker_number, booking_id,
            open_type, status, opened_at, closed_at, open_ack_sent, closed_ack_sent, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newRecord.event_id,
            newRecord.terminal_id,
            newRecord.locker_id,
            newRecord.locker_number,
            newRecord.booking_id,
            newRecord.open_type,
            newRecord.status,
            newRecord.opened_at,
            newRecord.closed_at,
            newRecord.open_ack_sent,
            newRecord.closed_ack_sent,
            newRecord.created_at,
          ]
        );
        this.logAudit("DOOR_OPEN_INSERT", `Locker #${lockerNumber} unlocked via ${openType} (Event: ${eventId})`);
        this.persist();
      } catch (err) {
        console.error("[BrowserSQLite] INSERT error:", err);
      }
    }

    this.memoryEvents.set(eventId, newRecord);
    this.saveToLocalStorageFallback();

    return { isDuplicate: false, event: newRecord };
  }

  /**
   * Idempotent Record Close Event:
   * Sets status = 'CLOSED' and records closed_at timestamp.
   * Drops duplicate close events if already CLOSED.
   */
  async recordCloseEvent(eventId: string): Promise<{ success: boolean; event?: LockerEventRecord }> {
    if (this.initPromise) await this.initPromise;

    let targetEvent: LockerEventRecord | null = null;

    if (this.db) {
      try {
        const stmt = this.db.prepare("SELECT * FROM locker_events WHERE event_id = ?");
        stmt.bind([eventId]);
        if (stmt.step()) {
          targetEvent = stmt.getAsObject() as unknown as LockerEventRecord;
        }
        stmt.free();
      } catch (e) {
        console.error("[BrowserSQLite] Close query error:", e);
      }
    } else {
      targetEvent = this.memoryEvents.get(eventId) || null;
    }

    if (!targetEvent) return { success: false };

    // Idempotency: Ignore if already closed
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
   * Find active open event for a locker
   */
  getActiveOpenEventForLocker(lockerId: string): LockerEventRecord | null {
    if (this.db) {
      try {
        const stmt = this.db.prepare("SELECT * FROM locker_events WHERE locker_id = ? AND status = 'OPENED' ORDER BY created_at DESC LIMIT 1");
        stmt.bind([lockerId]);
        if (stmt.step()) {
          const res = stmt.getAsObject() as unknown as LockerEventRecord;
          stmt.free();
          return res;
        }
        stmt.free();
      } catch {}
    }

    for (const ev of this.memoryEvents.values()) {
      if (ev.locker_id === lockerId && ev.status === "OPENED") {
        return ev;
      }
    }
    return null;
  }

  /**
   * Get all SQLite event rows for UI inspection
   */
  getAllEvents(): LockerEventRecord[] {
    if (this.db) {
      try {
        const res = this.db.exec("SELECT * FROM locker_events ORDER BY created_at DESC LIMIT 50");
        if (res.length > 0 && res[0].values) {
          const cols = res[0].columns;
          return res[0].values.map((row: any[]) => {
            const obj: any = {};
            cols.forEach((col: string, idx: number) => { obj[col] = row[idx]; });
            return obj as LockerEventRecord;
          });
        }
      } catch {}
    }
    return Array.from(this.memoryEvents.values()).sort((a, b) => b.created_at - a.created_at);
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

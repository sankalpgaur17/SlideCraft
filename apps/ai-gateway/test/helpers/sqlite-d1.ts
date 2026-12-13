// A D1-like database on Node's built-in SQLite, with the real migrations applied, so the
// D1 store's SQL runs in tests.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database, D1PreparedStatement, D1Result } from '../../src/pass/d1-store.js';

const MIGRATIONS = new URL('../../migrations/', import.meta.url);

class Statement implements D1PreparedStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: unknown[] = [],
  ) {}
  bind(...values: unknown[]): D1PreparedStatement {
    return new Statement(this.db, this.sql, values);
  }
  private args(): SQLInputValue[] {
    return this.values.map((v) => (v === undefined ? null : v)) as SQLInputValue[];
  }
  first<T>(): Promise<T | null> {
    return Promise.resolve((this.db.prepare(this.sql).get(...this.args()) as T) ?? null);
  }
  all<T>(): Promise<D1Result<T>> {
    return Promise.resolve({ results: this.db.prepare(this.sql).all(...this.args()) as T[] });
  }
  runSync(): D1Result {
    const r = this.db.prepare(this.sql).run(...this.args());
    return { meta: { changes: Number(r.changes) } };
  }
  run(): Promise<D1Result> {
    return Promise.resolve(this.runSync());
  }
}

const migrations = (): string[] =>
  readdirSync(MIGRATIONS)
    .filter((n) => n.endsWith('.sql'))
    .sort();

/** Applies the migration whose file name starts with `prefix` (for example `0003`). */
export function applyMigration(db: { raw: DatabaseSync }, prefix: string): void {
  const f = migrations().find((n) => n.startsWith(prefix));
  if (!f) throw new Error(`no migration ${prefix}`);
  db.raw.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
}

/** A database with the migrations applied (`before`: only those named before that prefix). */
export function sqliteD1(o: { before?: string } = {}): D1Database & { raw: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  for (const f of migrations().filter((n) => !o.before || n < o.before))
    db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
  return {
    raw: db,
    prepare: (sql) => new Statement(db, sql),
    // like D1: the whole batch is one transaction, with nothing else in between
    batch: (stmts) => {
      db.exec('BEGIN');
      try {
        const out = stmts.map((s) => (s as Statement).runSync());
        db.exec('COMMIT');
        return Promise.resolve(out);
      } catch (e) {
        db.exec('ROLLBACK');
        return Promise.reject(e instanceof Error ? e : new Error(String(e)));
      }
    },
  };
}

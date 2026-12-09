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
  run(): Promise<D1Result> {
    const r = this.db.prepare(this.sql).run(...this.args());
    return Promise.resolve({ meta: { changes: Number(r.changes) } });
  }
}

export function sqliteD1(): D1Database & { raw: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(MIGRATIONS)
    .filter((n) => n.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
  return {
    raw: db,
    prepare: (sql) => new Statement(db, sql),
    batch: async (stmts) => {
      db.exec('BEGIN');
      try {
        const out: D1Result[] = [];
        for (const s of stmts) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

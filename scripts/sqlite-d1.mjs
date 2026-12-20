/**
 * Shared Cloudflare D1-compatible adapter backed by Node 22+'s built-in `node:sqlite`.
 * Used by local dev middleware (`scripts/vite-library-api.ts`), production preview
 * (`scripts/serve-prod-preview.mjs`), and API/auth test suites (`test/library-api.test.mjs`,
 * `test/auth-core.test.mjs`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { generateOfficialSeedSql } from './seed-library-sql.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '..', 'migrations');

export function createSqliteD1({
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  migrationFilter,
  seedOfficial = false,
  seedTimestamp
} = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql') && (!migrationFilter || migrationFilter(f)))
    .sort();
  for (const file of migrationFiles) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
  }

  if (seedOfficial) {
    sqlite.exec(generateOfficialSeedSql(seedTimestamp));
  }

  const makeStatement = (query, boundValues = []) => ({
    bind(...values) {
      return makeStatement(query, values);
    },
    async first(colName) {
      const stmt = sqlite.prepare(query);
      const row = stmt.get(...boundValues);
      if (!row) return null;
      if (colName) return row[colName] ?? null;
      return { ...row };
    },
    async run() {
      const stmt = sqlite.prepare(query);
      const info = stmt.run(...boundValues);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0)
        }
      };
    },
    async all() {
      const stmt = sqlite.prepare(query);
      const rows = stmt.all(...boundValues).map((r) => ({ ...r }));
      return {
        results: rows,
        success: true,
        meta: { changes: 0 }
      };
    }
  });

  return {
    sqlite,
    db: {
      prepare(query) {
        return makeStatement(query);
      },
      async batch(statements) {
        const out = [];
        for (const stmt of statements) {
          out.push(await stmt.run());
        }
        return out;
      }
    }
  };
}

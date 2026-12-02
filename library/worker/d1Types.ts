/**
 * Minimal Cloudflare D1 & Worker runtime types used by the presets library API.
 * Keeps the Worker strictly typed without requiring external type packages.
 */

export interface D1Meta {
  changes: number;
  duration?: number;
  last_row_id?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run(): Promise<D1Result>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface LibraryWorkerEnv {
  DB?: D1Database;
  ASSETS?: AssetFetcher;
  FX_TOOL_URL?: string;
  LIBRARY_URL?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  USE_HASH_SALT?: string;
  /** Set to "true" only in local development or automated tests without Turnstile. */
  ALLOW_UNVERIFIED_UPLOADS?: string;
}

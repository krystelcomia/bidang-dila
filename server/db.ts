import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync as NodeSqliteDb, SQLInputValue } from 'node:sqlite';
import { Pool, type PoolClient } from '@neondatabase/serverless';

export interface RunResult {
  changes: number;
  lastInsertRowid: number | null;
}

export interface QueryExecutor {
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<RunResult>;
}

export interface DbClient extends QueryExecutor {
  dialect: 'postgres' | 'sqlite';
  storageMode: 'postgres' | 'sqlite_local' | 'sqlite_ephemeral_tmp';
  transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T>;
}

function toPgSql(sql: string): string {
  let index = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      index++;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }

  return out;
}

function getPostgresUrl(): string | null {
  const url =
    process.env.DATABASE_URL_POOLED ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    '';
  return url.trim() ? url.trim() : null;
}

export function getDatabasePath(): string {
  if (process.env.DATABASE_PATH) {
    return path.resolve(process.env.DATABASE_PATH);
  }
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), 'bidang-dila.db');
  }
  return path.resolve('./data/bidang-dila.db');
}

export function getAudioStorageDir(): string {
  const dir = process.env.AUDIO_STORAGE_DIR
    ? path.resolve(process.env.AUDIO_STORAGE_DIR)
    : process.env.VERCEL
      ? path.join(os.tmpdir(), 'bidang-dila-audio')
      : path.resolve('./storage/audio');

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

async function applyPostgresSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'student')),
      full_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      updated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS student_profiles (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      student_id_number TEXT NOT NULL UNIQUE,
      grade_level TEXT DEFAULT '',
      section TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      avatar_color TEXT DEFAULT '#2563EB',
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      updated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS question_categories (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS questions (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES question_categories(id) ON DELETE RESTRICT,
      difficulty TEXT NOT NULL CHECK(difficulty IN ('Easy', 'Intermediate', 'Advanced')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive', 'archived')),
      is_published INTEGER NOT NULL DEFAULT 1,
      prep_seconds INTEGER NOT NULL DEFAULT 15,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      updated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS student_question_assignments (
      id SERIAL PRIMARY KEY,
      student_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      assignment_mode TEXT NOT NULL DEFAULT 'random' CHECK(assignment_mode IN ('random', 'manual')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'completed')),
      allow_resubmit INTEGER NOT NULL DEFAULT 0,
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      completed_at TEXT,
      UNIQUE(student_user_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS voice_responses (
      id SERIAL PRIMARY KEY,
      student_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      assignment_id INTEGER REFERENCES student_question_assignments(id) ON DELETE SET NULL,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      duration_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review', 'evaluated', 'needs_revision')),
      submitted_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS audio_file_references (
      id SERIAL PRIMARY KEY,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      storage_key TEXT NOT NULL UNIQUE,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS audio_blobs (
      storage_key TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      data BYTEA NOT NULL,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS transcriptions (
      id SERIAL PRIMARY KEY,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      raw_transcript TEXT NOT NULL DEFAULT '',
      final_transcript TEXT NOT NULL DEFAULT '',
      language_code TEXT NOT NULL DEFAULT 'fil-PH',
      recognition_method TEXT NOT NULL DEFAULT 'web_speech_fil_ph',
      word_count INTEGER NOT NULL DEFAULT 0,
      was_edited INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      updated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS evaluations (
      id SERIAL PRIMARY KEY,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      evaluator_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      score DOUBLE PRECISION,
      rating_label TEXT DEFAULT '',
      criteria_scores_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'evaluated', 'needs_revision')),
      evaluated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      updated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS admin_feedback (
      id SERIAL PRIMARY KEY,
      evaluation_id INTEGER NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      feedback_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      updated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_entity_type TEXT,
      related_entity_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id SERIAL PRIMARY KEY,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, status);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_questions_status_pub ON questions(status, is_published);
    CREATE INDEX IF NOT EXISTS idx_assignments_student ON student_question_assignments(student_user_id, status);
    CREATE INDEX IF NOT EXISTS idx_responses_student ON voice_responses(student_user_id, submitted_at);
    CREATE INDEX IF NOT EXISTS idx_responses_question ON voice_responses(question_id);
    CREATE INDEX IF NOT EXISTS idx_responses_status ON voice_responses(status);
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_logs_created ON activity_logs(created_at);
  `);
}

function applySqliteSchema(db: NodeSqliteDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'student')),
      full_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS student_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      student_id_number TEXT NOT NULL UNIQUE,
      grade_level TEXT DEFAULT '',
      section TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      avatar_color TEXT DEFAULT '#2563EB',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS question_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES question_categories(id) ON DELETE RESTRICT,
      difficulty TEXT NOT NULL CHECK(difficulty IN ('Easy', 'Intermediate', 'Advanced')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive', 'archived')),
      is_published INTEGER NOT NULL DEFAULT 1,
      prep_seconds INTEGER NOT NULL DEFAULT 15,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS student_question_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      assignment_mode TEXT NOT NULL DEFAULT 'random' CHECK(assignment_mode IN ('random', 'manual')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'completed')),
      allow_resubmit INTEGER NOT NULL DEFAULT 0,
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      completed_at TEXT,
      UNIQUE(student_user_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS voice_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      assignment_id INTEGER REFERENCES student_question_assignments(id) ON DELETE SET NULL,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      duration_seconds REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review', 'evaluated', 'needs_revision')),
      submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS audio_file_references (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      storage_key TEXT NOT NULL UNIQUE,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS transcriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      raw_transcript TEXT NOT NULL DEFAULT '',
      final_transcript TEXT NOT NULL DEFAULT '',
      language_code TEXT NOT NULL DEFAULT 'fil-PH',
      recognition_method TEXT NOT NULL DEFAULT 'web_speech_fil_ph',
      word_count INTEGER NOT NULL DEFAULT 0,
      was_edited INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      evaluator_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      score REAL,
      rating_label TEXT DEFAULT '',
      criteria_scores_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'evaluated', 'needs_revision')),
      evaluated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS admin_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      evaluation_id INTEGER NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
      response_id INTEGER NOT NULL UNIQUE REFERENCES voice_responses(id) ON DELETE CASCADE,
      author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      feedback_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_entity_type TEXT,
      related_entity_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, status);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_questions_status_pub ON questions(status, is_published);
    CREATE INDEX IF NOT EXISTS idx_assignments_student ON student_question_assignments(student_user_id, status);
    CREATE INDEX IF NOT EXISTS idx_responses_student ON voice_responses(student_user_id, submitted_at);
    CREATE INDEX IF NOT EXISTS idx_responses_question ON voice_responses(question_id);
    CREATE INDEX IF NOT EXISTS idx_responses_status ON voice_responses(status);
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_logs_created ON activity_logs(created_at);
  `);
}

let cachedClient: DbClient | null = null;
let cachedTargetKey: string | null = null;
let cachedSqliteRaw: NodeSqliteDb | null = null;
let cachedPgPool: Pool | null = null;
let sqliteTxChain: Promise<unknown> = Promise.resolve();

function createPgExecutor(runner: Pool | PoolClient): QueryExecutor {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      const res = await runner.query(toPgSql(sql), params);
      return res.rows[0] as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      const res = await runner.query(toPgSql(sql), params);
      return res.rows as T[];
    },
    async run(sql: string, ...params: unknown[]): Promise<RunResult> {
      const res = await runner.query(toPgSql(sql), params);
      const firstId = res.rows[0]?.id;
      return {
        changes: res.rowCount ?? 0,
        lastInsertRowid: firstId !== undefined ? Number(firstId) : null,
      };
    },
  };
}

function createSqliteExecutor(rawDb: NodeSqliteDb): QueryExecutor {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      return rawDb.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      return rawDb.prepare(sql).all(...(params as SQLInputValue[])) as T[];
    },
    async run(sql: string, ...params: unknown[]): Promise<RunResult> {
      const info = rawDb.prepare(sql).run(...(params as SQLInputValue[]));
      return {
        changes: Number(info.changes),
        lastInsertRowid:
          info.lastInsertRowid !== undefined && info.lastInsertRowid !== null
            ? Number(info.lastInsertRowid)
            : null,
      };
    },
  };
}

export async function getDb(): Promise<DbClient> {
  const pgUrl = getPostgresUrl();
  const targetKey = pgUrl ? `pg:${pgUrl}` : `sqlite:${getDatabasePath()}`;

  if (cachedClient && cachedTargetKey === targetKey) {
    return cachedClient;
  }

  await closeDb();

  if (pgUrl) {
    const pool = new Pool({ connectionString: pgUrl, max: 5 });
    await applyPostgresSchema(pool);
    cachedPgPool = pool;
    const baseExec = createPgExecutor(pool);
    cachedClient = {
      dialect: 'postgres',
      storageMode: 'postgres',
      ...baseExec,
      async transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const txExec = createPgExecutor(client);
          const result = await fn(txExec);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
    };
    cachedTargetKey = targetKey;
    return cachedClient;
  }

  const dbPath = getDatabasePath();
  const parentDir = path.dirname(dbPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  getAudioStorageDir();

  const sqliteMod = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite') | undefined;
  if (!sqliteMod) {
    throw new Error(
      'Database configuration missing: set DATABASE_URL (Neon Postgres) for deployment, or run on Node 24+.'
    );
  }

  const rawDb = new sqliteMod.DatabaseSync(dbPath);
  rawDb.exec('PRAGMA journal_mode = WAL;');
  rawDb.exec('PRAGMA foreign_keys = ON;');
  applySqliteSchema(rawDb);
  cachedSqliteRaw = rawDb;

  const exec = createSqliteExecutor(rawDb);
  cachedClient = {
    dialect: 'sqlite',
    storageMode: process.env.VERCEL ? 'sqlite_ephemeral_tmp' : 'sqlite_local',
    ...exec,
    async transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
      const next = sqliteTxChain.then(async () => {
        rawDb.exec('BEGIN');
        try {
          const result = await fn(exec);
          rawDb.exec('COMMIT');
          return result;
        } catch (err) {
          try {
            rawDb.exec('ROLLBACK');
          } catch {
            // ignore
          }
          throw err;
        }
      });
      sqliteTxChain = next.catch(() => {});
      return next;
    },
  };
  cachedTargetKey = targetKey;
  return cachedClient;
}

export async function closeDb(): Promise<void> {
  if (cachedSqliteRaw) {
    try {
      cachedSqliteRaw.close();
    } catch {
      // ignore
    }
    cachedSqliteRaw = null;
  }
  if (cachedPgPool) {
    await cachedPgPool.end().catch(() => {});
    cachedPgPool = null;
  }
  cachedClient = null;
  cachedTargetKey = null;
}

export function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

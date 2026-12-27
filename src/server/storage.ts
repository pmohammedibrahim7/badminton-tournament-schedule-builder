import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolConfig } from 'pg';
import {
  createEmptyTournament,
  recordMatchWinner,
  validateRosterLock,
  validateTournamentPayload,
  type TournamentState,
} from '../shared/tournament.ts';

export type StorageMode = 'postgres' | 'file';

export class StoreError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface TournamentStore {
  mode: StorageMode;
  init: () => Promise<void>;
  read: () => Promise<TournamentState>;
  replace: (incoming: unknown) => Promise<TournamentState>;
  recordMatchResult: (matchId: string, winnerId: string) => Promise<TournamentState>;
  reset: () => Promise<TournamentState>;
  close: () => Promise<void>;
}

const DEFAULT_TOURNAMENT_ID = 'default';

function buildPgPoolConfig(connectionString: string): PoolConfig {
  let isLocalHost = false;
  let disableSsl = false;

  try {
    const parsed = new URL(connectionString);
    isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    disableSsl = parsed.searchParams.get('sslmode') === 'disable';
  } catch {
    throw new Error('DATABASE_URL is not a valid PostgreSQL connection URI.');
  }

  return {
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocalHost || disableSsl ? false : { rejectUnauthorized: true },
  };
}

export function createPostgresStore(connectionString: string): TournamentStore {
  const pool = new Pool(buildPgPoolConfig(connectionString));

  const readCurrentTx = async (query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<{ data: unknown }> }>) => {
    const existing = await query(
      'SELECT data FROM tournaments WHERE id = $1 FOR UPDATE',
      [DEFAULT_TOURNAMENT_ID],
    );
    if (existing.rows.length > 0) {
      const validated = validateTournamentPayload(existing.rows[0].data);
      if (validated.data) {
        return validated.data;
      }
    }
    const empty = createEmptyTournament();
    await query(
      `INSERT INTO tournaments (id, data, updated_at)
       VALUES ($1, $2::jsonb, $3::timestamptz)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
      [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt],
    );
    return empty;
  };

  return {
    mode: 'postgres',

    async init(): Promise<void> {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS tournaments (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      // Ensure default tournament record exists without overwriting live data
      const empty = createEmptyTournament();
      await pool.query(
        `INSERT INTO tournaments (id, data, updated_at)
         VALUES ($1, $2::jsonb, $3::timestamptz)
         ON CONFLICT (id) DO NOTHING`,
        [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt],
      );
    },

    async read(): Promise<TournamentState> {
      const result = await pool.query('SELECT data FROM tournaments WHERE id = $1', [
        DEFAULT_TOURNAMENT_ID,
      ]);
      if (result.rows.length > 0) {
        const validated = validateTournamentPayload(result.rows[0].data);
        if (validated.data) {
          return validated.data;
        }
      }
      const empty = createEmptyTournament();
      await pool.query(
        `INSERT INTO tournaments (id, data, updated_at)
         VALUES ($1, $2::jsonb, $3::timestamptz)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt],
      );
      return empty;
    },

    async replace(incoming: unknown): Promise<TournamentState> {
      const validated = validateTournamentPayload(incoming);
      if (!validated.data) {
        throw new StoreError(400, validated.error || 'Invalid tournament data.');
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const current = await readCurrentTx((sql, params) => client.query(sql, params));
        const lockError = validateRosterLock(current, validated.data);
        if (lockError) {
          throw new StoreError(409, lockError);
        }

        const nextState: TournamentState = {
          ...validated.data,
          updatedAt: new Date().toISOString(),
        };
        await client.query(
          `INSERT INTO tournaments (id, data, updated_at)
           VALUES ($1, $2::jsonb, $3::timestamptz)
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
          [DEFAULT_TOURNAMENT_ID, JSON.stringify(nextState), nextState.updatedAt],
        );
        await client.query('COMMIT');
        return nextState;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async recordMatchResult(matchId: string, winnerId: string): Promise<TournamentState> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const current = await readCurrentTx((sql, params) => client.query(sql, params));

        if (!current.scheduleGenerated) {
          throw new StoreError(409, 'Generate a schedule before recording match results.');
        }
        if (!current.matches.some((m) => m.id === matchId)) {
          throw new StoreError(404, 'Match not found.');
        }

        const nowIso = new Date().toISOString();
        let updatedMatches;
        try {
          updatedMatches = recordMatchWinner(current.matches, matchId, winnerId, nowIso);
        } catch (err) {
          throw new StoreError(
            400,
            err instanceof Error ? err.message : 'Unable to save match result.',
          );
        }

        const nextState: TournamentState = {
          ...current,
          matches: updatedMatches,
          updatedAt: nowIso,
        };
        await client.query(
          'UPDATE tournaments SET data = $2::jsonb, updated_at = $3::timestamptz WHERE id = $1',
          [DEFAULT_TOURNAMENT_ID, JSON.stringify(nextState), nextState.updatedAt],
        );
        await client.query('COMMIT');
        return nextState;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async reset(): Promise<TournamentState> {
      const empty = createEmptyTournament();
      await pool.query(
        `INSERT INTO tournaments (id, data, updated_at)
         VALUES ($1, $2::jsonb, $3::timestamptz)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt],
      );
      return empty;
    },

    async close(): Promise<void> {
      await pool.end();
    },
  };
}

export function createFileStore(): TournamentStore {
  const baseDataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
  const storeFilename = 'tournament.json';
  const storePath = path.resolve(baseDataDir, storeFilename);
  const tempPath = path.resolve(baseDataDir, `${storeFilename}.tmp`);

  if (
    !storePath.startsWith(baseDataDir + path.sep) ||
    !tempPath.startsWith(baseDataDir + path.sep)
  ) {
    throw new Error('Invalid DATA_DIR path resolution.');
  }

  const ensureDir = () => {
    if (!fs.existsSync(baseDataDir)) {
      fs.mkdirSync(baseDataDir, { recursive: true });
    }
  };

  const writeAtomic = (state: TournamentState) => {
    ensureDir();
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tempPath, storePath);
  };

  const readSync = (): TournamentState => {
    ensureDir();
    if (!fs.existsSync(storePath)) {
      const empty = createEmptyTournament();
      writeAtomic(empty);
      return empty;
    }
    try {
      const raw = fs.readFileSync(storePath, 'utf-8');
      const parsed = JSON.parse(raw);
      const validated = validateTournamentPayload(parsed);
      if (validated.data) {
        return validated.data;
      }
    } catch {
      // Recover cleanly with empty state if JSON is unreadable
    }
    const fresh = createEmptyTournament();
    writeAtomic(fresh);
    return fresh;
  };

  return {
    mode: 'file',

    async init(): Promise<void> {
      readSync();
    },

    async read(): Promise<TournamentState> {
      return readSync();
    },

    async replace(incoming: unknown): Promise<TournamentState> {
      const validated = validateTournamentPayload(incoming);
      if (!validated.data) {
        throw new StoreError(400, validated.error || 'Invalid tournament data.');
      }

      const current = readSync();
      const lockError = validateRosterLock(current, validated.data);
      if (lockError) {
        throw new StoreError(409, lockError);
      }

      const nextState: TournamentState = {
        ...validated.data,
        updatedAt: new Date().toISOString(),
      };
      writeAtomic(nextState);
      return nextState;
    },

    async recordMatchResult(matchId: string, winnerId: string): Promise<TournamentState> {
      const current = readSync();
      if (!current.scheduleGenerated) {
        throw new StoreError(409, 'Generate a schedule before recording match results.');
      }
      if (!current.matches.some((m) => m.id === matchId)) {
        throw new StoreError(404, 'Match not found.');
      }

      const nowIso = new Date().toISOString();
      let updatedMatches;
      try {
        updatedMatches = recordMatchWinner(current.matches, matchId, winnerId, nowIso);
      } catch (err) {
        throw new StoreError(
          400,
          err instanceof Error ? err.message : 'Unable to save match result.',
        );
      }

      const nextState: TournamentState = {
        ...current,
        matches: updatedMatches,
        updatedAt: nowIso,
      };
      writeAtomic(nextState);
      return nextState;
    },

    async reset(): Promise<TournamentState> {
      const empty = createEmptyTournament();
      writeAtomic(empty);
      return empty;
    },

    async close(): Promise<void> {
      // Nothing to close for local JSON store
    },
  };
}

export function createTournamentStore(): TournamentStore {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    return createPostgresStore(databaseUrl);
  }
  return createFileStore();
}

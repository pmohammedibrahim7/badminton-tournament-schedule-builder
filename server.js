// server.ts
import express from "express";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// src/server/storage.ts
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

// src/shared/tournament.ts
var MAX_PLAYERS = 24;
var MAX_MATCHES_PER_PAIR = 10;
var MAX_NAME_LENGTH = 40;
function createEmptyTournament() {
  return {
    captains: [],
    captainsFinalized: false,
    partnerDrafts: [],
    teams: [],
    matchesPerPair: 2,
    scheduleGenerated: false,
    matches: [],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function sanitizeName(raw) {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
}
function recordMatchWinner(matches, matchId, winnerId, nowIso = (/* @__PURE__ */ new Date()).toISOString()) {
  return matches.map((match) => {
    if (match.id !== matchId) {
      return match;
    }
    if (winnerId !== match.teamAId && winnerId !== match.teamBId) {
      throw new Error("Winner must be one of the two competing teams.");
    }
    if (!match.isSaved) {
      return {
        ...match,
        winnerId,
        isSaved: true,
        isEdited: false,
        savedAt: nowIso,
        editedAt: null
      };
    }
    const didChange = match.winnerId !== winnerId;
    return {
      ...match,
      winnerId,
      isSaved: true,
      isEdited: didChange ? true : match.isEdited,
      editedAt: didChange ? nowIso : match.editedAt
    };
  });
}
function sameStringArray(a, b) {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}
function sameTeams(a, b) {
  return a.length === b.length && a.every(
    (team, idx) => team.id === b[idx].id && team.captain === b[idx].captain && team.partner === b[idx].partner
  );
}
function validateTournamentPayload(input) {
  if (!input || typeof input !== "object") {
    return { error: "Tournament payload must be an object." };
  }
  const obj = input;
  if (!Array.isArray(obj.captains) || obj.captains.length > MAX_PLAYERS) {
    return { error: "Invalid captains list." };
  }
  const captains = [];
  for (const c of obj.captains) {
    if (typeof c !== "string") return { error: "Captain names must be strings." };
    const clean = sanitizeName(c);
    if (!clean) return { error: "Captain names cannot be empty." };
    captains.push(clean);
  }
  const captainsFinalized = Boolean(obj.captainsFinalized);
  if (!Array.isArray(obj.partnerDrafts) || obj.partnerDrafts.length > MAX_PLAYERS) {
    return { error: "Invalid partner drafts list." };
  }
  const partnerDrafts = [];
  for (const p of obj.partnerDrafts) {
    if (typeof p !== "string") return { error: "Partner names must be strings." };
    partnerDrafts.push(p.slice(0, MAX_NAME_LENGTH));
  }
  if (!Array.isArray(obj.teams) || obj.teams.length > MAX_PLAYERS) {
    return { error: "Invalid teams list." };
  }
  const teamIds = /* @__PURE__ */ new Set();
  const teams = [];
  for (const rawTeam of obj.teams) {
    if (!rawTeam || typeof rawTeam !== "object") {
      return { error: "Each team must be an object." };
    }
    const t = rawTeam;
    if (typeof t.id !== "string" || typeof t.captain !== "string" || typeof t.partner !== "string") {
      return { error: "Each team requires id, captain, and partner strings." };
    }
    const id = t.id.trim();
    const captain = sanitizeName(t.captain);
    const partner = sanitizeName(t.partner);
    if (!id || !captain || !partner || teamIds.has(id)) {
      return { error: "Teams must have unique IDs and non-empty player names." };
    }
    teamIds.add(id);
    teams.push({ id, captain, partner });
  }
  const matchesPerPair = Number(obj.matchesPerPair);
  if (!Number.isInteger(matchesPerPair) || matchesPerPair < 1 || matchesPerPair > MAX_MATCHES_PER_PAIR) {
    return { error: `Matches per pair must be an integer between 1 and ${MAX_MATCHES_PER_PAIR}.` };
  }
  const scheduleGenerated = Boolean(obj.scheduleGenerated);
  if (!Array.isArray(obj.matches) || obj.matches.length > 5e3) {
    return { error: "Invalid matches list." };
  }
  const matches = [];
  for (const rawMatch of obj.matches) {
    if (!rawMatch || typeof rawMatch !== "object") {
      return { error: "Each match must be an object." };
    }
    const m = rawMatch;
    if (typeof m.id !== "string" || typeof m.teamAId !== "string" || typeof m.teamBId !== "string" || !Number.isInteger(m.matchNumber) || !Number.isInteger(m.round) || !Number.isInteger(m.leg)) {
      return { error: "Match record is missing required fields." };
    }
    if (!teamIds.has(m.teamAId) || !teamIds.has(m.teamBId) || m.teamAId === m.teamBId) {
      return { error: "Match references invalid teams." };
    }
    let winnerId = null;
    if (m.winnerId !== null && m.winnerId !== void 0) {
      if (typeof m.winnerId !== "string" || m.winnerId !== m.teamAId && m.winnerId !== m.teamBId) {
        return { error: "Match winner must be one of the competing teams." };
      }
      winnerId = m.winnerId;
    }
    matches.push({
      id: m.id,
      matchNumber: m.matchNumber,
      round: m.round,
      leg: m.leg,
      teamAId: m.teamAId,
      teamBId: m.teamBId,
      winnerId,
      isSaved: Boolean(m.isSaved && winnerId),
      isEdited: Boolean(m.isEdited && winnerId),
      savedAt: typeof m.savedAt === "string" ? m.savedAt : null,
      editedAt: typeof m.editedAt === "string" ? m.editedAt : null
    });
  }
  return {
    data: {
      captains,
      captainsFinalized,
      partnerDrafts,
      teams,
      matchesPerPair,
      scheduleGenerated,
      matches,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  };
}
function validateRosterLock(prev, next) {
  if (!prev.scheduleGenerated) {
    return null;
  }
  if (!next.scheduleGenerated) {
    return "Roster and schedule are locked. Use Reset Tournament to start over.";
  }
  if (!sameStringArray(prev.captains, next.captains)) {
    return "Captains cannot be modified after schedule generation.";
  }
  if (!sameTeams(prev.teams, next.teams)) {
    return "Teams cannot be modified or reordered after schedule generation.";
  }
  if (prev.matches.length !== next.matches.length) {
    return "Schedule pairings cannot be changed after generation.";
  }
  return null;
}

// src/server/storage.ts
var StoreError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
var DEFAULT_TOURNAMENT_ID = "default";
function buildPgPoolConfig(connectionString) {
  let isLocalHost = false;
  let disableSsl = false;
  try {
    const parsed = new URL(connectionString);
    isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
    disableSsl = parsed.searchParams.get("sslmode") === "disable";
  } catch {
    throw new Error("DATABASE_URL is not a valid PostgreSQL connection URI.");
  }
  return {
    connectionString,
    max: 5,
    idleTimeoutMillis: 3e4,
    connectionTimeoutMillis: 1e4,
    ssl: isLocalHost || disableSsl ? false : { rejectUnauthorized: true }
  };
}
function createPostgresStore(connectionString) {
  const pool = new Pool(buildPgPoolConfig(connectionString));
  const readCurrentTx = async (query) => {
    const existing = await query(
      "SELECT data FROM tournaments WHERE id = $1 FOR UPDATE",
      [DEFAULT_TOURNAMENT_ID]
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
      [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt]
    );
    return empty;
  };
  return {
    mode: "postgres",
    async init() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS tournaments (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      const empty = createEmptyTournament();
      await pool.query(
        `INSERT INTO tournaments (id, data, updated_at)
         VALUES ($1, $2::jsonb, $3::timestamptz)
         ON CONFLICT (id) DO NOTHING`,
        [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt]
      );
    },
    async read() {
      const result = await pool.query("SELECT data FROM tournaments WHERE id = $1", [
        DEFAULT_TOURNAMENT_ID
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
        [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt]
      );
      return empty;
    },
    async replace(incoming) {
      const validated = validateTournamentPayload(incoming);
      if (!validated.data) {
        throw new StoreError(400, validated.error || "Invalid tournament data.");
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const current = await readCurrentTx((sql, params) => client.query(sql, params));
        const lockError = validateRosterLock(current, validated.data);
        if (lockError) {
          throw new StoreError(409, lockError);
        }
        const nextState = {
          ...validated.data,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        await client.query(
          `INSERT INTO tournaments (id, data, updated_at)
           VALUES ($1, $2::jsonb, $3::timestamptz)
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
          [DEFAULT_TOURNAMENT_ID, JSON.stringify(nextState), nextState.updatedAt]
        );
        await client.query("COMMIT");
        return nextState;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
    async recordMatchResult(matchId, winnerId) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const current = await readCurrentTx((sql, params) => client.query(sql, params));
        if (!current.scheduleGenerated) {
          throw new StoreError(409, "Generate a schedule before recording match results.");
        }
        if (!current.matches.some((m) => m.id === matchId)) {
          throw new StoreError(404, "Match not found.");
        }
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        let updatedMatches;
        try {
          updatedMatches = recordMatchWinner(current.matches, matchId, winnerId, nowIso);
        } catch (err) {
          throw new StoreError(
            400,
            err instanceof Error ? err.message : "Unable to save match result."
          );
        }
        const nextState = {
          ...current,
          matches: updatedMatches,
          updatedAt: nowIso
        };
        await client.query(
          "UPDATE tournaments SET data = $2::jsonb, updated_at = $3::timestamptz WHERE id = $1",
          [DEFAULT_TOURNAMENT_ID, JSON.stringify(nextState), nextState.updatedAt]
        );
        await client.query("COMMIT");
        return nextState;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
    async reset() {
      const empty = createEmptyTournament();
      await pool.query(
        `INSERT INTO tournaments (id, data, updated_at)
         VALUES ($1, $2::jsonb, $3::timestamptz)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [DEFAULT_TOURNAMENT_ID, JSON.stringify(empty), empty.updatedAt]
      );
      return empty;
    },
    async close() {
      await pool.end();
    }
  };
}
function createFileStore() {
  const baseDataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
  const storeFilename = "tournament.json";
  const storePath = path.resolve(baseDataDir, storeFilename);
  const tempPath = path.resolve(baseDataDir, `${storeFilename}.tmp`);
  if (!storePath.startsWith(baseDataDir + path.sep) || !tempPath.startsWith(baseDataDir + path.sep)) {
    throw new Error("Invalid DATA_DIR path resolution.");
  }
  const ensureDir = () => {
    if (!fs.existsSync(baseDataDir)) {
      fs.mkdirSync(baseDataDir, { recursive: true });
    }
  };
  const writeAtomic = (state) => {
    ensureDir();
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), "utf-8");
    fs.renameSync(tempPath, storePath);
  };
  const readSync = () => {
    ensureDir();
    if (!fs.existsSync(storePath)) {
      const empty = createEmptyTournament();
      writeAtomic(empty);
      return empty;
    }
    try {
      const raw = fs.readFileSync(storePath, "utf-8");
      const parsed = JSON.parse(raw);
      const validated = validateTournamentPayload(parsed);
      if (validated.data) {
        return validated.data;
      }
    } catch {
    }
    const fresh = createEmptyTournament();
    writeAtomic(fresh);
    return fresh;
  };
  return {
    mode: "file",
    async init() {
      readSync();
    },
    async read() {
      return readSync();
    },
    async replace(incoming) {
      const validated = validateTournamentPayload(incoming);
      if (!validated.data) {
        throw new StoreError(400, validated.error || "Invalid tournament data.");
      }
      const current = readSync();
      const lockError = validateRosterLock(current, validated.data);
      if (lockError) {
        throw new StoreError(409, lockError);
      }
      const nextState = {
        ...validated.data,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      writeAtomic(nextState);
      return nextState;
    },
    async recordMatchResult(matchId, winnerId) {
      const current = readSync();
      if (!current.scheduleGenerated) {
        throw new StoreError(409, "Generate a schedule before recording match results.");
      }
      if (!current.matches.some((m) => m.id === matchId)) {
        throw new StoreError(404, "Match not found.");
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let updatedMatches;
      try {
        updatedMatches = recordMatchWinner(current.matches, matchId, winnerId, nowIso);
      } catch (err) {
        throw new StoreError(
          400,
          err instanceof Error ? err.message : "Unable to save match result."
        );
      }
      const nextState = {
        ...current,
        matches: updatedMatches,
        updatedAt: nowIso
      };
      writeAtomic(nextState);
      return nextState;
    },
    async reset() {
      const empty = createEmptyTournament();
      writeAtomic(empty);
      return empty;
    },
    async close() {
    }
  };
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var IS_PRODUCTION = process.env.NODE_ENV === "production";
var envPort = Number(process.env.PORT);
var PORT = IS_PRODUCTION && envPort && (process.env.RENDER || envPort !== 8080) ? envPort : 3e3;
function handleRouteError(res, err, fallbackMessage) {
  if (err instanceof StoreError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(fallbackMessage, err instanceof Error ? err.message : "Unknown error");
  res.status(500).json({ error: fallbackMessage });
}
async function startServer() {
  const fileStore = createFileStore();
  await fileStore.init();
  let activeStore = fileStore;
  let pgFallbackReason = null;
  const databaseUrl = (process.env.DATABASE_URL || "").trim();
  const initPromise = (async () => {
    if (!databaseUrl) return;
    try {
      const pgStore = createPostgresStore(databaseUrl);
      await pgStore.init();
      activeStore = pgStore;
      pgFallbackReason = null;
      console.log("Connected to PostgreSQL storage (Neon).");
    } catch (err) {
      pgFallbackReason = err instanceof Error ? err.message : "Database connection failed.";
      console.warn(
        "PostgreSQL unavailable at startup; using local file storage instead:",
        pgFallbackReason
      );
    }
  })();
  const ensureReady = async () => {
    await initPromise;
    return activeStore;
  };
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "512kb" }));
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      storage: activeStore.mode,
      ...pgFallbackReason ? { storageNotice: "Fallback to local file storage active." } : {},
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.get("/api/tournament", async (_req, res) => {
    try {
      const store = await ensureReady();
      res.json(await store.read());
    } catch (err) {
      handleRouteError(res, err, "Unable to load tournament data.");
    }
  });
  app.put("/api/tournament", async (req, res) => {
    try {
      const store = await ensureReady();
      res.json(await store.replace(req.body));
    } catch (err) {
      handleRouteError(res, err, "Unable to save tournament data.");
    }
  });
  app.post("/api/tournament/matches/:matchId/result", async (req, res) => {
    const matchId = String(req.params.matchId || "").trim();
    const winnerId = typeof req.body?.winnerId === "string" ? req.body.winnerId.trim() : "";
    if (!matchId || !winnerId) {
      res.status(400).json({ error: "matchId and winnerId are required." });
      return;
    }
    try {
      const store = await ensureReady();
      res.json(await store.recordMatchResult(matchId, winnerId));
    } catch (err) {
      handleRouteError(res, err, "Unable to save match result.");
    }
  });
  app.post("/api/tournament/reset", async (_req, res) => {
    try {
      const store = await ensureReady();
      res.json(await store.reset());
    } catch (err) {
      handleRouteError(res, err, "Unable to reset tournament.");
    }
  });
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "API route not found." });
        return;
      }
      res.sendFile(path2.join(distDir, "index.html"));
    });
  }
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`CourtGrid server running on http://0.0.0.0:${PORT} (storage: ${activeStore.mode})`);
  });
  server.on("error", (err) => {
    console.error(`Server failed to bind port ${PORT}:`, err.message);
    process.exit(1);
  });
  const shutdown = async () => {
    server.close();
    await activeStore.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown());
  process.on("SIGINT", () => void shutdown());
}
startServer().catch((err) => {
  console.error("Failed to start server:", err instanceof Error ? err.message : "Unknown error");
  process.exit(1);
});

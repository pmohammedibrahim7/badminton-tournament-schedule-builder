import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  createFileStore,
  createPostgresStore,
  StoreError,
  type TournamentStore,
} from './src/server/storage.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PRODUCTION = process.env.NODE_ENV === 'production';
// Port 8080 is owned by the local preview reverse proxy (nginx) when RENDER is not set,
// so always bind port 3000 in that case; honor Render's assigned PORT (or any non-8080 PORT) in production.
const envPort = Number(process.env.PORT);
const PORT =
  IS_PRODUCTION && envPort && (process.env.RENDER || envPort !== 8080)
    ? envPort
    : 3000;

function handleRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof StoreError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(fallbackMessage, err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({ error: fallbackMessage });
}

async function startServer() {
  // Start immediately with local file storage so the HTTP server always binds fast
  const fileStore = createFileStore();
  await fileStore.init();
  let activeStore: TournamentStore = fileStore;
  let pgFallbackReason: string | null = null;

  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  const initPromise = (async () => {
    if (!databaseUrl) return;
    try {
      const pgStore = createPostgresStore(databaseUrl);
      await pgStore.init();
      activeStore = pgStore;
      pgFallbackReason = null;
      console.log('Connected to PostgreSQL storage (Neon).');
    } catch (err) {
      pgFallbackReason = err instanceof Error ? err.message : 'Database connection failed.';
      console.warn(
        'PostgreSQL unavailable at startup; using local file storage instead:',
        pgFallbackReason,
      );
    }
  })();

  const ensureReady = async () => {
    await initPromise;
    return activeStore;
  };

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  // Lightweight health endpoint for Render zero-downtime checks
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      storage: activeStore.mode,
      ...(pgFallbackReason ? { storageNotice: 'Fallback to local file storage active.' } : {}),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/tournament', async (_req: Request, res: Response) => {
    try {
      const store = await ensureReady();
      res.json(await store.read());
    } catch (err) {
      handleRouteError(res, err, 'Unable to load tournament data.');
    }
  });

  app.put('/api/tournament', async (req: Request, res: Response) => {
    try {
      const store = await ensureReady();
      res.json(await store.replace(req.body));
    } catch (err) {
      handleRouteError(res, err, 'Unable to save tournament data.');
    }
  });

  app.post('/api/tournament/matches/:matchId/result', async (req: Request, res: Response) => {
    const matchId = String(req.params.matchId || '').trim();
    const winnerId = typeof req.body?.winnerId === 'string' ? req.body.winnerId.trim() : '';

    if (!matchId || !winnerId) {
      res.status(400).json({ error: 'matchId and winnerId are required.' });
      return;
    }

    try {
      const store = await ensureReady();
      res.json(await store.recordMatchResult(matchId, winnerId));
    } catch (err) {
      handleRouteError(res, err, 'Unable to save match result.');
    }
  });

  app.post('/api/tournament/reset', async (_req: Request, res: Response) => {
    try {
      const store = await ensureReady();
      res.json(await store.reset());
    } catch (err) {
      handleRouteError(res, err, 'Unable to reset tournament.');
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CourtGrid server running on http://0.0.0.0:${PORT} (storage: ${activeStore.mode})`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`Server failed to bind port ${PORT}:`, err.message);
    process.exit(1);
  });

  const shutdown = async () => {
    server.close();
    await activeStore.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});

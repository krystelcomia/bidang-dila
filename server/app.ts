import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { getDb } from './db.js';
import { initDatabase } from './seed.js';
import { getAudioStorageBackend } from './storage.js';
import authRouter from './routes/auth.js';
import audioRouter from './routes/audio.js';
import studentRouter from './routes/student.js';
import adminRouter from './routes/admin.js';
import reportsRouter from './routes/reports.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Normalize Vercel rewrite path param if routed through /api/index?__vpath=...
  app.use((req, _res, next) => {
    if (req.url) {
      const parsed = new URL(req.url, 'http://localhost');
      const vpath = parsed.searchParams.get('__vpath');
      if (vpath !== null) {
        parsed.searchParams.delete('__vpath');
        const qs = parsed.searchParams.toString();
        req.url = `/api/${vpath}${qs ? `?${qs}` : ''}`;
      }
    }
    next();
  });

  const jsonParser = express.json({ limit: '4mb' });
  const urlParser = express.urlencoded({ extended: true });

  app.use((req, res, next) => {
    if (req.readableEnded && req.body !== undefined) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  app.use((req, res, next) => {
    if (req.readableEnded && req.body !== undefined) {
      next();
      return;
    }
    urlParser(req, res, next);
  });

  // Lazy DB + seed initialization on incoming API requests (safe at build time without env vars)
  app.use('/api', async (_req, _res, next) => {
    await initDatabase();
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const db = await getDb();
    const audioStorage = await getAudioStorageBackend();
    res.json({
      ok: true,
      service: 'bidang-dila',
      database: db.storageMode,
      audioStorage,
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', audioRouter);
  app.use('/api/student', studentRouter);
  app.use('/api/admin/reports', reportsRouter);
  app.use('/api/admin', adminRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) {
      next();
      return;
    }
    console.error('Bidang-Dila API error:', err);
    const message = err instanceof Error ? err.message : 'May naganap na hindi inaasahang error.';
    if (res.headersSent) {
      next(err);
      return;
    }
    res.status(400).json({ error: message });
  });

  return app;
}

export function attachStaticClient(app: express.Express): void {
  const distClientDir = path.resolve(process.cwd(), 'dist/client');
  if (fs.existsSync(distClientDir)) {
    app.use(express.static(distClientDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distClientDir, 'index.html'));
    });
  }
}

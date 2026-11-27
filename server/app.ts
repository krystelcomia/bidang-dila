import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { initDatabase } from './seed.js';
import authRouter from './routes/auth.js';
import audioRouter from './routes/audio.js';
import studentRouter from './routes/student.js';
import adminRouter from './routes/admin.js';
import reportsRouter from './routes/reports.js';

export function createApp() {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'bidang-dila' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', audioRouter);
  app.use('/api/student', studentRouter);
  app.use('/api/admin/reports', reportsRouter);
  app.use('/api/admin', adminRouter);

  // Error handler for multer / unexpected API errors
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) {
      next();
      return;
    }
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

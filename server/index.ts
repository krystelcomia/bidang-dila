import 'dotenv/config';
import { attachStaticClient, createApp } from './app.js';
import { initDatabase } from './seed.js';

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  await initDatabase();
  const app = createApp();

  if (process.env.NODE_ENV === 'production') {
    attachStaticClient(app);
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, () => {
    console.log(`Bidang-Dila server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Bidang-Dila server:', err);
  process.exit(1);
});

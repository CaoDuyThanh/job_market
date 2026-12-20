import { defineConfig } from 'vitest/config';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: process.env.JOB_MARKET_LOCAL_CSV === '1' ? [{
    name: 'local-job-data',
    apply: 'serve',
    configureServer(server) {
      const path = resolve(server.config.root, '../data/dashboard-local.csv');
      server.middlewares.use('/__local_jobs.csv', (req, res, next) => {
        if (req.method !== 'GET' || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) return next();
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const stream = createReadStream(path);
        stream.on('error', () => { if (!res.headersSent) res.statusCode = 404; res.end(); });
        stream.pipe(res);
      });
    },
  }] : [],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: { reporter: ['text', 'html'] },
  },
  build: { target: 'es2022' },
});

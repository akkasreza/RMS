import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { db } from './server/db.ts';
import { authAndAdminRouter } from './server/routes/authAndAdmin.ts';
import { hrAndOpsRouter } from './server/routes/hrAndOps.ts';
import { activitiesAndMoreRouter } from './server/routes/activitiesAndMore.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);

  // Basic security headers (without X-Frame-Options so preview iframe works cleanly)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    // Configurable CORS allowlist for separately hosted Vercel Frontend -> RMS Backend
    const origin = req.headers.origin;
    if (origin) {
      const configured = (process.env.CORS_ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !s.startsWith('#'));
      const isAllowed =
        configured.includes('*') ||
        configured.includes(origin) ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:');

      if (isAllowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-RMS-Client');
        res.setHeader('Access-Control-Max-Age', '86400');
      }
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // Public health check for Web, Native Android, and Load Balancers
  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({
        status: 'ok',
        product: 'REZA MANAGEMENT SYSTEM (RMS)',
        apiVersion: '1.0.0',
        clients: ['web', 'android'],
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({ status: 'degraded', error: 'Database unavailable.' });
    }
  });

  // Lightweight API client usage telemetry for Monitoring & Budget Alerts
  app.use('/api', (req, res, next) => {
    const startPath = (req.path || '/').split('/').slice(0, 3).join('/') || '/';
    const clientHeader = String(req.headers['x-rms-client'] || '').toLowerCase();
    const ua = String(req.headers['user-agent'] || '').toLowerCase();
    const clientType = clientHeader === 'android' || ua.includes('rms-android') ? 'android' : 'web';
    res.on('finish', () => {
      if (startPath === '/health') return;
      try {
        db.prepare(
          `INSERT INTO api_request_metrics (client_type, method, path_group, status_code) VALUES (?, ?, ?, ?)`
        ).run(clientType, req.method, startPath, res.statusCode);
      } catch {
        // Non-blocking telemetry
      }
    });
    next();
  });

  // Mount RMS API routers
  app.use('/api', authAndAdminRouter);
  app.use('/api', hrAndOpsRouter);
  app.use('/api', activitiesAndMoreRouter);

  // Explicit JSON 404 for unmatched API routes (never fall through to SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Multer & API error handler
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('API Error:', err);
    res.status(err?.status || 400).json({ error: err?.message || 'Unexpected server error.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`REZA MANAGEMENT SYSTEM (RMS) server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RMS server:', err);
  process.exit(1);
});

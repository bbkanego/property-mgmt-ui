import express, { Router } from 'express';
import cors from 'cors';
import { config } from './config';
import { proxyRouter } from './routes/proxy.routes';

/**
 * Property Management BFF
 *
 * A thin backend-for-frontend between the Angular UI and the real backend
 * (property-management-server, a Spring Boot service). Responsibilities:
 *   - CORS for the browser (the Angular dev server calls the BFF on :3000).
 *   - A local /api/health endpoint so the BFF can report its own liveness.
 *   - Forward every other /api request to the upstream service — headers
 *     (including `Authorization`) and body included — and stream the
 *     response back. Authentication and data access live in the upstream
 *     service; the BFF adds no logic of its own.
 *
 * Note: request bodies are deliberately NOT parsed here (no express.json())
 * so the proxy can stream them through to the upstream untouched.
 */
export function createServer(): express.Express {
  const app = express();

  // CORS: allow the dev server (Angular CLI) to call the BFF.
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? 'http://localhost:4200',
    }),
  );

  // Local health endpoint — stays up even when the backend is down.
  const healthRouter = Router();
  healthRouter.get('/', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'property-management-server' });
  });
  app.use('/api/health', healthRouter);

  // Everything else under /api is proxied to the upstream backend.
  app.use('/api', proxyRouter);

  // Central error handling.
  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'Resource not found.' });
  });

  return app;
}

if (require.main === module) {
  const app = createServer();
  app.listen(config.port, () => {
    console.log(`Property Management server listening on http://localhost:${config.port}`);
  });
}

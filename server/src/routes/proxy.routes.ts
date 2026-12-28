import { Router } from 'express';
import http from 'node:http';
import { config } from '../config';

/**
 * Thin reverse proxy to the real backend (property-management-server, a
 * Spring Boot service).
 *
 * Forwards the method, path, query string, headers (including
 * `Authorization`) and the request body to the upstream, and streams the
 * response back untouched. The BFF deliberately implements no API logic:
 * authentication, data access and error shapes all live in the upstream
 * service, so this layer never needs to change when the API evolves.
 *
 * `/api/health` is excluded from the proxy (see server.ts) so the BFF can
 * still report its own liveness when the upstream is down.
 */
export const proxyRouter = Router();

proxyRouter.use((req, res) => {
  const upstream = new URL(config.upstreamBaseUrl);
  const host = `${upstream.hostname}:${upstream.port || 80}`;
  // The upstream base URL may carry a path prefix (the backend's servlet
  // context path, /propmax); prepend it to every forwarded path. Root URLs
  // reduce to an empty prefix.
  const basePath = upstream.pathname.replace(/\/+$/, '');

  const proxyReq = http.request({
    hostname: upstream.hostname,
    port: upstream.port || 80,
    path: `${basePath}${req.originalUrl}`, // prefix + path + query string
    method: req.method,
    headers: {
      ...req.headers,
      host, // rewrite Host for the upstream
    },
  });

  // Surface an unreachable upstream as a clean 502 instead of hanging.
  // A refused connection almost always means the Spring Boot backend simply
  // isn't running, so say that plainly and how to fix it; any other failure
  // (timeout, reset, DNS, ...) keeps the raw cause for debugging.
  proxyReq.on('error', (err: Error) => {
    if (!res.headersSent) {
      // Node socket errors carry a `code` (e.g. ECONNREFUSED) that the
      // base Error type doesn't declare.
      const backendDown = (err as NodeJS.ErrnoException).code === 'ECONNREFUSED';
      res.status(502).json({
        error: 'upstream_unavailable',
        message: backendDown
          ? `The Property Management backend is not running at ${config.upstreamBaseUrl}. ` +
            'Start the backend (property-management-server) and try again.'
          : `The Property Management backend at ${config.upstreamBaseUrl} is unreachable: ${err.message}`,
      });
    }
  });

  // Abandon the upstream request if the client goes away.
  res.on('close', () => {
    proxyReq.destroy();
  });

  // Stream the upstream response back to the client, status and headers intact.
  proxyReq.on('response', (upstreamRes) => {
    res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
    upstreamRes.pipe(res);
  });

  req.pipe(proxyReq);
});

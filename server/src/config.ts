/**
 * Central configuration for the server.
 * Values can be overridden with environment variables (see .env.example).
 */

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export interface AppConfig {
  port: number;
  /**
   * Base URL of the upstream backend (property-management-server, a Spring
   * Boot service). May include a path prefix: the backend serves everything
   * under the servlet context path /propmax, so the default carries it and
   * the proxy prepends it to every forwarded request. Override with
   * UPSTREAM_BASE_URL when deploying elsewhere.
   */
  upstreamBaseUrl: string;
}

export const config: AppConfig = {
  port: envInt('PORT', 3000),
  upstreamBaseUrl: process.env.UPSTREAM_BASE_URL || 'http://localhost:8081/propmax',
};

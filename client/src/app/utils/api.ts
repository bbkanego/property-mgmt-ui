import { HttpErrorResponse, HttpParams } from '@angular/common/http';

/**
 * The backend's error contract: every failure response body looks like
 *
 *   { "error": "<code>", "message": "<user-facing text>" }
 *
 * `apiErrorMessage` turns any thrown value (typically an Angular
 * HttpErrorResponse) into that message so pages can render it directly.
 */
export interface ApiErrorBody {
  error: string;
  message: string;
}

/** Extract a user-facing message from a failed API call. Never throws. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as ApiErrorBody | null | undefined;
    if (body && typeof body.message === 'string' && body.message.trim() !== '') {
      return body.message;
    }
    const status = err.status !== 0 ? `status ${err.status}` : 'network error';
    return `Request failed (${status}).`;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Build HttpParams from a plain object, skipping `undefined` values so
 * optional query filters are simply not sent.
 */
export function toParams(values: Record<string, string | number | undefined>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params = params.set(key, String(value));
  }
  return params;
}

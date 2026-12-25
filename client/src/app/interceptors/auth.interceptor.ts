import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { API_BASE_URL } from '../config';

/**
 * Functional HTTP interceptor that attaches the OAuth access token to
 * outgoing requests as `Authorization: Bearer <token>`.
 *
 * Requests are only decorated when they target the BFF and a token exists;
 * once the real OAuth flow lands, nothing here needs to change — the
 * AuthService simply holds a provider-issued token instead of the dummy one.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token();

  if (token && req.url.startsWith(API_BASE_URL)) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(req);
};

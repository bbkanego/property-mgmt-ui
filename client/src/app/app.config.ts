import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideNativeDateAdapter } from '@angular/material/core';
import { routes } from './app.routes';
import { authInterceptor } from './interceptors/auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // Material components (ripples, table rows, dialogs) expect animations.
    provideAnimations(),
    // Native DateAdapter for mat-datepicker (no date library is installed).
    provideNativeDateAdapter(),
    // HTTP client with the OAuth bearer-token interceptor registered.
    provideHttpClient(withInterceptors([authInterceptor])),
  ],
};

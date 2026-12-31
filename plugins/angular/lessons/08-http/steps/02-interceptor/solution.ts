import { Service, inject, signal } from '@angular/core';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

@Service()
export class Session {
  readonly token = signal<string | null>(null);
  readonly expired = signal(false);

  expire() {
    this.token.set(null);
    this.expired.set(true);
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(Session);
  if (!req.url.startsWith('/api/')) return next(req);

  const token = session.token();
  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) session.expire();
      return throwError(() => error);
    }),
  );
};

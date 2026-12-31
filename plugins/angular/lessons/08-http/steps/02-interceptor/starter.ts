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
  return next(req);
};

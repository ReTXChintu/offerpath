import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { Subject, concatMap, exhaustMap, mergeMap, switchMap } from 'rxjs';

@Component({
  selector: 'app-board',
  template: `
    <button type="button" class="send" (click)="send$.next()">Send application</button>
    <button type="button" class="screen" (click)="move$.next('screening')">Screening</button>
    <button type="button" class="interview" (click)="move$.next('interview')">Interview</button>
    <button type="button" class="offer" (click)="move$.next('offer')">Offer</button>
    <p>Sent: {{ sent() }}. Column: {{ column() }}</p>
  `,
})
export class Board {
  private readonly http = inject(HttpClient);
  readonly send$ = new Subject<void>();
  readonly move$ = new Subject<string>();
  readonly sent = signal(0);
  readonly column = signal('applied');

  constructor() {
    this.send$
      .pipe(
        mergeMap(() => this.http.post('/api/applications', {})),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.sent.update((n) => n + 1));

    this.move$
      .pipe(
        mergeMap((column) => this.http.put<string>('/api/applications/1/column', { column })),
        takeUntilDestroyed(),
      )
      .subscribe((column) => this.column.set(column));
  }
}

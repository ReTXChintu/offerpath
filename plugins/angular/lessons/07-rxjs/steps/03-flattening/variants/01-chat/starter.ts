import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { Subject, concatMap, exhaustMap, mergeMap, switchMap } from 'rxjs';

@Component({
  selector: 'app-chat-box',
  template: `
    <button type="button" class="older" (click)="older$.next()">Load older</button>
    <button type="button" class="hello" (click)="send$.next('Hello')">Say hello</button>
    <button type="button" class="thanks" (click)="send$.next('Thanks')">Say thanks</button>
    <p>{{ messages().join(' | ') }}</p>
  `,
})
export class ChatBox {
  private readonly http = inject(HttpClient);
  readonly older$ = new Subject<void>();
  readonly send$ = new Subject<string>();
  readonly messages = signal<string[]>([]);

  constructor() {
    this.older$
      .pipe(
        switchMap(() => this.http.get<string[]>('/api/messages/older')),
        takeUntilDestroyed(),
      )
      .subscribe((older) => this.messages.update((list) => [...older, ...list]));

    this.send$
      .pipe(
        switchMap((text) => this.http.post<string>('/api/messages', { text })),
        takeUntilDestroyed(),
      )
      .subscribe((text) => this.messages.update((list) => [...list, text]));
  }
}

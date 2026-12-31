import { Component, Service, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, interval, switchMap } from 'rxjs';

@Service()
export class Clock {
  asked = 0;

  secondsLeft() {
    this.asked += 1;
    return 3600 - this.asked;
  }
}

@Component({
  selector: 'app-interview-countdown',
  template: `
    <button type="button" (click)="watch()">Start</button>
    <p>{{ left() }} seconds</p>
  `,
})
export class InterviewCountdown {
  private readonly clock = inject(Clock);
  readonly left = signal(3600);

  private readonly starts = new Subject<void>();

  constructor() {
    this.starts
      .pipe(
        switchMap(() => interval(1000)),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.left.set(this.clock.secondsLeft()));
  }

  watch() {
    this.starts.next();
  }
}

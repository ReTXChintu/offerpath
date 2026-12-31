import { Component, computed, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-stepper',
  template: `
    <button type="button" class="less" [disabled]="value() <= min()" (click)="changed.emit(value() - 1)">−</button>
    <b>{{ value() }}</b>
    <button type="button" class="more" (click)="changed.emit(value() + 1)">+</button>
  `,
})
export class Stepper {
  readonly value = input.required<number>();
  readonly min = input(0);
  readonly changed = output<number>();
}

@Component({
  selector: 'app-order',
  imports: [Stepper],
  template: `
    @for (line of lines(); track line.id) {
      <div>{{ line.name }} <app-stepper [value]="line.amount" (changed)="set(line.id, $event)" /></div>
    }
    <p>Total: {{ total() }}</p>
  `,
})
export class Order {
  readonly lines = signal([
    { id: 1, name: 'Tea', amount: 2 },
    { id: 2, name: 'Coffee', amount: 3 },
  ]);
  readonly total = computed(() => this.lines().reduce((sum, line) => sum + line.amount, 0));

  set(id: number, amount: number) {
    this.lines.update((lines) => lines.map((l) => (l.id === id ? { ...l, amount } : l)));
  }
}

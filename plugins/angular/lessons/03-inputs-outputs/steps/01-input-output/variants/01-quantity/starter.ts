import { Component, computed, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-stepper',
  template: `
    <button type="button" class="less">−</button>
    <b></b>
    <button type="button" class="more">+</button>
  `,
})
export class Stepper {}

@Component({
  selector: 'app-order',
  imports: [Stepper],
  template: `
    @for (line of lines(); track line.id) {
      <div>{{ line.name }} <app-stepper /></div>
    }
    <p>Total: 0</p>
  `,
})
export class Order {
  readonly lines = signal([
    { id: 1, name: 'Tea', amount: 2 },
    { id: 2, name: 'Coffee', amount: 3 },
  ]);
}

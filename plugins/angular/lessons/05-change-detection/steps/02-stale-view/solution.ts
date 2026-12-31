import { Component, Service, inject, signal } from '@angular/core';

@Service()
export class PriceFeed {
  private listeners: ((price: number) => void)[] = [];

  onPrice(listener: (price: number) => void) {
    this.listeners.push(listener);
  }

  /** The outside world: a socket, a chart library, another tab. */
  arrive(price: number) {
    for (const listener of this.listeners) listener(price);
  }
}

@Component({
  selector: 'app-price-ticker',
  template: `<p>Price: {{ price() }}</p>`,
})
export class PriceTicker {
  readonly price = signal(100);

  constructor() {
    inject(PriceFeed).onPrice((price) => {
      this.price.set(price);
    });
  }
}

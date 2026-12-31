import { Component, computed, linkedSignal, signal } from '@angular/core';

const CITIES: Record<string, string[]> = {
  India: ['Pune', 'Bengaluru', 'Remote'],
  Germany: ['Berlin', 'Munich', 'Remote'],
};

@Component({
  selector: 'app-city-picker',
  template: `
    <p>{{ country() }}: {{ city() }}</p>
    @for (c of cities(); track c) {
      <button type="button" (click)="city.set(c)">{{ c }}</button>
    }
  `,
})
export class CityPicker {
  readonly country = signal('India');
  readonly cities = computed(() => CITIES[this.country()]);
  readonly city = linkedSignal<string[], string>({
    source: this.cities,
    computation: (cities, previous) =>
      cities.find((city) => city === previous?.value) ?? cities[0],
  });
}

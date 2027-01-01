import { computed, shallowRef } from 'vue';

export interface Price {
  id: number;
  price: number;
}

export function usePrices() {
  const prices = shallowRef<Price[]>([]);
  const average = computed(
    () => prices.value.reduce((sum, p) => sum + p.price, 0) / (prices.value.length || 1),
  );

  function replace(list: Price[]) {
    prices.value = list;
  }

  function setPrice(id: number, price: number) {
    prices.value = prices.value.map((p) => (p.id === id ? { ...p, price } : p));
  }

  return { prices, average, replace, setPrice };
}

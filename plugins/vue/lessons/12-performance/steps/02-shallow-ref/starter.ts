import { computed, ref } from 'vue';

export interface Price {
  id: number;
  price: number;
}

export function usePrices() {
  const prices = ref<Price[]>([]);
  const average = computed(
    () => prices.value.reduce((sum, p) => sum + p.price, 0) / (prices.value.length || 1),
  );

  function replace(list: Price[]) {
    prices.value = list;
  }

  function setPrice(id: number, price: number) {
    const entry = prices.value.find((p) => p.id === id);
    if (entry) entry.price = price;
  }

  return { prices, average, replace, setPrice };
}

import { ref, toValue, watch, type MaybeRefOrGetter } from 'vue';

export function useJson<T>(url: MaybeRefOrGetter<string>) {
  const data = ref<T | null>(null);
  const error = ref<Error | null>(null);
  const loading = ref(false);

  fetch(toValue(url))
    .then((response) => response.json())
    .then((json) => (data.value = json));

  return { data, error, loading };
}

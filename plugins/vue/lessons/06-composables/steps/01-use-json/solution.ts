import { ref, toValue, watch, type MaybeRefOrGetter } from 'vue';

export function useJson<T>(url: MaybeRefOrGetter<string>) {
  const data = ref<T | null>(null);
  const error = ref<Error | null>(null);
  const loading = ref(false);

  watch(
    () => toValue(url),
    async (address, _before, onCleanup) => {
      const controller = new AbortController();
      const { signal } = controller;
      onCleanup(() => controller.abort());
      loading.value = true;
      error.value = null;
      try {
        const response = await fetch(address, { signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const json = await response.json();
        if (!signal.aborted) data.value = json;
      } catch (e) {
        if (!signal.aborted) error.value = e as Error;
      }
      if (!signal.aborted) loading.value = false;
    },
    { immediate: true },
  );

  return { data, error, loading };
}

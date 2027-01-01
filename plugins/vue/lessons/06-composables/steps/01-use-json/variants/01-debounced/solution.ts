import { ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';

export function useDebounced<T>(source: Ref<T> | (() => T), ms: MaybeRefOrGetter<number>) {
  const late = ref(toValue(source)) as Ref<T>;
  watch(source, (value, _before, onCleanup) => {
    const timer = setTimeout(() => (late.value = value), toValue(ms));
    onCleanup(() => clearTimeout(timer));
  });
  return late;
}

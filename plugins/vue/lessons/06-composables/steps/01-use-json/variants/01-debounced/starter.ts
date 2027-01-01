import { ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';

export function useDebounced<T>(source: Ref<T> | (() => T), ms: MaybeRefOrGetter<number>) {
  const late = ref(toValue(source)) as Ref<T>;
  setTimeout(() => (late.value = toValue(source)), toValue(ms));
  return late;
}

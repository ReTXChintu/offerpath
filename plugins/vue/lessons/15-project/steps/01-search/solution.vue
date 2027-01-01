// ==== file: JobSearch.vue ====
<script setup lang="ts">
import { computed, ref, watch } from 'vue';

interface Job {
  id: number;
  company: string;
  role: string;
}

type State = { kind: 'searching' } | { kind: 'failed' } | { kind: 'ready'; jobs: Job[] };

const typed = ref('');
const asked = ref('');
const state = ref<State>({ kind: 'searching' });

watch(typed, (text, _before, onCleanup) => {
  const timer = setTimeout(() => (asked.value = text), 250);
  onCleanup(() => clearTimeout(timer));
});

watch(
  asked,
  async (text, _before, onCleanup) => {
    const controller = new AbortController();
    const { signal } = controller;
    onCleanup(() => controller.abort());
    state.value = { kind: 'searching' };
    try {
      const response = await fetch(`/api/jobs?q=${encodeURIComponent(text)}`, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const jobs: Job[] = await response.json();
      if (!signal.aborted) state.value = { kind: 'ready', jobs };
    } catch {
      if (!signal.aborted) state.value = { kind: 'failed' };
    }
  },
  { immediate: true },
);

const status = computed(() => {
  if (state.value.kind === 'searching') return 'Searching…';
  if (state.value.kind === 'failed') return 'The search failed';
  const n = state.value.jobs.length;
  return n ? `${n} job${n === 1 ? '' : 's'}` : 'Nothing found';
});
</script>

<template>
  <input v-model="typed" placeholder="Company or role" />
  <p class="status">{{ status }}</p>
  <ul v-if="state.kind === 'ready'">
    <li v-for="job in state.jobs" :key="job.id">{{ job.company }}: {{ job.role }}</li>
  </ul>
</template>

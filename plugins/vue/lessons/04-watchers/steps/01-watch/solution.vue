// ==== file: JobDetails.vue ====
<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{ id: number }>();

const title = ref('');
const failed = ref(false);

watch(
  () => props.id,
  async (id, _before, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    title.value = '';
    failed.value = false;
    try {
      const response = await fetch(`/api/jobs/${id}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      title.value = (await response.json()).title;
    } catch {
      if (!controller.signal.aborted) failed.value = true;
    }
  },
  { immediate: true },
);
</script>

<template>
  <p v-if="failed">Could not load job {{ id }}</p>
  <p v-else>{{ title || 'Loading…' }}</p>
</template>

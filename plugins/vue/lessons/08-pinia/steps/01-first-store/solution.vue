// ==== file: saved-jobs.ts ====
import { computed, ref } from 'vue';
import { defineStore } from 'pinia';

export const useSavedJobs = defineStore('saved-jobs', () => {
  const ids = ref<number[]>([]);
  const count = computed(() => ids.value.length);

  function isSaved(id: number) {
    return ids.value.includes(id);
  }

  function toggle(id: number) {
    ids.value = isSaved(id) ? ids.value.filter((i) => i !== id) : [...ids.value, id];
  }

  return { ids, count, isSaved, toggle };
});

// ==== file: SaveButton.vue ====
<script setup lang="ts">
import { useSavedJobs } from './saved-jobs';

defineProps<{ jobId: number }>();

const saved = useSavedJobs();
</script>

<template>
  <button type="button" @click="saved.toggle(jobId)">
    {{ saved.isSaved(jobId) ? 'Saved' : 'Save' }}
  </button>
</template>

// ==== file: HeaderBadge.vue ====
<script setup lang="ts">
import { useSavedJobs } from './saved-jobs';

const saved = useSavedJobs();
</script>

<template>
  <span class="badge">{{ saved.count }}</span>
</template>

// ==== file: saved-jobs.ts ====
import { computed, ref } from 'vue';
import { defineStore } from 'pinia';

export const useSavedJobs = defineStore('saved-jobs', () => {
  const ids = ref<number[]>([]);

  return { ids };
});

// ==== file: SaveButton.vue ====
<script setup lang="ts">
defineProps<{ jobId: number }>();
</script>

<template>
  <button type="button">Save</button>
</template>

// ==== file: HeaderBadge.vue ====
<script setup lang="ts">
</script>

<template>
  <span class="badge">0</span>
</template>

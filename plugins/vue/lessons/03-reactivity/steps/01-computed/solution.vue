// ==== file: jobs.ts ====
export interface Job {
  id: number;
  title: string;
}

/** How often the list was filtered. The checks read it. */
export const stats = { calls: 0 };

export function filterJobs(jobs: Job[], query: string) {
  stats.calls += 1;
  return jobs.filter((job) => job.title.toLowerCase().includes(query.toLowerCase()));
}

// ==== file: JobSearch.vue ====
<script setup lang="ts">
import { computed, ref } from 'vue';
import { filterJobs } from './jobs';

const jobs = ref([
  { id: 1, title: 'Vue Developer' },
  { id: 2, title: 'React Developer' },
  { id: 3, title: 'Tech Lead' },
]);
const query = ref('');
const note = ref('');

const visible = computed(() => filterJobs(jobs.value, query.value));
</script>

<template>
  <input v-model="query" class="query" placeholder="Title" />
  <input v-model="note" class="note" placeholder="Note" />
  <button type="button" @click="jobs.push({ id: 4, title: 'Go Developer' })">One more</button>
  <p>{{ visible.length }} jobs. {{ note }}</p>
  <ul>
    <li v-for="job in visible" :key="job.id">{{ job.title }}</li>
  </ul>
</template>

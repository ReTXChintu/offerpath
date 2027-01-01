// ==== file: jobs.ts ====
export const jobs = [
  { id: 1, title: 'Vue Developer' },
  { id: 2, title: 'React Developer' },
  { id: 3, title: 'Tech Lead' },
];

// ==== file: JobPage.vue ====
<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { jobs } from './jobs';

const route = useRoute();
const id = Number(route.params.id);
const job = jobs.find((j) => j.id === id);
const next = jobs.find((j) => j.id === id + 1);
</script>

<template>
  <h1>{{ job?.title ?? 'No such job' }}</h1>
  <RouterLink v-if="next" :to="`/jobs/${next.id}`">Next job</RouterLink>
</template>

// ==== file: router.ts ====
import { createRouter, type RouterHistory } from 'vue-router';
import JobPage from './JobPage.vue';

export const createAppRouter = (history: RouterHistory) =>
  createRouter({
    history,
    routes: [{ path: '/jobs/:id', component: JobPage }],
  });

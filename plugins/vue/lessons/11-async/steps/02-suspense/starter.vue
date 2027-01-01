// ==== file: api.ts ====
export async function getJson(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// ==== file: CompanyPanel.vue ====
<script setup lang="ts">
import { getJson } from './api';

const company: { name: string } = await getJson('/api/company');
</script>

<template>
  <h2>{{ company.name }}</h2>
</template>

// ==== file: JobsPanel.vue ====
<script setup lang="ts">
import { getJson } from './api';

const jobs: { id: number; title: string }[] = await getJson('/api/jobs');
</script>

<template>
  <ul>
    <li v-for="job in jobs" :key="job.id">{{ job.title }}</li>
  </ul>
</template>

// ==== file: Overview.vue ====
<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue';
import CompanyPanel from './CompanyPanel.vue';
import JobsPanel from './JobsPanel.vue';
</script>

<template>
  <CompanyPanel />
  <JobsPanel />
</template>

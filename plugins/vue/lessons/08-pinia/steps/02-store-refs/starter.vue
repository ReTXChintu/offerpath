// ==== file: applications.ts ====
import { computed, ref } from 'vue';
import { defineStore } from 'pinia';

export interface Application {
  id: number;
  company: string;
}

export const useApplications = defineStore('applications', () => {
  const list = ref<Application[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  const count = computed(() => list.value.length);

  async function load() {
    loading.value = true;
    const response = await fetch('/api/applications');
    list.value = await response.json();
    loading.value = false;
  }

  return { list, loading, failed, count, load };
});

// ==== file: Header.vue ====
<script setup lang="ts">
import { useApplications } from './applications';

const { count, load } = useApplications();
void load();
</script>

<template>
  <header>{{ count }} applications</header>
</template>

// ==== file: ApplicationList.vue ====
<script setup lang="ts">
import { useApplications } from './applications';

const { list, loading, failed, load } = useApplications();
void load();
</script>

<template>
  <p v-if="loading">Loading…</p>
  <p v-else-if="failed">Could not load</p>
  <ul v-else>
    <li v-for="application in list" :key="application.id">{{ application.company }}</li>
  </ul>
</template>

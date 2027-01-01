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

  let running: Promise<void> | null = null;

  async function request() {
    loading.value = true;
    failed.value = false;
    try {
      const response = await fetch('/api/applications');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      list.value = await response.json();
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
      running = null;
    }
  }

  function load() {
    running ??= request();
    return running;
  }

  return { list, loading, failed, count, load };
});

// ==== file: Header.vue ====
<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { useApplications } from './applications';

const applications = useApplications();
const { count } = storeToRefs(applications);
void applications.load();
</script>

<template>
  <header>{{ count }} applications</header>
</template>

// ==== file: ApplicationList.vue ====
<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { useApplications } from './applications';

const applications = useApplications();
const { list, loading, failed } = storeToRefs(applications);
void applications.load();
</script>

<template>
  <p v-if="loading">Loading…</p>
  <p v-else-if="failed">Could not load</p>
  <ul v-else>
    <li v-for="application in list" :key="application.id">{{ application.company }}</li>
  </ul>
</template>

// ==== file: JobList.vue ====
<script setup lang="ts">
import { ref } from 'vue';

interface Job {
  id: number;
  company: string;
  title: string;
}

defineProps<{ jobs: Job[] | null; error?: string }>();

const notesOpen = ref(false);
</script>

<template>
  <p v-if="error" class="error">{{ error }}</p>
  <p v-else-if="jobs === null" class="loading">Loading…</p>
  <p v-else-if="jobs.length === 0" class="empty">No jobs yet</p>
  <ul v-else>
    <li v-for="job in jobs" :key="job.id">{{ job.company }}: {{ job.title }}</li>
  </ul>

  <button type="button" @click="notesOpen = !notesOpen">Notes</button>
  <div v-show="notesOpen" class="notes">
    <textarea placeholder="What to ask them"></textarea>
  </div>
</template>

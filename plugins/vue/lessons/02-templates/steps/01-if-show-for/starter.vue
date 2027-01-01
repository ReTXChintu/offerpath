// ==== file: JobList.vue ====
<script setup lang="ts">
import { ref } from 'vue';

interface Job {
  id: number;
  company: string;
  title: string;
}

defineProps<{ jobs: Job[] | null; error?: string }>();
</script>

<template>
  <p class="error">{{ error }}</p>
  <p class="loading">Loading…</p>
  <p class="empty">No jobs yet</p>
  <ul>
    <li>Company: Title</li>
  </ul>

  <button type="button">Notes</button>
  <div class="notes">
    <textarea placeholder="What to ask them"></textarea>
  </div>
</template>

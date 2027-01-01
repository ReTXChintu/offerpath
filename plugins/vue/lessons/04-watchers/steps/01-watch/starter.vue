// ==== file: JobDetails.vue ====
<script setup lang="ts">
import { onMounted, ref } from 'vue';

const props = defineProps<{ id: number }>();

const title = ref('');
const failed = ref(false);

onMounted(async () => {
  const response = await fetch(`/api/jobs/${props.id}`);
  const job = await response.json();
  title.value = job.title;
});
</script>

<template>
  <p v-if="failed">Could not load job {{ id }}</p>
  <p v-else>{{ title || 'Loading…' }}</p>
</template>

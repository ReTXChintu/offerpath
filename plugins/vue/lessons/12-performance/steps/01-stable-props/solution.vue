// ==== file: JobRow.vue ====
<script setup lang="ts">
defineProps<{
  job: { id: number; title: string };
  selected: boolean;
  format: { upper: boolean };
}>();
defineEmits<{ select: [] }>();
</script>

<template>
  <li :class="{ selected }" @click="$emit('select')">
    {{ format.upper ? job.title.toUpperCase() : job.title }}
  </li>
</template>

// ==== file: JobTable.vue ====
<script setup lang="ts">
import { ref } from 'vue';
import JobRow from './JobRow.vue';

const jobs = ref(Array.from({ length: 50 }, (_, i) => ({ id: i + 1, title: `Job ${i + 1}` })));
const selectedId = ref(1);
const note = ref('');
const format = { upper: true };
</script>

<template>
  <input v-model="note" placeholder="Note" />
  <p>{{ note }}</p>
  <ul>
    <JobRow
      v-for="job in jobs"
      :key="job.id"
      :job="job"
      :selected="job.id === selectedId"
      :format="format"
      @select="selectedId = job.id"
    />
  </ul>
</template>

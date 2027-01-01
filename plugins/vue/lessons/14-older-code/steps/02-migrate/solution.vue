// ==== file: SearchField.vue ====
<script setup lang="ts">
const query = defineModel<string>({ default: '' });
</script>

<template>
  <input v-model="query" placeholder="Title" />
</template>

// ==== file: JobFinder.vue ====
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import SearchField from './SearchField.vue';

const jobs = ref([
  { id: 1, title: 'Vue Developer' },
  { id: 2, title: 'React Developer' },
  { id: 3, title: 'Tech Lead' },
]);
const query = ref('');
const found = computed(() => {
  const text = query.value.toLowerCase();
  return jobs.value.filter((job) => job.title.toLowerCase().includes(text));
});

const seconds = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  timer = setInterval(() => seconds.value++, 1000);
});
onUnmounted(() => clearInterval(timer));

const capitals = (text: string) => text.toUpperCase();
</script>

<template>
  <div>
    <SearchField v-model="query" />
    <p class="open">{{ seconds }} s</p>
    <ul>
      <li v-for="job in found" :key="job.id">{{ capitals(job.title) }}</li>
    </ul>
  </div>
</template>

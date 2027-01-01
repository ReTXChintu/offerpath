// ==== file: SearchTab.vue ====
<script setup lang="ts">
import { ref } from 'vue';

const text = ref('');
</script>

<template>
  <input v-model="text" placeholder="Search" />
</template>

// ==== file: NewsTab.vue ====
<script setup lang="ts">
import { onActivated, onDeactivated, ref } from 'vue';

const news = ref<string[]>([]);
let timer: ReturnType<typeof setInterval> | undefined;

async function ask() {
  const response = await fetch('/api/news');
  if (response.ok) news.value = await response.json();
}

onActivated(() => {
  void ask();
  timer = setInterval(ask, 10_000);
});
onDeactivated(() => clearInterval(timer));
</script>

<template>
  <ul>
    <li v-for="line in news" :key="line">{{ line }}</li>
  </ul>
</template>

// ==== file: Tabs.vue ====
<script setup lang="ts">
import { shallowRef } from 'vue';
import NewsTab from './NewsTab.vue';
import SearchTab from './SearchTab.vue';

const current = shallowRef<typeof SearchTab | typeof NewsTab>(SearchTab);
</script>

<template>
  <button type="button" class="search" @click="current = SearchTab">Search</button>
  <button type="button" class="news" @click="current = NewsTab">News</button>
  <KeepAlive>
    <component :is="current" />
  </KeepAlive>
</template>

// ==== file: Salaries.vue ====
<script lang="ts">
console.log('Salaries.vue was loaded');
</script>

<template>
  <h1>Salaries</h1>
</template>

// ==== file: NotFound.vue ====
<template>
  <h1>Not found</h1>
</template>

// ==== file: router.ts ====
import { createRouter, type RouterHistory } from 'vue-router';
import NotFound from './NotFound.vue';
import Salaries from './Salaries.vue';

const page = (title: string) => ({ template: `<h1>${title}</h1>` });

export function createAppRouter(history: RouterHistory) {
  const router = createRouter({
    history,
    routes: [
      { path: '/', component: page('Jobs') },
      { path: '/salaries', component: Salaries },
      { path: '/offline', component: page('You are offline') },
      { path: '/broken', component: () => Promise.reject(new Error('The chunk is gone')) },
    ],
  });

  return router;
}

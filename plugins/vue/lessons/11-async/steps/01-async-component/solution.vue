// ==== file: SalaryChart.vue ====
<template>
  <figure>Salaries by city</figure>
</template>

// ==== file: network.ts ====
/** The way to the chart's code. The checks make it slow, or break it. */
export const network = { load: () => import('./SalaryChart.vue') };

// ==== file: Loading.vue ====
<template>
  <p class="loading">Loading the chart…</p>
</template>

// ==== file: Failed.vue ====
<template>
  <p class="failed">The chart could not be loaded</p>
</template>

// ==== file: SalaryPage.vue ====
<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue';
import Loading from './Loading.vue';
import Failed from './Failed.vue';
import { network } from './network';

const SalaryChart = defineAsyncComponent({
  loader: () => network.load(),
  loadingComponent: Loading,
  delay: 200,
  errorComponent: Failed,
  onError(_error, retry, fail, attempts) {
    if (attempts <= 2) retry();
    else fail();
  },
});

const open = ref(false);
</script>

<template>
  <h1>Salaries</h1>
  <button type="button" @click="open = true">Show the chart</button>
  <SalaryChart v-if="open" />
</template>

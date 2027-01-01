// ==== file: JobFilter.vue ====
<script setup lang="ts">
import { reactive } from 'vue';

const defaults = () => ({ city: 'Pune', years: 0 });

let filter = reactive(defaults());
const { city, years } = filter;

function reset() {
  filter = reactive(defaults());
}
</script>

<template>
  <input v-model="filter.city" placeholder="City" />
  <select v-model="filter.years">
    <option :value="0">any</option>
    <option :value="3">3</option>
    <option :value="5">5</option>
  </select>
  <button type="button" @click="reset">Reset</button>
  <p>Jobs in {{ city }}, {{ years }}+ years</p>
</template>

// ==== file: YearsPicker.vue ====
<script setup lang="ts">
import { ref } from 'vue';

const props = defineProps<{ label: string; years: number }>();

const years = ref(props.years);
</script>

<template>
  <p>{{ label }}: {{ years }} years</p>
  <button type="button" class="less" @click="years--">−</button>
  <button type="button" class="more" @click="years++">+</button>
</template>

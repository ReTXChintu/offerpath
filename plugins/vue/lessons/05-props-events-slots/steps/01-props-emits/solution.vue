// ==== file: YearsPicker.vue ====
<script setup lang="ts">
const { label, years, max = 10 } = defineProps<{ label: string; years: number; max?: number }>();
const emit = defineEmits<{ change: [years: number] }>();
</script>

<template>
  <p>{{ label }}: {{ years }} years</p>
  <button type="button" class="less" :disabled="years <= 0" @click="emit('change', years - 1)">
    −
  </button>
  <button type="button" class="more" :disabled="years >= max" @click="emit('change', years + 1)">
    +
  </button>
</template>

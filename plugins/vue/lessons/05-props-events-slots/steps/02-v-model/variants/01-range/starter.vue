// ==== file: SalaryRange.vue ====
<script setup lang="ts">
const from = defineModel<number>({ required: true });
</script>

<template>
  <input class="from" type="number" :value="from" />
  <input class="to" type="number" />
  <p>{{ from }} to ? lakh</p>
</template>

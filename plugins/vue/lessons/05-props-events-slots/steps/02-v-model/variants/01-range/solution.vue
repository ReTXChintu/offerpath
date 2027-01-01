// ==== file: SalaryRange.vue ====
<script setup lang="ts">
const from = defineModel<number>('from', { required: true });
const to = defineModel<number>('to', { required: true });

const numberOf = (event: Event) => (event.target as HTMLInputElement).valueAsNumber;

function setFrom(value: number) {
  if (Number.isNaN(value)) return;
  from.value = value;
  if (to.value < value) to.value = value;
}

function setTo(value: number) {
  if (Number.isNaN(value)) return;
  to.value = value;
  if (from.value > value) from.value = value;
}
</script>

<template>
  <input class="from" type="number" :value="from" @change="setFrom(numberOf($event))" />
  <input class="to" type="number" :value="to" @change="setTo(numberOf($event))" />
  <p>{{ from }} to {{ to }} lakh</p>
</template>

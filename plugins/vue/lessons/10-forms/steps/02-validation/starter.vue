// ==== file: ProfileForm.vue ====
<script setup lang="ts">
import { computed, reactive } from 'vue';

const emit = defineEmits<{
  save: [profile: { name: string; years: number; skills: string[] }];
}>();

const values = reactive({ name: '', years: '' as number | '', skills: [] as string[] });

function submit() {
  emit('save', { name: values.name, years: Number(values.years), skills: values.skills });
}
</script>

<template>
  <form novalidate @submit.prevent="submit">
    <label>Name <input v-model="values.name" class="name" /></label>
    <label>Years <input class="years" inputmode="numeric" /></label>
    <label><input type="checkbox" value="Vue" /> Vue</label>
    <label><input type="checkbox" value="React" /> React</label>
    <button>Save</button>
  </form>
</template>

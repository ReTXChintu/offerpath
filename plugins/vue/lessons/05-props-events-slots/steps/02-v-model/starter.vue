// ==== file: SkillsField.vue ====
<script setup lang="ts">
import { ref } from 'vue';

const skills = defineModel<string[]>({ required: true });
const text = ref('');

function add() {
  skills.value.push(text.value);
}
</script>

<template>
  <ul>
    <li v-for="skill in skills" :key="skill">
      <span>{{ skill }}</span>
      <button type="button" :aria-label="`Remove ${skill}`">×</button>
    </li>
  </ul>
  <input v-model="text" placeholder="A skill, then Enter" @keydown.enter.prevent="add" />
</template>

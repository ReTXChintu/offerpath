// ==== file: SkillsField.vue ====
<script setup lang="ts">
import { ref } from 'vue';

const skills = defineModel<string[]>({ required: true });
const text = ref('');

function add() {
  const skill = text.value.trim();
  const known = skills.value.some((s) => s.toLowerCase() === skill.toLowerCase());
  if (skill && !known) skills.value = [...skills.value, skill];
  text.value = '';
}

function remove(skill: string) {
  skills.value = skills.value.filter((s) => s !== skill);
}
</script>

<template>
  <ul>
    <li v-for="skill in skills" :key="skill">
      <span>{{ skill }}</span>
      <button type="button" :aria-label="`Remove ${skill}`" @click="remove(skill)">×</button>
    </li>
  </ul>
  <input v-model="text" placeholder="A skill, then Enter" @keydown.enter.prevent="add" />
</template>

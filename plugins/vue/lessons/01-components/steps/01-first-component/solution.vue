// ==== file: SkillCard.vue ====
<script setup lang="ts">
import { ref } from 'vue';

const skill = 'Vue';
const years = ref(0);
</script>

<template>
  <article class="card" :class="{ strong: years >= 3 }">
    <h2>{{ skill }}</h2>
    <p>{{ years }} {{ years === 1 ? 'year' : 'years' }}</p>
    <button type="button" class="less" :disabled="years === 0" @click="years--">−</button>
    <button type="button" class="more" @click="years++">+</button>
    <a :href="`/skills/${skill.toLowerCase()}`">All about it</a>
  </article>
</template>

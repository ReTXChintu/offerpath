// ==== file: SkillCard.vue ====
<script setup lang="ts">
import { ref } from 'vue';

const skill = 'Vue';
</script>

<template>
  <article class="card">
    <h2>skill</h2>
    <p>0 years</p>
    <button type="button" class="less">−</button>
    <button type="button" class="more">+</button>
    <a href="/skills/">All about it</a>
  </article>
</template>

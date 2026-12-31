// ==== file: InfoCard.vue ====
<template>
  <article>
    <h2><slot name="title">Untitled</slot></h2>
    <div class="body"><slot /></div>
    <footer v-if="$slots.actions"><slot name="actions" /></footer>
  </article>
</template>

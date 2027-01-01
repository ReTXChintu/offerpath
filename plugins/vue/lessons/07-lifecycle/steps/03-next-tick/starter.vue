// ==== file: EditableTitle.vue ====
<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue';

const title = ref('My search');
const editing = ref(false);

const field = useTemplateRef('field');

function edit() {
  editing.value = true;
  field.value?.focus();
}
</script>

<template>
  <input
    v-if="editing"
    ref="field"
    v-model="title"
    @keydown.enter="editing = false"
    @keydown.esc="editing = false"
  />
  <template v-else>
    <h1>{{ title }}</h1>
    <button type="button" @click="edit">Edit</button>
  </template>
</template>

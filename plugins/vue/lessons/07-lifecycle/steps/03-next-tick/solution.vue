// ==== file: EditableTitle.vue ====
<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue';

const title = ref('My search');
const draft = ref('');
const editing = ref(false);

const field = useTemplateRef('field');
const button = useTemplateRef('button');

async function edit() {
  draft.value = title.value;
  editing.value = true;
  await nextTick();
  field.value?.focus();
  field.value?.select();
}

async function finish(keep: boolean) {
  if (keep) title.value = draft.value;
  editing.value = false;
  await nextTick();
  button.value?.focus();
}
</script>

<template>
  <input
    v-if="editing"
    ref="field"
    v-model="draft"
    @keydown.enter="finish(true)"
    @keydown.esc="finish(false)"
  />
  <template v-else>
    <h1>{{ title }}</h1>
    <button ref="button" type="button" @click="edit">Edit</button>
  </template>
</template>

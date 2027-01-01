// ==== file: SaveJob.vue ====
<script setup lang="ts">
import { ref } from 'vue';

const props = defineProps<{ id: number }>();

const state = ref<'idle' | 'saving' | 'saved' | 'failed'>('idle');

async function save() {
  state.value = 'saving';
  try {
    const response = await fetch(`/api/saved/${props.id}`, { method: 'PUT' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.value = 'saved';
  } catch {
    state.value = 'failed';
  }
}
</script>

<template>
  <button type="button" :disabled="state === 'saving'" @click="save">Save</button>
  <p v-if="state === 'saved'">Saved</p>
  <p v-if="state === 'failed'">Could not save</p>
</template>

// ==== file: SaveJob.spec.ts ====
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import SaveJob from './SaveJob.vue';

describe('SaveJob', () => {
  it('says nothing at first', () => {
    const wrapper = mount(SaveJob, { props: { id: 7 } });
    expect(wrapper.find('p').exists()).toBe(false);
  });
});

// ==== file: SkillRating.vue ====
<script setup lang="ts">
import { ref } from 'vue';

defineProps<{ skill: string }>();
const emit = defineEmits<{ rated: [rating: number] }>();

const rating = ref(0);

function change(by: number) {
  const next = Math.min(5, Math.max(0, rating.value + by));
  rating.value = next;
  emit('rated', next);
}
</script>

<template>
  <p>{{ skill }}: {{ rating }} of 5</p>
  <button type="button" class="minus" @click="change(-1)">−</button>
  <button type="button" class="plus" @click="change(1)">+</button>
</template>

// ==== file: SkillRating.spec.ts ====
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SkillRating from './SkillRating.vue';

describe('SkillRating', () => {
  it('starts at 0', () => {
    const wrapper = mount(SkillRating, { props: { skill: 'Vue' } });
    expect(wrapper.text()).toContain('0 of 5');
  });
});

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

const render = () => mount(SkillRating, { props: { skill: 'Vue' } });

describe('SkillRating', () => {
  it('starts at 0 and names the skill', () => {
    expect(render().get('p').text()).toBe('Vue: 0 of 5');
  });

  it('follows a click and tells the parent the new rating', async () => {
    const wrapper = render();
    await wrapper.get('.plus').trigger('click');
    await wrapper.get('.plus').trigger('click');
    await wrapper.get('.minus').trigger('click');
    expect(wrapper.text()).toContain('1 of 5');
    expect(wrapper.emitted('rated')).toEqual([[1], [2], [1]]);
  });

  it('stays between 0 and 5', async () => {
    const wrapper = render();
    await wrapper.get('.minus').trigger('click');
    expect(wrapper.text()).toContain('0 of 5');
    for (let i = 0; i < 6; i++) await wrapper.get('.plus').trigger('click');
    expect(wrapper.text()).toContain('5 of 5');
  });
});

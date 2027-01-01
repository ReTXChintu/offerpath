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
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SaveJob from './SaveJob.vue';

describe('SaveJob', () => {
  let answer: (url: string, init?: RequestInit) => Promise<Response>;

  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => answer(String(url), init));
  });

  async function clickSave() {
    const wrapper = mount(SaveJob, { props: { id: 7 } });
    await wrapper.get('button').trigger('click');
    return wrapper;
  }

  it('puts the job among the saved ones and says so', async () => {
    answer = async () => Response.json({});
    const wrapper = await clickSave();
    await flushPromises();
    expect(fetch).toHaveBeenCalledWith('/api/saved/7', expect.objectContaining({ method: 'PUT' }));
    expect(wrapper.get('p').text()).toBe('Saved');
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
  });

  it('can’t be clicked again while it saves', async () => {
    answer = () => new Promise(() => undefined);
    const wrapper = await clickSave();
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();
  });

  it('reports an error status', async () => {
    answer = async () => Response.json({}, { status: 500 });
    const wrapper = await clickSave();
    await flushPromises();
    expect(wrapper.get('p').text()).toBe('Could not save');
  });

  it('reports a lost connection', async () => {
    answer = async () => {
      throw new TypeError('Failed to fetch');
    };
    const wrapper = await clickSave();
    await flushPromises();
    expect(wrapper.get('p').text()).toBe('Could not save');
  });
});

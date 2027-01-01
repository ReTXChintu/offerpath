// ==== file: messages.ts ====
import { inject, provide, readonly, ref, type InjectionKey, type Ref } from 'vue';

export interface Messages {
  messages: Readonly<Ref<readonly string[]>>;
  show(text: string): void;
}

export function provideMessages(): Messages {
  const messages = ref<string[]>([]);
  return { messages, show: () => undefined };
}

export function useMessages(): Messages {
  return provideMessages();
}

// ==== file: MessageArea.vue ====
<script setup lang="ts">
import { provideMessages } from './messages';

const { messages } = provideMessages();
</script>

<template>
  <slot />
  <ul></ul>
</template>

// ==== file: SaveButton.vue ====
<script setup lang="ts">
import { useMessages } from './messages';
</script>

<template>
  <button type="button">Save</button>
</template>

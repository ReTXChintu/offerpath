// ==== file: messages.ts ====
import { inject, provide, readonly, ref, type InjectionKey, type Ref } from 'vue';

export interface Messages {
  messages: Readonly<Ref<readonly string[]>>;
  show(text: string): void;
}

const MessagesKey: InjectionKey<Messages> = Symbol('messages');

export function provideMessages(): Messages {
  const messages = ref<string[]>([]);
  const area: Messages = {
    messages: readonly(messages),
    show: (text) => void messages.value.push(text),
  };
  provide(MessagesKey, area);
  return area;
}

export function useMessages(): Messages {
  const area = inject(MessagesKey, null);
  if (!area) throw new Error('useMessages needs a MessageArea above it');
  return area;
}

// ==== file: MessageArea.vue ====
<script setup lang="ts">
import { provideMessages } from './messages';

const { messages } = provideMessages();
</script>

<template>
  <slot />
  <ul>
    <li v-for="(message, index) in messages" :key="index">{{ message }}</li>
  </ul>
</template>

// ==== file: SaveButton.vue ====
<script setup lang="ts">
import { useMessages } from './messages';

const { show } = useMessages();
</script>

<template>
  <button type="button" @click="show('Saved')">Save</button>
</template>

// ==== file: socket.ts ====
/** What happened, for the checks; and the open connections. */
export const log: string[] = [];
export const open = new Map<string, (text: string) => void>();

export function connect(room: string, onMessage: (text: string) => void) {
  log.push(`open ${room}`);
  open.set(room, onMessage);
  return {
    close() {
      log.push(`close ${room}`);
      open.delete(room);
    },
  };
}

// ==== file: ChatRoom.vue ====
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { connect } from './socket';

const props = defineProps<{ room: string }>();

const messages = ref<string[]>([]);

onMounted(() => {
  connect(props.room, (text) => messages.value.push(text));
});
</script>

<template>
  <h2>{{ room }}</h2>
  <ul>
    <li v-for="(message, index) in messages" :key="index">{{ message }}</li>
  </ul>
</template>

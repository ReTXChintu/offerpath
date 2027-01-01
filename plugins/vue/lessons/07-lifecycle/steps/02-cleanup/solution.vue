// ==== file: ConnectionBadge.vue ====
<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

const online = ref(true);
const seconds = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;

function changed(event: Event) {
  online.value = event.type === 'online';
  count();
}

function count() {
  clearInterval(timer);
  seconds.value = 0;
  timer = setInterval(() => seconds.value++, 1000);
}

onMounted(() => {
  count();
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
});

onUnmounted(() => {
  clearInterval(timer);
  window.removeEventListener('online', changed);
  window.removeEventListener('offline', changed);
});
</script>

<template>
  <p>{{ online ? 'Online' : 'Offline' }} for {{ seconds }} s</p>
</template>

// ==== file: ConnectionBadge.vue ====
<script setup lang="ts">
import { onMounted, ref } from 'vue';

const online = ref(true);
const seconds = ref(0);

function count() {
  seconds.value = 0;
  setInterval(() => seconds.value++, 1000);
}

onMounted(() => {
  count();
  window.addEventListener('online', () => {
    online.value = true;
    count();
  });
  window.addEventListener('offline', () => {
    online.value = false;
    count();
  });
});
</script>

<template>
  <p>{{ online ? 'Online' : 'Offline' }} for {{ seconds }} s</p>
</template>

// ==== file: timer.ts ====
import { onUnmounted, reactive } from 'vue';

export function useTimer() {
  let state = reactive({ seconds: 0, running: false });
  let interval: ReturnType<typeof setInterval> | undefined;

  function start() {
    clearInterval(interval);
    state.running = true;
    interval = setInterval(() => state.seconds++, 1000);
  }

  function stop() {
    clearInterval(interval);
    state.running = false;
  }

  function reset() {
    clearInterval(interval);
    state = reactive({ seconds: 0, running: false });
  }

  onUnmounted(() => clearInterval(interval));
  return { ...state, start, stop, reset };
}

// ==== file: TimerPage.vue ====
<script setup lang="ts">
import { useTimer } from './timer';

const { seconds, running, start, stop, reset } = useTimer();
</script>

<template>
  <p>{{ seconds }} s, {{ running ? 'running' : 'stopped' }}</p>
  <button type="button" class="start" @click="start">Start</button>
  <button type="button" class="stop" @click="stop">Stop</button>
  <button type="button" class="reset" @click="reset">Reset</button>
</template>

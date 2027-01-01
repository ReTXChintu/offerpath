// ==== file: board.ts ====
import { computed, ref } from 'vue';
import { defineStore } from 'pinia';

export type Status = 'applied' | 'interview' | 'offer';

export interface Application {
  id: number;
  company: string;
  status: Status;
}

/** The status after this one; none after an offer. */
export const NEXT: Partial<Record<Status, Status>> = { applied: 'interview', interview: 'offer' };

export const useBoard = defineStore('board', () => {
  const applications = ref<Application[]>([]);

  return { applications };
});

// ==== file: JobRow.vue ====
<script setup lang="ts">
import { NEXT, useBoard, type Application } from './board';

defineProps<{ application: Application }>();
</script>

<template>
  <li>
    <span></span>
    <button type="button">Move on</button>
  </li>
</template>

// ==== file: Board.vue ====
<script setup lang="ts">
import { useBoard } from './board';
import JobRow from './JobRow.vue';
</script>

<template>
  <p class="counts"></p>
  <ul></ul>
</template>

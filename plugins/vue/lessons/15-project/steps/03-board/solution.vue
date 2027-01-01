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
  const error = ref('');

  const counts = computed(() => {
    const n: Record<Status, number> = { applied: 0, interview: 0, offer: 0 };
    for (const application of applications.value) n[application.status] += 1;
    return n;
  });

  async function load() {
    const response = await fetch('/api/applications');
    if (response.ok) applications.value = await response.json();
    else error.value = 'Could not load the applications';
  }

  async function move(id: number, status: Status) {
    const application = applications.value.find((a) => a.id === id);
    if (!application) return;
    const before = application.status;
    error.value = '';
    application.status = status;
    try {
      const response = await fetch(`/api/applications/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch {
      application.status = before;
      error.value = `Could not move ${application.company}`;
    }
  }

  return { applications, error, counts, load, move };
});

// ==== file: JobRow.vue ====
<script setup lang="ts">
import { computed } from 'vue';
import { NEXT, useBoard, type Application } from './board';

const { application } = defineProps<{ application: Application }>();

const board = useBoard();
const next = computed(() => NEXT[application.status]);
</script>

<template>
  <li>
    <span>{{ application.company }}: {{ application.status }}</span>
    <button v-if="next" type="button" @click="board.move(application.id, next)">
      Move to {{ next }}
    </button>
  </li>
</template>

// ==== file: Board.vue ====
<script setup lang="ts">
import { useBoard } from './board';
import JobRow from './JobRow.vue';

const board = useBoard();
void board.load();
</script>

<template>
  <p class="counts">
    applied {{ board.counts.applied }}, interview {{ board.counts.interview }}, offer
    {{ board.counts.offer }}
  </p>
  <p v-if="board.error" class="error">{{ board.error }}</p>
  <ul>
    <JobRow v-for="a in board.applications" :key="a.id" :application="a" />
  </ul>
</template>

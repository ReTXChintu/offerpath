import { computed, type Ref } from 'vue';

export interface Job {
  id: number;
  title: string;
  picked: boolean;
}

export function usePicks(jobs: Ref<Job[]>) {
  const count = computed(() => jobs.value.filter((job) => job.picked).length);
  const allPicked = computed({
    get: () => jobs.value.length > 0 && count.value === jobs.value.length,
    set: (picked) => {
      for (const job of jobs.value) job.picked = picked;
    },
  });

  return { count, allPicked };
}

import { ref, watch, type Ref } from 'vue';

export interface Job {
  id: number;
  title: string;
  picked: boolean;
}

export function usePicks(jobs: Ref<Job[]>) {
  const count = ref(0);
  const allPicked = ref(false);

  watch(
    jobs,
    () => {
      count.value = jobs.value.filter((job) => job.picked).length;
      allPicked.value = count.value === jobs.value.length;
    },
    { deep: true, immediate: true },
  );
  watch(allPicked, (picked) => {
    for (const job of jobs.value) job.picked = picked;
  });

  return { count, allPicked };
}

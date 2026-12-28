import { store } from "@/lib/store";

export type FinalJob = { id: string; title: string; company: string };

const jobs = () =>
  store<FinalJob[]>("final-jobs", () => [
    { id: "1", title: "Senior React Developer", company: "Acme" },
    { id: "2", title: "Next.js Platform Engineer", company: "Globex" },
  ]);

export async function listJobs(): Promise<FinalJob[]> {
  return [...jobs()];
}

export async function getJob(id: string): Promise<FinalJob | undefined> {
  return jobs().find((j) => j.id === id);
}

export async function addJob(input: { title: string; company: string }): Promise<FinalJob> {
  const job = { id: String(jobs().length + 1), ...input };
  jobs().push(job);
  return job;
}

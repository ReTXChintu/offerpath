// ==== file: app/exercises/27-final/jobs/page.tsx ====
import Link from "next/link";
import { listJobs } from "../jobs-store";

// ISR (classic model): static, regenerated at most every 60 s,
// and right away when createJob calls revalidatePath.
export const revalidate = 60;

export default async function JobsPage() {
  const jobs = await listJobs();
  return (
    <div>
      <h1>Jobs</h1>
      <ul data-testid="job-list">
        {jobs.map((job) => (
          <li key={job.id}>
            <Link href={`/exercises/27-final/jobs/${job.id}`}>{job.title}</Link> — {job.company}
          </li>
        ))}
      </ul>
    </div>
  );
}

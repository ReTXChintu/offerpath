// ==== file: app/exercises/27-final/jobs/page.tsx ====
import { listJobs } from "../jobs-store";

// Exercise 27 — list page (classic model)
// TODO 1: make the page ISR, rebuilt at most every 60 seconds.
// TODO 2: list every job title as a link to /exercises/27-final/jobs/ID inside
//         <ul data-testid="job-list">.

export default async function JobsPage() {
  const jobs = await listJobs();
  return (
    <div>
      <h1>Jobs</h1>
      <p>TODO: list {jobs.length} jobs here.</p>
    </div>
  );
}

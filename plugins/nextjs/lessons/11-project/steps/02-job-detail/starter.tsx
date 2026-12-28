// ==== file: app/exercises/27-final/jobs/[id]/page.tsx ====
import { getJob } from "../../jobs-store";

// Exercise 27 — detail page
// TODO: the job for this id: its title in an h1 and the company in a p.
//       No job: a real 404.

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  return <h1>TODO: job details</h1>;
}

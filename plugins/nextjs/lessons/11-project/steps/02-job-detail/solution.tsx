// ==== file: app/exercises/27-final/jobs/[id]/page.tsx ====
import { notFound } from "next/navigation";
import { getJob } from "../../jobs-store";

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();
  return (
    <article>
      <h1>{job.title}</h1>
      <p>{job.company}</p>
    </article>
  );
}

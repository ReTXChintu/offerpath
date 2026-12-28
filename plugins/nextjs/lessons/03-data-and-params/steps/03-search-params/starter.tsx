// ==== file: app/exercises/08-search-params/page.tsx ====
import { getJobs } from "@/lib/data";

// Exercise 8: read the query string.
// TODO: read q from the query string. When it is a string, keep only the jobs whose
// title or tags contain it (ignore upper and lower case). No q: every job.

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const jobs = await getJobs();
  return (
    <div>
      <h1>Exercise 8: searchParams</h1>
      {/* A GET form changes the query string. It works without JavaScript. */}
      <form method="get">
        <input name="q" placeholder="react, node, go..." />
        <button type="submit">Search</button>
      </form>
      <ul data-testid="results">
        {jobs.map((j) => (
          <li key={j.id}>{j.title}</li>
        ))}
      </ul>
    </div>
  );
}

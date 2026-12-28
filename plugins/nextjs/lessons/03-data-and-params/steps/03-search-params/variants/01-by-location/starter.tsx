// ==== file: app/exercises/08-search-params/page.tsx ====
import { getJobs } from "@/lib/data";

// TODO: read location from the query string. When it is a string, keep only the jobs
// whose location equals it (ignore upper and lower case). No location: every job.

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const jobs = await getJobs();
  return (
    <div>
      <h1>Exercise 8: searchParams</h1>
      <form method="get">
        <input name="location" placeholder="remote, pune..." />
        <button type="submit">Filter</button>
      </form>
      <ul data-testid="results">
        {jobs.map((j) => (
          <li key={j.id}>{j.title}</li>
        ))}
      </ul>
    </div>
  );
}

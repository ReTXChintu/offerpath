// ==== file: app/exercises/06-data-fetching/page.tsx ====
import { getCompanies, getJobs } from "@/lib/data";

// An async Server Component. Both requests start at the same time (no waterfall).
export default async function DataFetchingPage() {
  const [jobs, companies] = await Promise.all([getJobs(), getCompanies()]);
  return (
    <div>
      <h1>Exercise 6: data fetching</h1>
      <h2>Jobs</h2>
      <ul data-testid="jobs">
        {jobs.map((j) => (
          <li key={j.id}>{j.title}</li>
        ))}
      </ul>
      <h2>Companies</h2>
      <ul data-testid="companies">
        {companies.map((c) => (
          <li key={c.id}>{c.name}</li>
        ))}
      </ul>
    </div>
  );
}

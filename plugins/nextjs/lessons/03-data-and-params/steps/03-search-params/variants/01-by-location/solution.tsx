// ==== file: app/exercises/08-search-params/page.tsx ====
import { getJobs } from "@/lib/data";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { location } = await searchParams; // reading searchParams makes this page dynamic
  const place = typeof location === "string" ? location.trim().toLowerCase() : "";
  const jobs = await getJobs();
  const results = place ? jobs.filter((j) => j.location.toLowerCase() === place) : jobs;
  return (
    <div>
      <h1>Exercise 8: searchParams</h1>
      <form method="get">
        <input name="location" placeholder="remote, pune..." defaultValue={place} />
        <button type="submit">Filter</button>
      </form>
      <ul data-testid="results">
        {results.map((j) => (
          <li key={j.id}>{j.title}</li>
        ))}
      </ul>
    </div>
  );
}

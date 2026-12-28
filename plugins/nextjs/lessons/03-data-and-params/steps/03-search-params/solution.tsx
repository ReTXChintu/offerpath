// ==== file: app/exercises/08-search-params/page.tsx ====
import { getJobs } from "@/lib/data";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { q } = await searchParams; // reading searchParams makes this page dynamic
  const query = typeof q === "string" ? q.trim().toLowerCase() : "";
  const jobs = await getJobs();
  const results = query
    ? jobs.filter((j) => j.title.toLowerCase().includes(query) || j.tags.some((t) => t.includes(query)))
    : jobs;

  return (
    <div>
      <h1>Exercise 8: searchParams</h1>
      <form method="get">
        <input name="q" placeholder="react, node, go..." defaultValue={query} />
        <button type="submit">Search</button>
      </form>
      <ul data-testid="results">
        {results.map((j) => (
          <li key={j.id}>{j.title}</li>
        ))}
      </ul>
    </div>
  );
}

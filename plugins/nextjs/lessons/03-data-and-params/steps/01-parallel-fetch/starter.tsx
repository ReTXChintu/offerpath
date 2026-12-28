// ==== file: app/exercises/06-data-fetching/page.tsx ====
import { getCompanies, getJobs } from "@/lib/data";

// Exercise 6: fetch data inside a Server Component.
// TODO: load the jobs and the companies at the same time (not one after the other),
// then list the job titles in <ul data-testid="jobs"> and the company names in
// <ul data-testid="companies">.

export default function DataFetchingPage() {
  return (
    <div>
      <h1>Exercise 6: data fetching</h1>
      <p>TODO: show the jobs and the companies here.</p>
    </div>
  );
}

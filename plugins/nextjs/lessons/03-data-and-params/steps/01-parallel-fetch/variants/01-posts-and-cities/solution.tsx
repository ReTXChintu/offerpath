// ==== file: app/exercises/06-data-fetching/page.tsx ====
import { getCompanies, getPosts } from "@/lib/data";

// Both requests start at the same time (no waterfall).
export default async function DataFetchingPage() {
  const [posts, companies] = await Promise.all([getPosts(), getCompanies()]);
  return (
    <div>
      <h1>Exercise 6: data fetching</h1>
      <ul data-testid="posts">
        {posts.map((p) => (
          <li key={p.slug}>{p.title}</li>
        ))}
      </ul>
      <ul data-testid="cities">
        {companies.map((c) => (
          <li key={c.id}>{c.city}</li>
        ))}
      </ul>
    </div>
  );
}

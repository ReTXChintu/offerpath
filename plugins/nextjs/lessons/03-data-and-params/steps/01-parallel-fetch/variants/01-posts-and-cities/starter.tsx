// ==== file: app/exercises/06-data-fetching/page.tsx ====
import { getCompanies, getPosts } from "@/lib/data";

// TODO: load the posts and the companies at the same time (not one after the other),
// then list the post titles in <ul data-testid="posts"> and the company cities in
// <ul data-testid="cities">.

export default function DataFetchingPage() {
  return (
    <div>
      <h1>Exercise 6: data fetching</h1>
      <p>TODO: show the posts and the cities here.</p>
    </div>
  );
}

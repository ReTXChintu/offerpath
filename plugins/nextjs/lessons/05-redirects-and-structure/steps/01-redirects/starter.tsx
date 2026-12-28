// ==== file: app/exercises/11-redirects/old-page/page.tsx ====
// Exercise 11
// This URL moved forever to /exercises/11-redirects/new-page.
// TODO: send every visitor to /exercises/11-redirects/new-page, as a permanent move.

export default function OldPage() {
  return <h1>Old page (should not be visible)</h1>;
}

// ==== file: app/exercises/11-redirects/dashboard/page.tsx ====
// Exercise 11
// TODO: no ?user= in the URL: send the visitor to /exercises/11-redirects/login (temporary).
//       With a user: <h1>Hello, NAME</h1>.

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string }>;
}) {
  return <h1>Dashboard (TODO)</h1>;
}

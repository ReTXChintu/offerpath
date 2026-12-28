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

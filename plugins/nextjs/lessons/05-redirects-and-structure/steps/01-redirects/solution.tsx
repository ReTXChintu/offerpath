// ==== file: app/exercises/11-redirects/old-page/page.tsx ====
import { permanentRedirect } from "next/navigation";

export default function OldPage() {
  permanentRedirect("/exercises/11-redirects/new-page"); // 308, throws, code below never runs
}

// ==== file: app/exercises/11-redirects/dashboard/page.tsx ====
import { redirect } from "next/navigation";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string }>;
}) {
  const { user } = await searchParams;
  if (!user) redirect("/exercises/11-redirects/login"); // 307
  return <h1>Hello, {user}</h1>;
}

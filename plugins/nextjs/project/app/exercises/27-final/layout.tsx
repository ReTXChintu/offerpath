import Link from "next/link";

export default function FinalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <nav style={{ display: "flex", gap: 16, marginBottom: 16 }}>
        <Link href="/exercises/27-final/jobs">Jobs</Link>
        <Link href="/exercises/27-final/jobs/new">Post a job</Link>
        <Link href="/exercises/27-final/admin">Admin</Link>
        <Link href="/exercises/27-final/login">Login</Link>
      </nav>
      {children}
    </div>
  );
}

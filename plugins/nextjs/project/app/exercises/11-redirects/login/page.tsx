import Link from "next/link";

export default function LoginPage() {
  return (
    <div>
      <h1>Login page</h1>
      <Link href="/exercises/11-redirects/dashboard?user=asha">Pretend to log in as asha</Link>
    </div>
  );
}

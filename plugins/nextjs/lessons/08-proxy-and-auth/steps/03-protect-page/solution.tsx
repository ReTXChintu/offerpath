// ==== file: app/exercises/19-auth/account/page.tsx ====
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { logout } from "../actions";

export default async function AccountPage() {
  const session = (await cookies()).get("session")?.value;
  if (!session) redirect("/exercises/19-auth/login");
  return (
    <div>
      <h1>Welcome, {session}</h1>
      <form action={logout}>
        <button type="submit">Log out</button>
      </form>
    </div>
  );
}

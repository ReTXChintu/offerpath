import { loginAsAdmin, logoutAdmin } from "./actions";

export default function FinalLoginPage() {
  return (
    <div>
      <h1>Login</h1>
      <div style={{ display: "flex", gap: 8 }}>
        <form action={loginAsAdmin}>
          <button type="submit">Login as admin</button>
        </form>
        <form action={logoutAdmin}>
          <button type="submit">Log out</button>
        </form>
      </div>
    </div>
  );
}

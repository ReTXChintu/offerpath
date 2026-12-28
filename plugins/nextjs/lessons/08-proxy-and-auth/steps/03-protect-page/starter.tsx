// ==== file: app/exercises/19-auth/account/page.tsx ====
import { logout } from "../actions";

// Exercise 19: a protected page.
// TODO: read the "session" cookie. None: send the visitor to /exercises/19-auth/login.
//       Else show <h1>Welcome, NAME</h1> (keep the log out form).

export default function AccountPage() {
  return (
    <div>
      <h1>Account (TODO: protect me)</h1>
      <form action={logout}>
        <button type="submit">Log out</button>
      </form>
    </div>
  );
}

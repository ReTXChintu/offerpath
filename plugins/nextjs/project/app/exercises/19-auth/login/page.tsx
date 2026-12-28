import { login } from "../actions";

export default function LoginPage() {
  return (
    <div>
      <h1>Login (exercise 19)</h1>
      <form action={login}>
        <input name="username" placeholder="Your name" />
        <button type="submit">Log in</button>
      </form>
      <p style={{ color: "#a3acbd" }}>Demo only: any name works. Real apps check a password and sign the cookie.</p>
    </div>
  );
}

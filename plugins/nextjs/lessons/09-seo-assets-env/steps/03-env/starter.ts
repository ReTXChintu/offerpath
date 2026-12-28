// ==== file: app/exercises/22-env/secret.ts ====
// Exercise 22
// TODO: make sure this module can never end up in a Client Component.

export function hasSecretKey() {
  return Boolean(process.env.SECRET_API_KEY);
}

export async function callPaymentApi() {
  const key = process.env.SECRET_API_KEY; // only available on the server
  return { ok: Boolean(key) };
}

// ==== file: app/exercises/22-env/AppName.tsx ====
"use client";

// Exercise 22
// TODO: show the NEXT_PUBLIC_APP_NAME environment variable here.
// NEXT_PUBLIC_ variables are copied into the browser bundle at build time.

export default function AppName() {
  return <strong data-testid="app-name">TODO</strong>;
}

// ==== file: app/exercises/22-env/page.tsx ====
import AppName from "./AppName";

// Exercise 22
// TODO: show "Key loaded: yes" (or "no") from hasSecretKey() in ./secret.
//       Never render the key itself.

export default function EnvPage() {
  return (
    <div>
      <h1>Exercise 22: environment variables</h1>
      <p>App name: <AppName /></p>
      <p data-testid="key-status">Key loaded: TODO</p>
    </div>
  );
}

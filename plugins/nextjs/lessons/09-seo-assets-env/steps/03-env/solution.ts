// ==== file: app/exercises/22-env/secret.ts ====
import "server-only"; // importing this from a Client Component now fails the build

export function hasSecretKey() {
  return Boolean(process.env.SECRET_API_KEY);
}

export async function callPaymentApi() {
  const key = process.env.SECRET_API_KEY; // only available on the server
  return { ok: Boolean(key) };
}

// ==== file: app/exercises/22-env/AppName.tsx ====
"use client";

export default function AppName() {
  // Inlined at build time because of the NEXT_PUBLIC_ prefix.
  return <strong data-testid="app-name">{process.env.NEXT_PUBLIC_APP_NAME}</strong>;
}

// ==== file: app/exercises/22-env/page.tsx ====
import AppName from "./AppName";
import { hasSecretKey } from "./secret";

export default function EnvPage() {
  return (
    <div>
      <h1>Exercise 22: environment variables</h1>
      <p>App name: <AppName /></p>
      <p data-testid="key-status">Key loaded: {hasSecretKey() ? "yes" : "no"}</p>
    </div>
  );
}

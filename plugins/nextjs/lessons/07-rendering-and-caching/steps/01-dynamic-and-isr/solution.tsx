// ==== file: app/exercises/16-rendering/dynamic/page.tsx ====
import { headers } from "next/headers";

// Reading headers() is a request-time API, so this route is dynamic (ƒ).
export default async function DynamicPage() {
  const ua = (await headers()).get("user-agent");
  return (
    <div>
      <h1>Dynamic page</h1>
      <p data-testid="time">Rendered at: {new Date().toISOString()}</p>
      <p data-testid="ua">{ua}</p>
    </div>
  );
}

// ==== file: app/exercises/16-rendering/isr/page.tsx ====
// ISR: static, regenerated in the background at most every 30 seconds.
export const revalidate = 30;

export default function IsrPage() {
  return (
    <div>
      <h1>ISR page</h1>
      <p data-testid="time">Rendered at: {new Date().toISOString()}</p>
    </div>
  );
}

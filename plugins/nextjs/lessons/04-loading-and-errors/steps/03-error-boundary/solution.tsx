// ==== file: app/exercises/10-errors/error.tsx ====
"use client"; // error boundaries must be Client Components

import { useEffect } from "react";

export default function ErrorBoundary({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error); // send to your error tracker here
  }, [error]);

  return (
    <div>
      <h2>Something went wrong</h2>
      <button onClick={() => retry()}>Try again</button>
    </div>
  );
}

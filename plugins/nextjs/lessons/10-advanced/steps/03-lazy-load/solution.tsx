// ==== file: app/exercises/25-performance/ChartLoader.tsx ====
"use client";

import dynamic from "next/dynamic";

// Code-split: HeavyChart is a separate chunk, loaded only in the browser.
// ssr: false is allowed only inside Client Components.
const HeavyChart = dynamic(() => import("./HeavyChart"), {
  ssr: false,
  loading: () => <p>Loading chart...</p>,
});

export default function ChartLoader() {
  return <HeavyChart />;
}

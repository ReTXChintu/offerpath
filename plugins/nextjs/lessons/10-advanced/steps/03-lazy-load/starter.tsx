// ==== file: app/exercises/25-performance/ChartLoader.tsx ====
"use client";

// Exercise 25
// The static import below puts HeavyChart into the main page bundle.
// TODO: load HeavyChart lazily, in its own chunk, in the browser only,
// with "Loading chart..." until it is there.
import HeavyChart from "./HeavyChart";

export default function ChartLoader() {
  return <HeavyChart />;
}

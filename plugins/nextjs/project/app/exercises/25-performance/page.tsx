import ChartLoader from "./ChartLoader";

export default function PerformancePage() {
  return (
    <div>
      <h1>Exercise 25: lazy loading</h1>
      <p>The chart below should load in its own JS chunk, after the page.</p>
      <ChartLoader />
    </div>
  );
}

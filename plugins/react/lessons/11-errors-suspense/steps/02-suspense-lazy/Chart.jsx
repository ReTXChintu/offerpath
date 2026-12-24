// The heavy chart. Its module notes when it is loaded, so the checks can tell.
globalThis.chartModuleLoaded = true;

export default function Chart({ points }) {
  return <p>Chart: {points.length} points</p>;
}

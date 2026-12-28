"use client";

// Pretend this is a big chart library (hundreds of KB).
const BARS = [30, 80, 45, 60, 95, 20, 70];

export default function HeavyChart() {
  return (
    <div data-testid="chart" style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 120 }}>
      {BARS.map((h, i) => (
        <div key={i} style={{ width: 28, height: h, background: "#7cb7ff", borderRadius: 4 }} />
      ))}
    </div>
  );
}

"use client";
import { useState } from "react";

// A small counter so you can SEE if a component keeps its state.
export default function Counter({ label }: { label: string }) {
  const [count, setCount] = useState(0);
  return (
    <p>
      {label}: <strong>{count}</strong>{" "}
      <button onClick={() => setCount(count + 1)}>+1</button>
    </p>
  );
}

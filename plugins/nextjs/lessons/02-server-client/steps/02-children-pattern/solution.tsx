// ==== file: app/exercises/05-composition/Collapsible.tsx ====
"use client";
import { useState } from "react";

// The client part owns the state. The children were already rendered on the server.
export default function Collapsible({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button onClick={() => setOpen(!open)}>{title}</button>
      {open && <div data-testid="collapsible-body">{children}</div>}
    </div>
  );
}

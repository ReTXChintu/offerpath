"use client";

import { useRouter } from "next/navigation";

export default function Modal({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <div data-testid="modal" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "grid", placeItems: "center" }} onClick={() => router.back()}>
      <div style={{ background: "#161a22", border: "1px solid #2a3242", borderRadius: 12, padding: 24, minWidth: 320 }} onClick={(e) => e.stopPropagation()}>
        {children}
        <button onClick={() => router.back()}>Close</button>
      </div>
    </div>
  );
}

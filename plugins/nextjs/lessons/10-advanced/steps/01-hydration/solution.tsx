// ==== file: app/exercises/23-hydration/Widgets.tsx ====
"use client";

import { useEffect, useState } from "react";

// Server HTML and the first browser render now match ("--:--:--" and "?").
// The real values are set after hydration, in effects (browser only).

export function Clock() {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setTime(new Date().toLocaleTimeString("en-GB"));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return <span data-testid="clock">{time ?? "--:--:--"}</span>;
}

export function Lucky() {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setN(Math.floor(Math.random() * 100));
  }, []);
  return <span data-testid="lucky">{n ?? "?"}</span>;
}

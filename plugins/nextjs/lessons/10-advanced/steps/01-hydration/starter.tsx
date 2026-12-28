// ==== file: app/exercises/23-hydration/Widgets.tsx ====
"use client";

// Exercise 23: both widgets cause a HYDRATION ERROR.
// The server renders one time / number, the browser renders another one,
// so React finds different text when it hydrates.
//
// TODO: the server HTML and the browser's first render must match. Show "--:--:--"
// and "?" first, and the real time and number only after the component is in the browser.

export function Clock() {
  return <span data-testid="clock">{new Date().toLocaleTimeString("en-GB")}</span>;
}

export function Lucky() {
  return <span data-testid="lucky">{Math.floor(Math.random() * 100)}</span>;
}

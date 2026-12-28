"use client";
import { useState } from "react";

const BASE = "/exercises/13-route-handlers/api/notes";

// A tiny client to call your API from the browser.
export default function ApiTester() {
  const [out, setOut] = useState("Click a button");
  async function call(label: string, init?: RequestInit, url = BASE) {
    const res = await fetch(url, init);
    setOut(`${label}\nstatus: ${res.status}\n${await res.text()}`);
  }
  const json = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button onClick={() => call("GET list")}>GET all</button>
        <button onClick={() => call("POST valid", json({ title: "From the browser" }))}>POST {"{title}"}</button>
        <button onClick={() => call("POST invalid", json({}))}>POST {"{}"} (expect 400)</button>
        <button onClick={() => call("GET one", undefined, BASE + "/1")}>GET /1</button>
        <button onClick={() => call("GET missing", undefined, BASE + "/999")}>GET /999 (expect 404)</button>
      </div>
      <pre>{out}</pre>
    </div>
  );
}

// ==== file: app/exercises/03-links/NavLinks.tsx ====
"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  { href: "/exercises/03-links", label: "Page A" },
  { href: "/exercises/03-links/b", label: "Page B" },
  { href: "/exercises/03-links/c", label: "Page C" },
];

export default function NavLinks() {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <nav style={{ display: "flex", gap: 16, alignItems: "center" }}>
      {LINKS.map((l) => {
        const active = pathname === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={active ? "active" : undefined}
            style={{ fontWeight: active ? 700 : 400 }}
          >
            {l.label}
          </Link>
        );
      })}
      <button onClick={() => router.push("/exercises/03-links/c")}>Go to C</button>
    </nav>
  );
}

// ==== file: app/exercises/03-links/NavLinks.tsx ====
// Exercise 3
// TODO 1: mark the link of the current page: aria-current="page" and the class "active".
// TODO 2: add a button "Go to C" that navigates to /exercises/03-links/c in code.
import Link from "next/link";

const LINKS = [
  { href: "/exercises/03-links", label: "Page A" },
  { href: "/exercises/03-links/b", label: "Page B" },
  { href: "/exercises/03-links/c", label: "Page C" },
];

export default function NavLinks() {
  return (
    <nav style={{ display: "flex", gap: 16 }}>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

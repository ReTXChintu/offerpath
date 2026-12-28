// ==== file: app/exercises/02-layouts/layout.tsx ====
import Link from "next/link";
import Counter from "./Counter";

// The layout stays mounted when you move between Overview and Settings,
// so the "Layout counter" keeps its value.
export default function SectionLayout({ children }: { children: React.ReactNode }) {
  return (
    <section>
      <h1>Exercise 2: layouts</h1>
      <nav data-testid="section-nav" style={{ display: "flex", gap: 12 }}>
        <Link href="/exercises/02-layouts">Overview</Link>
        <Link href="/exercises/02-layouts/settings">Settings</Link>
      </nav>
      <Counter label="Layout counter" />
      {children}
    </section>
  );
}

// ==== file: app/exercises/02-layouts/template.tsx ====
import Counter from "./Counter";

// A template re-mounts on every navigation, so its counter resets to 0.
export default function SectionTemplate({ children }: { children: React.ReactNode }) {
  return (
    <div data-testid="template" style={{ borderLeft: "3px solid #b69cff", paddingLeft: 12 }}>
      <Counter label="Template counter" />
      {children}
    </div>
  );
}

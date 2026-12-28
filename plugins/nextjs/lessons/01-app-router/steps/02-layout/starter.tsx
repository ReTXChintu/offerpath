// ==== file: app/exercises/02-layouts/layout.tsx ====
// Exercise 2: a section layout. It wraps page.tsx and settings/page.tsx.
// TODO 1: a nav (data-testid="section-nav") with two client-side links:
//         Overview (/exercises/02-layouts) and Settings (/exercises/02-layouts/settings).
// TODO 2: under the nav, the Counter from ./Counter with the label "Layout counter".
// TODO 3: the pages themselves: right now they are not shown at all.

export default function SectionLayout({ children }: { children: React.ReactNode }) {
  return (
    <section>
      <h1>Exercise 2: layouts</h1>
    </section>
  );
}

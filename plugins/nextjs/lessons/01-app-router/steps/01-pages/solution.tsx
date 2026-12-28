// ==== file: app/exercises/01-routing/about/page.tsx ====
// The folder "about" makes the URL /exercises/01-routing/about
export default function AboutPage() {
  return <h1>About us</h1>;
}

// ==== file: app/exercises/01-routing/about/team/page.tsx ====
// Nested folder = nested URL: /exercises/01-routing/about/team
export default function TeamPage() {
  return <h1>Our team</h1>;
}

import Link from "next/link";

// Exercise 1: this file is the page for /exercises/01-routing
export default function RoutingHome() {
  return (
    <div>
      <h1>Exercise 1: routing home</h1>
      <p>This page comes from app/exercises/01-routing/page.tsx.</p>
      <ul>
        {/* These links work after you create the pages. */}
        <li><Link href="/exercises/01-routing/about">About</Link></li>
        <li><Link href="/exercises/01-routing/about/team">Team</Link></li>
      </ul>
    </div>
  );
}

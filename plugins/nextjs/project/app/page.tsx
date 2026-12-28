import Link from "next/link";

// The exercise list. Each lesson's step names the files to edit.
const EXERCISES: [string, string][] = [
  ["/exercises/01-routing", "1. File-system routing"],
  ["/exercises/02-layouts", "2. Layouts and templates"],
  ["/exercises/03-links", "3. Link and navigation"],
  ["/exercises/04-server-client", "4. Server and Client Components"],
  ["/exercises/05-composition", "5. The children pattern"],
  ["/exercises/06-data-fetching", "6. Data fetching"],
  ["/exercises/07-dynamic-routes", "7. Dynamic routes"],
  ["/exercises/08-search-params", "8. searchParams"],
  ["/exercises/09-loading", "9. loading.tsx and Suspense"],
  ["/exercises/10-errors/notes/1", "10. Errors and not found"],
  ["/exercises/11-redirects/dashboard?user=asha", "11. Redirects"],
  ["/exercises/12-groups/pricing", "12. Route groups"],
  ["/exercises/13-route-handlers", "13. Route handlers"],
  ["/exercises/14-server-actions", "14. Server Actions"],
  ["/exercises/15-action-state", "15. useActionState"],
  ["/exercises/16-rendering/static", "16. Rendering modes"],
  ["/exercises/18-proxy/blog", "18. proxy.ts"],
  ["/exercises/19-auth/login", "19. Cookies and auth"],
  ["/exercises/20-metadata", "20. Metadata"],
  ["/exercises/21-image-font", "21. next/image and next/font"],
  ["/exercises/22-env", "22. Environment variables"],
  ["/exercises/23-hydration", "23. Hydration"],
  ["/exercises/24-modal", "24. Parallel and intercepting routes"],
  ["/exercises/25-performance", "25. Lazy loading"],
  ["/exercises/27-final/jobs", "27. Project: a jobs section"],
];

export default function Home() {
  return (
    <main className="ex-main">
      <h1>Next.js 16 exercises</h1>
      <p>Exercise 17 runs in the second app, cache-lab (Cache Components on).</p>
      <ul className="ex-list">
        {EXERCISES.map(([href, label]) => (
          <li key={href}>
            <Link href={href}>{label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

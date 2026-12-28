// ==== file: proxy.ts ====
import { NextResponse, type NextRequest } from "next/server";

// proxy.ts = the new name of middleware.ts (Next 16).
// It runs BEFORE a request reaches a page or route handler.
// Only ONE proxy.ts per project, in the project root.

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ===== Exercise 18 =====================================================
  if (pathname === "/exercises/18-proxy/old-blog") {
    return NextResponse.redirect(new URL("/exercises/18-proxy/blog", request.url));
  }
  if (pathname.startsWith("/exercises/18-proxy")) {
    const response = NextResponse.next();
    response.headers.set("x-playground", "proxy-was-here");
    return response;
  }

  // ===== Exercise 27 (the project) =======================================
  // An optimistic check only: the page and the data layer check again.
  if (pathname.startsWith("/exercises/27-final/admin") && request.cookies.get("role")?.value !== "admin") {
    return NextResponse.redirect(new URL("/exercises/27-final/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // The proxy only runs for these paths.
  matcher: ["/exercises/18-proxy/:path*", "/exercises/27-final/admin/:path*"],
};

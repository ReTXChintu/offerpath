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
  // TODO: /exercises/27-final/admin and below need the cookie role=admin;
  //       without it, redirect to /exercises/27-final/login.

  return NextResponse.next();
}

export const config = {
  // The proxy only runs for these paths.
  matcher: ["/exercises/18-proxy/:path*"],
};

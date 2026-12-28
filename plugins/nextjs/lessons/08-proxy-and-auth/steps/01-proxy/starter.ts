// ==== file: proxy.ts ====
import { NextResponse, type NextRequest } from "next/server";

// proxy.ts = the new name of middleware.ts (Next 16).
// It runs BEFORE a request reaches a page or route handler.
// Only ONE proxy.ts per project, in the project root.

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ===== Exercise 18 =====================================================
  // TODO 1: /exercises/18-proxy/old-blog redirects to /exercises/18-proxy/blog.
  // TODO 2: every other /exercises/18-proxy/... response gets the header
  //         x-playground: proxy-was-here.

  // ===== Exercise 27 (the project) =======================================
  // TODO: /exercises/27-final/admin and below need the cookie role=admin;
  //       without it, redirect to /exercises/27-final/login.

  void pathname; // you can remove this line
  return NextResponse.next();
}

export const config = {
  // The proxy only runs for these paths.
  matcher: ["/exercises/18-proxy/:path*"],
};

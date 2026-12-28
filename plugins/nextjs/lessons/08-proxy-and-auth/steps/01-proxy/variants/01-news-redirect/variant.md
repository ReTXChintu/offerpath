Other rules for `proxy.ts` (the matcher still covers `/exercises/18-proxy/:path*`):

1. `/exercises/18-proxy/news` redirects to `/exercises/18-proxy/blog`.
2. Every other `/exercises/18-proxy/...` response gets the header `x-section: blog`.

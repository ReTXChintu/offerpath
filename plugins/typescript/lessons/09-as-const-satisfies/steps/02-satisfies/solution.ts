type Route = { path: string; auth: boolean };

const routes = {
  home: { path: '/', auth: false },
  settings: { path: '/settings', auth: true },
  billing: { path: '/billing', auth: true },
} satisfies Record<string, Route>;

type RouteName = keyof typeof routes;

function protectedPaths(): string[] {
  return Object.values(routes)
    .filter((route) => route.auth)
    .map((route) => route.path);
}

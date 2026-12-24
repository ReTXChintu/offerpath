type Route = { path: string; auth: boolean };

const routes: Record<string, Route> = {
  home: { path: '/', auth: false },
  settings: { path: '/settings', auth: true },
  billing: { path: '/billing', auth: true },
};

type RouteName = keyof typeof routes;

function protectedPaths(): string[] {
  return [];
}

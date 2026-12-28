#!/usr/bin/env node
// Converts the Next.js playground (interview-lab/playgrounds/nextjs) into the
// plugin at plugins/nextjs (the mechanical part; docs/learn.md, "Node plugins"):
//
//   node scripts/playgrounds/convert-nextjs.mjs [path/to/playgrounds/nextjs] [--project]
//
// 1. With --project (or when plugins/nextjs/project/ doesn't exist yet), the
//    project TEMPLATE: the playground's app without its guide (no (guide)/,
//    api/, components/), every exercise's STARTER files, the data layer,
//    proxy.ts and the cache-lab app, plus a home page, the configs that let
//    Turbopack find the plugin's node_modules one folder up, and the files
//    the steps add. Text files only: lesson 21's PNG and font are added by
//    the harness (harness/workspace.mjs), and `.env.development` too.
//    The template is hand-edited after that (the TODO comments describe the
//    goal, not the code), so it is not overwritten without --project.
// 2. Always, each code step's editor buffer: `starter.<ext>` and
//    `solution.<ext>`, every file after a line `// ==== file: <path> ====`.
//    Starters come from the template (or the small stubs below for files the
//    learner creates), solutions from the playground's solutions/ (or the
//    versions below).
// lesson.md, checks.js, variants/ and questions.md are written by hand and
// left alone.
/* eslint-disable no-console -- a command-line script */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { REPO, WORKSPACE } from './shared.mjs';

const args = process.argv.slice(2);
const source =
  args.find((a) => !a.startsWith('--')) ??
  join(WORKSPACE, 'interview-lab', 'playgrounds', 'nextjs');
const target = join(REPO, 'plugins', 'nextjs');
const project = join(target, 'project');
const withProject = args.includes('--project') || !existsSync(project);

const read = (p) => readFileSync(join(source, p), 'utf8').replace(/\r\n/g, '\n');
const write = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text.endsWith('\n') ? text : text + '\n');
};

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === '.next' || name === 'node_modules') continue;
    if (statSync(full).isDirectory()) out.push(...listFiles(full, base));
    else out.push(relative(base, full).split('\\').join('/'));
  }
  return out.sort();
}

/** The playground calls its exercises "Lesson N"; the plugin's lessons are numbered differently. */
const renumber = (text) =>
  text.replace(/\bLesson (\d+)\b/g, 'Exercise $1').replace(/\blesson (\d+)\b/g, 'exercise $1');

// ---------------------------------------------------------------- the template

const CONFIG = `import path from "node:path";
import type { NextConfig } from "next";

// The classic caching model (no \`cacheComponents\`): \`export const revalidate\`,
// \`fetch(url, { next: { revalidate } })\` and route segment config work here.
// The Cache Components model ("use cache") lives in the small second app, ./cache-lab.
const nextConfig: NextConfig = {
  // next, react and typescript are installed one folder up (the plugin's node_modules).
  turbopack: { root: path.join(__dirname, "..") },
  // No AGENTS.md written into your project.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
`;

const CACHE_CONFIG = `import path from "node:path";
import type { NextConfig } from "next";

// This small app uses the Next.js 16 caching model: Cache Components.
const nextConfig: NextConfig = {
  cacheComponents: true,
  // next, react and typescript are installed two folders up (the plugin's node_modules).
  turbopack: { root: path.join(__dirname, "..", "..") },
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
`;

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts", "**/*.mts"],
  "exclude": ["node_modules", "cache-lab"]
}
`;

const CACHE_TSCONFIG = `{
  "extends": "../tsconfig.json",
  "compilerOptions": { "paths": { "@/*": ["./*"] }, "plugins": [{ "name": "next" }] },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
  "exclude": ["node_modules"]
}
`;

const README = `# Your Next.js project

This is the Next.js 16 app the Next.js lessons check. Offerpath runs \`next dev\`
for it and writes each step's files here before a check, so you can also edit
them in VS Code: the step's files are named at the top of each editor section
(\`// ==== file: … ====\`).

- \`app/exercises/NN-*/\` — the exercises (the folder numbers are the exercise numbers).
- \`proxy.ts\` — the proxy (Next 16's new name for middleware), used by two steps.
- \`cache-lab/\` — a second small app with \`cacheComponents: true\` ("use cache").
- \`lib/\`, \`data/\` — the fake data layer the exercises read.
- \`.env.development\` — demo values for the environment variables lesson (not secrets).
- \`app/offerpath-sync/\` — written before each check; ignore it.

A check puts the step's own exercise folder back to its starting files, except
the files of the step, so keep your work in the files the step names.
`;

const HOME = `import Link from "next/link";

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
`;

const JOBS_API = `import { listJobs } from "../../jobs-store";

// Used by the checks (and handy for you): the jobs in the in-memory store, as JSON.
export async function GET() {
  return Response.json(await listJobs());
}
`;

function globalsCss() {
  const css = read('app/globals.css');
  const base = css.slice(0, css.indexOf('/* ---------- Guide shell'));
  const ex = css.slice(css.indexOf('/* ---------- Exercise area'));
  return `${base.trimEnd()}\n\n${ex.replace(/@media[\s\S]*$/, '').trimEnd()}\n.ex-list li { margin: 4px 0; }\n.box { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; margin: 12px 0; }\n`;
}

function buildProject() {
  rmSync(project, { recursive: true, force: true });
  const copy = (from, to = from) => write(join(project, to), renumber(read(from)));
  for (const rel of listFiles(join(source, 'app', 'exercises'))) {
    if (/\.(png|woff2)$/.test(rel)) continue;
    copy(`app/exercises/${rel}`);
  }
  for (const rel of listFiles(join(source, 'cache-lab', 'app'))) copy(`cache-lab/app/${rel}`);
  copy('app/layout.tsx');
  copy('lib/data.ts');
  copy('lib/store.ts');
  copy('data/likes.json');
  copy('proxy.ts');
  copy('next-env.d.ts');
  copy('cache-lab/next-env.d.ts');
  write(join(project, 'app', 'globals.css'), globalsCss());
  write(join(project, 'app', 'page.tsx'), HOME);
  write(join(project, 'next.config.ts'), CONFIG);
  write(join(project, 'tsconfig.json'), TSCONFIG);
  write(join(project, 'cache-lab', 'next.config.ts'), CACHE_CONFIG);
  write(join(project, 'cache-lab', 'tsconfig.json'), CACHE_TSCONFIG);
  write(join(project, 'README.md'), README);
  write(join(project, 'app', 'exercises', '27-final', 'api', 'jobs', 'route.ts'), JOBS_API);
  // cache-lab's bar linked back to the playground's guide.
  const layout = join(project, 'cache-lab', 'app', 'layout.tsx');
  writeFileSync(
    layout,
    readFileSync(layout, 'utf8').replace(
      /\{" "\}\s*<a href="http:\/\/127\.0\.0\.1:4700\/learn\/17">[^<]*<\/a>/,
      '',
    ),
  );
  console.log(`nextjs: wrote the project template (${listFiles(project).length} files).`);
}

// ---------------------------------------------------------------- the steps

/** A file the learner creates: a short stub, so the buffer names its path. */
const stub = (text) => ({ stub: text });
/** The template's starter for this path. */
const T = { template: true };
/** The playground's solution for this path. */
const S = { solution: true };
/** The playground's solution of another path. */
const sol = (path) => ({ solution: path });

const PROXY_HEAD = `import { NextResponse, type NextRequest } from "next/server";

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
`;

/** proxy.ts after lesson 8's step: exercise 18 done, the project's TODO left. */
const PROXY_18 = `${PROXY_HEAD}  // TODO: /exercises/27-final/admin and below need the cookie role=admin;
  //       without it, redirect to /exercises/27-final/login.

  return NextResponse.next();
}

export const config = {
  // The proxy only runs for these paths.
  matcher: ["/exercises/18-proxy/:path*"],
};
`;

/** proxy.ts with the project's admin gate too. */
const PROXY_FULL = `${PROXY_HEAD}  // An optimistic check only: the page and the data layer check again.
  if (pathname.startsWith("/exercises/27-final/admin") && request.cookies.get("role")?.value !== "admin") {
    return NextResponse.redirect(new URL("/exercises/27-final/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // The proxy only runs for these paths.
  matcher: ["/exercises/18-proxy/:path*", "/exercises/27-final/admin/:path*"],
};
`;

const STEPS = {
  '01-app-router/steps/01-pages': [
    [
      'app/exercises/01-routing/about/page.tsx',
      stub('// TODO: export a default component that renders the heading "About us".'),
      S,
    ],
    [
      'app/exercises/01-routing/about/team/page.tsx',
      stub('// TODO: export a default component that renders the heading "Our team".'),
      S,
    ],
  ],
  '01-app-router/steps/02-layout': [['app/exercises/02-layouts/layout.tsx', T, S]],
  '01-app-router/steps/03-template': [
    ['app/exercises/02-layouts/layout.tsx', sol('app/exercises/02-layouts/layout.tsx'), S],
    [
      'app/exercises/02-layouts/template.tsx',
      stub(
        '// TODO: wrap the page in <div data-testid="template"> with a\n// <Counter label="Template counter" /> above the children.\nexport default function SectionTemplate({ children }: { children: React.ReactNode }) {\n  return <>{children}</>;\n}',
      ),
      S,
    ],
  ],
  '01-app-router/steps/04-active-link': [['app/exercises/03-links/NavLinks.tsx', T, S]],
  '02-server-client/steps/01-like-button': [
    ['app/exercises/04-server-client/LikeButton.tsx', T, S],
    ['app/exercises/04-server-client/page.tsx', T, S],
  ],
  '02-server-client/steps/02-children-pattern': [
    ['app/exercises/05-composition/Collapsible.tsx', T, S],
  ],
  '03-data-and-params/steps/01-parallel-fetch': [['app/exercises/06-data-fetching/page.tsx', T, S]],
  '03-data-and-params/steps/02-dynamic-segments': [
    ['app/exercises/07-dynamic-routes/[slug]/page.tsx', T, S],
    ['app/exercises/07-dynamic-routes/docs/[...parts]/page.tsx', T, S],
  ],
  '03-data-and-params/steps/03-search-params': [['app/exercises/08-search-params/page.tsx', T, S]],
  '04-loading-and-errors/steps/01-loading-suspense': [
    [
      'app/exercises/09-loading/loading.tsx',
      stub(
        '// TODO: show "Loading dashboard..." while the page loads.\nexport default function Loading() {\n  return null;\n}',
      ),
      S,
    ],
    ['app/exercises/09-loading/page.tsx', T, S],
  ],
  '04-loading-and-errors/steps/02-not-found': [
    ['app/exercises/10-errors/notes/[id]/page.tsx', T, S],
    [
      'app/exercises/10-errors/notes/[id]/not-found.tsx',
      stub(
        '// TODO: the 404 page for a note: a heading "Note not found".\nexport default function NoteNotFound() {\n  return null;\n}',
      ),
      S,
    ],
  ],
  '04-loading-and-errors/steps/03-error-boundary': [
    [
      'app/exercises/10-errors/error.tsx',
      stub(
        '// TODO: the error boundary for this folder: "Something went wrong"\n// and a "Try again" button that calls retry().\nexport default function ErrorBoundary() {\n  return <h2>Oops</h2>;\n}',
      ),
      S,
    ],
  ],
  '05-redirects-and-structure/steps/01-redirects': [
    ['app/exercises/11-redirects/old-page/page.tsx', T, S],
    ['app/exercises/11-redirects/dashboard/page.tsx', T, S],
  ],
  '05-redirects-and-structure/steps/02-route-groups': [
    [
      'app/exercises/12-groups/(marketing)/pricing/page.tsx',
      stub('// TODO: the pricing page: a heading "Pricing" and two PriceCards (Free and Pro).'),
      S,
    ],
  ],
  '06-handlers-and-actions/steps/01-route-handlers': [
    ['app/exercises/13-route-handlers/api/notes/route.ts', T, S],
  ],
  '06-handlers-and-actions/steps/02-route-params': [
    ['app/exercises/13-route-handlers/api/notes/[id]/route.ts', T, S],
  ],
  '06-handlers-and-actions/steps/03-server-action': [
    ['app/exercises/14-server-actions/actions.ts', T, S],
    ['app/exercises/14-server-actions/page.tsx', T, S],
  ],
  '06-handlers-and-actions/steps/04-use-action-state': [
    ['app/exercises/15-action-state/actions.ts', T, S],
    ['app/exercises/15-action-state/NoteForm.tsx', T, S],
  ],
  '07-rendering-and-caching/steps/01-dynamic-and-isr': [
    ['app/exercises/16-rendering/dynamic/page.tsx', T, S],
    ['app/exercises/16-rendering/isr/page.tsx', T, S],
  ],
  '07-rendering-and-caching/steps/02-use-cache': [
    ['cache-lab/app/exercises/17-use-cache/data.ts', T, S],
    ['cache-lab/app/exercises/17-use-cache/actions.ts', T, S],
  ],
  '08-proxy-and-auth/steps/01-proxy': [['proxy.ts', T, stub(PROXY_18.trimEnd())]],
  '08-proxy-and-auth/steps/02-login-cookie': [['app/exercises/19-auth/actions.ts', T, S]],
  '08-proxy-and-auth/steps/03-protect-page': [['app/exercises/19-auth/account/page.tsx', T, S]],
  '09-seo-assets-env/steps/01-metadata': [
    ['app/exercises/20-metadata/page.tsx', T, S],
    ['app/exercises/20-metadata/[slug]/page.tsx', T, S],
  ],
  '09-seo-assets-env/steps/02-image-font': [['app/exercises/21-image-font/page.tsx', T, S]],
  '09-seo-assets-env/steps/03-env': [
    ['app/exercises/22-env/secret.ts', T, S],
    ['app/exercises/22-env/AppName.tsx', T, S],
    ['app/exercises/22-env/page.tsx', T, S],
  ],
  '10-advanced/steps/01-hydration': [['app/exercises/23-hydration/Widgets.tsx', T, S]],
  '10-advanced/steps/02-modal': [
    ['app/exercises/24-modal/layout.tsx', T, S],
    [
      'app/exercises/24-modal/@modal/(.)photo/[id]/page.tsx',
      stub(
        '// TODO: the modal version of a photo page (see the task).\nexport default function PhotoModal() {\n  return null;\n}',
      ),
      S,
    ],
  ],
  '10-advanced/steps/03-lazy-load': [['app/exercises/25-performance/ChartLoader.tsx', T, S]],
  '11-project/steps/01-jobs-list': [['app/exercises/27-final/jobs/page.tsx', T, S]],
  '11-project/steps/02-job-detail': [['app/exercises/27-final/jobs/[id]/page.tsx', T, S]],
  '11-project/steps/03-new-job': [
    ['app/exercises/27-final/jobs/actions.ts', T, S],
    ['app/exercises/27-final/jobs/new/NewJobForm.tsx', T, S],
  ],
  '11-project/steps/04-admin-gate': [
    ['proxy.ts', stub(PROXY_18.trimEnd()), stub(PROXY_FULL.trimEnd())],
  ],
};

function fileText(path, spec) {
  if (spec.stub !== undefined) return spec.stub + '\n';
  if (spec.template) {
    const file = join(project, path);
    if (!existsSync(file)) throw new Error(`${path}: not in the template.`);
    return readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  }
  const from = typeof spec.solution === 'string' ? spec.solution : path;
  return renumber(read(`solutions/${from}`));
}

const buffer = (files) =>
  files.map(({ path, text }) => `// ==== file: ${path} ====\n${text.trimEnd()}\n`).join('\n');

if (withProject) buildProject();

for (const [dir, files] of Object.entries(STEPS)) {
  const stepDir = join(target, 'lessons', dir);
  const ext = files[0][0].split('.').pop();
  for (const name of readdirSync(existsSync(stepDir) ? stepDir : target)) {
    if (existsSync(stepDir) && /^(starter|solution)\./.test(name)) rmSync(join(stepDir, name));
  }
  const starter = files.map(([path, s]) => ({ path, text: fileText(path, s) }));
  const solution = files.map(([path, , s]) => ({ path, text: fileText(path, s) }));
  write(join(stepDir, `starter.${ext}`), buffer(starter));
  write(join(stepDir, `solution.${ext}`), buffer(solution));
}
console.log(`nextjs: wrote ${Object.keys(STEPS).length} step buffers.`);

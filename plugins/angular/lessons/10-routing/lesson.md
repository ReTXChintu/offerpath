---
id: routing
title: "The router: parameters, guards, lazy pages"
order: 10
minutes: 20
interviewWeight: 3
topics: [angular, angular router, angular route guards, angular lazy loading, angular resolver]
---

## step params
title: The page that didn't change
kind: code
lang: typescript
check: script
minutes: 6

### concept
```ts
export const routes: Routes = [
  { path: '', component: Home },
  { path: 'companies/:slug', component: CompanyPage },
  { path: '**', component: NotFound }, // the first match wins, so this one is last
];
bootstrapApplication(App, { providers: [provideRouter(routes, withComponentInputBinding())] });
```

`<router-outlet />` is where the page appears. `<a routerLink="/companies/orbit" routerLinkActive="current">` is the link; import `RouterLink` in the component.

Reading a parameter:

```ts
readonly slug = input.required<string>(); // with withComponentInputBinding()
readonly slug = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('slug'))));
```

The trap: going from `/companies/orbit` to `/companies/lumen`, Angular **reuses the same component instance**. The constructor and `ngOnInit` don't run again. Whoever read `route.snapshot` there keeps the first value. React Router behaves the same way, but there `useParams` runs again with the function.

With input binding, path parameters, query parameters, `data` and resolved data all arrive as inputs of the same name. They are always strings: use `{ transform: numberAttribute }` for a number.

### interview
Between two URLs of the same route the component is reused, so a value read once from the snapshot goes stale. I bind parameters to inputs with withComponentInputBinding, or use the paramMap observable, so everything derived from them updates. The snapshot is fine only when the page can't change its own parameter.

### task
On a job's page the link **Next job** changes the address, but the page stays on the first job. Repair `JobPage`, so that its title follows the address.

The routes are given, and the app is set up with `withComponentInputBinding()`.

### hints
1. The constructor runs once for both addresses. Which sources of the parameter tell you about a change?
2. Declare an input with the parameter's name. The job is then a computed that looks the id up, converted to a number, and the link for the next job can be computed from it as well.

### why
The checks saw the same component instance on both pages. Nothing was created again; the input got a new value, and what was computed from it followed.

## step guard
title: Who may come in
kind: code
lang: typescript
check: script
minutes: 6

### concept
A guard is a function on a route. It returns `true`, `false`, or **where to go instead**:

```ts
export const adminGuard: CanActivateFn = () =>
  inject(Account).isAdmin() || inject(Router).parseUrl('/');

{ path: 'admin', canActivate: [adminGuard], loadChildren: () => import('./admin/routes') }
```

| Guard | Asked |
|---|---|
| `canActivate` | before the route's component is made |
| `canActivateChild` | the same for the routes below it |
| `canMatch` | whether the route counts at all; a `false` tries the next route, and the lazy file is not loaded |
| `canDeactivate` | before leaving: unsaved changes |

- Return a `UrlTree`, not `router.navigate(…)` plus `false`: that would be two navigations.
- `createUrlTree(['/login'], { queryParams: { returnUrl: state.url } })` remembers where the user wanted to go.
- It may return a promise or an observable.
- Older code has class guards (`implements CanActivate`).

A guard protects **pages, not data**. The code is in the browser, and the API must check every request itself.

### interview
Guards are functions that use inject and return true or a UrlTree to redirect. canActivate protects a page, canMatch also keeps the lazy bundle from loading, and canDeactivate warns about unsaved changes. I pass the wanted URL along, so the user comes back after the login. It's only user experience: the server has to authorise every request.

### task
`/applications` is open to everybody. Write `loggedInGuard`, and use it:

- logged in: the page opens;
- not logged in: the user lands on `/login?returnUrl=…` with the address they asked for, **query included**;
- after the login, `LoginPage` goes back to that address (this part is given).

### hints
1. The guard gets the state of the router as its second argument, with the full address that was asked for. What does it return, so that there is only one navigation?
2. Inject Account and Router. Return true if somebody is logged in, else the router's createUrlTree with the login path and the query parameter returnUrl from the state's url. Then add the guard to the route's canActivate list.

### why
The first navigation never got to the protected page, and the address with its `?status=open` survived the detour.

## step lazy-resolver
title: Load the page's code and its data
kind: code
lang: typescript
check: script
minutes: 8

### concept
**Lazy loading** of a page is one line. The dynamic `import()` makes a separate file of it:

```ts
{ path: 'reports', loadComponent: () => import('./reports').then((m) => m.Reports) }
{ path: 'admin', loadChildren: () => import('./admin/routes').then((m) => m.adminRoutes) }
```

As with `@defer`, one normal import of that file anywhere else puts it back into the main bundle. `withPreloading(PreloadAllModules)` fetches the lazy files after the first page is up.

A **resolver** fetches data before the page opens:

```ts
export const companyResolver: ResolveFn<Company> = (route) =>
  inject(CompanyApi).bySlug(route.paramMap.get('slug')!);

{ path: 'companies/:slug', component: CompanyPage, resolve: { company: companyResolver } }
```

With input binding the page then has `company = input.required<Company>()`.

The price: until the data is there, the user stays on the **old** page, and nothing seems to happen. So a resolver suits small, fast data and pages that make no sense without it. For the rest open the page at once and load inside it.

If the resolver fails, the navigation fails. Return `new RedirectCommand(router.parseUrl('/not-found'))` instead.

### interview
I lazy-load every feature with loadComponent or loadChildren, which gives it its own bundle. A resolver loads data before activation, so the component starts with it, but the user waits on the old page. For slow data I'd open the page and show a skeleton. An error in a resolver cancels the navigation, so I turn it into a redirect.

### task
In `app.routes.ts`:

- load `JobDetails` (in `job-details.ts`) only when somebody opens a job;
- write `jobResolver`: it gets the job from `GET /api/jobs/:id`, and gives it to the page as `job`;
- if the job can't be loaded, the user lands on `/not-found`.

### hints
1. Three small pieces: how the route names its component, what it resolves, and what the resolver answers when the request fails. Look for a normal import of the lazy file that must go.
2. Use loadComponent with a dynamic import of the file, and remove the import at the top. The resolver reads the id from the route's paramMap, asks HttpClient, and catches an error with an observable of a RedirectCommand to the not-found address. The route's resolve object names it job.

### why
The file was loaded with the first visit of a job, not with the list. The page itself knows nothing about HTTP: it has a required input, and the router fills it.

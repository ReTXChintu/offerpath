---
id: router
title: "Vue Router: parameters, guards, lazy pages"
order: 9
minutes: 21
interviewWeight: 3
topics: [vue router, vue route guards, vue lazy routes]
---

## step params
title: The page that didn't change
kind: code
lang: vue
check: script
minutes: 7

### concept
```ts
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/companies/:slug', name: 'company', component: Company, props: true },
    { path: '/:rest(.*)*', component: NotFound }, // everything else
  ],
});
createApp(App).use(router).mount('#app');
```

`<RouterView />` is where the page appears. `<RouterLink :to="{ name: 'company', params: { slug } }">` is a link. In a script, `useRouter()` gives the router (`router.push(…)`) and `useRoute()` the current route: `route.params.slug`, `route.query.q`.

The trap: going from `/companies/orbit` to `/companies/lumen`, Vue Router **reuses the same component instance**. Setup and `onMounted` don't run again. In React Router the component is reused too, but its function runs again with the new `useParams()`. Here, whatever setup read once is old.

Ways out:

- read the parameter in a `computed` or a watcher's getter, `() => route.params.slug`;
- `props: true` on the route: the parameter arrives as a prop, and the page doesn't need to know the router;
- `<RouterView :key="$route.path" />` in the parent: a new instance for each address. Simple, and it throws away the page's state every time.

Don't destructure `useRoute()`: it is a reactive object. And parameters are strings.

### interview
Between two URLs of the same route, the component instance is reused, so setup doesn't run again and anything read once from route.params is stale. I pass params as props with props true and derive from them with computed, or watch them with a getter to load data. A key on RouterView forces a new instance, but loses state.

### task
On a job's page the link **Next job** changes the address, but the page stays on the first job. Repair `JobPage.vue`, so that its title and its link follow the address. The router is given.

### hints
1. The script of the page runs once for both addresses. Which of its lines would have to run again?
2. Keep the route object as it is, and turn the id, the job and the next address into computeds, each reading the one before. The parameter still has to become a number.

### why
The checks saw the same component instance on both pages. Nothing was created again; the route changed, and what was computed from it followed.

## step guard
title: Who may come in
kind: code
lang: typescript
check: script
minutes: 7

### concept
A guard runs before a navigation is finished. It returns nothing or `true` to go on, `false` to stop, or **a place to go instead**:

```ts
router.beforeEach((to) => {
  const account = useAccount(); // the store, called inside the guard
  if (to.meta.adminOnly && !account.isAdmin) return { path: '/' };
});
```

- `meta` is your own data on a route. Children have their parents' `meta` too. Instead of listing addresses in the guard, mark the routes.
- A guard may be `async`: the navigation waits.
- `to.fullPath` is the whole address, with the query.
- There are also guards on one route (`beforeEnter`) and in a component (`onBeforeRouteLeave`, for "you have unsaved changes").
- In code before Vue Router 4 you will see `(to, from, next)`. Calling `next` twice or never is the classic bug there, so return instead. Since version 5 `next` is deprecated.

A guard is **comfort, not security**. Everybody can read the JavaScript, so the server has to check every request.

Going back to where the user wanted to go is an open door if you take any address from the query: `/login?back=https://evil.example`. Only accept a path of your own app.

### interview
I put meta requiresAuth on the routes and check it in a global beforeEach. Without a user it returns the login route with the wanted path in the query, and after login I navigate there, but only if it is a path inside the app, to avoid an open redirect. Guards are for user experience; the API must check permissions itself.

### task
Finish `router.ts`:

- a route with `meta: { requiresAuth: true }` (the settings, and everything below them) sends a visitor who isn't signed in to `/login`, with the wanted address in the query as `back`: `/login?back=/settings/profile?tab=photo`;
- somebody who is signed in goes through, and is sent from `/login` to `/`;
- `afterLogin(router)` goes to the address in `back`. If there is none, or it isn't a path of this app, it goes to `/`.

`useSession` is given.

### hints
1. The guard has to answer two questions: does the wanted page need a user, and does this visitor have business on the login page. For the way back: what do all paths of your own app start with, and what do addresses of other sites look like?
2. In beforeEach call the session store. If the target's meta asks for a user and there is none, return the login path with a query that holds the target's full path; if the target is the login page and there is a user, return the start page. In afterLogin read back from the current route's query, and use it only if it is a string that starts with one slash and not with two, nor with a slash and a backslash.

### why
The children of `/settings` were protected without a word about them, because `meta` is merged from parent to child. A new page below it is safe by default.

## step lazy
title: Pages that load when needed
kind: code
lang: vue
check: script
minutes: 7

### concept
```ts
{ path: '/reports', component: () => import('./Reports.vue') }
```

A function instead of a component is a **lazy route**. The bundler puts the file, and what only it imports, in a chunk of its own, and the router loads it at the first visit. That is `React.lazy`, without the `Suspense`: the router **waits** with the navigation, and the old page stays until the new one is ready.

- One ordinary `import Reports from './Reports.vue'` anywhere in the main bundle undoes it.
- Don't wrap it in `defineAsyncComponent`. That is for components, not for routes.
- After a new release the old chunks may be gone from the server, and `import()` fails. `router.onError((error, to) => …)` hears of it. Usually one loads the page again at `to.fullPath`.

Routes can be nested: `children` are shown in the parent's own `<RouterView />`.

### interview
I make routes lazy with a function that imports the page, so each page is its own chunk and the first load stays small. The router loads the chunk before it finishes the navigation. A static import of the same file anywhere would pull it back into the main bundle. I also handle failed chunk loads in router.onError, because after a deployment old chunks can be missing.

### task
`Salaries.vue` is large, and it is loaded at the start although few people open it.

- Load it only when somebody opens `/salaries`.
- An address the app doesn't know shows `NotFound.vue`.
- If a page can't be loaded, go to `/offline`. The route `/broken` is there to try it: its import always fails.

### hints
1. Three different places: how the route names its component, what the last route looks like, and who hears of an import that fails.
2. Replace the import at the top by a function that imports the file. Add a route whose parameter matches everything. And register a handler with the router's onError that replaces the address with the offline page.

### why
The file told the console when it was loaded: not with the first page, but on the visit. Only the import that failed led to `/offline`; the user saw a sentence instead of a dead link.

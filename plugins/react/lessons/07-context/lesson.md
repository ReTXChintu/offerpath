---
id: context
title: Context
order: 7
minutes: 15
interviewWeight: 3
topics: [react, context, usecontext, state management, performance]
---

## step auth-context
title: A context with a provider and a hook
kind: code
lang: jsx
check: script
minutes: 6

### concept
Passing a prop through many layers that don't use it is **prop drilling**. **Context** lets any component below a provider read a value directly:

```jsx
const ThemeContext = createContext(null);

function App() {
  const [theme, setTheme] = useState('dark');
  return (
    <ThemeContext value={{ theme, setTheme }}>   {/* React 19: the context is the provider */}
      <Page />
    </ThemeContext>
  );
}

function Toggle() {
  const { theme, setTheme } = useContext(ThemeContext);
  …
}
```

(Before React 19 you wrote `<ThemeContext.Provider value={…}>`; it still works.)

A common pattern is a small custom hook that reads the context and **throws a clear error** when there is no provider, so a missing provider fails loudly instead of giving `null` deep in the tree:

```jsx
function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
```

### interview
Context passes a value to any component under its provider without prop drilling. I wrap it in a provider component that owns the state and a custom hook that calls useContext and throws a clear error when there's no provider. I use it for app-wide values that change rarely, like the theme or the signed-in user.

### task
Build the auth context. Export:

- `AuthProvider`: holds `user` (starts as `null`) and gives `{ user, login(name), logout() }` to its children through a context;
- `useAuth()`: returns that object, and throws an `Error` with the message `useAuth must be used inside AuthProvider` when there is no provider;
- `UserMenu`: with a user, shows `Signed in as <name>` and a `Log out` button; without one, a `Log in as Ann` button that logs in as `Ann`.

### hints
1. Create the context with createContext and null as the default. AuthProvider keeps user in state and renders the context around its children with an object holding user, login and logout.
2. useAuth reads the context with useContext; when the result is null it throws the exact message. UserMenu uses useAuth and chooses what to show with a ternary.

## step who-rerenders
title: Who renders again when the value changes?
kind: predict
minutes: 2
answer: 3

### concept
When a provider gets a **new value** (compared with `Object.is`), **every component that reads that context** renders again, wherever it is. `React.memo` on a consumer does **not** stop this: memo only compares props, and context is not a prop.

So context is a way to **pass** data, not a performance tool:

- keep values that change often (form input, mouse position) out of a context many components read;
- split one big context into smaller ones (`UserContext`, `ThemeContext`);
- keep the value object stable with `useMemo` and `useCallback`, so the provider's parent rendering again does not create a "new" value (next step);
- for frequently changing shared state, a store like Zustand lets each component subscribe to only the slice it uses.

### interview
Every component that reads a context renders again when the provider's value changes, even if it's wrapped in memo, because context isn't a prop. So I keep fast-changing values out of widely used contexts, split contexts, memoize the value object, and use a store with selectors like Zustand for frequently changing shared state.

### task
`Header`, `Sidebar` and `Footer` are all wrapped in `React.memo`. Only `Header` and `Footer` call `useContext(CartContext)`. The provider's value changes from `{ count: 1 }` to `{ count: 2 }`. Which of the three render again?

### choices
1. None: they are all memoized
2. Only `Header`
3. All three
4. `Header` and `Footer`

### why
Every consumer of the context renders again when its value changes, memo or not. `Sidebar` does not read the context and its props did not change, so memo skips it.

## step stable-value
title: Keep the provider value stable
kind: code
lang: jsx
check: script
minutes: 6

### concept
`value={{ items, add }}` creates a **new object** on every render of the provider's component. If that component renders again for any unrelated reason, every consumer sees a "new" value and renders too, even though nothing in it changed.

Make the value stable:

```jsx
const add = useCallback((item) => setItems((xs) => [...xs, item]), []);
const value = useMemo(() => ({ items, add }), [items, add]);
return <CartContext value={value}>{children}</CartContext>;
```

Now the value is a new object **only when `items` changes**. (The React Compiler can add this memoization for you, but you should know why it matters.)

### interview
An object literal as a provider value is new on every render, so all consumers re-render whenever the provider's component renders, even for unrelated state. I memoize the value with useMemo and the functions in it with useCallback, so consumers only re-render when the data they read really changes.

### task
`Shop` (default export) has an unrelated `Theme` button that toggles its own state, and a cart context read by the memoized `CartBadge` (it calls `countRender('CartBadge')` from `./track.js`, so the checks can count its renders).

Right now every click on `Theme` renders `CartBadge` again. Make the context value stable, so `CartBadge` renders only when the cart really changes. `Add book` must still work.

### hints
1. The provider's value is an object literal, rebuilt on every render of Shop, and the add function is rebuilt too.
2. Wrap add in useCallback using the updater form of the setter (so it needs no dependencies), and build the value with useMemo, listing items and add as its dependencies.

# React interview questions

Short model answers. Say them in your own words.

### 1. What is the virtual DOM, and what is reconciliation?
React keeps a lightweight description of the UI in memory. When state changes, it renders again, compares (diffs) the new tree with the previous one, and applies only the minimal real DOM changes. That comparison is reconciliation; keys help it match list items between renders.

### 2. Why do lists need keys, and why not the index?
Keys tell React which item is which between renders, so it keeps the right DOM nodes and state. With the index as key, removing, filtering or reordering moves the keys to different items, so typed text, checkboxes or child state end up next to the wrong item. Use a stable unique id from the data; never a random key.

### 3. What are props and state?
Props are read-only inputs a parent passes to a component. State is data a component owns and changes with its setter, which schedules a new render. A component never changes its own props.

### 4. Why doesn't state change right after I call the setter?
The setter schedules a new render; the current render keeps its snapshot of the value. React also batches several updates into one render, in handlers, timeouts and promises since React 18. When the next value depends on the old one, pass an updater function, like setCount(c => c + 1).

### 5. Why must state be updated immutably?
React compares old and new state by reference with Object.is. Mutating an array or object and setting the same reference may skip the render, and it also breaks memo and effect dependencies. Create new arrays and objects: spread, map, filter.

### 6. Explain useEffect and its dependency array.
An effect runs after render to sync with something outside React: subscriptions, timers, fetching. With no array it runs after every render, with an empty array only after mount, and with values it runs again when one of them changes. It returns a cleanup that runs on unmount and before the next run. Values you can compute from props and state don't need an effect.

### 7. What is a stale closure in React?
A callback created in an earlier render keeps reading that render's props or state. The classic case is setInterval in an effect with an empty dependency array calling setCount(count + 1): it keeps adding one to the first value. Fix it with an updater function, the right dependencies, or a ref holding the latest value.

### 8. Why does StrictMode run my effects twice?
In development only, StrictMode mounts, unmounts and mounts each component again to reveal effects that don't clean up properly (doubled timers, listeners, connections). Production runs them once. The fix is a correct cleanup, not turning StrictMode off.

### 9. Controlled vs uncontrolled inputs?
A controlled input's value lives in React state through value and onChange, so I can validate, format and reset easily. An uncontrolled input keeps its value in the DOM and I read it with a ref, which means fewer renders. Big forms often use react-hook-form, which is uncontrolled inside, with a zod schema.

### 10. What is lifting state up?
When two siblings need the same state, it moves to their closest common parent, which passes the value down as props and a callback for changes. That keeps one source of truth.

### 11. When do you use context, and what is its cost?
For values many components need that change rarely: the theme, the signed-in user, the locale. Every consumer renders again when the value changes, even if wrapped in memo, so I keep fast-changing data out of wide contexts, split contexts, and memoize the provider value. For frequently changing shared state I use a store like Zustand.

### 12. How do you choose a state management approach?
Local useState first, then lift state, then context for app-wide rarely-changing values. Server data goes in TanStack Query (caching, refetching, loading and error states). Complex shared client state goes in Zustand or Redux Toolkit.

### 13. What is a custom hook? What are the rules of hooks?
A function starting with use that calls other hooks, to reuse stateful logic; each caller gets its own state. Hooks must be called at the top level of a component or another hook, never in conditions or loops, so their call order is the same every render.

### 14. How do you avoid race conditions when fetching in an effect?
Abort the previous request with an AbortController in the effect's cleanup, and ignore any answer from an aborted request, so a slow old response can't overwrite newer data. An AbortError is not shown as an error. TanStack Query handles this for you.

### 15. useMemo vs useCallback vs React.memo?
React.memo skips a component's render when its props are shallowly equal. useMemo remembers a computed value, useCallback remembers a function. They work together: a memoized child needs stable props, which come from useCallback and useMemo in the parent. Use them after measuring with the Profiler; the React Compiler can add them automatically.

### 16. When would you use useReducer?
When several pieces of state change together or the transitions are complex. A pure reducer takes the state and an action and returns a new state, so the logic is in one testable place, dispatch is stable, and it is the same pattern as Redux.

### 17. What is an error boundary, and what does it not catch?
A class component with getDerivedStateFromError (show a fallback) and componentDidCatch (log it), so a render crash in its children doesn't blank the whole app. It doesn't catch errors in event handlers, in plain async code, or in itself; those need try/catch.

### 18. How do you split code in React?
React.lazy with a dynamic import for heavy, rarely shown parts, wrapped in Suspense with a fallback, so the first bundle stays small. Routes are the most common split points.

### 19. What's new in React 19?
Actions: form action functions, useActionState, useFormStatus and useOptimistic. The use hook for promises and context. ref as a normal prop (no forwardRef), the context as its own provider, document metadata in components, stable Server Components and Server Actions through frameworks like Next.js, and the React Compiler.

### 20. How does useOptimistic work?
It shows a temporary value while an async action runs, like a like count going up at once. When the action ends, React shows the real state again: the confirmed value on success, the old one on failure, so rollback is automatic.

### 21. How do you make a React app faster?
Measure first with the React DevTools Profiler. Then: avoid unnecessary renders with memo and stable props (or the React Compiler), code-split with lazy and Suspense, virtualise long lists, debounce inputs, keep fast-changing state out of wide contexts, and move server data into TanStack Query.

### 22. How do you test React components?
With React Testing Library: render the component, find elements the way a user does (by role, label or text), interact with user-event, and assert what is on the screen, not implementation details. Fake network calls and slow timers.

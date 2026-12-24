---
id: errors-suspense
title: Error boundaries, Suspense and lazy
order: 11
minutes: 11
interviewWeight: 2
topics: [react, error boundary, suspense, lazy, code splitting]
---

## step error-boundary
title: An error boundary
kind: code
lang: jsx
check: script
minutes: 6

### concept
If a component throws while rendering, React (since 16) **unmounts the whole tree**: a blank page. An **error boundary** catches render errors in its children and shows a fallback instead, so one broken widget does not take down the app.

An error boundary is still a **class component** (there is no hook for it); in practice many teams use the small `react-error-boundary` package.

```jsx
class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {   // render the fallback next
    return { error };
  }
  componentDidCatch(error, info) {           // side effects: log to Sentry
    logError(error, info.componentStack);
  }
  render() {
    return this.state.error ? <Fallback /> : this.props.children;
  }
}
```

Boundaries catch errors **during rendering, in lifecycle methods and in effects** of their children. They do **not** catch errors in event handlers (use `try/catch` there), in async code like a `setTimeout` or a rejected promise you didn't hand to React, or in the boundary itself.

### interview
An error boundary is a class component with getDerivedStateFromError to show a fallback and componentDidCatch to log the error, so a crash in one part of the tree doesn't blank the whole app. It catches render, lifecycle and effect errors of its children, not event handlers or plain async code, which need try/catch. I usually put boundaries around routes and risky widgets, often with react-error-boundary.

### task
Finish the `ErrorBoundary` class (default export). When a child throws while rendering:

- show `<div role="alert">` with the text `Something went wrong: <error message>` and a `Try again` button;
- call the `onError(error)` prop (if given) once;
- `Try again` clears the error and renders the children again.

### hints
1. You need the static method that turns an error into state, so the next render can show the fallback, and the instance method that runs after the error for side effects like onError.
2. In render, check the error in state: show the alert with its message and a button whose click sets the error back to null; otherwise render the children.

## step suspense-lazy
title: Code splitting with lazy and Suspense
kind: code
lang: jsx
check: script
minutes: 5

### concept
A big component that most users never open (a chart, an editor, an admin page) shouldn't be in the first JavaScript download. **Code splitting** loads it only when it is needed:

```jsx
const Chart = lazy(() => import('./Chart.js'));   // a separate chunk

<Suspense fallback={<p>Loading chart…</p>}>
  {showChart && <Chart />}
</Suspense>
```

- `lazy` takes a function that returns a dynamic `import()`; the module must have a **default export**.
- While the code downloads, the component **suspends**, and the nearest `<Suspense>` above it shows its `fallback`.
- Call `lazy` at the **top level** of the module, not inside a component (otherwise it makes a new component every render).
- Suspense is also how React 19 waits for data with `use(promise)` and in Server Components frameworks like Next.js.

Other performance tools to name: virtualising long lists (react-window, TanStack Virtual), debouncing inputs, and keeping fast-changing state out of wide contexts.

### interview
I code-split heavy, rarely used parts with React.lazy and a dynamic import, wrapped in Suspense with a fallback, so the first bundle stays small and the chunk downloads only when it's shown. Suspense shows the nearest fallback while a child suspends, which React 19 also uses for data with the use hook.

### task
`Dashboard` (default export) has a `Show chart` button. The chart lives in `./Chart.js` (already there, with a default export). Right now it is imported at the top, so it is downloaded even if nobody clicks.

Load it only when the button is clicked, with `lazy`, and show `Loading chart…` while it loads.

### hints
1. Replace the static import with a component made by lazy, called at the top level of the module, whose function returns a dynamic import of the same path.
2. Wrap the place where the chart is shown in Suspense, with a paragraph saying Loading chart… as its fallback.

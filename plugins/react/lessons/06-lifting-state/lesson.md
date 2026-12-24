---
id: lifting-state
title: Lifting state up
order: 6
minutes: 6
interviewWeight: 2
topics: [react, state, lifting state, props, data flow]
---

## step lift-state
title: Share state through the closest parent
kind: code
lang: jsx
check: script
minutes: 6

### concept
Data in React flows **down**, through props. When two sibling components need the same state, neither of them can own it. **Lift the state up** to their closest common parent:

1. the parent holds the state (`const [query, setQuery] = useState('')`);
2. it passes the **value** down to the ones that read it;
3. it passes a **function** down to the ones that change it (`onQueryChange={setQuery}`).

The children become "controlled" by the parent: they only show props and report events.

The order to reach for state tools: local `useState` first, lift it when siblings need it, **context** for app-wide values that change rarely (theme, the signed-in user), **TanStack Query** for server data (cache, refetch, loading), and **Zustand** or Redux Toolkit for big shared client state.

### interview
When two components need the same state, I lift it to their closest common parent, pass the value down as props and pass a callback down for changes, so there's one source of truth. My order is local state, then lifting, then context for rarely-changing global values, TanStack Query for server data, and Zustand or Redux for complex client state.

### task
`JobSearch` (default export) gets `jobs` (an array of `{ id, title }`) and renders `SearchBox` and `JobList`. Typing in the box should filter the list (case does not matter), and the list shows `N jobs` above it. Right now `SearchBox` keeps the text to itself, so the list never changes.

Lift the query into `JobSearch`. Keep the two child components, and keep `SearchBox`'s input labelled `Search jobs`.

### hints
1. Move the query state out of SearchBox into JobSearch. SearchBox should get the value and an onChange function as props.
2. In JobSearch, compute the filtered list during render (lowercase both sides with includes) and pass it to JobList. No effect is needed for a value you can compute.

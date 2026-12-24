---
id: react-19
title: React 19 actions, useActionState and useOptimistic
order: 12
minutes: 15
interviewWeight: 2
topics: [react, react 19, actions, useactionstate, useoptimistic, use, server components, react compiler]
---

## step use-action-state
title: A form action with useActionState
kind: code
lang: jsx
check: script
minutes: 6

### concept
React 19 lets a `<form>` take a **function** as its `action`. React calls it with the form's `FormData` when the form is submitted, inside a **transition**, and resets the form's uncontrolled fields after it succeeds. No `onSubmit`, no `preventDefault`, no `value` + `onChange` for every field.

`useActionState` wraps such an action and gives you its **result** and a **pending** flag:

```jsx
const [state, formAction, isPending] = useActionState(
  async (previousState, formData) => {
    const title = formData.get('title');
    if (!title) return { error: 'Title is required' };
    await save(title);
    return { message: `Saved ${title}` };
  },
  { error: null, message: null },          // the first state
);

<form action={formAction}>
  <input name="title" />
  <button disabled={isPending}>{isPending ? 'Saving…' : 'Save'}</button>
  {state.error && <p role="alert">{state.error}</p>}
</form>
```

What the action **returns** becomes the next `state`. Errors you expect (validation, "already exists") are returned as state; the button's pending text comes for free. (`useFormStatus` gives the same pending flag to any component inside the form.)

### interview
In React 19 a form's action can be a function that gets the FormData, runs in a transition, and resets the form when it's done. useActionState wraps it and returns the last result as state plus an isPending flag, so validation errors, success messages and the disabled submit button need no extra state or onSubmit handler.

### task
Rewrite `AddJobForm` (default export) with `useActionState`. It gets `addJob(title)`, which returns a promise.

- The form has an input named `title` (label `Job title`) and a button `Add job`.
- While the action runs, the button says `Adding…` and is disabled.
- An empty (or only spaces) title returns the error `Title is required`; if `addJob` throws, the error is `Could not add the job`. Show errors in an element with `role="alert"`.
- On success show `Added <title>` (trimmed).

### hints
1. Call useActionState with an async function that takes the previous state and the form data, and a starting state with no error and no message. Pass the returned action to the form's action prop.
2. Inside the action, read the title from the form data, return an error object for an empty title, await addJob inside try and catch, and return a message object on success. Use the pending flag for the button.

## step use-optimistic
title: Instant feedback with useOptimistic
kind: code
lang: jsx
check: script
minutes: 6

### concept
An **optimistic update** shows the result **before** the server confirms it: the like count goes up at once, and if the request fails it goes back.

React 19's `useOptimistic` gives you a temporary value that only lives while an action is running:

```jsx
const [likes, setLikes] = useState(initial);
const [shownLikes, addOptimistic] = useOptimistic(likes, (current, n) => current + n);

async function likeAction() {
  addOptimistic(1);              // shown at once
  const real = await sendLike(); // the server's number
  setLikes(real);
}
```

While `likeAction` runs, `shownLikes` is the optimistic value. When the action ends, React drops it and shows the real state again: the server's number on success, the **old** number if you never called `setLikes` (because the request failed). Call `addOptimistic` inside an action (a form `action`, or `startTransition`).

### interview
useOptimistic shows a temporary value while an async action runs, like a like count going up immediately. When the action finishes, React switches back to the real state: the confirmed value on success or the original one on failure, so rollback is automatic. It must be called inside an action or transition.

### task
`LikeButton` (default export) gets `initialLikes` and `sendLike()` (a promise of the new count from the server). It shows `Likes: N` and a `Like` button.

- Clicking `Like` shows `N + 1` **at once**, before `sendLike` finishes.
- When it resolves, show the server's number.
- When it fails, go back to the old number and show `Could not save your like` with `role="alert"`.

### hints
1. Keep the confirmed likes in state and derive a shown value with useOptimistic, whose update function adds a number to the current count. Render the shown value.
2. Make the button submit a form whose action is an async function: add one optimistically, then await sendLike inside try and catch, and set the real likes or the error.

## step whats-new
title: What else came in React 19?
kind: predict
minutes: 3
answer: 1

### concept
The React 19 points worth naming in an interview:

- **Actions**: async functions in transitions, form `action={fn}`, `useActionState`, `useFormStatus`, `useOptimistic`.
- **`use(resource)`**: reads a promise (suspends until it resolves) or a context; unlike other hooks it can be called inside `if` and loops.
- **`ref` as a prop**: function components receive `ref` like any other prop, so `forwardRef` is no longer needed. Ref callbacks can return a cleanup.
- **`<Context>` as the provider** (no `.Provider`), and `<title>`, `<meta>` and `<link>` rendered anywhere are hoisted into the document head.
- **Server Components and Server Actions** (used through frameworks like Next.js): components that run only on the server, send no JavaScript, and can read the database directly.
- The **React Compiler** (a build step) memoizes components and values automatically, so far less hand-written `useMemo` and `useCallback`.

### interview
React 19 added actions with useActionState, useFormStatus and useOptimistic, the use hook for promises and context, ref as a normal prop, context as its own provider, document metadata in components, stable Server Components through frameworks like Next.js, and the React Compiler for automatic memoization.

### task
In React 19, how does a parent get a ref to the `<input>` inside your own `TextField` function component?

### choices
1. Wrap `TextField` in `forwardRef`; it is still required
2. `TextField` takes `ref` as a normal prop and puts it on the `<input>`
3. Refs can only point to class components
4. Use `useImperativeHandle` in the parent

### why
Since React 19, `ref` is passed to function components like any other prop: `function TextField({ ref, ...props }) { return <input ref={ref} {...props} />; }`. `forwardRef` still works but is no longer needed.

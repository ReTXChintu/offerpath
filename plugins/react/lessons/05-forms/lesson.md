---
id: forms
title: Controlled and uncontrolled forms
order: 5
minutes: 12
interviewWeight: 3
topics: [react, forms, controlled components, validation, useref]
---

## step controlled-form
title: A controlled form with validation
kind: code
lang: jsx
check: script
minutes: 6

### concept
A **controlled** input gets its value from React state, and every keystroke goes through `onChange` back into state:

```jsx
const [email, setEmail] = useState('');
<input value={email} onChange={(e) => setEmail(e.target.value)} />
```

React state is the single source of truth, so you can validate while typing, disable the submit button, format the value, or reset the form by setting state.

On submit:

- `onSubmit` on the `<form>` (not `onClick` on the button) also catches the Enter key;
- call `e.preventDefault()`, or the browser reloads the page;
- validate, show messages for what is wrong, and only call the real submit when everything is fine.

For big forms, libraries like **react-hook-form** (uncontrolled inside, so fewer renders) with a **zod** schema are common. The ideas are the same.

### interview
A controlled input keeps its value in React state through value and onChange, so state is the single source of truth and I can validate, disable the submit button or reset easily. On submit I prevent the default page reload, validate, show field errors and only then call the API. For large forms I use react-hook-form with a zod schema.

### task
Finish `SignupForm` (default export). It gets `onSubmit(values)`.

- `Email` and `Password` inputs (labels already there) are controlled by state.
- The `Sign up` button is **disabled** until both fields have some text.
- On submit: the page must not reload. If the email has no `@`, show `Enter a valid email`. If the password is shorter than 8 characters, show `Password must be at least 8 characters`. Show every message that applies, each in an element with `role="alert"`.
- Only when both are valid, call `onSubmit({ email, password })` once, with the email trimmed.

### hints
1. Keep email, password and the list of errors in state. The button's disabled prop can be computed from the two field values during render.
2. In the form's submit handler, first stop the default action, then build an errors array from the two rules, save it in state, and call onSubmit only when the array is empty.

## step uncontrolled-ref
title: Uncontrolled inputs and refs
kind: code
lang: jsx
check: script
minutes: 4

### concept
An **uncontrolled** input keeps its value in the **DOM**, not in state. You read it when you need it, through a **ref**:

```jsx
const inputRef = useRef(null);
<input ref={inputRef} defaultValue="" />
// later: inputRef.current.value
```

- `useRef` returns the same object `{ current }` on every render. Changing `ref.current` does **not** re-render.
- `defaultValue` sets the first value only; after that the DOM owns it.
- Good for simple forms, file inputs (always uncontrolled), and focusing: `inputRef.current.focus()`.
- In React 19 you can pass `ref` to your own function components as a normal prop (no `forwardRef` needed).

Refs are also the escape hatch for any value you want to keep between renders **without** rendering again (a timer id, the previous value).

### interview
An uncontrolled input keeps its value in the DOM and I read it through a ref when I need it, which means fewer renders. useRef gives a stable object whose current property survives renders and doesn't trigger a render when changed. I use refs for focus, file inputs, timer ids and integrating non-React code; in React 19 ref is a normal prop on function components.

### task
`QuickSearch` (default export) gets `onSearch(text)`. Use an **uncontrolled** input with a ref (no state for the text):

- submitting the form calls `onSearch` with the input's trimmed text, without reloading the page;
- after a search, the input is cleared and **focused** again, ready for the next one.

### hints
1. Create a ref with useRef and attach it to the input with the ref prop. Its current property is the real input element.
2. In the submit handler, stop the default action, read the current value through the ref, call onSearch, then set the element's value to an empty string and call its focus method.

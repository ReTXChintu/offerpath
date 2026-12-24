---
id: react
title: React
order: 4
minutes: 32
interviewWeight: 2
topics: [testing, vitest, unit testing]
---

## step rtl-basics
title: React Testing Library: render, queries, user-event
kind: code
lang: tsx
check: lib
minutes: 8

### concept
**React Testing Library (RTL)** renders your component into a fake browser DOM (**jsdom**) and lets you find things the way a **user** finds them: by role, by label, by text. Its rule:

> "The more your tests resemble the way your software is used, the more confidence they give you."

So you do **not** test state, props or which hook was called. You test **what the user sees and does**. Then you can refactor the component (class → hooks, useState → useReducer) and the tests still pass.

### render + screen

```tsx
import { render, screen } from '@testing-library/react';

render(<Greeting name="Asha" />);
expect(screen.getByRole('heading', { name: 'Hello Asha' })).toBeInTheDocument();
```

`render` puts the component in the DOM. `screen` searches the whole document. `toBeInTheDocument()`, `toBeDisabled()`, `toHaveValue()` come from **jest-dom** (already loaded here).

### Which query? Use this priority

1. `getByRole('button', { name: 'Save' })` – best. Works like a screen reader. Also checks accessibility.
2. `getByLabelText('Email')` – for form fields.
3. `getByPlaceholderText`, `getByText('Out of stock')` – for plain text.
4. `getByDisplayValue`, `getByAltText`, `getByTitle`.
5. `getByTestId('cart')` – last choice. The user cannot see a test id.

### getBy vs queryBy vs findBy

| Query | Not found | Many found | Async? | Use it for |
|---|---|---|---|---|
| `getBy...` | throws | throws | no | the element **must** be there now |
| `queryBy...` | returns `null` | throws | no | check something is **not** there: `expect(screen.queryByText('Error')).not.toBeInTheDocument()` |
| `findBy...` | rejects | rejects | **yes** (waits ~1 s) | the element **will appear** later (after fetch) |

`getAllBy`, `queryAllBy`, `findAllBy` return arrays.

### user-event vs fireEvent

```tsx
import userEvent from '@testing-library/user-event';

const user = userEvent.setup();          // once per test, before render
await user.click(screen.getByRole('button', { name: 'Add to cart' }));
await user.type(screen.getByLabelText('Email'), 'a@b.com');
```

`fireEvent.click(el)` fires **one** DOM event. `user.click(el)` does what a real user causes: pointer down, mouse up, focus, click. It also **does not click a disabled button**. Prefer `userEvent`; remember to `await` it.

### Avoid implementation details

- ❌ `container.querySelector('.btn-primary')` – breaks when CSS classes change.
- ❌ checking `useState` values or that a child component got some prop.
- ✅ "the user clicks *Add to cart* → `onAdd` was called with the id".

### interview
"With React Testing Library I test components the way a user uses them. I find elements by role or label – `getByRole` first, test ids only as a last choice – and I interact with `userEvent`, not by calling handlers. I don't assert on state or CSS classes, so the tests survive refactoring. I use `queryBy` to check something is absent and `findBy` to wait for something async."

### task
`ProductCard` shows a product: the name as a heading, the price like `₹1,299.00`, an **Add to cart** button that calls `onAdd(product.id)`, and when `stock` is 0 it shows **Out of stock** and disables the button.

One test is written. Add the TODO tests. Check runs your tests against 4 hidden broken cards (for example, one where the button stays enabled at 0 stock).



### The code under test

`src/ProductCard.tsx`

```tsx
export interface Product {
  id: string;
  name: string;
  price: number; // rupees
  stock: number;
}

// 1299 -> "₹1,299.00"   (Indian grouping: 123456 -> "₹1,23,456.00")
export function formatPrice(price: number): string {
  return '₹' + price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function ProductCard({ product, onAdd }: { product: Product; onAdd: (id: string) => void }) {
  const outOfStock = product.stock === 0;
  return (
    <article>
      <h2>{product.name}</h2>
      <p>{formatPrice(product.price)}</p>
      {outOfStock && <p>Out of stock</p>}
      <button type="button" disabled={outOfStock} onClick={() => onAdd(product.id)}>
        Add to cart
      </button>
    </article>
  );
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Price: `expect(screen.getByText('₹1,299.00')).toBeInTheDocument()` – an exact string catches a wrong format.
   - Click: `const user = userEvent.setup(); const onAdd = vi.fn();` render with `onAdd={onAdd}`, then `await user.click(screen.getByRole('button', { name: 'Add to cart' }))` and `expect(onAdd).toHaveBeenCalledWith('p1')`.
   - Out of stock: render with `{ ...phone, stock: 0 }`, then `getByText('Out of stock')` and `expect(button).toBeDisabled()`.

## step rtl-form
title: Testing a form with validation
kind: code
lang: tsx
check: lib
minutes: 8

### concept
Forms are where most real bugs live: a wrong rule, an error that never shows, a submit that goes through with bad data. Test a form **like a user fills it**: type into labelled fields, click the button, read what appears.

### The pattern

```tsx
const user = userEvent.setup();
const onSubmit = vi.fn();                         // a spy for the callback
render(<LoginForm onSubmit={onSubmit} />);

await user.type(screen.getByLabelText('Email'), 'asha@example.com');
await user.type(screen.getByLabelText('Password'), 'secret123');
await user.click(screen.getByRole('button', { name: 'Log in' }));

expect(onSubmit).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'secret123' });
```

`getByLabelText('Email')` only works if the `<label>` is connected to the input (`htmlFor` + `id`, or the input inside the label). So this test **also checks accessibility** for free.

### What to test in a form

1. **Happy path**: valid data → the callback gets the right values.
2. **Each validation rule**: bad data → the right error is **shown** and the callback is **not** called.
3. **Boundaries**: if the rule is "at least 8 characters", test 7 (error) and 8 (ok). Bugs hide at the edges.

```tsx
expect(screen.getByRole('alert')).toHaveTextContent('Password must be at least 8 characters');
expect(onSubmit).not.toHaveBeenCalled();
```

Errors with `role="alert"` are read out by screen readers, and `getByRole('alert')` finds them.

### Helpers keep tests short

When every test fills the same form, write a small `setup()` function that renders and returns helpers. Keep the **assertions** inside each test, so each test still reads like a story.

### Don't

- Don't call `handleSubmit` directly or read the component's state.
- Don't use `fireEvent.change` when you can `user.type` – typing sends real key events, like a user.
- Don't test the browser's own validation (`required`, `type="email"`) – test **your** rules.

### interview
"For a form I test the happy path and then each validation rule: I type bad data with user-event, click submit, and assert the error text is visible and the submit callback was not called. I always test the boundary of a rule – 7 and 8 characters for 'at least 8'. I find fields by their label, which also proves the form is accessible."

### task
`SignupForm` has **Email** and **Password** fields and a **Sign up** button. Rules: the email must look like an email, the password needs **at least 8** characters. Errors appear with `role="alert"`. `onSubmit({ email, password })` is called only when everything is valid.

The happy-path test is written. Add the TODO tests. Four hidden broken forms must be caught: a wrong length rule, a missing email check, submitting with errors, and errors not shown.



### The code under test

`src/SignupForm.tsx`

```tsx
import { useState, type FormEvent } from 'react';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignupForm({ onSubmit }: { onSubmit: (data: { email: string; password: string }) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const found: string[] = [];
    if (!EMAIL_RE.test(email)) found.push('Enter a valid email');
    if (password.length < 8) found.push('Password must be at least 8 characters');
    setErrors(found);
    if (found.length > 0) return;
    onSubmit({ email, password });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="email">Email</label>
      <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />

      <label htmlFor="password">Password</label>
      <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />

      {errors.map((msg) => (
        <p key={msg} role="alert">
          {msg}
        </p>
      ))}

      <button type="submit">Sign up</button>
    </form>
  );
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Bad email: type `'asha'` and a good password, click, then `expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email')` and `expect(onSubmit).not.toHaveBeenCalled()`.
   - Boundary: `'1234567'` (7 chars) must show `'Password must be at least 8 characters'`. With the "at least 6" bug, 7 chars would pass – your test catches it.
   - `'12345678'` (exactly 8) must call `onSubmit` once.

## step rtl-fetching
title: Testing a component that fetches data
kind: code
lang: tsx
check: lib
minutes: 8

### concept
Many components load data in `useEffect`. In a test you must **not** call a real server: it is slow, it can be down, and its data changes. So you **replace `fetch`** with a fake that returns what you want, and then you **wait** for the UI to update.

### 1. Replace fetch

```tsx
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const fetchMock = vi.fn().mockResolvedValue(jsonResponse([{ id: 1, name: 'Asha' }]));
vi.stubGlobal('fetch', fetchMock);          // or: vi.spyOn(globalThis, 'fetch').mockResolvedValue(...)

afterEach(() => vi.unstubAllGlobals());     // put the real fetch back
```

- Server error: `jsonResponse({ message: 'boom' }, 500)` – `fetch` resolves, but `res.ok` is `false`.
- Network down: `vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))` – `fetch` rejects.

Test **both**. They take different code paths.

In big apps people use **MSW** (Mock Service Worker): it catches requests at the network level, so you don't stub `fetch` or axios by hand. The idea is the same.

### 2. Wait for the UI

The data arrives **after** the first render. A plain `getByText('Asha')` runs too early and fails.

| Tool | Use |
|---|---|
| `await screen.findByText('Asha')` | waits (up to ~1 s) until it appears. **First choice.** |
| `await waitFor(() => expect(fetchMock).toHaveBeenCalled())` | retries an assertion until it passes |
| `await waitForElementToBeRemoved(() => screen.queryByText('Loading…'))` | waits until something disappears |

```tsx
render(<UserList />);
expect(screen.getByText('Loading…')).toBeInTheDocument();   // first render
expect(await screen.findByText('Asha')).toBeInTheDocument(); // after the fetch
expect(fetchMock).toHaveBeenCalledWith('/api/users');
```

### The "not wrapped in act(...)" warning

React warns when state changes **after** your test stopped watching – usually because you did not wait for the fetch to finish. The fix is almost never "wrap in `act`". The fix is: **wait for the final UI** with `findBy` / `waitFor`. RTL's `render`, `userEvent` and `findBy` already use `act` inside.

### interview
"For a component that fetches, I stub fetch – with `vi.stubGlobal` or MSW – so the test never hits a real server. I test three states: loading, success and error, and both kinds of error: a 500 response and a network failure. I wait for the UI with `findBy` or `waitFor`, not with sleeps, and that also removes the act warnings. I also assert the URL that was called."

### task
`UserList` calls `fetch('/api/users')`. It shows **Loading…**, then one `<li>` per user. If the response is not ok or the request fails, it shows **Could not load users** with `role="alert"`.

The loading test is written. Add the TODO tests. Four hidden broken versions must be caught: no error state, stuck on loading, only the first user shown, and a wrong URL.



### The code under test

`src/UserList.tsx`

```tsx
import { useEffect, useState } from 'react';

interface User {
  id: number;
  name: string;
}

export function UserList() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/users')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: User[]) => {
        if (!cancelled) setUsers(data);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <p>Loading…</p>;
  if (error) return <p role="alert">Could not load users</p>;
  return (
    <ul>
      {users.map((u) => (
        <li key={u.id}>{u.name}</li>
      ))}
    </ul>
  );
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Success: stub fetch with two users. `expect(await screen.findByText('Asha')).toBeInTheDocument()`, then `getByText('Ravi')` (catches "only the first user"), and `expect(fetchMock).toHaveBeenCalledWith('/api/users')` (catches the wrong URL).
   - Error: stub with `jsonResponse({}, 500)` and `expect(await screen.findByRole('alert')).toHaveTextContent('Could not load users')`.
   - Keep the stub in a variable (`const fetchMock = vi.fn()...`) so you can assert on it.

## step custom-hooks
title: Testing custom hooks with renderHook
kind: code
lang: typescript
check: lib
minutes: 8

### concept
A custom hook is a function that uses React hooks (`useState`, `useEffect` ...). You **cannot** call it in a normal test: hooks only work inside a component. `renderHook` creates a tiny test component for you.

### renderHook

```ts
import { renderHook, act } from '@testing-library/react';

const { result, rerender, unmount } = renderHook(() => useToggle(false));

expect(result.current.on).toBe(false);   // result.current = what the hook returned in the LAST render

act(() => result.current.toggle());      // change state inside act(...)
expect(result.current.on).toBe(true);
```

- `result.current` always points to the **latest** return value. Don't save it in a variable before `act` – it would be the old value.
- `act(...)` tells React "apply all state updates now". Without it, the state change is not rendered yet. For async work use `await act(async () => { ... })`, or `await waitFor(...)`.
- `renderHook(() => useX(props), { initialProps })` + `rerender(newProps)` tests how the hook reacts to new props.
- A hook that needs a context (router, React Query, theme): pass `{ wrapper: ({ children }) => <Provider>{children}</Provider> }`.

### Hook directly, or through a component?

| Test the hook directly (renderHook) | Test it through a component |
|---|---|
| The hook is **reusable** (shared library, many components use it) | The hook is used by **one** component |
| It has logic of its own: limits, timers, caching | It is a small helper inside the component |
| You want to test edge cases quickly | The user-visible behaviour is what matters |

Many teams test most hooks **through the component** (more realistic), and use `renderHook` for shared, logic-heavy hooks.

### interview
"To test a reusable hook I use `renderHook` from React Testing Library. I read the latest value from `result.current` and wrap state changes in `act`. For hooks that need a provider I pass a `wrapper`. If a hook is only used by one component, I usually test it through that component instead, because that is closer to what the user does."

### task
`useCounter({ initial, min, max })` returns `{ count, increment, decrement, reset }`. The count never goes **above `max`** or **below `min`**, and `reset()` goes back to **`initial`**.

The first test is written. Add the TODO tests. Four hidden broken hooks must be caught: max not enforced, min not enforced, reset to 0, and a step of 2.



### The code under test

`src/useCounter.ts`

```ts
import { useCallback, useState } from 'react';

export interface CounterOptions {
  initial?: number;
  min?: number;
  max?: number;
}

// A counter that never goes below `min` or above `max`.
export function useCounter({ initial = 0, min = 0, max = 10 }: CounterOptions = {}) {
  const [count, setCount] = useState(initial);

  const increment = useCallback(() => setCount((c) => Math.min(c + 1, max)), [max]);
  const decrement = useCallback(() => setCount((c) => Math.max(c - 1, min)), [min]);
  const reset = useCallback(() => setCount(initial), [initial]);

  return { count, increment, decrement, reset };
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Step: start at 3, `act(() => result.current.increment())`, expect **4** (not 5).
   - Max: start at `initial: 9, max: 10`, increment **twice** inside one `act`, expect **10**.
   - Min: start at `initial: 1, min: 0`, decrement twice, expect **0**.
   - Reset: start at **5** (not 0, or you can't tell the bug apart!), increment, reset, expect 5.

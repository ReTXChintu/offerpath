---
id: react-props
title: Typing React components (reading)
order: 12
minutes: 10
interviewWeight: 2
topics: [typescript, react, props, hooks]
---

## step typing-props
title: Props, children, events and hooks
kind: read
minutes: 5

### concept
This lesson is for reading and predicting: this playground has no React and no JSX, so there is nothing to run here. The React plugin (desktop) runs real components.

**Props** are just an object type:

```tsx
type ButtonProps = {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'ghost';     // optional, with a literal union
};

function Button({ label, onClick, variant = 'primary' }: ButtonProps) {
  return <button className={variant} onClick={onClick}>{label}</button>;
}
```

The rest you meet every day:

| Need | Type |
|---|---|
| Anything renderable as children | `children: React.ReactNode` |
| An input's change event | `(e: React.ChangeEvent<HTMLInputElement>) => void` |
| A form submit | `React.FormEvent<HTMLFormElement>` |
| All props of a native element, plus yours | `type Props = React.ComponentProps<'button'> & { loading?: boolean }` |
| State that starts empty | `useState<User \| null>(null)` |
| A ref to a DOM element | `useRef<HTMLInputElement>(null)` |
| A component's props, from outside | `React.ComponentProps<typeof Button>` |

A **generic component** keeps the item type, like a generic function:

```tsx
type ListProps<T> = { items: T[]; render: (item: T) => React.ReactNode };
function List<T>({ items, render }: ListProps<T>) {
  return <ul>{items.map((item, i) => <li key={i}>{render(item)}</li>)}</ul>;
}
<List items={users} render={(u) => u.name} />   // u is User
```

Notes for React 19: `ref` is now a normal prop for function components (no `forwardRef` needed), and `React.FC` is optional; most teams type the props parameter directly, as above.

### interview
I type props as an object type on the function's parameter, with optional props and literal unions for variants. children is React.ReactNode, events use React.ChangeEvent or FormEvent with the element type, and ComponentProps lets a wrapper accept every native prop of an element. For state that starts as null I pass the type to useState, and generic components keep the item type through render props.

## step missing-prop
title: A required prop is missing
kind: predict
minutes: 2
answer: 2

### concept
TypeScript checks JSX attributes against the props type, like arguments of a function call. Missing required props, unknown props and wrong value types are all compile errors.

### interview
JSX attributes are checked against the props type exactly like function arguments, so a missing required prop or a typo is caught at build time.

### task
```tsx
type BadgeProps = { title: string; count?: number };
function Badge({ title, count = 0 }: BadgeProps) { /* ... */ }

<Badge count={3} />
```

What does TypeScript say?

### choices
1. Nothing: `title` will be `undefined`.
2. An error: `count` must be a string.
3. An error: property `title` is missing.
4. An error: `count` is not a known prop.

### why
`title` is required in `BadgeProps` (no `?`), so `<Badge count={3} />` is like calling a function without a required argument.

## step usestate-null
title: useState(null)
kind: predict
minutes: 3
answer: 1

### concept
`useState` infers its type from the **initial value**. That's perfect for `useState(0)` or `useState('')`. With `useState(null)` the inferred type is just `null`, so the state can never hold anything else.

### interview
useState infers from the initial value, so for state that starts empty I pass the type explicitly, like useState of User or null, and then narrow before use.

### task
```tsx
const [user, setUser] = useState(null);
// later
setUser({ id: 1, name: 'Asha' });
```

What happens, and what is the usual fix?

### choices
1. It works: TypeScript widens the state when you call `setUser`.
2. An error, because the state type is `null`. Fix: `useState<User | null>(null)`.
3. An error, because `useState` needs an object. Fix: `useState({})`.
4. It works, but `user` becomes `any`.

### why
The state type is inferred once, from `null`. Passing the type argument says what the state can hold, and `| null` keeps the empty start. Then check `if (user)` before reading `user.name`.

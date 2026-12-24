---
id: components
title: Components, props and JSX
order: 1
minutes: 10
interviewWeight: 2
topics: [react, components, props, jsx]
---

## step props
title: A component with props and children
kind: code
lang: jsx
check: script
minutes: 5

### concept
A React **component** is a function that returns **JSX**: what the UI should look like for the data it gets. Its input is one object, the **props**.

```jsx
function Badge({ label, tone = 'info' }) {   // destructure props, with a default
  return <span className={`badge ${tone}`}>{label}</span>;
}

<Badge label="Remote" />            // tone is 'info'
<Badge label="Urgent" tone="red" />
```

- Props are **read-only**. A component never changes its own props; the parent owns them.
- Inside `{ }` you write any JavaScript **expression**: a variable, a call, a ternary. Not an `if` statement.
- `children` is a special prop: whatever you put **between** the opening and closing tags.
- Names of components start with a **capital letter** (`<Badge>`); lowercase tags (`<span>`) are HTML elements.
- JSX attributes are camelCase: `className`, `onClick`, `htmlFor`.

JSX is not HTML: it compiles to function calls (`jsx('span', { className, children })`), which build plain objects that describe the UI.

### interview
A component is a function that takes props and returns JSX describing the UI. Props are read-only inputs owned by the parent, and children is the prop for whatever is nested inside the tags. JSX compiles to function calls that create plain objects, and React turns those into DOM updates.

### task
Write `JobCard`, the default export. It gets `title`, `company`, an optional `salary` and `children`, and renders:

- the title in an `h3`;
- the company in a `p`;
- the salary as a `p` with the text `Salary: <salary>`, but **only when** `salary` is given; when it is missing, show `Salary: not listed`;
- the children below that.

### hints
1. Destructure the four props in the function's parameter list, so you can use them by name.
2. For the salary line, a ternary inside curly braces picks between the two texts. Put children last, inside the outer element.

## step zero-and-and
title: The && trap with numbers
kind: predict
minutes: 2
answer: 1

### concept
`cond && <Thing />` is the usual way to show something only sometimes. It works because `false && x` is `false`, and React renders nothing for `false`, `null`, `undefined` and `true`.

But React **does render numbers**, and `0` is a number. `0 && <Thing />` is `0`, so a `0` appears on the screen.

Safe ways: compare to get a real boolean (`items.length > 0 && …`), or use a ternary (`items.length ? … : null`).

### interview
React skips false, null, undefined and true, but it renders numbers, so a condition like count && <Badge /> shows a 0 when count is 0. I write a real boolean, like count > 0, or a ternary, so the empty case renders nothing.

### task
What does this show on the screen?

```jsx
function Inbox({ messages }) {
  return <div>{messages.length && <p>You have {messages.length} messages</p>}</div>;
}

<Inbox messages={[]} />
```

### choices
1. Nothing: an empty div
2. `0`
3. `You have 0 messages`
4. React throws an error

### why
`messages.length` is `0`, so `0 && …` stops at `0` and returns it. React renders numbers, so the div contains the text `0`. Write `messages.length > 0 && …` instead.

---
id: reducer
title: useReducer
order: 10
minutes: 7
interviewWeight: 2
topics: [react, usereducer, reducer, state management, redux]
---

## step cart-reducer
title: A cart with useReducer
kind: code
lang: jsx
check: script
minutes: 7

### concept
When state has several parts that change together, or the next state depends on the previous one in many ways, `useReducer` keeps all the update logic in one **pure function**:

```jsx
function reducer(state, action) {
  switch (action.type) {
    case 'added': return { ...state, items: [...state.items, action.item] };
    case 'cleared': return { ...state, items: [] };
    default: throw new Error(`Unknown action: ${action.type}`);
  }
}

const [state, dispatch] = useReducer(reducer, { items: [] });
dispatch({ type: 'added', item });
```

- A reducer is **pure**: no fetching, no random ids, no changing `state`. It returns a **new** state object.
- Components only **say what happened** (`dispatch`); the reducer decides how state changes. Easy to test without rendering anything.
- `dispatch` is stable, so it is safe to pass down or put in a context.
- This is the same idea as Redux (Redux Toolkit writes reducers with Immer, which lets you "mutate" a draft safely).

### interview
useReducer moves state transitions into a pure reducer that takes the state and an action and returns a new state, so complex updates live in one testable place and components just dispatch what happened. I use it when several values change together, and the same pattern scales up to Redux Toolkit.

### task
Export `cartReducer(state, action)` for a state `{ items: [{ id, name, qty }] }`:

- `{ type: 'add', item: { id, name } }`: adds it with `qty: 1`, or adds 1 to `qty` if that id is already in the cart;
- `{ type: 'remove', id }`: removes the item;
- `{ type: 'setQty', id, qty }`: sets the quantity; a quantity of 0 or less removes the item;
- `{ type: 'clear' }`: empties the cart;
- any other type: throws an `Error`.

Never change the old state. Then export `Cart` (default) that uses `useReducer(cartReducer, { items: [] })`: an `Add <name>` button for each product in its `products` prop, a list of `<name> × <qty>`, and a `Clear` button.

### hints
1. Write one case per action type in a switch, and return a new object with a new items array each time: map to change an item, filter to remove one, spread to add.
2. For add, first look for an item with the same id. In Cart, call useReducer once and dispatch an action object from each button.

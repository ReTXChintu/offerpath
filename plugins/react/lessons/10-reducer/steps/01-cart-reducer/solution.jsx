import { useReducer } from 'react';

export function cartReducer(state, action) {
  switch (action.type) {
    case 'add': {
      const found = state.items.find((i) => i.id === action.item.id);
      const items = found
        ? state.items.map((i) => (i.id === action.item.id ? { ...i, qty: i.qty + 1 } : i))
        : [...state.items, { ...action.item, qty: 1 }];
      return { ...state, items };
    }
    case 'remove':
      return { ...state, items: state.items.filter((i) => i.id !== action.id) };
    case 'setQty':
      return {
        ...state,
        items:
          action.qty <= 0
            ? state.items.filter((i) => i.id !== action.id)
            : state.items.map((i) => (i.id === action.id ? { ...i, qty: action.qty } : i)),
      };
    case 'clear':
      return { ...state, items: [] };
    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

export default function Cart({ products }) {
  const [state, dispatch] = useReducer(cartReducer, { items: [] });
  return (
    <div>
      {products.map((p) => (
        <button key={p.id} onClick={() => dispatch({ type: 'add', item: p })}>
          Add {p.name}
        </button>
      ))}
      <ul>
        {state.items.map((item) => (
          <li key={item.id}>
            {item.name} × {item.qty}
          </li>
        ))}
      </ul>
      <button onClick={() => dispatch({ type: 'clear' })}>Clear</button>
    </div>
  );
}

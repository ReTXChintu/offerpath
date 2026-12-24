import { useReducer } from 'react';

export function cartReducer(state, action) {
  if (action.type === 'add') {
    state.items.push({ ...action.item, qty: 1 });
  }
  return state;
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
    </div>
  );
}

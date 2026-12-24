import { createContext, memo, useContext, useState } from 'react';
import { countRender } from './track.js';

const CartContext = createContext(null);

const CartBadge = memo(function CartBadge() {
  countRender('CartBadge');
  const { items } = useContext(CartContext);
  return <p>Cart: {items.length}</p>;
});

const AddButton = memo(function AddButton() {
  const { add } = useContext(CartContext);
  return <button onClick={() => add('book')}>Add book</button>;
});

export default function Shop() {
  const [dark, setDark] = useState(false);
  const [items, setItems] = useState([]);

  const add = (item) => setItems([...items, item]);

  return (
    <CartContext value={{ items, add }}>
      <button onClick={() => setDark((d) => !d)}>Theme: {dark ? 'dark' : 'light'}</button>
      <CartBadge />
      <AddButton />
    </CartContext>
  );
}

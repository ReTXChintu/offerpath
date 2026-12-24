import { memo, useCallback, useState } from 'react';
import { countRender } from './track.js';

const Item = memo(function Item({ note, onDismiss }) {
  countRender('Item');
  return (
    <li>
      {note.text} <button onClick={() => onDismiss(note.id)}>Dismiss {note.text}</button>
    </li>
  );
});

export default function Inbox({ notifications }) {
  const [items, setItems] = useState(notifications);
  const [refreshed, setRefreshed] = useState(0);
  const dismiss = useCallback((id) => setItems((xs) => xs.filter((n) => n.id !== id)), []);

  return (
    <div>
      <header>
        Refreshed {refreshed} times <button onClick={() => setRefreshed((n) => n + 1)}>Refresh time</button>
      </header>
      <ul>
        {items.map((note) => (
          <Item key={note.id} note={note} onDismiss={dismiss} />
        ))}
      </ul>
    </div>
  );
}

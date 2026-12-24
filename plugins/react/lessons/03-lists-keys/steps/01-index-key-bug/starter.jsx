import { useState } from 'react';

const START = [
  { id: 't1', text: 'Buy milk' },
  { id: 't2', text: 'Walk the dog' },
  { id: 't3', text: 'Pay rent' },
];

export default function TodoList() {
  const [todos, setTodos] = useState(START);

  return (
    <ul>
      {todos.map((todo, index) => (
        <li key={index}>
          <span>{todo.text}</span>
          <input aria-label={`Note for ${todo.text}`} />
          <button onClick={() => setTodos(todos.filter((t) => t.id !== todo.id))}>
            Remove {todo.text}
          </button>
        </li>
      ))}
    </ul>
  );
}

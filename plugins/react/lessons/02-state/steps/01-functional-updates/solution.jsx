import { useState } from 'react';

export default function Counter() {
  const [count, setCount] = useState(0);

  function addThree() {
    setCount((c) => c + 1);
    setCount((c) => c + 1);
    setCount((c) => c + 1);
  }

  return (
    <div>
      <p>Count: {count}</p>
      <button onClick={() => setCount((c) => c + 1)}>+1</button>
      <button onClick={addThree}>+3</button>
      <button onClick={() => setCount(0)}>Reset</button>
    </div>
  );
}

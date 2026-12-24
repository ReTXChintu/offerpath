import { useMemo, useState } from 'react';
import { countRender } from './track.js';

function summarize(orders) {
  countRender('summarize');
  let total = 0;
  let biggest = 0;
  for (const o of orders) {
    total += o.amount;
    biggest = Math.max(biggest, o.amount);
  }
  return { total, biggest };
}

export default function OrderStats({ orders }) {
  const [dark, setDark] = useState(false);
  const summary = useMemo(() => summarize(orders), [orders]);

  return (
    <section className={dark ? 'dark' : 'light'}>
      <p>Total: {summary.total}</p>
      <p>Biggest: {summary.biggest}</p>
      <button onClick={() => setDark((d) => !d)}>Toggle theme</button>
    </section>
  );
}

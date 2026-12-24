import { lazy, Suspense, useState } from 'react';
import Chart from './Chart.js';

export default function Dashboard() {
  const [show, setShow] = useState(false);
  const points = [3, 8, 5];

  return (
    <section>
      <button onClick={() => setShow(true)}>Show chart</button>
      {show && <Chart points={points} />}
    </section>
  );
}

import { lazy, Suspense, useState } from 'react';

const Chart = lazy(() => import('./Chart.js'));

export default function Dashboard() {
  const [show, setShow] = useState(false);
  const points = [3, 8, 5];

  return (
    <section>
      <button onClick={() => setShow(true)}>Show chart</button>
      <Suspense fallback={<p>Loading chart…</p>}>{show && <Chart points={points} />}</Suspense>
    </section>
  );
}

import { useEffect, useState } from 'react';

export default function Ticker({ every }) {
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTicks((n) => n + 1), every);
    return () => clearInterval(id);
  }, [every]);

  return <p>Ticks: {ticks}</p>;
}

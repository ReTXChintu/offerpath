import { useEffect, useState } from 'react';

export default function Ticker({ every }) {
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    setInterval(() => setTicks((n) => n + 1), every);
  }, [every]);

  return <p>Ticks: {ticks}</p>;
}

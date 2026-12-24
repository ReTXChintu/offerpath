import { useEffect, useState } from 'react';

export default function Countdown({ from, every }) {
  const [left, setLeft] = useState(from);

  useEffect(() => {
    const id = setInterval(() => setLeft(left > 0 ? left - 1 : 0), every);
    return () => clearInterval(id);
  }, []);

  return <p>Left: {left}</p>;
}

import { useEffect, useState } from 'react';

export default function Countdown({ from, every }) {
  const [left, setLeft] = useState(from);

  useEffect(() => {
    const id = setInterval(() => setLeft((l) => (l > 0 ? l - 1 : 0)), every);
    return () => clearInterval(id);
  }, [every]);

  return <p>Left: {left}</p>;
}

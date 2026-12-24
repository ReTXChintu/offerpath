import { useEffect, useState } from 'react';

export default function Stopwatch({ every }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSeconds(seconds + 1), every);
    return () => clearInterval(id);
  }, []);

  return <p>Seconds: {seconds}</p>;
}

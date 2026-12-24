import { useEffect, useState } from 'react';

export function useFetch(url, fetcher) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetcher(url).then((d) => {
      setData(d);
      setLoading(false);
    });
  }, [url, fetcher]);

  return { data, error, loading };
}

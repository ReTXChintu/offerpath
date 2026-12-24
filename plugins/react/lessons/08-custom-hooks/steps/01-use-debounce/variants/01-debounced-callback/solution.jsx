import { useCallback, useEffect, useRef } from 'react';

export function useDebouncedCallback(fn, delay) {
  const timer = useRef(null);
  const latest = useRef(fn);
  latest.current = fn;

  useEffect(() => () => clearTimeout(timer.current), []);

  return useCallback(
    (...args) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => latest.current(...args), delay);
    },
    [delay],
  );
}

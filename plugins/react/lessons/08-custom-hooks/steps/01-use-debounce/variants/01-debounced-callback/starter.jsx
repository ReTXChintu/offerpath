import { useEffect, useRef } from 'react';

export function useDebouncedCallback(fn, delay) {
  return (...args) => fn(...args);
}

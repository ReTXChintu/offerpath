import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCounter } from './src/useCounter';

describe('useCounter', () => {
  it('starts at the initial value', () => {
    const { result } = renderHook(() => useCounter({ initial: 3 }));
    expect(result.current.count).toBe(3);
  });

  // TODO: it('increment adds exactly 1', ...)
  //         act(() => result.current.increment());
  // TODO: it('never goes above max', ...)
  // TODO: it('never goes below min', ...)
  // TODO: it('reset goes back to the initial value (not 0)', ...)
});

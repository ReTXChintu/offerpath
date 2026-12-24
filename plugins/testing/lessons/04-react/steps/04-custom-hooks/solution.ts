import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCounter } from './src/useCounter';

describe('useCounter', () => {
  it('starts at the initial value', () => {
    const { result } = renderHook(() => useCounter({ initial: 3 }));
    expect(result.current.count).toBe(3);
  });

  it('increment adds exactly 1', () => {
    const { result } = renderHook(() => useCounter({ initial: 3 }));
    act(() => result.current.increment());
    expect(result.current.count).toBe(4);
  });

  it('never goes above max', () => {
    const { result } = renderHook(() => useCounter({ initial: 9, max: 10 }));
    act(() => {
      result.current.increment();
      result.current.increment();
    });
    expect(result.current.count).toBe(10);
  });

  it('never goes below min', () => {
    const { result } = renderHook(() => useCounter({ initial: 1, min: 0 }));
    act(() => {
      result.current.decrement();
      result.current.decrement();
    });
    expect(result.current.count).toBe(0);
  });

  it('reset goes back to the initial value (not 0)', () => {
    const { result } = renderHook(() => useCounter({ initial: 5 }));
    act(() => result.current.increment());
    act(() => result.current.reset());
    expect(result.current.count).toBe(5);
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchBox } from './src/SearchBox';

describe('SearchBox', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Vitest + React Testing Library gotcha: RTL only knows how to move *Jest* fake timers.
    // Without this line every user-event call waits forever. Give RTL a tiny "jest" with
    // the one function it needs.
    (globalThis as any).jest = { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) };
  });
  afterEach(() => {
    delete (globalThis as any).jest;
    vi.useRealTimers();
  });

  it('shows a labelled search box', () => {
    render(<SearchBox onSearch={vi.fn()} />);
    expect(screen.getByRole('searchbox', { name: /search products/i })).toBeInTheDocument();
  });

  // TODO: const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  // TODO: it('does not search before 300 ms have passed', ...)
  // TODO: it('searches ONCE with the trimmed text, 300 ms after the last key', ...)
  // TODO: it('never searches for only spaces', ...)
});

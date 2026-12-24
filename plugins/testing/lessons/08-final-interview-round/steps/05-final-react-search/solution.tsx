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

  function setup() {
    const onSearch = vi.fn();
    // user-event waits between keystrokes; let it move the FAKE clock.
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(<SearchBox onSearch={onSearch} />);
    const input = screen.getByRole('searchbox', { name: /search products/i });
    return { onSearch, user, input };
  }

  it('does not search before 300 ms have passed', async () => {
    const { onSearch, user, input } = setup();
    await user.type(input, 'react');
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('searches ONCE with the trimmed text, 300 ms after the last key', async () => {
    const { onSearch, user, input } = setup();
    await user.type(input, '  react ');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('react');
  });

  it('never searches for only spaces', async () => {
    const { onSearch, user, input } = setup();
    await user.type(input, '   ');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onSearch).not.toHaveBeenCalled();
  });
});

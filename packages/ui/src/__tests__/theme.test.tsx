import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AppearanceSettings,
  TEXT_SIZE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  ThemeProvider,
  ThemeSelect,
  useTheme,
} from '../index';

function Resolved() {
  const { resolved, preference, textSize } = useTheme();
  return (
    <output aria-label="theme">
      {preference}:{resolved}:{textSize}
    </output>
  );
}

/** A controllable `prefers-color-scheme: light` media query. */
function mockSystem(light: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: light,
    media: '(prefers-color-scheme: light)',
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return {
    set(next: boolean) {
      query.matches = next;
      listeners.forEach((l) => l());
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-text');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('theme', () => {
  it('is dark by default, even on a light system, and says so on <html>', () => {
    mockSystem(true);
    render(
      <ThemeProvider>
        <Resolved />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText('theme')).toHaveTextContent('dark:dark:normal');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement).not.toHaveAttribute('data-text');
  });

  it('switches theme, writes data-theme and remembers it; "Match the system" follows the OS', async () => {
    const system = mockSystem(false);
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeSelect />
        <Resolved />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(screen.getByLabelText('theme')).toHaveTextContent('light:light');

    await user.click(screen.getByRole('radio', { name: 'Match the system' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'system');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(screen.getByLabelText('theme')).toHaveTextContent('system:dark');
    act(() => system.set(true));
    expect(screen.getByLabelText('theme')).toHaveTextContent('system:light');

    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('restores a remembered choice and text size on start', () => {
    mockSystem(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    window.localStorage.setItem(TEXT_SIZE_STORAGE_KEY, 'large');
    render(
      <ThemeProvider>
        <Resolved />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText('theme')).toHaveTextContent('light:light:large');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(document.documentElement).toHaveAttribute('data-text', 'large');
  });

  it('Appearance settings: picks the theme and turns large text on and off', async () => {
    mockSystem(false);
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <AppearanceSettings />
        <Resolved />
      </ThemeProvider>,
    );
    const theme = screen.getByRole('radiogroup', { name: 'Theme' });
    expect(theme).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    await user.click(screen.getByRole('radio', { name: 'Large text' }));
    expect(document.documentElement).toHaveAttribute('data-text', 'large');
    expect(window.localStorage.getItem(TEXT_SIZE_STORAGE_KEY)).toBe('large');
    expect(screen.getByLabelText('theme')).toHaveTextContent('light:light:large');

    await user.click(screen.getByRole('radio', { name: 'Normal text' }));
    expect(document.documentElement).not.toHaveAttribute('data-text');
    expect(window.localStorage.getItem(TEXT_SIZE_STORAGE_KEY)).toBe('normal');
  });
});

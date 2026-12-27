import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/** What the user chose: always dark (the default), always light, or follow the system. */
export type ThemePreference = 'system' | 'light' | 'dark';
/** What is on screen now. */
export type ResolvedTheme = 'light' | 'dark';
/** Settings → Appearance → Text size. Large scales every font size by 1.15. */
export type TextSize = 'normal' | 'large';

export const THEME_STORAGE_KEY = 'offerpath.theme';
export const TEXT_SIZE_STORAGE_KEY = 'offerpath.textSize';
/** Dark first (the redesign, 2026-12-24): long late-night sessions. */
export const DEFAULT_THEME: ThemePreference = 'dark';

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
  textSize: TextSize;
  setTextSize: (size: TextSize) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const LIGHT_QUERY = '(prefers-color-scheme: light)';

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'dark';
  return window.matchMedia(LIGHT_QUERY).matches ? 'light' : 'dark';
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the choice lasts for this session.
  }
}

/** The stored theme; dark when nothing (or something unknown) is stored. */
export function readThemePreference(): ThemePreference {
  const stored = read(THEME_STORAGE_KEY);
  return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : DEFAULT_THEME;
}

export function readTextSize(): TextSize {
  return read(TEXT_SIZE_STORAGE_KEY) === 'large' ? 'large' : 'normal';
}

/**
 * Applies a theme and text size to `<html>` at once: `data-theme`
 * ("dark" | "light" | "system", which styles.css reads) and `data-text`.
 * Apps may call it before React renders, so the first paint is right.
 */
export function applyAppearance(
  preference: ThemePreference = readThemePreference(),
  textSize: TextSize = readTextSize(),
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', preference);
  if (textSize === 'large') root.setAttribute('data-text', 'large');
  else root.removeAttribute('data-text');
}

/**
 * Dark and light themes through CSS custom properties, plus large text.
 *
 * Dark unless the user picks light or "match the system"; the choice is
 * remembered and written to `<html data-theme>`. Text size goes to
 * `<html data-text>`.
 */
export function ThemeProvider({
  children,
  defaultPreference,
  defaultTextSize,
}: {
  children: ReactNode;
  /** Overrides the stored preference (tests, previews). */
  defaultPreference?: ThemePreference;
  defaultTextSize?: TextSize;
}) {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => defaultPreference ?? readThemePreference(),
  );
  const [textSize, setTextSizeState] = useState<TextSize>(() => defaultTextSize ?? readTextSize());
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(LIGHT_QUERY);
    const onChange = () => setSystem(query.matches ? 'light' : 'dark');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    applyAppearance(preference, textSize);
  }, [preference, textSize]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    write(THEME_STORAGE_KEY, next);
  }, []);

  const setTextSize = useCallback((next: TextSize) => {
    setTextSizeState(next);
    write(TEXT_SIZE_STORAGE_KEY, next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolved: preference === 'system' ? system : preference,
      setPreference,
      textSize,
      setTextSize,
    }),
    [preference, system, setPreference, textSize, setTextSize],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // Outside a provider: report the defaults and ignore changes.
    return {
      preference: DEFAULT_THEME,
      resolved: 'dark',
      setPreference: () => undefined,
      textSize: 'normal',
      setTextSize: () => undefined,
    };
  }
  return ctx;
}

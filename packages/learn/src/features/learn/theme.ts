import { useTheme } from '@offerpath/ui';
import { useEffect } from 'react';

/**
 * Learn is dark by default (user decision, 2026-12-24): while a Learn page is
 * open it shows dark unless the user chose Light. The app-wide default is
 * left alone for now; leaving Learn restores the app's own theme.
 */
export function useLearnDark() {
  const { preference } = useTheme();
  useEffect(() => {
    if (preference === 'light') return;
    const root = document.documentElement;
    const before = root.getAttribute('data-theme');
    root.setAttribute('data-theme', 'dark');
    return () => {
      if (before === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', before);
    };
  }, [preference]);
}

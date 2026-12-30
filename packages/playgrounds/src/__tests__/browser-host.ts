import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';

import { createBrowserPageHost, type BrowserPageHost, type BrowserPageLike } from '../node';

/** The desktop's own Content Security Policy: pages must render and be read under it. */
export const DESKTOP_CSP = (
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../../../../apps/desktop/src-tauri/tauri.conf.json', import.meta.url)),
      'utf8',
    ),
  ) as { app: { security: { csp: string } } }
).app.security.csp;

/**
 * Playwright's Chromium is on this computer (CI installs it before the tests:
 * `pnpm --filter @offerpath/web exec playwright install chromium`).
 */
export const chromiumInstalled = (): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
};

/** The page reader as one script, built from the source the app uses. */
export async function buildReaderScript(): Promise<string> {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../dom/inject.ts', import.meta.url))],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    logLevel: 'silent',
  });
  return result.outputFiles[0]!.text;
}

export interface BrowserHost {
  browser: Browser;
  page: Page;
  host: BrowserPageHost;
  close(): Promise<void>;
}

/** Chromium with the stand-in app page open, under the desktop's policy unless `csp` is null. */
export async function openBrowserHost(
  readerScript: string,
  csp: string | null = DESKTOP_CSP,
): Promise<BrowserHost> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const host = await createBrowserPageHost(page as unknown as BrowserPageLike, {
    readerScript,
    ...(csp ? { csp } : {}),
  });
  return { browser, page, host, close: () => browser.close() };
}

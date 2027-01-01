import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Tailwind's style sheets are imported as text (`?raw`); without this Vitest empties .css files.
    css: true,
    // Seeding PGlite and starting QuickJS take a few seconds on slow runners.
    testTimeout: 60_000,
    // beforeAll seeds a real PGlite database: allow it the same on CI runners.
    hookTimeout: 120_000,
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Seeding PGlite and starting QuickJS take a few seconds on slow runners.
    testTimeout: 60_000,
    // beforeAll seeds a real PGlite database: allow it the same on CI runners.
    hookTimeout: 120_000,
  },
});

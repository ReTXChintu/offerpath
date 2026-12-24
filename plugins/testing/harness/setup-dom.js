// Loaded before every React (jsdom) test file.
// 1. Adds DOM matchers like toBeInTheDocument(), toBeDisabled(), toHaveValue().
// 2. Unmounts rendered components after each test, so tests do not share DOM.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

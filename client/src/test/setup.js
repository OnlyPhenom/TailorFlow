// Runs before every test file: adds DOM matchers such as
// toBeInTheDocument(), and clears the page and any fetch mock after each test.

import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

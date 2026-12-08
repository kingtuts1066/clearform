import '@testing-library/jest-dom/vitest';

// Ensure crypto.randomUUID and subtle crypto exist in jsdom tests
if (typeof globalThis.crypto === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { webcrypto } = require('node:crypto');
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
}

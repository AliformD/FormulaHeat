import { defineConfig } from 'vitest/config';

// Vite builds the game. Vitest runs the tests.
export default defineConfig({
  // './' makes the built files load from the same folder as index.html,
  // so the game works wherever it is uploaded (like the private web page link).
  base: './',
  build: {
    outDir: 'dist',
    // PixiJS is big. That is expected, so don't warn about it.
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

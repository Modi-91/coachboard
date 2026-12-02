import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

/** Model evaluation (npm run eval): real API calls, run by hand, never in CI. */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['eval/**/*.eval.ts'],
    reporters: ['verbose'],
    // The questions run one after the other, to stay under providers' rate limits.
    fileParallelism: false,
  },
});

import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@remotion': path.resolve(__dirname, 'src/remotion'),
      '@pipeline': path.resolve(__dirname, 'pipeline'),
    },
  },
});

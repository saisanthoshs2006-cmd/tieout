import { defineConfig } from 'vite';

// Relative base so the same build works on GitHub Pages, any static host, or a sub-folder.
export default defineConfig({
  root: 'src/web',
  base: './',
  build: { outDir: '../../dist/web', emptyOutDir: true },
  test: { root: '.', include: ['tests/**/*.test.ts'], testTimeout: 30000 },
} as never);

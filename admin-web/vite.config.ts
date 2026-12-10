import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  cacheDir: '.vite-cache',
  define: {
    __BUNDLED_DEV__: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3001,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: mode !== 'production',
    cssMinify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router-dom')) {
            return 'vendor';
          }
          if (id.includes('node_modules/axios') || id.includes('node_modules/date-fns') || id.includes('node_modules/clsx')) {
            return 'utils';
          }
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    // Vitest's 5-second default is too tight for whole pages in jsdom. Alone,
    // the floor-plan editor renders in about a second and the sign-up form is
    // typed out in less. With the full suite's workers sharing a busy laptop,
    // each took over 6 seconds, and a different one failed on each run. That
    // said nothing about the code. 15 seconds still stops a test that hangs.
    testTimeout: 15_000,
    // Measured, not enforced (STATUS P2-17): `npm run test:coverage` and CI print how much of the source the tests
    // run; scripts/coverage-summary.mjs turns the json summary into CI's job summary.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/*.d.ts', 'src/main.tsx'],
      reporter: ['text-summary', 'json-summary'],
    },
  },
}));

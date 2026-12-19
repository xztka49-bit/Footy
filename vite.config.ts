import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1500 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // The v5 seed ships 3,776 players across 10 leagues, so full-season
    // simulations (365 days x every NPC) take noticeably longer than v3 did.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
} as any);

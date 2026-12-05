/// <reference types="vitest/config" />
// Vite builds and serves the web app. In development it forwards every
// /api request to the Express API, so the browser only ever talks to one
// address and the app never needs to know where the API runs.

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:5000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relativa: la misma build se carga desde file:// (Windows) y desde el WebView (Android)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022' },
});

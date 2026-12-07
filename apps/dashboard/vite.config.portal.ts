import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    outDir: resolve(__dirname, 'dist-portal'),
    emptyOutDir: true,
    cssCodeSplit: false,
    minify: false,
    lib: {
      entry: resolve(__dirname, 'src/portal/portalEntry.ts'),
      name: 'MagicArchivePortal',
      formats: ['iife'],
      fileName: () => 'portal-bundle.js'
    },
    rollupOptions: {
      external: ['react', 'react-dom'],
      output: {
        inlineDynamicImports: true
      }
    }
  }
});

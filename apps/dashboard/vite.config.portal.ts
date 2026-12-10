import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  // Library mode otherwise preserves process.env.NODE_ENV in React's runtime.
  define: {'process.env.NODE_ENV':JSON.stringify('production')},
  build: {
    outDir: resolve(__dirname, 'dist-portal'),
    emptyOutDir: true,
    cssCodeSplit: false,
    minify: 'esbuild',
    lib: {
      entry: resolve(__dirname, 'src/portal/portalEntry.ts'),
      name: 'MagicArchivePortal',
      formats: ['iife'],
      fileName: () => 'portal-bundle.js'
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true
      }
    }
  }
});

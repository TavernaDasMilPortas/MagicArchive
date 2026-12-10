import {defineConfig} from 'vite';
import {resolve} from 'node:path';
export default defineConfig({build:{outDir:resolve(__dirname,'dist-portal-fixture'),emptyOutDir:true,minify:false,lib:{entry:resolve(__dirname,'src/portal/legacyFixtureEntry.ts'),name:'LegacyRoomFixture',formats:['iife'],fileName:()=> 'portal-bundle.js'},rollupOptions:{output:{inlineDynamicImports:true}}}});

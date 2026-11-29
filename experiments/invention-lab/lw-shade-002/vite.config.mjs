import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: `${here}/viewer`,
  publicDir: `${here}/public`,
  base: './',
  define: {
    __LW_MANIFEST_SHA256__: JSON.stringify(createHash('sha256')
      .update(readFileSync(new URL('./public/assets/manifest.json', import.meta.url))).digest('hex')),
  },
  build: {
    outDir: `${here}/dist`,
    emptyOutDir: true,
    assetsDir: 'static',
    chunkSizeWarningLimit: 700,
  },
});

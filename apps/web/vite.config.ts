import { existsSync, readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

const publicDir = process.env.LIFESIM_PUBLIC_DIR;
const gallery = publicDir ? publicDir + '/world-art/manifest.json' : new URL('./public/world-art/manifest.json', import.meta.url);

export default defineConfig({
  base: './',
  publicDir,
  define: { __HOSTED_ART__: existsSync(gallery) ? JSON.stringify(JSON.parse(readFileSync(gallery, 'utf8'))) : 'null' },
  plugins: [
    svelte(),
    {
      name: 'distribution-notices',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/makehuman.txt',
          source: readFileSync(new URL('../../licenses/makehuman/LICENSE.txt', import.meta.url), 'utf8'),
        });
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/notices.md',
          source: readFileSync(new URL('../../THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8'),
        });
        this.emitFile({ type: 'asset', fileName: 'licenses/lifesim.txt', source: readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8') });
        this.emitFile({ type: 'asset', fileName: 'licenses/NOTICE.txt', source: readFileSync(new URL('../../NOTICE', import.meta.url), 'utf8') });
      },
    },
  ],
  build: { license: { fileName: 'licenses/dependencies.md' } },
  server: { port: 5178 },
});

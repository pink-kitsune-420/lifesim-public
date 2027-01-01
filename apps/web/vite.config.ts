import { existsSync, readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

const publicDir = process.env.LIFESIM_PUBLIC_DIR;
const singleFile = process.env.LIFESIM_SINGLE_FILE === '1';
const outDir = process.env.LIFESIM_OUT_DIR || 'dist';
const gallery = publicDir ? publicDir + '/world-art/manifest.json' : new URL('./public/world-art/manifest.json', import.meta.url);

export default defineConfig({
  base: './',
  publicDir,
  define: {
    // `npm run build` sets it, and writes the wiki afterwards.
    __WIKI__: JSON.stringify(process.env.LIFESIM_WIKI === '1' && !singleFile),
    __HOSTED_ART__: existsSync(gallery) ? JSON.stringify(JSON.parse(readFileSync(gallery, 'utf8'))) : 'null',
  },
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
  build: {
    outDir,
    assetsInlineLimit: singleFile ? 100_000_000 : 4096,
    license: { fileName: 'licenses/dependencies.md' },
    rolldownOptions: {
      output: singleFile
        ? { codeSplitting: false }
        : {
            codeSplitting: {
              groups: [
                { name: 'three-vendor', test: /node_modules\/(three|@pixiv\/three-vrm)\//, priority: 40 },
                { name: 'rig3d', test: /apps\/web\/src\/lib\/rig3d\//, priority: 30 },
                { name: 'rig2d', test: /apps\/web\/src\/lib\/rig2d\//, priority: 25 },
                { name: 'scene2d', test: /apps\/web\/src\/lib\/scene2d\//, priority: 20 },
                { name: 'game-core', test: /(packages\/(engine|bundled|images)|mods)\//, priority: 15 },
              ],
            },
          },
    },
  },
  server: { port: 5178 },
});

// MIT. Build a local example without altering the input or either distribution.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const [, , input, output] = process.argv;
if (!input || !output || resolve(input) === resolve(output)) {
  throw Error('Pass the standalone game HTML and a new preview HTML path.');
}
const source = readFileSync(input, 'utf8');
const files = ['compact', 'orchard'].includes(process.argv[4])
  ? [process.argv[4]]
  : process.argv[4] === 'harbour'
    ? ['harbour']
    : process.argv[4] === 'cropped'
      ? ['cropped']
      : process.argv[4] === 'layers'
        ? ['cape', 'trail-pack']
        : [process.argv[4] === 'cape' ? 'cape' : 'companion'];
const mod = files.map((name) => readFileSync(new URL('./' + name + '.js', import.meta.url), 'utf8')).join('\n');
const marker = '<script type="module">';
if (!source.includes(marker) || !source.includes('__LIFESIM_PRELOADED_ADDONS__')) throw Error('Expected a standalone LifeSim build');
const preview = source.replace(marker, () => '<script>' + mod.replace(/<\/script/gi, '<\\/script') + '</script>\n' + marker);
writeFileSync(output, preview, { flag: 'wx' });

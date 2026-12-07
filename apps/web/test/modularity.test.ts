import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|svelte)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const srcRoot = new URL('../src', import.meta.url).pathname;
const files = walk(srcRoot);

describe('apps/web universal modularity contract', () => {
  it('never imports any @lifesim/mod-* package directly', () => {
    const offenders = files.filter((f) => /@lifesim\/mod-/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('never hardcodes mod action IDs in navigation/menu components', () => {
    const navFiles = files.filter((f) => /\/(ActPop|Dock|PersonActions|PersonPop|PlacePop|Scene|ActionsRail|Pause|TopBar)\.svelte$/.test(f));
    const hardcoded = /['"](?:core-life|social|talk)\.[a-z-]+['"]/;
    const offenders = navFiles.filter((f) => hardcoded.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

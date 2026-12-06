import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, checkPack, DEFAULT_MODS, packToMod, type Pack, type PackIssue } from '../src';

// T-802: the pack validator catches each class of mistake, and stays quiet about good packs.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const read = (path: string): Pack => {
  const r = packToMod(JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')));
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.pack;
};
const find = (issues: PackIssue[], where: RegExp, message: RegExp, severity?: 'error' | 'warning') =>
  issues.find((i) => where.test(i.where) && message.test(i.message) && (!severity || i.severity === severity));

describe('the pack validator', () => {
  const issues = checkPack(read('./fixtures/bad-pack.json'), content, 'city.new-in-town');
  const expectIssue = (where: RegExp, message: RegExp, severity?: 'error' | 'warning') =>
    expect(find(issues, where, message, severity), `${where} ${message}\n${JSON.stringify(issues, null, 1)}`).toBeDefined();

  it('unknown tags, with a suggestion, and shops that sell nothing or goods nobody sells', () => {
    expectIssue(/^places\[0\]\.tags$/, /"cafee" isn't a tag any loaded mod reads \(did you mean "cafe"\?\)/, 'warning');
    expectIssue(/^items\[1\]\.tags$/, /"snak" isn't an item tag .*did you mean "snack"/);
    expectIssue(/^items\[1\]\.tags$/, /"sold:corner": no place is tagged "shop:corner"/);
    expectIssue(/^places\[3\]\.tags$/, /"shop:nothing": no item is tagged "sold:nothing"/);
  });

  it('unreachable places: a district that does not exist, private with no owner, never open', () => {
    expectIssue(/^places\[1\]\.district$/, /"atlantis" isn't a district in this world \(.*oldtown/, 'error');
    expectIssue(/^places\[2\]$/, /private with no owner/, 'warning');
    expectIssue(/^places\[3\]\.hours$/, /never open/);
  });

  it('broken routines: missing places and homes, overlaps, working while it is closed', () => {
    expectIssue(/^people\[0\]\.home$/, /"bad\.nowhere" isn't a place/, 'error');
    expectIssue(/^people\[0\]\.routine\[2\]$/, /"bad\.moon" isn't a place/, 'error');
    expectIssue(/^people\[0\]\.routine\[0\]$/, /overlaps routine\[1\] on Monday/, 'warning');
    expectIssue(/^people\[0\]\.routine\[3\]$/, /working at Bean & Bloom on Saturday from 05:00, but it's closed the whole time/);
  });

  it('references to things that do not exist: stats, traits, people, job places and skills; missing served text', () => {
    expectIssue(/^items\[0\]\.effects\.stats$/, /"need\.fud" isn't a stat \(did you mean "need\.(food|fun)"\?\)/, 'error');
    expectIssue(/^people\[0\]\.traits$/, /"friendley" isn't a trait \(did you mean "friendly"\?\)/);
    expectIssue(/^ties\[0\]$/, /"bad\.ghost" isn't a person/, 'error');
    expectIssue(/^jobs\[0\]\.place$/, /"bad\.void" isn't a place/, 'error');
    expectIssue(/^jobs\[0\]\.skill$/, /"skill\.baking" isn't a stat/, 'error');
    expectIssue(/^items\[0\]$/, /no "served\.bad\.cake" text/);
  });

  it('good packs are clean: the example and the template', () => {
    expect(checkPack(read('../../../examples/packs/tea-room.json'), content, 'city.new-in-town')).toEqual([]);
    expect(checkPack(read('../../../templates/pack/pack.json'), content, 'city.new-in-town')).toEqual([]);
  });
});

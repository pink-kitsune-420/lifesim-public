// Check a mod pack before sharing it (T-802).
//   npm run pack:check -- examples/packs/tea-room.json [--setting city]
// Prints every problem with where it is. Exit code 1 when the pack has errors (it won't load or won't work).
import { readFileSync } from 'node:fs';
import { loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, checkPack, DEFAULT_MODS, modsForSetting, packToMod, readPackBytes, settingScenarios } from '@lifesim/bundled';

const file = process.argv.slice(2).find((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--setting');
const at = process.argv.indexOf('--setting');
if (!file) {
  console.log('Usage: npm run pack:check -- <pack.json|pack.zip> [--setting city]');
  process.exit(2);
}
const r = packToMod(await readPackBytes(new Uint8Array(readFileSync(file))));
if (!r.ok) {
  console.log(`${file}: not a valid pack\n  ${r.errors.join('\n  ')}`);
  process.exit(1);
}
// The setting: --setting, else the first setting the pack requires, else the city.
const settings = BUNDLED_MODS.filter((m) => m.tags?.includes('setting')).map((m) => m.id);
const setting = at > 0 ? process.argv[at + 1]! : (Object.keys(r.pack.requires).find((id) => settings.includes(id)) ?? 'city');
const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS));
const issues = checkPack(r.pack, content, settingScenarios(content, setting)[0]!.id);
console.log(
  `${r.pack.name} ${r.pack.version} in ${setting}: ${r.pack.places.length} places, ${r.pack.people.length} people, ${r.pack.items.length} items, ${r.pack.jobs.length} jobs, ${r.pack.actions.length} actions, ${r.pack.boards.length} boards, ${r.pack.scenes.length} scenes`,
);
for (const i of issues) console.log(`  ${i.severity === 'error' ? 'error  ' : 'warning'} ${i.where}: ${i.message}`);
const errors = issues.filter((i) => i.severity === 'error').length;
console.log(issues.length ? `${errors} errors, ${issues.length - errors} warnings` : 'No problems found.');
process.exit(errors ? 1 : 0);

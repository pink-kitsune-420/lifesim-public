import { readFileSync, statSync } from 'node:fs';
import { readExtension, runInput } from '../mods/activities/src/extension-vm.ts';
try {
  const [, , path, sequence] = process.argv;
  if (!path) throw Error('Usage: node --experimental-strip-types scripts/check-extension.mjs FILE [0,0,1]');
  if (statSync(path).size > 65536) throw Error('Use an extension file of at most 64 KiB.');
  const d = readExtension(JSON.parse(readFileSync(path, 'utf8')));
  let state = d.registers.map((r) => r.initial),
    outcome = null;
  if (sequence !== undefined) {
    const tokens = sequence.split(',');
    if (tokens.length > 512) throw Error('Session input budget exceeded.');
    for (const token of tokens) {
      if (!/^\d+$/.test(token)) throw Error('Use comma-separated zero-based input indices.');
      if (outcome !== null) throw Error('The activity has already finished.');
      ({ state, outcome } = runInput(d, state, Number(token)));
    }
  }
  console.log(
    JSON.stringify({ id: d.id, version: d.version, registers: state, outcome: outcome === null ? null : d.outcomes[outcome].label }, null, 2),
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

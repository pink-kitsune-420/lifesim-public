// node --import tsx scripts/rig-underarm-audit.mjs [--cycles] [--verify] [profile ...]
import { bandProbe } from './rig-band-probe.mjs';
import { profiles, runFixture } from './rig-audit-fixture.mjs';

const names = process.argv.slice(2).filter((t) => !t.startsWith('--'));
const cycles = process.argv.includes('--cycles'),
  verify = process.argv.includes('--verify');
const failures = [];
for (const name of names.length ? names : Object.keys(profiles)) {
  runFixture(
    name,
    (rig, body) => {
      const sample = bandProbe(rig, body, true);
      return (pose, frame, bind, cycle = 0) => {
        const row = { name, pose, frame, cycle, ...sample(bind) };
        console.log(JSON.stringify(row));
        const { skin, cloth, mixed } = row.counts;
        if (verify && (skin || cloth || mixed)) failures.push(row);
      };
    },
    { everyFrame: cycles, cycles: cycles ? 2 : 1 },
  );
}
if (failures.length) {
  console.error(failures.slice(0, 3));
  throw Error(failures.length + ' upper body samples with crossings');
}

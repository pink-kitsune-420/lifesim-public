// Hosts a whole world: its people, their days and everyone who joins, in one place and one file.
//   npm run world:play -- --world aldermere --save my-world.json --serve-web apps/web/dist --bind lan --invite <code>
import { loadWorldConfig } from './config.mjs';
import { Life } from './life';
import { runWorldServer } from './server.mjs';

const cfg = loadWorldConfig();
const life = new Life({ world: cfg.world || undefined, file: cfg.savePath || 'world-saves/world.json' });
// The people who live here are real; the walk-ons of an empty server would only get in the way.
await runWorldServer({ ...cfg, savePath: '', aiCompanionCount: 0, life });
const { label, players } = life.info();
console.log(
  `  "${label}" (${life.setting}), ${players ? `with ${players} ${players === 1 ? 'life' : 'lives'} in it` : 'waiting for its first life'}`,
);

import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { BUNDLED_MODS } from '@lifesim/bundled';

// Fixed scenes for the scene-card golden files and the live token check (scripts/ai-cards.ts).
export const content = loadMods(BUNDLED_MODS, ['city', 'weather', 'transport', 'phone', 'ai', 'ai-dialogue']).content;
export const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
export const at = (g: Game, day: number, h: number, m = 0) => g.advance(day * MINUTES_PER_DAY + hm(h, m) - g.world.time);
export const moveTo = (g: Game, who: string, place: string) => g.emit('move', { who, to: place });
export const know = (g: Game, a: string, b: string) => {
  g.setRelFlag(a, b, 'knowsName', true);
  g.setRelFlag(b, a, 'knowsName', true);
};

/** Eleven scenes: different people, places, times and relationship states. */
export const SCENES: { name: string; speaker: string; build(g: Game): void }[] = [
  { name: '01-mara-stranger-morning', speaker: 'mara', build: (g) => moveTo(g, 'player', 'oldtown.cafe') },
  {
    name: '02-mara-friend-afternoon',
    speaker: 'mara',
    build: (g) => {
      at(g, 0, 14, 30);
      moveTo(g, 'player', 'riverside.park');
      know(g, 'mara', 'player');
      g.relate('mara', 'player', { 'rel.familiarity': 45, 'rel.affection': 30, 'rel.trust': 35 });
      g.remember('mara', ['player'], 'Alex helped me carry boxes of beans in the rain.', { kind: 'favour', salience: 6 });
    },
  },
  {
    name: '03-jonas-tense',
    speaker: 'jonas',
    build: (g) => {
      at(g, 1, 10);
      moveTo(g, 'player', 'oldtown.cafe');
      know(g, 'jonas', 'player');
      g.relate('jonas', 'player', { 'rel.familiarity': 20, 'rel.affection': -15, 'rel.tension': 40 });
      g.remember('jonas', ['player'], 'Alex was rude to Mara at the counter.', { kind: 'conflict', salience: 6 });
    },
  },
  {
    name: '04-tom-pub-evening',
    speaker: 'tom',
    build: (g) => {
      at(g, 4, 21);
      moveTo(g, 'player', 'oldtown.pub');
    },
  },
  {
    name: '05-greta-park-gossip',
    speaker: 'greta',
    build: (g) => {
      at(g, 2, 8, 30);
      moveTo(g, 'player', 'riverside.park');
      know(g, 'greta', 'player');
      g.relate('greta', 'player', { 'rel.familiarity': 25, 'rel.affection': 20 });
      g.remember('greta', ['mara'], 'Mara told me she is saving up for an art course.', { kind: 'heard', salience: 4 });
    },
  },
  {
    name: '06-elif-library-shy',
    speaker: 'elif',
    build: (g) => {
      at(g, 1, 11);
      moveTo(g, 'player', 'oldtown.library');
    },
  },
  {
    name: '07-priya-gym',
    speaker: 'priya',
    build: (g) => {
      at(g, 2, 18, 30);
      moveTo(g, 'player', 'northgate.gym');
      know(g, 'priya', 'player');
      g.relate('priya', 'player', { 'rel.familiarity': 12, 'rel.affection': 5 });
    },
  },
  {
    name: '08-viktor-pub-alone',
    speaker: 'viktor',
    build: (g) => {
      at(g, 3, 19, 30);
      moveTo(g, 'player', 'oldtown.pub');
    },
  },
  {
    name: '09-sam-attracted',
    speaker: 'sam',
    build: (g) => {
      at(g, 4, 22);
      moveTo(g, 'player', 'oldtown.pub');
      know(g, 'sam', 'player');
      g.relate('sam', 'player', { 'rel.familiarity': 35, 'rel.affection': 25, 'rel.attraction': 55 });
    },
  },
  {
    name: '10-nina-many-memories',
    speaker: 'nina',
    build: (g) => {
      at(g, 6, 14, 30);
      moveTo(g, 'player', 'oldtown.cafe');
      know(g, 'nina', 'player');
      g.relate('nina', 'player', { 'rel.familiarity': 60, 'rel.affection': 45 });
      for (let i = 0; i < 20; i++) g.remember('nina', i % 2 ? ['player'] : [], `Small thing number ${i}.`, { kind: 'chat', salience: 1 + (i % 4) });
      g.remember('nina', ['player'], 'Alex brought soup when I was ill.', { kind: 'favour', salience: 8 });
    },
  },
  {
    // T-603: a relationship stage on the card. They've been seeing each other for two weeks.
    name: '11-elif-dating',
    speaker: 'elif',
    build: (g) => {
      at(g, 6, 15);
      moveTo(g, 'player', 'riverside.park');
      moveTo(g, 'elif', 'riverside.park');
      know(g, 'elif', 'player');
      for (const [a, b] of [
        ['elif', 'player'],
        ['player', 'elif'],
      ]) {
        g.setRelFlag(a!, b!, 'dating', { since: 0, dates: 3, lastDate: 4 * MINUTES_PER_DAY + hm(20) });
        g.relate(a!, b!, { 'rel.familiarity': 55, 'rel.affection': 60, 'rel.attraction': 60, 'rel.trust': 35 });
      }
      g.remember('elif', ['player'], 'Our third date: the noodle bar, then a walk along the river until 1 am.', { kind: 'date', salience: 6 });
    },
  },
];

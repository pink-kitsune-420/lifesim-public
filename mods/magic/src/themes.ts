// How magic is in this world. A theme renames spells, says what they draw on, and how much of it there is; it never
// adds rules of its own. Settings and packs add theirs to the `magic-themes` registry.
import type { Game, Id, ModApi } from '@lifesim/engine';
import type { School, SpellDef } from './spells';

/** `none`: there isn't any. `rare`: weak, tiring and hard to learn. `common`: all of it, for anyone who studies. */
export type Rarity = 'none' | 'rare' | 'common';

export interface MagicTheme {
  id: Id;
  label: string;
  /** World kits (see `worldKit`) this is the usual theme for. */
  kits?: readonly Id[];
  rarity: Rarity;
  /** What it draws on: "focus", "mana", "charge". */
  energy: string;
  /** What the skill, and the list of spells you know, are called. */
  craft: string;
  schools: Record<School, string>;
  /** Other names for spells. Anything left out keeps its own. */
  names?: Record<Id, { label: string; description?: string }>;
  /** Spells there are none of here. */
  without?: readonly Id[];
  /** Colours to use in place of a spell's own, by school. */
  tints?: Partial<Record<School, string>>;
}

const SCHOOLS: Record<School, string> = { mending: 'Mending', warding: 'Warding', elements: 'Elements', shadow: 'Shadow' };

export const THEMES: readonly MagicTheme[] = [
  { id: 'plain', label: 'Magic', rarity: 'none', energy: 'focus', craft: 'Magic', schools: SCHOOLS },
  {
    id: 'hearth',
    label: 'Hedge magic',
    kits: ['medieval'],
    rarity: 'rare',
    energy: 'strength of will',
    craft: 'The old ways',
    schools: { mending: 'Healing hands', warding: 'Charms', elements: 'Weather-words', shadow: 'Ill-wishing' },
    names: {
      mend: { label: 'Healing hands', description: 'Warmth, a few old words, and a wound that closes. Nobody can say why.' },
      'second-wind': { label: 'Breath-charm' },
      renew: { label: 'Red thread', description: 'A thread tied at the wrist, and colour coming back into a face.' },
      'lift-curse': { label: 'Unknotting' },
      gills: { label: "Selkie's breath", description: 'A mouthful of salt water and a few words the seals know.' },
      'air-ward': {
        label: 'Star-breath charm',
        description: 'A whispered blessing that holds clean air around your shoulders even above the clouds.',
      },
      ward: { label: 'Rowan charm', description: 'A twig and a word. Blows slide off it, for a while.' },
      gust: { label: 'Wind-word' },
      ember: { label: 'Hearth-spark', description: 'Fire, asked politely to come along.' },
      frost: { label: 'Rime' },
      weaken: { label: 'The heavy hand' },
      stumble: { label: 'The crooked step' },
      misfortune: { label: 'The evil eye' },
    },
    tints: { mending: '#e8c36a' },
  },
  {
    id: 'circuit',
    label: 'Field technology',
    kits: ['cyberpunk', 'station', 'sci-fi'],
    rarity: 'common',
    energy: 'charge',
    craft: 'Field kit',
    schools: { mending: 'Medical', warding: 'Shielding', elements: 'Emitters', shadow: 'Intrusion' },
    names: {
      mend: { label: 'Sealant spray', description: 'Closes a wound and stops the bleeding.' },
      'second-wind': { label: 'Stim' },
      renew: { label: 'Synthetic blood' },
      'great-mend': { label: 'Repair swarm', description: 'A cloud of tiny machines that puts everything back.' },
      regrow: { label: 'Limb printing', description: 'A new hand or foot, grown to fit. It takes hours.' },
      'lift-curse': { label: 'System purge', description: 'Clears hostile code out of implants and nerves.' },
      ward: { label: 'Personal shield' },
      gills: { label: 'Oxygen gel', description: 'Coats the lungs. Unpleasant for a second, then hours of air.' },
      'air-ward': { label: 'Atmospheric field', description: 'Micro-containment bubble maintaining breathable pressure in vacuum.' },
      gust: { label: 'Repulsor' },
      ember: { label: 'Thermal pulse' },
      frost: { label: 'Cryo pulse' },
      spark: { label: 'Arc discharge' },
      weaken: { label: 'Motor lock', description: 'Code that makes their arms heavy. It lasts a day.' },
      stumble: { label: 'Balance hack' },
      misfortune: { label: 'Glitch worm', description: 'For three days nothing they own works properly.' },
      leech: { label: 'Power siphon' },
    },
    tints: { mending: '#64e0c0', warding: '#6fb8ff', shadow: '#ff5fa2' },
  },
  {
    id: 'arcane-guild',
    label: 'Guild Arcana',
    rarity: 'common',
    energy: 'aether',
    craft: 'Guild Arcana',
    schools: { mending: 'Vitality', warding: 'Wards & Seals', elements: 'Conduits', shadow: 'Hexcraft' },
    names: {
      'air-ward': { label: 'Aether envelope', description: 'Seals clean guild-tuned air around your shoulders for high-altitude and void transit.' },
      mend: { label: 'Vitality seal', description: 'Draws bruised flesh and torn linen shut with steady silver warmth.' },
      ward: { label: 'Resonance ward', description: 'A brass-hummed barrier that deflects strikes.' },
      ember: { label: 'Crucible flare', description: 'Focused guild flame flicked from the fingertips.' },
      spark: { label: 'Ley arc', description: 'A crackling blue discharge drawn straight from the conduit.' },
    },
    tints: { mending: '#7de3b5', warding: '#6ad9f2', elements: '#f2b85c', shadow: '#9f7ee8' },
  },
  {
    id: 'high-fey',
    label: 'High Arcana',
    rarity: 'common',
    energy: 'mana',
    craft: 'Arcane Arts',
    schools: { mending: 'Starlight Mending', warding: 'Aegis & Breath', elements: 'Tempest & Flame', shadow: 'Veilcraft' },
    names: {
      'air-ward': { label: 'Astral breath', description: 'Weaves a bell of fragrant woodland air around you between the stars.' },
      gills: { label: 'Tide-speaker veil', description: 'Turns deep water clear and breathable like morning mist.' },
      mend: { label: 'Silverleaf mend', description: 'Cool starlight knit over cuts and bruises.' },
      'great-mend': { label: 'Grand restoration', description: 'Floods even grievous wounds with luminous renewal.' },
      ward: { label: 'Star-aegis', description: 'A ringing veil of silver light that turns blows aside.' },
      frost: { label: 'Winter-song', description: 'Sharp highland frost spun across the stone.' },
      spark: { label: 'Starfall bolt', description: 'A bright thread of violet lightning called straight down.' },
    },
    tints: { mending: '#8cebc8', warding: '#83d7ff', elements: '#c9a4ff', shadow: '#6c68a8' },
  },
];

export function registerThemes(api: ModApi): void {
  const themes = api.defineRegistry<MagicTheme>('magic-themes');
  for (const t of THEMES) themes.add(t);
  api.worldOption({
    id: 'magic.level',
    anytime: true,
    label: 'Magic',
    type: 'select',
    default: 'world',
    description: 'How much magic there is. Each world has its own answer; you can give another.',
    options: [
      { value: 'world', label: 'As the world has it' },
      { value: 'none', label: 'None' },
      { value: 'rare', label: 'Rare and weak' },
      { value: 'common', label: 'Common' },
    ],
  });
}

export function themeOf(game: Game): MagicTheme {
  const themes = game.content.customRegistry<MagicTheme>('magic-themes');
  const { magicTheme, worldKit } = game.world.flags as { magicTheme?: Id; worldKit?: Id };
  return (
    (magicTheme ? themes?.get(magicTheme) : undefined) ??
    (worldKit ? themes?.all().find((t) => t.kits?.includes(worldKit)) : undefined) ??
    themes?.get('plain') ??
    THEMES[0]!
  );
}

export function rarityOf(game: Game): Rarity {
  const chosen = game.content.worldOptions.get('magic.level') ? game.option<string>('magic.level') : 'world';
  return chosen === 'world' ? themeOf(game).rarity : (chosen as Rarity);
}

/** A spell as this world knows it, or null where it doesn't exist. */
export function asKnownHere(game: Game, s: SpellDef): SpellDef | null {
  const rarity = rarityOf(game);
  const theme = themeOf(game);
  if (rarity === 'none' || theme.without?.includes(s.id) || (s.great && rarity !== 'common')) return null;
  const name = theme.names?.[s.id];
  return {
    ...s,
    label: name?.label ?? s.label,
    description: name?.description ?? s.description,
    tint: theme.tints?.[s.school] ?? s.tint,
    cost: Math.min(100, Math.round(s.cost * (rarity === 'rare' ? 1.25 : 1))),
  };
}
/** How much of a spell gets through, from how magic is here and how practised the hand is. */
export const strengthOf = (game: Game, skill: number): number => (rarityOf(game) === 'rare' ? 0.7 : 1) * (0.75 + Math.min(100, skill) * 0.006);

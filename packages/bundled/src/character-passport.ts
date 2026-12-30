// Portable Character Passport helpers: snapshot, apply, and summon OC visitors into any game pack.
// Pure deterministic engine helpers: zero RNG draws, setting-free, ADULT_AGE enforced, host-safe.
import {
  ADULT_AGE,
  exportCharacterCard,
  hm,
  parseCharacterCard,
  type Character,
  type CharacterCard,
  type Game,
  type Id,
  type PlayerSpec,
} from '@lifesim/engine';
import {
  MONEY,
  characterChibi,
  characterDesign,
  characterStatureOf,
  characterStyleOf,
  chibiLook,
  readCharacterDesign,
  readCharacterStyle,
  setAppearance,
  setCharacterChibi,
  setCharacterDesign,
  setCharacterStature,
  setCharacterStyle,
  setPlayerVisualLook,
  type Budget,
} from '@lifesim/mod-core-life';

function slugifyPassport(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return s || 'visitor';
}

function stringMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Snapshot any live character (player or NPC) into a portable `lifesim-character` v1 card.
 * Keeps private `identityAnatomy` / chronic health excluded; writing and portraits are opt-in.
 */
export function snapshotCharacterCard(
  game: Game,
  who: Id,
  opts: { setting?: string; scenario?: string; includeWriting?: boolean; includePortrait?: boolean } = {},
): CharacterCard {
  const c = game.world.characters[who];
  if (!c) throw Error('Character not found.');

  const vl = stringMap(c.flags.visualLook) ?? {};
  const speciesFlag = typeof c.flags.speciesModel === 'string' ? c.flags.speciesModel.trim() : '';
  if (speciesFlag && speciesFlag !== 'human' && !vl.speciesModel) vl.speciesModel = speciesFlag;

  const stature = characterStatureOf(game, who);
  const style = characterStyleOf(game, who);
  const chibi = characterChibi(game, who);
  const regular = characterDesign(game, who);
  const appearance = stringMap(c.flags.appearance);
  const worn = stringMap(c.flags.worn);
  const voiceStyle = typeof c.flags.voiceStyle === 'string' && c.flags.voiceStyle.trim() !== 'auto' ? c.flags.voiceStyle.trim() : undefined;
  const quirks = Array.isArray(c.flags.quirks) ? c.flags.quirks.filter((q): q is string => typeof q === 'string' && !!q.trim()).slice(0, 6) : [];
  const appearanceNote = typeof c.flags.appearanceNote === 'string' ? c.flags.appearanceNote.trim() : '';
  const voiceNote = typeof c.flags.voiceNote === 'string' ? c.flags.voiceNote.trim() : '';
  const portrait = typeof c.flags.customPortrait === 'string' ? c.flags.customPortrait.trim() : '';

  const player: PlayerSpec = {
    name: c.name || 'Traveler',
    pronouns: c.pronouns,
    age: Math.min(90, Math.max(ADULT_AGE, Math.round(c.age || 24))),
    ...(c.traits.length ? { traits: [...c.traits] } : {}),
    ...(appearance ? { appearance } : {}),
    ...(Object.keys(vl).length ? { visualLook: vl } : {}),
    ...(worn ? { worn } : {}),
    ...(voiceStyle ? { voiceStyle } : {}),
    ...(stature.scaleTradition ? { scaleTradition: stature.scaleTradition } : {}),
    ...(stature.heightScale !== undefined ? { heightScale: stature.heightScale } : {}),
    ...(stature.buildScale !== undefined ? { buildScale: stature.buildScale } : {}),
    ...(style ? { characterStyle: { ...style } } : {}),
    ...(chibi ? { chibi2D: { label: chibi.label, shape: { ...chibi.shape } } } : {}),
    ...(regular ? { figure2D: JSON.parse(JSON.stringify(regular)) as Record<string, unknown> } : {}),
    ...(opts.includeWriting && c.bio?.trim() ? { bio: c.bio.trim().slice(0, 400) } : {}),
    ...(opts.includeWriting && quirks.length ? { quirks } : {}),
    ...(opts.includeWriting && appearanceNote ? { appearanceNote: appearanceNote.slice(0, 200) } : {}),
    ...(opts.includeWriting && voiceNote ? { voiceNote: voiceNote.slice(0, 160) } : {}),
    ...(opts.includePortrait && portrait ? { portrait } : {}),
  };

  return exportCharacterCard(player, {
    setting: opts.setting ?? game.world.scenario,
    scenario: opts.scenario ?? game.world.scenario,
  });
}

/**
 * Apply a portable Character Passport's look, species, stature, wardrobe, and interdimensional
 * styles to an existing character via replay-safe engine events. Never draws RNG.
 */
export function applyPassportToCharacter(game: Game, who: Id, card: CharacterCard, opts: { includeWriting?: boolean } = {}): void {
  if (!Object.hasOwn(game.world.characters, who)) throw Error('Choose an existing character.');
  const parsed = parseCharacterCard(card);
  if (!parsed.ok) throw Error(parsed.errors.join(' '));
  const p = parsed.card.player;

  if (p.visualLook && Object.keys(p.visualLook).length) {
    setPlayerVisualLook(game, p.visualLook, {
      who,
      ...(opts.includeWriting && p.appearanceNote !== undefined ? { appearanceNote: p.appearanceNote } : {}),
    });
  } else if (opts.includeWriting && p.appearanceNote) {
    game.setFlag(who, 'appearanceNote', p.appearanceNote.trim().slice(0, 200));
  }

  if (p.appearance && Object.keys(p.appearance).length) {
    setAppearance(game, who, p.appearance);
  }
  if (p.worn && Object.keys(p.worn).length) {
    game.setFlag(who, 'worn', { ...p.worn });
  }

  try {
    setCharacterStature(game, who, {
      scaleTradition: p.scaleTradition ?? null,
      heightScale: p.heightScale ?? null,
      buildScale: p.buildScale ?? null,
    });
  } catch {
    // Unknown scale tradition in this pack: keep numeric height/build overrides cleanly.
    setCharacterStature(game, who, {
      scaleTradition: null,
      heightScale: p.heightScale ?? null,
      buildScale: p.buildScale ?? null,
    });
  }

  try {
    const cleanStyle = p.characterStyle ? readCharacterStyle(p.characterStyle) : null;
    setCharacterStyle(game, who, cleanStyle && (cleanStyle.figure || cleanStyle.artStyle) ? cleanStyle : null);
  } catch {
    setCharacterStyle(game, who, null);
  }

  if (p.chibi2D) {
    try {
      setCharacterChibi(game, who, chibiLook(p.chibi2D.label, p.chibi2D.shape));
    } catch {
      setCharacterChibi(game, who, null);
    }
  } else {
    setCharacterChibi(game, who, null);
  }

  if (p.figure2D) {
    try {
      setCharacterDesign(game, who, readCharacterDesign(p.figure2D));
    } catch {
      setCharacterDesign(game, who, null);
    }
  } else {
    setCharacterDesign(game, who, null);
  }

  if (opts.includeWriting) {
    if (p.bio?.trim()) game.emit('character.bio.set', { who, bio: p.bio.trim().slice(0, 400) });
    if (p.quirks?.length) game.setFlag(who, 'quirks', [...p.quirks].slice(0, 6));
    if (p.voiceStyle?.trim() && p.voiceStyle.trim() !== 'auto') game.setFlag(who, 'voiceStyle', p.voiceStyle.trim().slice(0, 32));
    if (p.voiceNote?.trim()) game.setFlag(who, 'voiceNote', p.voiceNote.trim().slice(0, 160));
  }
  if (p.portrait?.trim()) {
    game.setFlag(who, 'customPortrait', p.portrait.trim());
  }
}

export type SummonPassportResult = { ok: true; id: Id; name: string } | { ok: false; error: string };

/**
 * Summon a saved OC Passport into the active world as an interactive non-player visitor
 * (or settled local resident). Deterministic ID, zero RNG draws, ADULT_AGE enforced, host-safe.
 */
export function summonPassportVisitor(
  game: Game,
  card: CharacterCard,
  opts: { atPlaceId?: Id; settleLocally?: boolean; introduce?: boolean } = {},
): SummonPassportResult {
  const parsed = parseCharacterCard(card);
  if (!parsed.ok) return { ok: false, error: parsed.errors.join(' ') };
  const p = parsed.card.player;

  const baseId = `passport.${slugifyPassport(p.name)}`;
  let id: Id = baseId;
  let seq = 2;
  while (Object.hasOwn(game.world.characters, id)) {
    id = `${baseId}.${seq++}`;
  }

  const placeId = opts.atPlaceId && game.world.places[opts.atPlaceId] ? opts.atPlaceId : game.player.location;
  const place = game.world.places[placeId];
  const district = place?.district;
  const nearbyPublic = district
    ? Object.values(game.world.places)
        .filter((pl) => pl.district === district && pl.public && pl.id !== placeId)
        .map((pl) => pl.id)
    : [];

  let homeId = placeId;
  if (opts.settleLocally && district) {
    const residential = Object.values(game.world.places).find((pl) => pl.district === district && pl.tags.includes('home'));
    if (residential) homeId = residential.id;
  }

  const wanderAt = nearbyPublic[0] ?? placeId;
  const budget: Budget = { income: 480, payday: 4, rent: 150, rentDay: 0, daily: 6, mealOut: 9, mealHome: 3, outHour: 6 };
  const speciesLabel = p.visualLook?.speciesModel && p.visualLook.speciesModel !== 'human' ? p.visualLook.speciesModel.replace(/-/g, ' ') : '';
  const descriptor = p.appearanceNote?.trim()
    ? p.appearanceNote.trim().slice(0, 80)
    : speciesLabel
      ? `${speciesLabel} traveler`
      : opts.settleLocally
        ? 'new local resident'
        : 'interdimensional traveler';

  const character: Character = {
    id,
    name: p.name.trim() || 'Traveler',
    descriptor,
    pronouns: p.pronouns,
    age: Math.min(90, Math.max(ADULT_AGE, Math.round(p.age || 24))),
    lod: 'abstract',
    location: placeId,
    homeId,
    stats: { [MONEY]: 1200 },
    inventory: {},
    conditions: {},
    traits: (p.traits ?? []).filter((t) => game.content.traits.has(t)).slice(0, 6),
    routine: opts.settleLocally
      ? [
          { days: [0, 1, 2, 3, 4, 5, 6], from: hm(8), to: hm(18), at: placeId, doing: 'spending time around town' },
          { days: [0, 1, 2, 3, 4, 5, 6], from: hm(18), to: hm(22), at: wanderAt, doing: 'visiting the neighborhood' },
        ]
      : [
          { days: [0, 1, 2, 3, 4, 5, 6], from: hm(0), to: hm(20), at: placeId, doing: 'visiting from another world' },
          { days: [0, 1, 2, 3, 4, 5, 6], from: hm(20), to: hm(24), at: wanderAt, doing: 'taking in the sights' },
        ],
    flags: {
      budget: budget as never,
      passportVisitor: true,
      ...(opts.settleLocally ? { settledVisitor: true } : {}),
    },
    ...(p.bio?.trim() ? { bio: p.bio.trim().slice(0, 400) } : {}),
  };

  game.emit('character.add', { character });
  applyPassportToCharacter(game, id, parsed.card, { includeWriting: true });
  if (opts.introduce !== false) {
    game.setRelFlag(game.player.id, id, 'knowsName', true);
  }
  game.narrate(
    opts.settleLocally
      ? `${character.name} has settled in at ${place?.name ?? 'town'}.`
      : `${character.name} steps into ${place?.name ?? 'town'} from another world.`,
    'good',
  );
  return { ok: true, id, name: character.name };
}

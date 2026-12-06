// The art for a world or a save (T-1501): every picture the loaded picture mods would show, through the engine's art
// registry. The generator (`npm run art`), the Pictures page and the background queue start here.
import { branchAt, buildTree, leavesOf, TREE, type ArtDef, type ArtItem, type Game } from '@lifesim/engine';
import { lookOf, type ImageCache, type ImageRequest } from '@lifesim/images';
import { makeBot } from './sim';

export interface ArtEntry extends ArtItem {
  /** The art def that makes it. */
  by: string;
}

/** The world a game is in: the mod that owns its scenario ('city', 'town'). Its saves share its pictures. */
export const worldOf = (game: Game): string => game.content.scenarios.ownerOf(game.world.scenario) ?? game.world.scenario;

/** Every picture, the world's first (places, then people), then this save's own. Keys are unique. */
export function artOf(game: Game): ArtEntry[] {
  const seen = new Set<string>();
  const all = game.content.art.all().flatMap((d) => d.list(game).map((i) => ({ ...i, by: d.id })));
  return [...all.filter((i) => !i.perSave), ...all.filter((i) => i.perSave)].filter((i) => !seen.has(i.key) && seen.add(i.key));
}

export const artDef = (game: Game, id: string): ArtDef | undefined => game.content.art.get(id);

// ---- the background queue (T-1506) -------------------------------------------------------------------------------

/**
 * The order pictures are made in during play: what is on screen now, then the rest of this place and the people
 * here, then places nearest first (as Act › Go lists them) and their people, then everything else.
 */
export function artQueueOrder(game: Game): ArtEntry[] {
  const items = artOf(game);
  const now = new Set(game.content.art.all().flatMap((d) => d.seenNow?.(game) ?? []));
  const here = game.player.location;
  const near = new Map<string, number>([[here, 0]]);
  const go = branchAt(buildTree(game), [TREE.go]).node;
  for (const f of leavesOf(go)) {
    const to = (f.leaf.option.data as { to?: unknown } | undefined)?.to;
    if (typeof to === 'string' && !near.has(to)) near.set(to, near.size);
  }
  const rank = (i: ArtEntry) => {
    if (now.has(i.key)) return -1;
    const place = i.kind === 'place' ? i.subject : game.world.characters[i.subject]?.location;
    return near.get(place ?? '') ?? near.size;
  };
  return items
    .map((item, n) => ({ item, n, r: rank(item) }))
    .sort((a, b) => a.r - b.r || a.n - b.n)
    .map((x) => x.item);
}

/** Queue every picture not yet made, in `artQueueOrder` (what's on screen ahead of anything queued before). */
export function queueArt(game: Game): number {
  const order = artQueueOrder(game);
  // Each picture's place in the one order, so pictures from different mods take their turns by it.
  order.forEach((i, n) => ((i.request as ImageRequest).rank = n));
  const now = new Set(game.content.art.all().flatMap((d) => d.seenNow?.(game) ?? []));
  let n = 0;
  for (const d of game.content.art.all()) {
    if (!d.status?.().canDraw) continue;
    const mine = order.filter((i) => i.by === d.id && i.kind !== 'moment' && !d.url?.(i.key));
    d.queue?.(
      mine.filter((i) => now.has(i.key)),
      true,
    );
    d.queue?.(mine.filter((i) => !now.has(i.key)));
    n += mine.length;
  }
  return n;
}

// ---- pictures per world (T-1503) ----------------------------------------------------------------------------------

/**
 * Once per world: pictures kept before looks were (before T-1503) are kept under their looks too, so every save of
 * the world, an art pack and another server find them. Resolves to how many were found. Nothing is drawn or moved.
 */
export async function migratePictures(game: Game, cache: ImageCache | undefined): Promise<number> {
  const defs = game.content.art.all().filter((d) => d.remember);
  if (!cache || !defs.length) return 0;
  const marker = `migrated:looks:${worldOf(game)}`;
  if (await cache.get(marker).catch(() => undefined)) return 0;
  let n = 0;
  for (const d of defs) n += await d.remember!(d.list(game));
  await cache.put(marker, '1').catch(() => undefined);
  return n;
}

// ---- the generator (T-1502) ----------------------------------------------------------------------------------------

export interface ArtProgress {
  /** Pictures looked at so far, of `total`. */
  done: number;
  total: number;
  made: number;
  /** Already stored (a rerun, another save): not drawn again. */
  stored: number;
  failed: number;
  item: ArtEntry;
  result: 'made' | 'stored' | 'failed';
  ms: number;
  error?: string;
}

export interface MakeArtOptions {
  /** The save's own pictures too (the player's portrait). Default: only the world's. */
  save?: boolean;
  /** Most-seen first (counts from `seenCounts`); with `hybrid`, only those seen at all are made now. */
  counts?: Map<string, number>;
  hybrid?: boolean;
  /** Before the first picture is drawn (unload the chat model). Not called if everything is stored. */
  beforeFirst?: () => Promise<void>;
  onProgress?: (p: ArtProgress) => void;
  /** Stop after this many pictures are made (tests, or a short run). */
  limit?: number;
  /** Stop when this many fail in a row with nothing made (the server is gone). Default 3. */
  giveUpAfter?: number;
}

export interface MakeArtResult {
  total: number;
  made: number;
  stored: number;
  failed: number;
  /** Left for the background queue (hybrid). */
  left: ArtEntry[];
  /** Why it stopped early, if it did. */
  stopped?: string;
}

/** The art list in the order it is made: most-seen first when counts are given (ties keep the list's order). */
export function artOrder(items: ArtEntry[], counts?: Map<string, number>): ArtEntry[] {
  if (!counts) return items;
  return items
    .map((item, i) => ({ item, i, n: counts.get(item.key) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.item);
}

/**
 * Make a world's pictures, one at a time, through the mods' own queues and storage (`keepPicturesIn` says where).
 * Pictures already stored are skipped, so a stopped run picks up where it left off.
 */
export async function makeArt(game: Game, o: MakeArtOptions = {}): Promise<MakeArtResult> {
  const all = artOrder(
    artOf(game).filter((i) => o.save || !i.perSave),
    o.counts,
  );
  const now = o.hybrid ? all.filter((i) => (o.counts?.get(i.key) ?? 0) > 0) : all;
  const left = o.hybrid ? all.filter((i) => !now.includes(i)) : [];
  const r: MakeArtResult = { total: now.length, made: 0, stored: 0, failed: 0, left };
  let started = false;
  let inARow = 0;
  for (const [n, item] of now.entries()) {
    if (o.limit !== undefined && r.made >= o.limit) break;
    const def = artDef(game, item.by);
    const t = Date.now();
    let result: ArtProgress['result'];
    let error: string | undefined;
    if (await def?.find?.(item)) result = 'stored';
    else {
      if (!started) {
        started = true;
        await o.beforeFirst?.();
      }
      def?.queue?.([item]);
      await def?.idle?.();
      if (def?.url?.(item.key)) result = 'made';
      else {
        result = 'failed';
        error = def?.status?.().lastError ?? 'nothing was drawn (is a picture server set up?)';
      }
    }
    r[result === 'made' ? 'made' : result === 'stored' ? 'stored' : 'failed']++;
    inARow = result === 'failed' ? inARow + 1 : 0;
    o.onProgress?.({ done: n + 1, total: now.length, made: r.made, stored: r.stored, failed: r.failed, item, result, ms: Date.now() - t, error });
    if (inARow >= (o.giveUpAfter ?? 3)) {
      r.stopped = `${inARow} pictures in a row failed (${error}); stopped. Run again to pick up from here.`;
      break;
    }
  }
  return r;
}

/**
 * How often each picture is seen in play (T-1502 `--hybrid`): a bot plays `days` days and every half hour the art defs
 * say what is on screen. `game` must be fresh; it is played.
 */
export function seenCounts(game: Game, days = 7, seed = 1): Map<string, number> {
  const counts = new Map<string, number>();
  const choose = makeBot(game, seed);
  const end = game.world.time + days * 1440;
  let next = game.world.time;
  while (game.world.time < end) {
    if (game.world.time >= next) {
      for (const d of game.content.art.all()) for (const k of d.seenNow?.(game) ?? []) counts.set(k, (counts.get(k) ?? 0) + 1);
      next = game.world.time + 30;
    }
    game.perform(choose(game.options()).key);
    if (game.world.time % 1440 < 60) game.compact();
  }
  return counts;
}

// ---- art packs (T-1505) --------------------------------------------------------------------------------------------

export const ART_PACK_FORMAT = 'lifesim-art-pack';
const MAX_PICTURE = 8 * 1024 * 1024;

export interface PackPicture {
  key: string;
  /** What it shows (prompt, seed, style), whoever drew it: how an import finds which picture it is. */
  look: string;
  kind: 'place' | 'person' | 'moment';
  subject: string;
  label: string;
  note?: string;
  url: string;
  /** The art def it came from (for a moment the importing game hasn't seen yet: it is kept by look, T-1605). */
  by?: string;
}
export interface ArtPack {
  format: typeof ART_PACK_FORMAT;
  version: 1;
  world: string;
  made: string;
  pictures: PackPicture[];
}

/** Every stored picture of the world (and, with `save`, the player's), as a pack another game can import. */
export async function exportPack(game: Game, o: { world?: boolean; save?: boolean } = { world: true }): Promise<ArtPack> {
  const pictures: PackPicture[] = [];
  for (const item of artOf(game)) {
    if (item.perSave ? !o.save : o.world === false) continue;
    const url = await artDef(game, item.by)?.find?.(item);
    if (!url) continue;
    pictures.push({
      key: item.key,
      look: lookOf(item.request as ImageRequest),
      kind: item.kind,
      subject: item.subject,
      label: item.label,
      note: item.note,
      url,
      by: item.by,
    });
  }
  return { format: ART_PACK_FORMAT, version: 1, world: worldOf(game), made: new Date().toISOString(), pictures };
}

/** A pack read from a file, checked: the right format, and only pictures in it. Throws a sentence on anything else. */
export function readPack(raw: unknown): ArtPack {
  const p = raw as Partial<ArtPack> | null;
  if (!p || typeof p !== 'object' || p.format !== ART_PACK_FORMAT) throw new Error('That file isn’t a lifesim art pack.');
  if (p.version !== 1) throw new Error(`This art pack is version ${String(p.version)}; this game reads version 1.`);
  if (typeof p.world !== 'string' || !Array.isArray(p.pictures)) throw new Error('This art pack is damaged.');
  const pictures = p.pictures.filter(
    (x): x is PackPicture =>
      !!x &&
      typeof x.key === 'string' &&
      x.key.length <= 80 &&
      typeof x.look === 'string' &&
      x.look.length <= 80 &&
      (x.kind === 'place' || x.kind === 'person' || x.kind === 'moment') &&
      (x.by === undefined || (typeof x.by === 'string' && x.by.length <= 40)) &&
      typeof x.subject === 'string' &&
      typeof x.url === 'string' &&
      x.url.length <= MAX_PICTURE &&
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x.url),
  );
  return { format: ART_PACK_FORMAT, version: 1, world: p.world, made: String(p.made ?? ''), pictures };
}

/**
 * Keep a pack's pictures for this world: each goes to the picture on this world's list that shows the same thing (by
 * look), so it is used whatever server, checkpoint or size this game has, and with none at all.
 */
export async function importPack(game: Game, pack: ArtPack): Promise<{ added: number; kept: number; unused: number }> {
  const world = worldOf(game);
  if (pack.world !== world) throw new Error(`This art pack is for another world (${pack.world}), not this one (${world}).`);
  const byLook = new Map(pack.pictures.map((p) => [p.look, p]));
  let added = 0;
  const used = new Set<string>();
  for (const item of artOf(game)) {
    const pic =
      byLook.get(lookOf(item.request as ImageRequest)) ?? (item.previousRequest && byLook.get(lookOf(item.previousRequest as ImageRequest)));
    const def = artDef(game, item.by);
    if (!pic || !def?.put) continue;
    await def.put(item, pic.url);
    used.add(pic.look);
    added++;
  }
  // Moments this game hasn't come to yet (T-1605): kept by look, found when the moment comes.
  let kept = 0;
  for (const pic of pack.pictures) {
    if (used.has(pic.look) || pic.kind !== 'moment') continue;
    const def = (pic.by ? artDef(game, pic.by) : undefined) ?? game.content.art.all().find((d) => d.keep);
    if (!def?.keep) continue;
    await def.keep(pic.look, pic.url);
    used.add(pic.look);
    kept++;
  }
  return { added, kept, unused: pack.pictures.length - used.size };
}

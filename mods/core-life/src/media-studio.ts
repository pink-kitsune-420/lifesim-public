// Creator Studio, 5-era livestreaming, amateur-to-pro 3-stage filmmaking,
// replayable MovieReels, and source-neutral media extension registries.
// Replay-safe, deterministic (FNV-1a — NEVER mutates `game.rng`).
import { ADULT_AGE, dayOf, type Game, type Id, type Json, type LoreEntry } from '@lifesim/engine';
import { adultHooksGateAllowed } from './mind-body-identity';

export type MediaEra = 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';
export type MediaGearTier = 'starter' | 'indie' | 'studio';
export type FilmTier = 'amateur-indie' | 'studio-pro';
export type CameraAngleId = 'wide' | 'medium' | 'close' | 'over-shoulder' | 'dolly';

export const MEDIA_PROFILE_FLAG = 'mediaProfileV1';
export const ACTIVE_STREAM_FLAG = 'activeLivestreamV1';
export const MEDIA_LIBRARY_FLAG = 'mediaLibraryV1';

export const MEDIA_GEAR_TIERS: Readonly<
  Record<MediaGearTier, { id: MediaGearTier; label: string; price: number; qualityMult: number; viewerMult: number }>
> = {
  starter: { id: 'starter', label: 'Starter Rig', price: 0, qualityMult: 1.0, viewerMult: 1.0 },
  indie: { id: 'indie', label: 'Indie Creator Kit', price: 240, qualityMult: 1.35, viewerMult: 1.6 },
  studio: { id: 'studio', label: 'Cinema / Holo Studio Rig', price: 880, qualityMult: 1.8, viewerMult: 2.6 },
};

export const MEDIA_ERA_LABELS: Readonly<Record<MediaEra, { streamPlatform: string; studioLabel: string }>> = {
  medieval: { streamPlatform: 'Bardic Chronicle', studioLabel: 'Stage Troupe' },
  industrial: { streamPlatform: 'Magic-Lantern Show', studioLabel: 'Silent Reel Studio' },
  modern: { streamPlatform: 'Creator Livestream', studioLabel: 'Indie & Studio Cinema' },
  arcane: { streamPlatform: 'Scrying-Orb Broadcast', studioLabel: 'Illusion Theatre' },
  scifi: { streamPlatform: 'Holo-Net Stream', studioLabel: 'Orbital Cinema' },
};

export interface MediaGenreSpec {
  id: Id;
  label: string;
  baseViewers: number;
  baseTip: number;
  moodHex: string;
  accentHex: string;
  adultOnly?: boolean;
}

export const MEDIA_STREAM_GENRES: readonly MediaGenreSpec[] = Object.freeze([
  { id: 'gaming', label: 'Gaming & Challenges', baseViewers: 48, baseTip: 14, moodHex: '#1e1b4b', accentHex: '#38bdf8' },
  { id: 'cooking', label: 'Cooking & Kitchen Live', baseViewers: 42, baseTip: 12, moodHex: '#431407', accentHex: '#fb923c' },
  { id: 'music', label: 'Music & Acoustic Set', baseViewers: 54, baseTip: 18, moodHex: '#3b0764', accentHex: '#c084fc' },
  { id: 'fitness', label: 'Fitness & Mobility', baseViewers: 38, baseTip: 11, moodHex: '#064e3b', accentHex: '#34d399' },
  { id: 'crafts', label: 'Crafts & Workshop Build', baseViewers: 36, baseTip: 13, moodHex: '#451a03', accentHex: '#fbbf24' },
  { id: 'chatting', label: 'Late-Night Chat & Q&A', baseViewers: 46, baseTip: 15, moodHex: '#0f172a', accentHex: '#60a5fa' },
  { id: 'cinema-talk', label: 'Drama & Film Showcase', baseViewers: 52, baseTip: 16, moodHex: '#1f2937', accentHex: '#f59e0b' },
  { id: 'science-tech', label: 'Science & Tech Demo', baseViewers: 40, baseTip: 14, moodHex: '#083344', accentHex: '#22d3ee' },
]);

export interface ExternalStreamSegmentSpec {
  id: Id;
  label: string;
  kind: string;
  bonusQuality?: number;
  tipBoost?: number;
  adultOnly?: boolean;
}

export interface ExternalScreenChannel {
  id: Id;
  label: string;
  category: string;
  accentHex: string;
  tagline: string;
  adultOnly?: boolean;
  frames?: readonly { heading: string; caption: string; moodHex: string }[];
}

export interface MediaProfile {
  channelName: string;
  stageName: string;
  discreetPersona: boolean;
  gearTier: MediaGearTier;
  subscribers: number;
  totalViews: number;
  reputation: number;
  totalEarnings: number;
  streamsCompleted: number;
  filmsReleased: number;
  awards: string[];
  lastRoyaltyDay: number;
}

export interface ActiveLivestream {
  id: Id;
  hostId: Id;
  title: string;
  genreId: Id;
  era: MediaEra;
  startedAt: number;
  viewers: number;
  peakViewers: number;
  tips: number;
  newSubs: number;
  segmentsRun: number;
  heat01: number;
  adultOnly: boolean;
}

export interface MovieReelBeat {
  id: Id;
  heading: string;
  caption: string;
  cameraAngle: CameraAngleId;
  pose: string;
  moodHex: string;
  accentHex: string;
  durationSec: number;
  castNames: string[];
  choreographyId?: string;
}

export interface MovieReel {
  id: Id;
  title: string;
  genreId: Id;
  era: MediaEra;
  tier: FilmTier;
  creatorId: Id;
  creatorName: string;
  castIds: Id[];
  rating: number;
  boxOffice: number;
  royaltiesPerDay: number;
  releasedDay: number;
  adultOnly: boolean;
  beats: MovieReelBeat[];
  webmUrl?: string;
}

export interface FilmProject {
  id: Id;
  title: string;
  genreId: Id;
  tier: FilmTier;
  stage: 'pre-production' | 'shooting' | 'released';
  creatorId: Id;
  castIds: Id[];
  setPlaceId?: Id;
  adultOnly: boolean;
  beats: MovieReelBeat[];
  startedDay: number;
  qualityScore: number;
}

interface MediaLibraryState {
  projects: Record<Id, FilmProject>;
  movies: Record<Id, MovieReel>;
}

const EXT_GENRES = new Map<Id, MediaGenreSpec>();
const EXT_SEGMENTS = new Map<Id, ExternalStreamSegmentSpec>();
const EXT_CHANNELS = new Map<Id, ExternalScreenChannel>();
const EXT_MOVIES = new Map<Id, MovieReel>();

function fnv1a(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function canUse(ext: { adultOnly?: boolean }, actorAge?: number): boolean {
  if (!ext.adultOnly) return true;
  if (actorAge !== undefined && actorAge < ADULT_AGE) return false;
  return adultHooksGateAllowed(actorAge ?? ADULT_AGE);
}

export function registerExternalMediaGenre(spec: MediaGenreSpec): void {
  if (spec?.id) EXT_GENRES.set(spec.id, spec);
}
export function unregisterExternalMediaGenre(id: Id): boolean {
  return EXT_GENRES.delete(id);
}
export function externalMediaGenresOf(actorAge?: number): MediaGenreSpec[] {
  return [...MEDIA_STREAM_GENRES, ...[...EXT_GENRES.values()].filter((g) => canUse(g, actorAge))];
}

export function registerExternalStreamSegment(spec: ExternalStreamSegmentSpec): void {
  if (spec?.id) EXT_SEGMENTS.set(spec.id, spec);
}
export function unregisterExternalStreamSegment(id: Id): boolean {
  return EXT_SEGMENTS.delete(id);
}
export function externalStreamSegmentsOf(actorAge?: number): ExternalStreamSegmentSpec[] {
  return [...EXT_SEGMENTS.values()].filter((s) => canUse(s, actorAge));
}

export function registerExternalScreenChannel(spec: ExternalScreenChannel): void {
  if (spec?.id) EXT_CHANNELS.set(spec.id, spec);
}
export function unregisterExternalScreenChannel(id: Id): boolean {
  return EXT_CHANNELS.delete(id);
}
export function externalScreenChannelsOf(actorAge?: number): ExternalScreenChannel[] {
  return [...EXT_CHANNELS.values()].filter((c) => canUse(c, actorAge));
}

export function registerExternalMovieReel(reel: MovieReel): void {
  if (reel?.id) EXT_MOVIES.set(reel.id, reel);
}
export function unregisterExternalMovieReel(id: Id): boolean {
  return EXT_MOVIES.delete(id);
}

export function inferMediaEra(game: Game): MediaEra {
  const flags = game.world.flags as Record<string, unknown>;
  const tag = `${flags.worldKit ?? ''} ${flags.techAge ?? ''} ${flags.era ?? ''} ${flags.techTimeline ?? ''}`.toLowerCase();
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag) || flags.magicLevel === 'common' || flags.magicLevel === 'abundant') {
    return 'arcane';
  }
  if (/\b(station|lunar|martian|otherworld|sci-?fi|space|future|orbit|colony|cyber|starfaring|automated|sunreach)\b/.test(tag)) {
    return 'scifi';
  }
  if (/\b(medieval|feudal|ancient|primitive|ruined|aldermere|shire|castle|stone-hearth)\b/.test(tag)) {
    return 'medieval';
  }
  if (/\b(steam|industrial|victorian|gaslight|brass|ironbridge|new-foundry|188\d|189\d|190\d|191\d)\b/.test(tag)) {
    return 'industrial';
  }
  return 'modern';
}

function readLibrary(game: Game): MediaLibraryState {
  const raw = game.world.flags[MEDIA_LIBRARY_FLAG] as unknown as Partial<MediaLibraryState> | undefined;
  return {
    projects: raw?.projects && typeof raw.projects === 'object' ? { ...raw.projects } : {},
    movies: raw?.movies && typeof raw.movies === 'object' ? { ...raw.movies } : {},
  };
}

function writeLibrary(game: Game, next: MediaLibraryState): void {
  game.setFlag(undefined, MEDIA_LIBRARY_FLAG, next as unknown as Json);
}

export function mediaProfileOf(game: Game, who: Id): MediaProfile {
  const ch = game.world.characters[who];
  const raw = ch?.flags[MEDIA_PROFILE_FLAG] as unknown as Partial<MediaProfile> | undefined;
  const baseName = ch?.name ?? 'Creator';
  const gearTier: MediaGearTier = raw?.gearTier === 'indie' || raw?.gearTier === 'studio' ? raw.gearTier : 'starter';
  return {
    channelName: typeof raw?.channelName === 'string' && raw.channelName.trim() ? raw.channelName : `${baseName} Live`,
    stageName: typeof raw?.stageName === 'string' ? raw.stageName : '',
    discreetPersona: Boolean(raw?.discreetPersona),
    gearTier,
    subscribers: Number.isFinite(raw?.subscribers) ? Math.max(0, Math.floor(Number(raw!.subscribers))) : 0,
    totalViews: Number.isFinite(raw?.totalViews) ? Math.max(0, Math.floor(Number(raw!.totalViews))) : 0,
    reputation: Number.isFinite(raw?.reputation) ? Math.max(0, Math.min(100, Number(raw!.reputation))) : 10,
    totalEarnings: Number.isFinite(raw?.totalEarnings) ? Math.max(0, Math.round(Number(raw!.totalEarnings) * 100) / 100) : 0,
    streamsCompleted: Number.isFinite(raw?.streamsCompleted) ? Math.max(0, Math.floor(Number(raw!.streamsCompleted))) : 0,
    filmsReleased: Number.isFinite(raw?.filmsReleased) ? Math.max(0, Math.floor(Number(raw!.filmsReleased))) : 0,
    awards: Array.isArray(raw?.awards) ? [...raw!.awards] : [],
    lastRoyaltyDay: Number.isFinite(raw?.lastRoyaltyDay) ? Number(raw!.lastRoyaltyDay) : dayOf(game.world.time),
  };
}

export function setMediaProfile(
  game: Game,
  who: Id,
  patch: Partial<Pick<MediaProfile, 'channelName' | 'stageName' | 'discreetPersona'>>,
): MediaProfile {
  const cur = mediaProfileOf(game, who);
  const next: MediaProfile = {
    ...cur,
    channelName: typeof patch.channelName === 'string' && patch.channelName.trim() ? patch.channelName.trim().slice(0, 48) : cur.channelName,
    stageName: typeof patch.stageName === 'string' ? patch.stageName.trim().slice(0, 40) : cur.stageName,
    discreetPersona: patch.discreetPersona !== undefined ? Boolean(patch.discreetPersona) : cur.discreetPersona,
  };
  game.setFlag(who, MEDIA_PROFILE_FLAG, next as unknown as Json);
  return next;
}

export function upgradeMediaGear(game: Game, who: Id, tier: MediaGearTier): { ok: boolean; message: string; profile?: MediaProfile } {
  const spec = MEDIA_GEAR_TIERS[tier];
  const cur = mediaProfileOf(game, who);
  const order: Record<MediaGearTier, number> = { starter: 0, indie: 1, studio: 2 };
  if (order[tier] <= order[cur.gearTier]) {
    return { ok: false, message: `Already own ${MEDIA_GEAR_TIERS[cur.gearTier].label} or higher.` };
  }
  const bal = game.content.stats.has('money') ? game.stat(who, 'money') : spec.price;
  if (bal < spec.price) {
    return { ok: false, message: `Need ${spec.price} to upgrade to ${spec.label}.` };
  }
  if (game.content.stats.has('money')) game.addStats(who, { money: -spec.price });
  const next: MediaProfile = { ...cur, gearTier: tier };
  game.setFlag(who, MEDIA_PROFILE_FLAG, next as unknown as Json);
  return { ok: true, profile: next, message: `Upgraded broadcast gear to ${spec.label}.` };
}

export function activeLivestreamOf(game: Game, who: Id): ActiveLivestream | null {
  const raw = game.world.characters[who]?.flags[ACTIVE_STREAM_FLAG] as unknown as ActiveLivestream | undefined;
  return raw && raw.id ? raw : null;
}

export function startLivestream(
  game: Game,
  who: Id,
  opts: { title?: string; genreId: string; adultOnly?: boolean },
): { ok: boolean; stream?: ActiveLivestream; message: string } {
  const ch = game.world.characters[who];
  if (!ch) return { ok: false, message: 'Character not found.' };
  const adultOnly = Boolean(opts.adultOnly);
  if (adultOnly && !canUse({ adultOnly: true }, ch.age)) {
    return { ok: false, message: '18+ streams require an enabled 18+ add-on and adult character.' };
  }
  const genre = externalMediaGenresOf(ch.age).find((g) => g.id === opts.genreId) ?? MEDIA_STREAM_GENRES[0]!;
  const profile = mediaProfileOf(game, who);
  const era = inferMediaEra(game);
  const gear = MEDIA_GEAR_TIERS[profile.gearTier];
  const seed = fnv1a(`${game.world.seed}|${game.world.time}|${who}|${genre.id}`);
  const viewers = Math.max(8, Math.round((genre.baseViewers + profile.subscribers * 0.14 + (seed % 24)) * gear.viewerMult));
  const stream: ActiveLivestream = {
    id: `stream:${who}:${game.world.time}`,
    hostId: who,
    title: (opts.title?.trim() || `${genre.label} Live`).slice(0, 64),
    genreId: genre.id,
    era,
    startedAt: game.world.time,
    viewers,
    peakViewers: viewers,
    tips: 0,
    newSubs: 0,
    segmentsRun: 0,
    heat01: 0.25,
    adultOnly,
  };
  game.setFlag(who, ACTIVE_STREAM_FLAG, stream as unknown as Json);
  return { ok: true, stream, message: `Live on ${MEDIA_ERA_LABELS[era].streamPlatform}: "${stream.title}" (${viewers} watching).` };
}

export function runStreamSegment(
  game: Game,
  who: Id,
  opts: { kind: string; label?: string; bonusQuality?: number; tipBoost?: number },
): { ok: boolean; stream?: ActiveLivestream; viewersDelta: number; tipsDelta: number; subsDelta: number; message: string } {
  const cur = activeLivestreamOf(game, who);
  if (!cur) return { ok: false, viewersDelta: 0, tipsDelta: 0, subsDelta: 0, message: 'No active livestream right now.' };
  const ch = game.world.characters[who]!;
  const profile = mediaProfileOf(game, who);
  const gear = MEDIA_GEAR_TIERS[profile.gearTier];
  const genre = externalMediaGenresOf(ch.age).find((g) => g.id === cur.genreId) ?? MEDIA_STREAM_GENRES[0]!;
  const charisma = game.content.stats.has('skill.charisma') ? game.stat(who, 'skill.charisma') : 15;
  const h = fnv1a(`${game.world.seed}|${cur.id}|${cur.segmentsRun}|${opts.kind}`);
  const qBonus = Math.max(0.5, Math.min(2.5, Number(opts.bonusQuality ?? 1)));
  const tBoost = Math.max(0, Number(opts.tipBoost ?? 0));

  const viewersDelta = Math.round(((10 + (h % 18) + charisma * 0.4) * qBonus * gear.viewerMult) / (1 + cur.segmentsRun * 0.12));
  const tipsDelta = Math.round((genre.baseTip + (h % 14) + cur.viewers * 0.12 + tBoost) * qBonus * gear.qualityMult);
  const subsDelta = Math.max(1, Math.round((2 + (h % 6) + viewersDelta * 0.12) * qBonus));

  const next: ActiveLivestream = {
    ...cur,
    viewers: Math.max(5, cur.viewers + viewersDelta),
    peakViewers: Math.max(cur.peakViewers, cur.viewers + viewersDelta),
    tips: cur.tips + tipsDelta,
    newSubs: cur.newSubs + subsDelta,
    segmentsRun: cur.segmentsRun + 1,
    heat01: Math.min(1, Math.round((cur.heat01 + 0.18) * 100) / 100),
  };
  game.setFlag(who, ACTIVE_STREAM_FLAG, next as unknown as Json);
  if (game.content.stats.has('need.energy')) game.addStats(who, { 'need.energy': -4 });
  if (game.content.stats.has('need.social')) game.addStats(who, { 'need.social': 5 });
  return {
    ok: true,
    stream: next,
    viewersDelta,
    tipsDelta,
    subsDelta,
    message: `${opts.label ?? opts.kind}: +${viewersDelta} viewers, +${tipsDelta} tips, +${subsDelta} subs.`,
  };
}

export function endLivestream(
  game: Game,
  who: Id,
): { ok: boolean; summary?: { tips: number; newSubs: number; peakViewers: number; payout: number }; message: string } {
  const cur = activeLivestreamOf(game, who);
  if (!cur) return { ok: false, message: 'No active livestream to end.' };
  const profile = mediaProfileOf(game, who);
  const payout = Math.round(cur.tips + cur.peakViewers * 0.18);
  const nextProfile: MediaProfile = {
    ...profile,
    subscribers: profile.subscribers + cur.newSubs,
    totalViews: profile.totalViews + cur.peakViewers,
    reputation: Math.min(100, Math.round((profile.reputation + 1.5 + cur.segmentsRun * 0.5) * 10) / 10),
    totalEarnings: Math.round((profile.totalEarnings + payout) * 100) / 100,
    streamsCompleted: profile.streamsCompleted + 1,
  };
  game.setFlag(who, ACTIVE_STREAM_FLAG, null);
  game.setFlag(who, MEDIA_PROFILE_FLAG, nextProfile as unknown as Json);
  if (game.content.stats.has('money')) game.addStats(who, { money: payout });
  if (game.content.stats.has('need.fun')) game.addStats(who, { 'need.fun': 6 });

  if (profile.streamsCompleted === 0) {
    const entry: LoreEntry = {
      id: `media-first-stream:${who}`,
      title: `First Broadcast: ${cur.title}`,
      category: 'Career',
      body: `Streamed live to ${cur.peakViewers} peak viewers on ${MEDIA_ERA_LABELS[cur.era].streamPlatform}, earning ${payout} and ${cur.newSubs} new subscribers.`,
      t: game.world.time,
    };
    game.emit('lore.add', { entry });
  }
  return {
    ok: true,
    summary: { tips: cur.tips, newSubs: cur.newSubs, peakViewers: cur.peakViewers, payout },
    message: `Ended "${cur.title}" — ${cur.peakViewers} peak viewers, +${cur.newSubs} subs, +${payout} earned.`,
  };
}

export function startFilmProject(
  game: Game,
  who: Id,
  opts: { title: string; genreId: string; tier?: FilmTier; castIds?: Id[]; setPlaceId?: Id; adultOnly?: boolean },
): { ok: boolean; project?: FilmProject; message: string } {
  const creator = game.world.characters[who];
  if (!creator) return { ok: false, message: 'Creator not found.' };
  const adultOnly = Boolean(opts.adultOnly);
  if (adultOnly && !canUse({ adultOnly: true }, creator.age)) {
    return { ok: false, message: 'Adult productions require an enabled 18+ add-on and adult creator.' };
  }
  const castIds = [...new Set([who, ...(opts.castIds ?? [])])].filter((id) => Boolean(game.world.characters[id]));
  if (adultOnly && castIds.some((id) => (game.world.characters[id]?.age ?? 0) < ADULT_AGE)) {
    return { ok: false, message: 'Every cast member must be a fictional adult aged 18+.' };
  }
  const lib = readLibrary(game);
  const id = `film:${who}:${game.world.time}:${Object.keys(lib.projects).length + 1}`;
  const project: FilmProject = {
    id,
    title: (opts.title?.trim() || 'Untitled Feature').slice(0, 64),
    genreId: opts.genreId || 'cinema-talk',
    tier: opts.tier === 'studio-pro' ? 'studio-pro' : 'amateur-indie',
    stage: 'pre-production',
    creatorId: who,
    castIds,
    setPlaceId: opts.setPlaceId ?? creator.location,
    adultOnly,
    beats: [],
    startedDay: dayOf(game.world.time),
    qualityScore: opts.tier === 'studio-pro' ? 62 : 46,
  };
  lib.projects[id] = project;
  writeLibrary(game, lib);
  return { ok: true, project, message: `Greenlit "${project.title}" (${project.tier}). Ready to shoot scenes!` };
}

export function shootFilmScene(
  game: Game,
  who: Id,
  projectId: Id,
  beat: Partial<MovieReelBeat> & { heading: string; caption: string },
): { ok: boolean; project?: FilmProject; sceneScore: number; message: string } {
  const lib = readLibrary(game);
  const proj = lib.projects[projectId];
  if (!proj || proj.stage === 'released') return { ok: false, sceneScore: 0, message: 'Project is unavailable or already released.' };
  const profile = mediaProfileOf(game, who);
  const gear = MEDIA_GEAR_TIERS[profile.gearTier];
  const genre = externalMediaGenresOf(game.world.characters[who]?.age).find((g) => g.id === proj.genreId) ?? MEDIA_STREAM_GENRES[6]!;
  const h = fnv1a(`${game.world.seed}|${projectId}|${proj.beats.length}|${beat.heading}`);
  const sceneScore = Math.min(100, Math.round((48 + (h % 26)) * gear.qualityMult * (proj.tier === 'studio-pro' ? 1.1 : 1)));
  const castNames = proj.castIds.map((id) => {
    if (id === who && profile.stageName) return profile.stageName;
    return game.world.characters[id]?.name ?? id;
  });
  const newBeat: MovieReelBeat = {
    id: `beat:${proj.beats.length + 1}`,
    heading: beat.heading.trim().slice(0, 48),
    caption: beat.caption.trim().slice(0, 140),
    cameraAngle: beat.cameraAngle ?? 'medium',
    pose: beat.pose ?? 'stand-idle',
    moodHex: beat.moodHex ?? genre.moodHex,
    accentHex: beat.accentHex ?? genre.accentHex,
    durationSec: Math.max(2, Math.min(12, Number(beat.durationSec ?? 4))),
    castNames,
    ...(beat.choreographyId ? { choreographyId: beat.choreographyId } : {}),
  };
  proj.beats = [...proj.beats, newBeat];
  proj.stage = 'shooting';
  proj.qualityScore = Math.min(100, Math.round((proj.qualityScore * 0.65 + sceneScore * 0.35) * 10) / 10);
  lib.projects[projectId] = proj;
  writeLibrary(game, lib);
  if (game.content.stats.has('need.energy')) game.addStats(who, { 'need.energy': -6 });
  return { ok: true, project: proj, sceneScore, message: `Wrapped scene "${newBeat.heading}" (score ${sceneScore}/100).` };
}

export function releaseFilmProject(game: Game, who: Id, projectId: Id): { ok: boolean; movie?: MovieReel; payout: number; message: string } {
  const lib = readLibrary(game);
  const proj = lib.projects[projectId];
  if (!proj || proj.stage === 'released') return { ok: false, payout: 0, message: 'Project not found or already released.' };
  const profile = mediaProfileOf(game, who);
  const era = inferMediaEra(game);
  const genre = externalMediaGenresOf(game.world.characters[who]?.age).find((g) => g.id === proj.genreId) ?? MEDIA_STREAM_GENRES[6]!;
  const beats: MovieReelBeat[] =
    proj.beats.length > 0
      ? proj.beats
      : [
          {
            id: 'beat:1',
            heading: 'Opening Scene',
            caption: `${profile.stageName || game.world.characters[who]?.name || 'Creator'} presents ${proj.title}.`,
            cameraAngle: 'wide',
            pose: 'stand-idle',
            moodHex: genre.moodHex,
            accentHex: genre.accentHex,
            durationSec: 4,
            castNames: proj.castIds.map((id) => game.world.characters[id]?.name ?? id),
          },
          {
            id: 'beat:2',
            heading: 'Feature Finale',
            caption: 'Credits roll across the hall to warm applause.',
            cameraAngle: 'dolly',
            pose: 'stand-idle',
            moodHex: genre.moodHex,
            accentHex: genre.accentHex,
            durationSec: 4,
            castNames: proj.castIds.map((id) => game.world.characters[id]?.name ?? id),
          },
        ];

  const rating = Math.max(30, Math.min(100, Math.round(proj.qualityScore + Math.min(12, beats.length * 3))));
  const baseBox = proj.tier === 'studio-pro' ? 920 : 280;
  const payout = Math.round(baseBox * (rating / 65) + profile.subscribers * 0.4);
  const royaltiesPerDay = Math.max(8, Math.round(payout * 0.06));
  const movie: MovieReel = {
    id: `movie:${proj.id}`,
    title: proj.title,
    genreId: proj.genreId,
    era,
    tier: proj.tier,
    creatorId: who,
    creatorName: profile.stageName || game.world.characters[who]?.name || 'Creator',
    castIds: proj.castIds,
    rating,
    boxOffice: payout,
    royaltiesPerDay,
    releasedDay: dayOf(game.world.time),
    adultOnly: proj.adultOnly,
    beats,
  };
  proj.stage = 'released';
  lib.projects[projectId] = proj;
  lib.movies[movie.id] = movie;
  writeLibrary(game, lib);

  const awards = [...profile.awards];
  if (rating >= 88 && !awards.includes(`Critics' Choice: ${movie.title}`)) {
    awards.push(`Critics' Choice: ${movie.title}`);
  }
  const nextProfile: MediaProfile = {
    ...profile,
    subscribers: profile.subscribers + Math.round(rating * (proj.tier === 'studio-pro' ? 1.4 : 0.7)),
    totalViews: profile.totalViews + payout * 3,
    reputation: Math.min(100, Math.round((profile.reputation + rating * 0.08) * 10) / 10),
    totalEarnings: Math.round((profile.totalEarnings + payout) * 100) / 100,
    filmsReleased: profile.filmsReleased + 1,
    awards,
  };
  game.setFlag(who, MEDIA_PROFILE_FLAG, nextProfile as unknown as Json);
  if (game.content.stats.has('money')) game.addStats(who, { money: payout });
  const entry: LoreEntry = {
    id: `movie-release:${movie.id}`,
    title: `Released Film: ${movie.title}`,
    category: 'Career',
    body: `Released "${movie.title}" (${rating}/100) via ${MEDIA_ERA_LABELS[era].studioLabel}, earning ${payout} upfront plus ${royaltiesPerDay}/day in royalties.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  return { ok: true, movie, payout, message: `Released "${movie.title}" (${rating}/100) — earned ${payout} + ${royaltiesPerDay}/day royalties.` };
}

export function attachWebmToMovie(game: Game, movieId: Id, webmUrl: string): boolean {
  const lib = readLibrary(game);
  const m = lib.movies[movieId];
  if (!m) return false;
  lib.movies[movieId] = { ...m, webmUrl };
  writeLibrary(game, lib);
  return true;
}

export function collectMediaRoyalties(game: Game, who: Id): { ok: boolean; earned: number; message: string } {
  const profile = mediaProfileOf(game, who);
  const nowDay = dayOf(game.world.time);
  const elapsed = Math.max(0, nowDay - profile.lastRoyaltyDay);
  if (elapsed <= 0) return { ok: false, earned: 0, message: 'No new royalty days elapsed yet.' };
  const myMovies = Object.values(readLibrary(game).movies).filter((m) => m.creatorId === who);
  const daily = myMovies.reduce((s, m) => s + m.royaltiesPerDay, 0);
  const earned = Math.round(daily * elapsed);
  game.setFlag(who, MEDIA_PROFILE_FLAG, {
    ...profile,
    lastRoyaltyDay: nowDay,
    totalEarnings: Math.round((profile.totalEarnings + earned) * 100) / 100,
  } as unknown as Json);
  if (earned > 0 && game.content.stats.has('money')) game.addStats(who, { money: earned });
  return { ok: true, earned, message: earned > 0 ? `Collected ${earned} in VOD & screening royalties.` : 'No released films earning royalties yet.' };
}

export function filmProjectsOf(game: Game, who?: Id): FilmProject[] {
  return Object.values(readLibrary(game).projects).filter((p) => !who || p.creatorId === who);
}

export function releasedMoviesOf(game: Game, opts?: { includeAdult?: boolean; actorAge?: number }): MovieReel[] {
  const allowAdult = Boolean(opts?.includeAdult) && canUse({ adultOnly: true }, opts?.actorAge);
  return Object.values(readLibrary(game).movies)
    .filter((m) => !m.adultOnly || allowAdult)
    .sort((a, b) => b.releasedDay - a.releasedDay || a.id.localeCompare(b.id));
}

export function allWatchableMoviesOf(game: Game, opts?: { includeAdult?: boolean; actorAge?: number }): MovieReel[] {
  const allowAdult = Boolean(opts?.includeAdult) && canUse({ adultOnly: true }, opts?.actorAge);
  const local = releasedMoviesOf(game, opts);
  const ext = [...EXT_MOVIES.values()].filter((m) => !m.adultOnly || allowAdult);
  return [...local, ...ext];
}

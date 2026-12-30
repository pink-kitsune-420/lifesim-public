// Shared live in-world interaction state machine (`live-interactions`).
// Drives animated, controllable station sessions across 2D Side, 2.5D, and 3D simultaneously
// while letting Text/VN (or player choice) keep Classic Panel or Quick Auto modes.
// Setting-free, zero cross-mod imports, sparse/pruned flags, and zero `game.rng` mutation.

import type { Game, Id, Json, ModApi, World } from '@lifesim/engine';
import type { CardCensorStyle } from './mp-policy';

export const INTERACTION_MODE_OPTION = 'interaction.mode';
export const INTERACTION_AUTO_FPV_OPTION = 'interaction.autoFpv';
export const CARD_PRIVACY_OPTION = 'interaction.cardPrivacy';
export const CARD_CENSOR_STYLE_OPTION = 'interaction.cardCensorStyle';
export const LIVE_INTERACTIONS_FLAG = 'liveInteractions';

export type InteractionPlayMode = 'live' | 'classic' | 'quick';
export type CardPrivacyMode = 'off' | 'streamer-blur' | 'hold-peek';

export type LiveStationKind =
  | 'kitchen-prep'
  | 'kitchen-stove'
  | 'kitchen-sink'
  | 'kitchen-fridge'
  | 'tabletop-game'
  | 'bed'
  | 'grooming'
  | 'wardrobe'
  | 'laundry'
  | 'couch'
  | 'workstation'
  | 'cafe-bar'
  | 'desk'
  | 'workout'
  | 'tidy'
  | 'minigame';

export type LivePoseClipId =
  | 'open-door'
  | 'reach-shelf'
  | 'carry-tray'
  | 'chop'
  | 'stir'
  | 'flip-pan'
  | 'eat-utensil'
  | 'wash-scrub'
  | 'move-piece'
  | 'deal-card'
  | 'pour-drink'
  | 'sit-lean'
  | 'lie-down'
  | 'shower-wash'
  | 'fold-laundry'
  | 'craft-hammer'
  | 'type-desk'
  | 'sweep-floor'
  | 'lounge-sip'
  | 'hammer-forge'
  | 'barbell-lift'
  | 'yoga-flow'
  | 'spar-punch';

export type LiveFoleyCue =
  | 'fridge-open'
  | 'fridge-close'
  | 'chop'
  | 'sizzle'
  | 'boil'
  | 'splash'
  | 'clink'
  | 'piece-clack'
  | 'card-riffle'
  | 'craft-tap'
  | 'broom-sweep'
  | 'shower-water'
  | 'door-creak'
  | 'alarm-chime'
  | 'anvil-strike'
  | 'espresso-steam'
  | 'register-chime'
  | 'gym-rep'
  | 'key-clack'
  | 'complete';

export type LiveVfxCue = 'none' | 'fridge-light' | 'steam' | 'sizzle' | 'suds' | 'droplets' | 'sparks' | 'shimmer';

export interface LiveInteractionStep {
  id: Id;
  label: string;
  clip: LivePoseClipId;
  propKind?: string;
  foley?: LiveFoleyCue;
  vfx?: LiveVfxCue;
  minutes: number;
  liveHeat?: boolean;
  hint?: string;
}

export interface LiveInteractionSession {
  id: Id;
  actorId: Id;
  stationKind: LiveStationKind;
  stationId: Id;
  label: string;
  placeId: Id;
  roomId?: Id;
  focusCamera: boolean;
  firstPerson?: boolean;
  x: number;
  y: number;
  z: number;
  yaw?: number;
  steps: readonly LiveInteractionStep[];
  stepIndex: number;
  progress: number;
  startedAt: number;
  companionIds?: readonly Id[];
  meta?: Record<string, Json>;
}

export interface StartLiveInteractionOpts {
  actorId?: Id;
  stationKind: LiveStationKind;
  stationId: Id;
  label: string;
  placeId?: Id;
  roomId?: Id;
  focusCamera?: boolean;
  firstPerson?: boolean;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  steps?: readonly LiveInteractionStep[];
  companionIds?: readonly Id[];
  meta?: Record<string, Json>;
}

export interface AdvanceLiveInteractionResult {
  done: boolean;
  step: LiveInteractionStep | null;
  completedMinutes: number;
  session: LiveInteractionSession | null;
}

const VALID_MODES: readonly InteractionPlayMode[] = ['live', 'classic', 'quick'];
const VALID_PRIVACY_MODES: readonly CardPrivacyMode[] = ['off', 'streamer-blur', 'hold-peek'];
const VALID_CENSOR_STYLES: readonly CardCensorStyle[] = ['classic-back', 'pixel-blur', 'frosted-bar', 'custom-pack'];

function sessionsMapOf(world: World): Record<Id, LiveInteractionSession> {
  const raw = world.flags[LIVE_INTERACTIONS_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, LiveInteractionSession>;
}

/** Read current world interaction play mode (`'live' | 'classic' | 'quick'`). */
export function interactionModeOf(game: Game | null | undefined): InteractionPlayMode {
  if (!game) return 'live';
  const raw = game.content.worldOptions.get(INTERACTION_MODE_OPTION) ? game.option(INTERACTION_MODE_OPTION) : 'live';
  return VALID_MODES.includes(raw as InteractionPlayMode) ? (raw as InteractionPlayMode) : 'live';
}

/** Update world interaction play mode (anytime world option). */
export function setInteractionMode(game: Game, mode: InteractionPlayMode): string | null {
  return game.setOption(INTERACTION_MODE_OPTION, mode);
}

/** Whether live stations auto-enter First-Person POV when started. */
export function autoFpvOf(game: Game | null | undefined): boolean {
  if (!game) return false;
  return game.content.worldOptions.get(INTERACTION_AUTO_FPV_OPTION) ? Boolean(game.option(INTERACTION_AUTO_FPV_OPTION)) : false;
}

/** Toggle automatic First-Person POV entry at live stations. */
export function setAutoFpv(game: Game, enabled: boolean): string | null {
  return game.setOption(INTERACTION_AUTO_FPV_OPTION, enabled);
}

/** Read local held-card privacy mode (`'off' | 'streamer-blur' | 'hold-peek'`). */
export function cardPrivacyOf(game: Game | null | undefined): CardPrivacyMode {
  if (!game) return 'off';
  const raw = game.content.worldOptions.get(CARD_PRIVACY_OPTION) ? game.option(CARD_PRIVACY_OPTION) : 'off';
  return VALID_PRIVACY_MODES.includes(raw as CardPrivacyMode) ? (raw as CardPrivacyMode) : 'off';
}

/** Update local held-card privacy mode. */
export function setCardPrivacy(game: Game, mode: CardPrivacyMode): string | null {
  return game.setOption(CARD_PRIVACY_OPTION, mode);
}

/** Read local held-card censor style (`'classic-back' | 'pixel-blur' | 'frosted-bar' | 'custom-pack'`). */
export function cardCensorStyleOf(game: Game | null | undefined): CardCensorStyle {
  if (!game) return 'classic-back';
  const raw = game.content.worldOptions.get(CARD_CENSOR_STYLE_OPTION) ? game.option(CARD_CENSOR_STYLE_OPTION) : 'classic-back';
  return VALID_CENSOR_STYLES.includes(raw as CardCensorStyle) ? (raw as CardCensorStyle) : 'classic-back';
}

/** Update local held-card censor style. */
export function setCardCensorStyle(game: Game, style: CardCensorStyle): string | null {
  return game.setOption(CARD_CENSOR_STYLE_OPTION, style);
}

/** Toggle First-Person POV on an active live interaction session via replayable `world.interact.pov`. */
export function setLiveInteractionPov(game: Game, firstPerson: boolean, actorId: Id = game.player.id): void {
  const cur = liveInteractionOf(game.world, actorId);
  if (!cur || Boolean(cur.firstPerson) === firstPerson) return;
  game.emit('world.interact.pov', { actorId, firstPerson });
}

/** Read the active live interaction session for `actorId`, or `null` when idle. */
export function liveInteractionOf(world: World, actorId: Id): LiveInteractionSession | null {
  const s = sessionsMapOf(world)[actorId];
  return s && typeof s === 'object' ? s : null;
}

/** Sorted list of all active live interaction sessions in the world. */
export function activeLiveInteractionsOf(world: World): LiveInteractionSession[] {
  return Object.values(sessionsMapOf(world)).sort((a, b) => a.actorId.localeCompare(b.actorId));
}

/** Whether a station kind benefits from smooth focus-zoom camera framing. */
export function shouldFocusCameraForStation(kind: LiveStationKind): boolean {
  return (
    kind === 'kitchen-fridge' ||
    kind === 'kitchen-prep' ||
    kind === 'kitchen-stove' ||
    kind === 'kitchen-sink' ||
    kind === 'tabletop-game' ||
    kind === 'workstation' ||
    kind === 'wardrobe' ||
    kind === 'grooming'
  );
}

/** Default guided steps for each station kind so every view plays real choreography out of the box. */
export function defaultStepsForStation(kind: LiveStationKind, label?: string): LiveInteractionStep[] {
  switch (kind) {
    case 'kitchen-fridge':
      return [
        { id: 'open', label: 'Open door', clip: 'open-door', propKind: 'fridge-door', foley: 'fridge-open', vfx: 'fridge-light', minutes: 1 },
        { id: 'pick', label: 'Pick ingredients', clip: 'reach-shelf', propKind: 'fridge-door', foley: 'clink', vfx: 'fridge-light', minutes: 2 },
        { id: 'close', label: 'Carry to counter', clip: 'carry-tray', propKind: 'plate-utensil', foley: 'fridge-close', vfx: 'none', minutes: 1 },
      ];
    case 'kitchen-prep':
      return [
        {
          id: 'prep',
          label: 'Prep & chop',
          clip: 'chop',
          propKind: 'board',
          foley: 'chop',
          vfx: 'none',
          minutes: 6,
          hint: 'Prep ingredients on board',
        },
        { id: 'mix', label: 'Season & combine', clip: 'stir', propKind: 'board', foley: 'clink', vfx: 'none', minutes: 4 },
      ];
    case 'kitchen-stove':
      return [
        { id: 'heat', label: 'Heat pan', clip: 'stir', propKind: 'skillet', foley: 'sizzle', vfx: 'sizzle', minutes: 4, liveHeat: true },
        { id: 'cook', label: 'Stir & flip', clip: 'flip-pan', propKind: 'skillet', foley: 'boil', vfx: 'steam', minutes: 8, liveHeat: true },
        { id: 'plate', label: 'Plate meal', clip: 'carry-tray', propKind: 'plate-utensil', foley: 'clink', vfx: 'steam', minutes: 2 },
      ];
    case 'kitchen-sink':
      return [
        { id: 'rinse', label: 'Rinse & soak', clip: 'wash-scrub', propKind: 'sink', foley: 'splash', vfx: 'droplets', minutes: 3 },
        { id: 'scrub', label: 'Scrub dishes', clip: 'wash-scrub', propKind: 'sink', foley: 'splash', vfx: 'suds', minutes: 5 },
        { id: 'dry', label: 'Stack clean plates', clip: 'carry-tray', propKind: 'plate-utensil', foley: 'clink', vfx: 'shimmer', minutes: 2 },
      ];
    case 'tabletop-game':
      return [
        { id: 'setup', label: 'Take seat & set board', clip: 'deal-card', propKind: 'tabletop-board', foley: 'card-riffle', vfx: 'none', minutes: 2 },
        { id: 'play', label: 'Play round', clip: 'move-piece', propKind: 'tabletop-board', foley: 'piece-clack', vfx: 'none', minutes: 12 },
      ];
    case 'bed':
      return [
        { id: 'settle', label: 'Lie down', clip: 'lie-down', vfx: 'none', minutes: 5 },
        { id: 'rest', label: 'Rest peacefully', clip: 'lie-down', foley: 'complete', vfx: 'shimmer', minutes: 30 },
      ];
    case 'grooming':
      return [
        { id: 'wash', label: 'Wash & rinse', clip: 'shower-wash', propKind: 'shower-booth', foley: 'splash', vfx: 'steam', minutes: 6 },
        { id: 'freshen', label: 'Freshen up', clip: 'shower-wash', propKind: 'shower-booth', foley: 'complete', vfx: 'shimmer', minutes: 4 },
      ];
    case 'wardrobe':
      return [
        { id: 'open', label: 'Open wardrobe', clip: 'open-door', foley: 'clink', vfx: 'none', minutes: 2 },
        { id: 'change', label: 'Pick outfit', clip: 'fold-laundry', foley: 'complete', vfx: 'shimmer', minutes: 3 },
      ];
    case 'laundry':
      return [
        { id: 'load', label: 'Sort & wash', clip: 'fold-laundry', propKind: 'laundry-station', foley: 'splash', vfx: 'suds', minutes: 10 },
        { id: 'fold', label: 'Fold neatly', clip: 'fold-laundry', propKind: 'laundry-station', foley: 'complete', vfx: 'shimmer', minutes: 5 },
      ];
    case 'couch':
      return [{ id: 'relax', label: 'Relax & unwind', clip: 'sit-lean', propKind: 'couch-lounge', foley: 'clink', vfx: 'none', minutes: 15 }];
    case 'workstation':
      return [
        { id: 'setup', label: 'Stage stock', clip: 'reach-shelf', foley: 'craft-tap', vfx: 'none', minutes: 4 },
        { id: 'work', label: 'Work station', clip: 'craft-hammer', foley: 'craft-tap', vfx: 'sparks', minutes: 12 },
      ];
    case 'cafe-bar':
      return [
        { id: 'pour', label: 'Pour drink', clip: 'pour-drink', propKind: 'cafe-bar', foley: 'boil', vfx: 'steam', minutes: 3 },
        { id: 'serve', label: 'Serve cup', clip: 'carry-tray', propKind: 'plate-utensil', foley: 'clink', vfx: 'shimmer', minutes: 2 },
      ];
    case 'desk':
      return [
        {
          id: 'focus',
          label: label ? `Work: ${label}` : 'Focus at desk',
          clip: 'type-desk',
          propKind: 'desk-study',
          foley: 'craft-tap',
          vfx: 'none',
          minutes: 15,
        },
      ];
    case 'workout':
      return [
        { id: 'warmup', label: 'Warm up', clip: 'sit-lean', propKind: 'mat', foley: 'craft-tap', vfx: 'none', minutes: 5 },
        { id: 'train', label: 'Active set', clip: 'carry-tray', propKind: 'barbell', foley: 'complete', vfx: 'shimmer', minutes: 15 },
      ];
    case 'tidy':
      return [
        { id: 'sweep', label: 'Sweep & gather clutter', clip: 'sweep-floor', propKind: 'broom', foley: 'broom-sweep', vfx: 'none', minutes: 6 },
        { id: 'straighten', label: 'Straighten room', clip: 'fold-laundry', propKind: 'broom', foley: 'complete', vfx: 'shimmer', minutes: 4 },
      ];
    case 'minigame':
    default:
      return [{ id: 'play', label: label ?? 'Interact', clip: 'craft-hammer', foley: 'complete', vfx: 'shimmer', minutes: 10 }];
  }
}

/** Start a deterministic live interaction session via permanent `world.interact.session`. */
export function startLiveInteraction(game: Game, opts: StartLiveInteractionOpts): LiveInteractionSession {
  const actorId = opts.actorId ?? game.player.id;
  const actor = game.world.characters[actorId];
  const placeId = opts.placeId ?? actor?.location ?? game.player.location;
  const steps = opts.steps && opts.steps.length > 0 ? opts.steps.map((s) => ({ ...s })) : defaultStepsForStation(opts.stationKind, opts.label);
  const session: LiveInteractionSession = {
    id: `live:${actorId}:${opts.stationId}:${game.world.time}`,
    actorId,
    stationKind: opts.stationKind,
    stationId: opts.stationId,
    label: opts.label,
    placeId,
    ...(opts.roomId ? { roomId: opts.roomId } : {}),
    focusCamera: opts.focusCamera ?? shouldFocusCameraForStation(opts.stationKind),
    ...(opts.firstPerson !== undefined ? { firstPerson: opts.firstPerson } : autoFpvOf(game) ? { firstPerson: true } : {}),
    x: Number(opts.x ?? 0),
    y: Number(opts.y ?? 0),
    z: Number(opts.z ?? 0),
    ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
    steps,
    stepIndex: 0,
    progress: 0,
    startedAt: game.world.time,
    ...(opts.companionIds?.length ? { companionIds: [...opts.companionIds] } : {}),
    ...(opts.meta ? { meta: { ...opts.meta } } : {}),
  };
  game.emit('world.interact.session', { session });
  return session;
}

/** Advance one step (or finish all remaining steps), pruning the flag cleanly upon completion. */
export function advanceLiveInteraction(game: Game, actorId: Id = game.player.id, opts?: { finishAll?: boolean }): AdvanceLiveInteractionResult {
  const cur = liveInteractionOf(game.world, actorId);
  if (!cur) return { done: true, step: null, completedMinutes: 0, session: null };

  const currentStep = cur.steps[cur.stepIndex] ?? null;
  if (opts?.finishAll || cur.stepIndex + 1 >= cur.steps.length) {
    const remaining = cur.steps.slice(cur.stepIndex);
    const completedMinutes = remaining.reduce((sum, s) => sum + Math.max(0, s.minutes), 0);
    game.emit('world.interact.cancel', { actorId });
    return { done: true, step: currentStep, completedMinutes, session: null };
  }

  const nextIndex = cur.stepIndex + 1;
  const progress = Math.round((nextIndex / Math.max(1, cur.steps.length)) * 100) / 100;
  game.emit('world.interact.step', { actorId, stepIndex: nextIndex, progress });
  const nextSession = liveInteractionOf(game.world, actorId);
  return {
    done: false,
    step: nextSession?.steps[nextIndex] ?? null,
    completedMinutes: currentStep?.minutes ?? 0,
    session: nextSession,
  };
}

/** Cancel and prune an actor's active live interaction session cleanly. */
export function cancelLiveInteraction(game: Game, actorId: Id = game.player.id): void {
  if (!liveInteractionOf(game.world, actorId)) return;
  game.emit('world.interact.cancel', { actorId });
}

export function registerLiveInteractions(api: ModApi): void {
  api.worldOption({
    id: INTERACTION_MODE_OPTION,
    anytime: true,
    label: 'Interaction mode',
    type: 'select',
    default: 'live',
    description:
      'Live In-World animates daily interactions directly in 2D/2.5D/3D. Classic Panel keeps modal minigames. Quick Auto completes stations immediately.',
    options: [
      { value: 'live', label: 'Live In-World (default)' },
      { value: 'classic', label: 'Classic Panel' },
      { value: 'quick', label: 'Quick Auto' },
    ],
  });

  api.worldOption({
    id: INTERACTION_AUTO_FPV_OPTION,
    anytime: true,
    label: 'Auto First-Person POV at stations',
    type: 'boolean',
    default: false,
    description: 'Automatically shift into First-Person POV (hiding only the head so arms and hands stay visible) when starting a live station.',
  });

  api.worldOption({
    id: CARD_PRIVACY_OPTION,
    anytime: true,
    label: 'Held-card privacy',
    type: 'select',
    default: 'off',
    description: 'Protect held cards while streaming, screen-sharing, or playing locally. Hold Space or Peek to reveal temporarily.',
    options: [
      { value: 'off', label: 'Off (show my hand)' },
      { value: 'streamer-blur', label: 'Streamer blur (Hold-to-Peek)' },
      { value: 'hold-peek', label: 'Strict Hold-to-Peek' },
    ],
  });

  api.worldOption({
    id: CARD_CENSOR_STYLE_OPTION,
    anytime: true,
    label: 'Card censor style',
    type: 'select',
    default: 'classic-back',
    description: 'Visual cover used on censored/face-down held cards.',
    options: [
      { value: 'classic-back', label: 'Classic patterned back' },
      { value: 'pixel-blur', label: 'Pixel blur' },
      { value: 'frosted-bar', label: 'Frosted privacy bar' },
      { value: 'custom-pack', label: 'Custom pack texture' },
    ],
  });

  api.event<{ session: LiveInteractionSession }>({
    id: 'world.interact.session',
    reduce(world, d) {
      const next = { ...sessionsMapOf(world), [d.session.actorId]: { ...d.session, steps: d.session.steps.map((s) => ({ ...s })) } };
      world.flags[LIVE_INTERACTIONS_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ actorId: Id; stepIndex: number; progress: number }>({
    id: 'world.interact.step',
    reduce(world, d) {
      const prev = sessionsMapOf(world);
      const cur = prev[d.actorId];
      if (!cur) return;
      const next = {
        ...prev,
        [d.actorId]: { ...cur, stepIndex: Math.max(0, Math.min(cur.steps.length - 1, d.stepIndex)), progress: Math.max(0, Math.min(1, d.progress)) },
      };
      world.flags[LIVE_INTERACTIONS_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ actorId: Id; firstPerson: boolean }>({
    id: 'world.interact.pov',
    reduce(world, d) {
      const prev = sessionsMapOf(world);
      const cur = prev[d.actorId];
      if (!cur) return;
      const updated = { ...cur };
      if (d.firstPerson) updated.firstPerson = true;
      else delete updated.firstPerson;
      world.flags[LIVE_INTERACTIONS_FLAG] = { ...prev, [d.actorId]: updated } as unknown as Json;
    },
  });

  api.event<{ actorId: Id }>({
    id: 'world.interact.cancel',
    reduce(world, d) {
      const prev = sessionsMapOf(world);
      if (!(d.actorId in prev)) return;
      const next = { ...prev };
      delete next[d.actorId];
      if (Object.keys(next).length === 0) delete world.flags[LIVE_INTERACTIONS_FLAG];
      else world.flags[LIVE_INTERACTIONS_FLAG] = next as unknown as Json;
    },
  });
}

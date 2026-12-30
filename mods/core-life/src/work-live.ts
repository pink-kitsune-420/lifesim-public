// Live in-world Work, Crafting, Cafe/Shop Counter, Desk & Gym/Hobby stations engine (`work-live`).
// Wires modular `workstations` + `processes` + `job-roles` + `world-verbs` (`hands-on | queued | managed`)
// directly into 2D Side, 2.5D, and 3D views with procedural props, foley, and shift payouts.
// Setting-free, zero cross-mod imports, sparse/pruned flags, and zero `game.rng` mutation.

import type { Game, Id, Json, ModApi, World } from '@lifesim/engine';
import { jobRoleById, jobRolesOf, runJobRoleShift, type JobRoleDef } from './job-roles';
import { pay } from './ledger';
import { cancelLiveInteraction, liveInteractionOf, startLiveInteraction, type LiveInteractionStep } from './live-interactions';
import { economyRealismOf, processById, processesOf, resolveProcessItemId, runProcessBatch, type ProcessDef } from './processes';
import {
  installWorkstation,
  queuePlantProcess,
  tickPlantProduction,
  transferPlantStock,
  workstationOf,
  workshopPlantOf,
  type ModularPlantState,
} from './workstations';
import { resolveWorldProfile } from './world-profile';
import { WORLD_VERBS_REGISTRY, type WorldVerbDef, type WorldVerbPlayMode } from './world-verbs';

export const WORK_LIVE_FLAG = 'workLive';

export type WorkDomain = 'workstation' | 'cafe-bar' | 'desk' | 'workout';
export type CafeMode = 'barista' | 'shop-clerk';
export type DeskMode = 'computer' | 'study' | 'ledger';
export type WorkoutMode = 'weights' | 'yoga' | 'sparring';

export interface WorkEraLabels {
  workstation: string;
  cafe: string;
  drink: string;
  till: string;
  desk: string;
  study: string;
  ledger: string;
  gym: string;
  weights: string;
  yoga: string;
  sparring: string;
}

export interface WorkLiveState {
  actorId: Id;
  placeId: Id;
  roomId?: Id;
  domain: WorkDomain;
  playMode: WorldVerbPlayMode;
  startedAt: number;
  step: number;
  batchesDone: number;
  earnedTotal: number;
  workstationDefId?: Id;
  processId?: Id;
  plantId?: string;
  stockStaged?: boolean;
  cafeMode?: CafeMode;
  drinkKind?: string;
  deskMode?: DeskMode;
  studySkillId?: Id;
  workoutMode?: WorkoutMode;
  repsDone?: number;
  roleId?: Id;
}

export interface WorkStartCoords {
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  roomId?: Id;
}

export interface WorkStepResult {
  done: boolean;
  state: WorkLiveState | null;
  message: string;
  earned?: number;
  produced?: Record<Id, number>;
}

const WORK_VERBS: readonly WorldVerbDef[] = [
  {
    id: 'station.craft-live',
    label: 'Work crafting station',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['workshop', 'station'],
    minutes: 30,
    interruptible: true,
  },
  {
    id: 'station.barista-serve',
    label: 'Tend cafe or shop counter',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['business', 'station'],
    minutes: 20,
    interruptible: true,
  },
  {
    id: 'station.desk-work',
    label: 'Work, study, or balance ledger',
    category: 'Learning',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['surface', 'station'],
    minutes: 25,
    interruptible: true,
  },
  {
    id: 'station.train-live',
    label: 'Train at gym station',
    category: 'Fitness',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['station', 'surface'],
    minutes: 20,
    interruptible: true,
  },
];

function workMapOf(world: World): Record<Id, WorkLiveState> {
  const raw = world.flags[WORK_LIVE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, WorkLiveState>;
}

function writeState(game: Game, state: WorkLiveState): void {
  game.emit('work.live.update', { state: { ...state } });
}

function clearState(game: Game, actorId: Id): void {
  if (workLiveOf(game.world, actorId)) game.emit('work.live.clear', { actorId });
}

function keepFpv(game: Game, actorId: Id): boolean {
  return Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
}

function currentRoomIdOf(game: Game, actorId: Id, explicit?: Id): Id | undefined {
  return explicit ?? workLiveOf(game.world, actorId)?.roomId ?? liveInteractionOf(game.world, actorId)?.roomId;
}

function finishDomain(game: Game, actorId: Id): void {
  clearState(game, actorId);
  if (actorId === game.player.id) cancelLiveInteraction(game, actorId);
}

function addSkillXpIfRegistered(game: Game, actorId: Id, skillId: Id, xp: number): void {
  if (game.content.stats.has(skillId)) {
    game.addStats(actorId, { [skillId]: xp });
  }
}

/** Era-adapted labels for workstations, cafe/shop counters, desks, and gym stations across all 13 packs. */
export function workEraLabelsOf(world: World): WorkEraLabels {
  const kit = String(world.flags.worldKit ?? '');
  const era = resolveWorldProfile(world).eraFamily;
  if (kit === 'primitive' || era === 'medieval' || era === 'arcane') {
    return {
      workstation: 'Forge & Anvil',
      cafe: 'Tavern Tap & Board',
      drink: 'Ale / Warm Brew',
      till: 'Coin Box',
      desk: 'Candlelit Writing Desk',
      study: 'Tome Study',
      ledger: 'Guild Ledger',
      gym: 'Training Yard & Mat',
      weights: 'Heavy Stones',
      yoga: 'Forms & Breath',
      sparring: 'Sparring Post',
    };
  }
  if (era === 'industrial' || kit === 'steampunk' || kit === 'industrial') {
    return {
      workstation: 'Steam Foundry Bench',
      cafe: 'Tea & Coffee Counter',
      drink: 'Pour Tea / Coffee',
      till: 'Brass Till',
      desk: 'Ledger & Typewriter',
      study: 'Drafting Study',
      ledger: 'Factory Ledger',
      gym: 'Gymnasium',
      weights: 'Iron Barbells',
      yoga: 'Calisthenics',
      sparring: 'Boxing Bag',
    };
  }
  if (era === 'scifi' || kit === 'station' || kit === 'sci-fi') {
    return {
      workstation: 'Fabrication Bay',
      cafe: 'Synth-Bar',
      drink: 'Dispense Synth-Cup',
      till: 'Credit Terminal',
      desk: 'Terminal Console',
      study: 'Data Study',
      ledger: 'Manifest Audit',
      gym: 'Zero-G Conditioning Bay',
      weights: 'Resistance Rig',
      yoga: 'Mobility Flow',
      sparring: 'Holo-Bag Drill',
    };
  }
  return {
    workstation: 'Smelter & Workbench',
    cafe: 'Espresso Bar',
    drink: 'Pour Espresso',
    till: 'Register & Tip',
    desk: 'Desk & Computer',
    study: 'Study & Notes',
    ledger: 'Balance Ledger',
    gym: 'Gym & Sparring',
    weights: 'Weights',
    yoga: 'Yoga Flow',
    sparring: 'Sparring Bag',
  };
}

/** Read an actor's active live work/crafting/hobby state, or `null` when idle. */
export function workLiveOf(world: World, actorId: Id): WorkLiveState | null {
  const s = workMapOf(world)[actorId];
  return s && typeof s === 'object' ? s : null;
}

/** List processes matching a workstation's tags (falls back to all refine/fabricate processes). */
export function stationProcessesFor(game: Game, workstationDefId: Id): ProcessDef[] {
  const all = processesOf(game);
  const def = workstationOf(game, workstationDefId);
  if (!def) return all.filter((p) => p.stage === 'refine' || p.stage === 'fabricate');
  const tagSet = new Set(def.tags);
  const matched = all.filter((p) => p.workstationTag && tagSet.has(p.workstationTag));
  return matched.length > 0 ? matched : all.filter((p) => p.stage === 'refine' || p.stage === 'fabricate');
}

/** Resolve the best matching `JobRoleDef` for a live work domain. */
export function workRoleForDomain(game: Game, domain: WorkDomain): JobRoleDef | null {
  const all = jobRolesOf(game);
  if (domain === 'workstation') return all.find((r) => r.id === 'role.workshop-smith') ?? all[0] ?? null;
  if (domain === 'cafe-bar') return all.find((r) => r.id === 'role.market-steward') ?? all[0] ?? null;
  if (domain === 'desk') return all.find((r) => r.id === 'role.market-steward') ?? all[0] ?? null;
  return all.find((r) => r.id === 'role.site-builder') ?? null;
}

/** Switch live station play mode (`'hands-on' | 'queued' | 'managed'`). */
export function setWorkPlayMode(game: Game, actorId: Id, playMode: WorldVerbPlayMode): WorkLiveState | null {
  const cur = workLiveOf(game.world, actorId);
  if (!cur) return null;
  const next: WorkLiveState = { ...cur, playMode };
  writeState(game, next);
  return next;
}

/** Bind any `JobRoleDef` to the active live work session. */
export function setWorkRole(game: Game, actorId: Id, roleId: Id): WorkLiveState | null {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || !jobRoleById(game, roleId)) return null;
  const next: WorkLiveState = { ...cur, roleId };
  writeState(game, next);
  return next;
}

// ---- 1. Modular Workstations ------------------------------------------------------------------

function workstationSteps(labels: WorkEraLabels, defLabel: string): LiveInteractionStep[] {
  return [
    {
      id: 'stage',
      label: `Stage stock (${defLabel})`,
      clip: 'reach-shelf',
      propKind: 'workstation-forge',
      foley: 'craft-tap',
      vfx: 'none',
      minutes: 4,
    },
    {
      id: 'work',
      label: `Work ${labels.workstation.toLowerCase()}`,
      clip: 'hammer-forge',
      propKind: 'workstation-forge',
      foley: 'anvil-strike',
      vfx: 'sparks',
      minutes: 16,
    },
    { id: 'finish', label: 'Collect batch', clip: 'carry-tray', propKind: 'workstation-forge', foley: 'complete', vfx: 'shimmer', minutes: 5 },
  ];
}

function ensureLocalPlant(game: Game, placeId: Id, workstationDefId: Id, ownerId: Id): { plant: ModularPlantState; stationUid: string } {
  const plantId = `live-plant:${placeId}`;
  const existing = workshopPlantOf(game.world, plantId);
  if (existing) {
    const match = existing.stations.find((s) => s.defId === workstationDefId);
    if (match) return { plant: existing, stationUid: match.uid };
    const installed = installWorkstation(game, { plantId, placeId, defId: workstationDefId, ownerId, ventInstalled: true });
    return { plant: workshopPlantOf(game.world, plantId)!, stationUid: installed.stationUid ?? existing.stations[0]!.uid };
  }
  const installed = installWorkstation(game, { plantId, placeId, defId: workstationDefId, ownerId, ventInstalled: true });
  const created = workshopPlantOf(game.world, plantId)!;
  return { plant: created, stationUid: installed.stationUid ?? created.stations[0]!.uid };
}

export function startWorkstationLive(
  game: Game,
  actorId: Id = game.player.id,
  opts: WorkStartCoords & { workstationDefId?: Id; processId?: Id; playMode?: WorldVerbPlayMode } = {},
): WorkLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = workEraLabelsOf(game.world);
  const wsId = opts.workstationDefId ?? (workstationOf(game, 'ws.smelter') ? 'ws.smelter' : 'ws.assembly-bench');
  const def = workstationOf(game, wsId);
  const procs = stationProcessesFor(game, wsId);
  const procId = opts.processId ?? procs[0]?.id;
  const role = workRoleForDomain(game, 'workstation');
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: WorkLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'workstation',
    playMode: opts.playMode ?? 'hands-on',
    startedAt: game.world.time,
    step: 0,
    batchesDone: 0,
    earnedTotal: 0,
    workstationDefId: wsId,
    ...(procId ? { processId: procId } : {}),
    plantId: `live-plant:${placeId}`,
    stockStaged: false,
    ...(role ? { roleId: role.id } : {}),
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'workstation',
      stationId: `${placeId}:workstation`,
      label: def?.label ?? labels.workstation,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: true,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: workstationSteps(labels, def?.label ?? labels.workstation),
    });
  }
  return state;
}

export function selectWorkstationDef(game: Game, actorId: Id, defId: Id): WorkLiveState | null {
  const cur = workLiveOf(game.world, actorId);
  const def = workstationOf(game, defId);
  if (!cur || cur.domain !== 'workstation' || !def) return null;
  const procs = stationProcessesFor(game, defId);
  const next: WorkLiveState = {
    ...cur,
    workstationDefId: defId,
    processId: procs[0]?.id,
    stockStaged: false,
    step: 0,
  };
  writeState(game, next);
  return next;
}

export function selectWorkstationProcess(game: Game, actorId: Id, processId: Id): WorkLiveState | null {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'workstation' || !processById(game, processId)) return null;
  const next: WorkLiveState = { ...cur, processId, stockStaged: false };
  writeState(game, next);
  return next;
}

export function stageWorkstationStock(game: Game, actorId: Id = game.player.id): WorkStepResult {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'workstation') return { done: false, state: null, message: 'No active workstation.' };
  const wsId = cur.workstationDefId ?? 'ws.assembly-bench';
  const { plant } = ensureLocalPlant(game, cur.placeId, wsId, actorId);
  const proc = cur.processId ? processById(game, cur.processId) : stationProcessesFor(game, wsId)[0];
  const actor = game.world.characters[actorId];
  const cozy = economyRealismOf(game) === 'cozy';

  if (proc && actor) {
    for (const io of proc.inputs) {
      const itemId = resolveProcessItemId(game, io);
      if (!itemId) continue;
      const haveInv = actor.inventory[itemId] ?? 0;
      const need = Math.max(0, io.qty - (plant.stock[itemId] ?? 0));
      if (need > 0 && haveInv > 0) {
        transferPlantStock(game, plant.id, itemId, Math.min(need, haveInv), actorId);
      } else if (need > 0 && cozy) {
        game.emit('world.plant.stock', { plantId: plant.id, itemId, delta: need });
      }
    }
  }
  const updated: WorkLiveState = { ...cur, plantId: plant.id, stockStaged: true, step: Math.max(cur.step, 1) };
  writeState(game, updated);
  return { done: false, state: updated, message: 'Raw stock staged on the workbench.' };
}

export function stepWorkstationLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): WorkStepResult {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'workstation') return { done: true, state: null, message: '' };
  const wsId = cur.workstationDefId ?? 'ws.assembly-bench';
  const proc = cur.processId ? processById(game, cur.processId) : stationProcessesFor(game, wsId)[0];

  if (cur.playMode === 'managed') {
    const roleId = cur.roleId ?? workRoleForDomain(game, 'workstation')?.id ?? 'role.workshop-smith';
    const res = runJobRoleShift(game, { actorId, roleId, playMode: 'managed', advanceTime: true });
    finishDomain(game, actorId);
    return { done: true, state: null, earned: res.grossPay, message: res.notice };
  }

  if (cur.playMode === 'queued' && proc) {
    stageWorkstationStock(game, actorId);
    const { plant, stationUid } = ensureLocalPlant(game, cur.placeId, wsId, actorId);
    queuePlantProcess(game, plant.id, stationUid, proc.id, 1);
    const ticked = tickPlantProduction(game, plant.id, proc.minutes + 15);
    addSkillXpIfRegistered(game, actorId, 'skill.making', 2.5);
    game.advance(10);
    const msg =
      ticked.batchesCompleted > 0
        ? `Queued & completed ${ticked.batchesCompleted} batch of ${proc.label}.`
        : (ticked.haltedByUtility ?? `Queued ${proc.label} on the station.`);
    game.narrate(msg, 'info');
    finishDomain(game, actorId);
    return { done: true, state: null, produced: ticked.produced, message: msg };
  }

  // Hands-on 3-step loop: Stage -> Work -> Collect
  if (!opts?.finish && cur.step === 0) {
    const staged = stageWorkstationStock(game, actorId);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: 1, progress: 0.34 });
    }
    return staged;
  }
  if (!opts?.finish && cur.step === 1) {
    const updated: WorkLiveState = { ...cur, step: 2 };
    writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: 2, progress: 0.67 });
    }
    return { done: false, state: updated, message: 'Shaping and finishing the workpiece…' };
  }

  let produced: Record<Id, number> = {};
  let earned = 0;
  let message = 'Finished crafting batch.';
  if (proc) {
    const res = runProcessBatch(game, proc.id, {
      actorId,
      placeId: cur.placeId,
      batches: 1,
      ignoreTools: true,
      ventInstalled: true,
    });
    if (res.ok) {
      produced = res.produced;
      message = `Crafted ${proc.label} cleanly.`;
    } else if (economyRealismOf(game) === 'cozy') {
      earned = 12;
      pay(game, actorId, earned, { with: 'Workshop', category: 'work', note: proc.label });
      message = `Completed practice craft for ${proc.label} (+€${earned}).`;
    } else {
      message = res.reason ?? 'Missing materials for this batch.';
    }
  }
  addSkillXpIfRegistered(game, actorId, 'skill.making', 3);
  game.advance(15);
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, earned, produced, message };
}

// ---- 2. Cafe / Barista & Shop Counter ---------------------------------------------------------

function cafeSteps(mode: CafeMode, labels: WorkEraLabels): LiveInteractionStep[] {
  if (mode === 'shop-clerk') {
    return [
      { id: 'stock', label: 'Restock counter', clip: 'reach-shelf', propKind: 'espresso-bar', foley: 'craft-tap', vfx: 'none', minutes: 5 },
      { id: 'assist', label: 'Assist patron', clip: 'carry-tray', propKind: 'espresso-bar', foley: 'clink', vfx: 'none', minutes: 8 },
      { id: 'till', label: labels.till, clip: 'carry-tray', propKind: 'espresso-bar', foley: 'register-chime', vfx: 'shimmer', minutes: 7 },
    ];
  }
  return [
    { id: 'pour', label: labels.drink, clip: 'pour-drink', propKind: 'espresso-bar', foley: 'espresso-steam', vfx: 'steam', minutes: 5 },
    { id: 'serve', label: 'Hand across counter', clip: 'carry-tray', propKind: 'espresso-bar', foley: 'clink', vfx: 'none', minutes: 8 },
    { id: 'till', label: labels.till, clip: 'carry-tray', propKind: 'espresso-bar', foley: 'register-chime', vfx: 'shimmer', minutes: 7 },
  ];
}

export function startCafeBarLive(
  game: Game,
  actorId: Id = game.player.id,
  opts: WorkStartCoords & { mode?: CafeMode; playMode?: WorldVerbPlayMode } = {},
): WorkLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = workEraLabelsOf(game.world);
  const mode: CafeMode = opts.mode ?? 'barista';
  const role = workRoleForDomain(game, 'cafe-bar');
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: WorkLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'cafe-bar',
    playMode: opts.playMode ?? 'hands-on',
    startedAt: game.world.time,
    step: 0,
    batchesDone: 0,
    earnedTotal: 0,
    cafeMode: mode,
    drinkKind: mode === 'barista' ? labels.drink : 'Order',
    ...(role ? { roleId: role.id } : {}),
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'cafe-bar',
      stationId: `${placeId}:cafe-bar`,
      label: mode === 'shop-clerk' ? 'Shop Clerk Counter' : labels.cafe,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: true,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: cafeSteps(mode, labels),
    });
  }
  return state;
}

export function setCafeMode(game: Game, actorId: Id, mode: CafeMode): WorkLiveState | null {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'cafe-bar') return null;
  const labels = workEraLabelsOf(game.world);
  const next: WorkLiveState = { ...cur, cafeMode: mode, drinkKind: mode === 'barista' ? labels.drink : 'Order', step: 0 };
  writeState(game, next);
  if (actorId === game.player.id) {
    const live = liveInteractionOf(game.world, actorId);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'cafe-bar',
      stationId: live?.stationId ?? `${cur.placeId}:cafe-bar`,
      label: mode === 'shop-clerk' ? 'Shop Clerk Counter' : labels.cafe,
      placeId: cur.placeId,
      ...(cur.roomId ? { roomId: cur.roomId } : {}),
      focusCamera: true,
      firstPerson: Boolean(live?.firstPerson),
      x: live?.x ?? 0,
      y: live?.y ?? 0,
      z: live?.z ?? 0,
      ...(live?.yaw !== undefined ? { yaw: live.yaw } : {}),
      steps: cafeSteps(mode, labels),
    });
  }
  return next;
}

export function stepCafeBarLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): WorkStepResult {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'cafe-bar') return { done: true, state: null, message: '' };
  const mode = cur.cafeMode ?? 'barista';

  if (cur.playMode === 'managed') {
    const roleId = cur.roleId ?? workRoleForDomain(game, 'cafe-bar')?.id ?? 'role.market-steward';
    const res = runJobRoleShift(game, { actorId, roleId, playMode: 'managed', advanceTime: true });
    finishDomain(game, actorId);
    return { done: true, state: null, earned: res.grossPay, message: res.notice };
  }

  const nextStep = opts?.finish ? 3 : cur.step + 1;
  if (nextStep < 3) {
    const updated: WorkLiveState = { ...cur, step: nextStep };
    writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: nextStep, progress: Math.round((nextStep / 3) * 100) / 100 });
    }
    return { done: false, state: updated, message: nextStep === 1 ? 'Order handed across the counter.' : 'Ringing up the patron…' };
  }

  const earned = mode === 'barista' ? 18 : 16;
  pay(game, actorId, earned, { with: game.world.places[cur.placeId]?.name ?? 'Counter', category: 'work', note: 'Counter shift' });
  addSkillXpIfRegistered(game, actorId, 'skill.charisma', 2);
  if (mode === 'barista') addSkillXpIfRegistered(game, actorId, 'skill.cooking', 1.5);
  game.advance(20);
  const message =
    mode === 'barista'
      ? `Served fresh drinks and rang up patrons (+€${earned} incl. tips).`
      : `Completed counter shift and balanced the till (+€${earned}).`;
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, earned, message };
}

// ---- 3. Desk Computer / Study / Ledger --------------------------------------------------------

function deskSteps(mode: DeskMode, labels: WorkEraLabels): LiveInteractionStep[] {
  const lbl = mode === 'study' ? labels.study : mode === 'ledger' ? labels.ledger : labels.desk;
  return [
    { id: 'focus', label: lbl, clip: 'type-desk', propKind: 'desk-terminal', foley: 'key-clack', vfx: 'none', minutes: 12 },
    { id: 'wrap', label: 'Save & file notes', clip: 'type-desk', propKind: 'desk-terminal', foley: 'complete', vfx: 'shimmer', minutes: 8 },
  ];
}

export function startDeskLive(
  game: Game,
  actorId: Id = game.player.id,
  opts: WorkStartCoords & { mode?: DeskMode; studySkillId?: Id; playMode?: WorldVerbPlayMode } = {},
): WorkLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = workEraLabelsOf(game.world);
  const mode: DeskMode = opts.mode ?? 'computer';
  const role = workRoleForDomain(game, 'desk');
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: WorkLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'desk',
    playMode: opts.playMode ?? 'hands-on',
    startedAt: game.world.time,
    step: 0,
    batchesDone: 0,
    earnedTotal: 0,
    deskMode: mode,
    studySkillId: opts.studySkillId ?? 'skill.making',
    ...(role ? { roleId: role.id } : {}),
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'desk',
      stationId: `${placeId}:desk`,
      label: mode === 'study' ? labels.study : mode === 'ledger' ? labels.ledger : labels.desk,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: true,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: deskSteps(mode, labels),
    });
  }
  return state;
}

export function setDeskMode(game: Game, actorId: Id, mode: DeskMode): WorkLiveState | null {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'desk') return null;
  const labels = workEraLabelsOf(game.world);
  const next: WorkLiveState = { ...cur, deskMode: mode, step: 0 };
  writeState(game, next);
  if (actorId === game.player.id) {
    const live = liveInteractionOf(game.world, actorId);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'desk',
      stationId: live?.stationId ?? `${cur.placeId}:desk`,
      label: mode === 'study' ? labels.study : mode === 'ledger' ? labels.ledger : labels.desk,
      placeId: cur.placeId,
      ...(cur.roomId ? { roomId: cur.roomId } : {}),
      focusCamera: true,
      firstPerson: Boolean(live?.firstPerson),
      x: live?.x ?? 0,
      y: live?.y ?? 0,
      z: live?.z ?? 0,
      ...(live?.yaw !== undefined ? { yaw: live.yaw } : {}),
      steps: deskSteps(mode, labels),
    });
  }
  return next;
}

export function stepDeskLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): WorkStepResult {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'desk') return { done: true, state: null, message: '' };
  const mode = cur.deskMode ?? 'computer';

  if (cur.playMode !== 'managed' && !opts?.finish && cur.step === 0) {
    const updated: WorkLiveState = { ...cur, step: 1 };
    writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: 1, progress: 0.5 });
    }
    return { done: false, state: updated, message: mode === 'study' ? 'Absorbing notes steadily.' : 'Working through tasks.' };
  }

  let earned = 0;
  let message = 'Session complete.';
  if (mode === 'computer') {
    earned = 20;
    pay(game, actorId, earned, { with: 'Remote task', category: 'work', note: 'Desk work' });
    addSkillXpIfRegistered(game, actorId, 'skill.charisma', 1.5);
    message = `Finished desk work block (+€${earned}).`;
  } else if (mode === 'ledger') {
    addSkillXpIfRegistered(game, actorId, 'skill.charisma', 2.5);
    message = 'Accounts balanced and ledgers updated cleanly.';
  } else {
    const skillId = cur.studySkillId ?? 'skill.making';
    addSkillXpIfRegistered(game, actorId, skillId, 4);
    game.addStats(actorId, { 'need.fun': 4 });
    message = `Completed focused study session (${skillId.replace(/^skill\./, '')} XP gained).`;
  }
  game.advance(20);
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, earned, message };
}

// ---- 4. Gym / Yoga / Sparring -----------------------------------------------------------------

function workoutSteps(mode: WorkoutMode, labels: WorkEraLabels): LiveInteractionStep[] {
  const clip = mode === 'yoga' ? 'yoga-flow' : mode === 'sparring' ? 'spar-punch' : 'barbell-lift';
  const propKind = mode === 'yoga' ? 'yoga-aura' : mode === 'sparring' ? 'heavy-bag' : 'barbell';
  const lbl = mode === 'yoga' ? labels.yoga : mode === 'sparring' ? labels.sparring : labels.weights;
  return [
    { id: 'warmup', label: `Warm up (${lbl})`, clip, propKind, foley: 'gym-rep', vfx: 'none', minutes: 6 },
    { id: 'set', label: `Active set (${lbl})`, clip, propKind, foley: 'gym-rep', vfx: 'shimmer', minutes: 14 },
  ];
}

export function startWorkoutLive(
  game: Game,
  actorId: Id = game.player.id,
  opts: WorkStartCoords & { mode?: WorkoutMode; playMode?: WorldVerbPlayMode } = {},
): WorkLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = workEraLabelsOf(game.world);
  const mode: WorkoutMode = opts.mode ?? 'weights';
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: WorkLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'workout',
    playMode: opts.playMode ?? 'hands-on',
    startedAt: game.world.time,
    step: 0,
    batchesDone: 0,
    earnedTotal: 0,
    workoutMode: mode,
    repsDone: 0,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'workout',
      stationId: `${placeId}:workout`,
      label: labels.gym,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: false,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: workoutSteps(mode, labels),
    });
  }
  return state;
}

export function setWorkoutMode(game: Game, actorId: Id, mode: WorkoutMode): WorkLiveState | null {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'workout') return null;
  const labels = workEraLabelsOf(game.world);
  const next: WorkLiveState = { ...cur, workoutMode: mode, step: 0 };
  writeState(game, next);
  if (actorId === game.player.id) {
    const live = liveInteractionOf(game.world, actorId);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'workout',
      stationId: live?.stationId ?? `${cur.placeId}:workout`,
      label: labels.gym,
      placeId: cur.placeId,
      ...(cur.roomId ? { roomId: cur.roomId } : {}),
      focusCamera: false,
      firstPerson: Boolean(live?.firstPerson),
      x: live?.x ?? 0,
      y: live?.y ?? 0,
      z: live?.z ?? 0,
      ...(live?.yaw !== undefined ? { yaw: live.yaw } : {}),
      steps: workoutSteps(mode, labels),
    });
  }
  return next;
}

export function stepWorkoutLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): WorkStepResult {
  const cur = workLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'workout') return { done: true, state: null, message: '' };
  const mode = cur.workoutMode ?? 'weights';
  const nextReps = (cur.repsDone ?? 0) + 5;

  if (cur.playMode !== 'managed' && !opts?.finish && cur.step === 0) {
    const updated: WorkLiveState = { ...cur, step: 1, repsDone: nextReps };
    writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: 1, progress: 0.5 });
    }
    return { done: false, state: updated, message: `Warm-up done (${nextReps} reps). Starting main set.` };
  }

  addSkillXpIfRegistered(game, actorId, 'skill.fitness', mode === 'yoga' ? 2.5 : 4);
  if (mode === 'yoga') {
    game.addStats(actorId, { 'need.fun': 12, 'need.energy': 6 });
  } else {
    game.addStats(actorId, { 'need.fun': 8, 'need.energy': -6 });
  }
  game.advance(20);
  const message =
    mode === 'yoga'
      ? 'Calm breathing and stretching leave you centered and loose.'
      : mode === 'sparring'
        ? 'Crisp rounds on the bag — great cardio and focus.'
        : 'Strong set completed — fitness improved.';
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, message };
}

/** Cancel and prune an actor's active live work/crafting/hobby session cleanly. */
export function cancelWorkLive(game: Game, actorId: Id = game.player.id): void {
  clearState(game, actorId);
}

export function registerWorkLive(api: ModApi): void {
  const verbs = api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
  for (const v of WORK_VERBS) verbs.add(v);

  api.event<{ state: WorkLiveState }>({
    id: 'work.live.update',
    reduce(world, d) {
      const next = { ...workMapOf(world), [d.state.actorId]: { ...d.state } };
      world.flags[WORK_LIVE_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ actorId: Id }>({
    id: 'work.live.clear',
    reduce(world, d) {
      const prev = workMapOf(world);
      if (!(d.actorId in prev)) return;
      const next = { ...prev };
      delete next[d.actorId];
      if (Object.keys(next).length === 0) delete world.flags[WORK_LIVE_FLAG];
      else world.flags[WORK_LIVE_FLAG] = next as unknown as Json;
    },
  });
}

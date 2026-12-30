// Composable modular jobs (`job-roles`) and shared player/NPC living workforce runner.
// Unifies employment shifts, freelance gigs, business staffing, and construction crews into reusable
// `WorldVerb` task blocks — setting-free, zero cross-mod imports, and zero `game.rng` mutation.

import { ADULT_AGE, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { MONEY, pay } from './ledger';
import { diceFor } from './lines';
import { sandboxRulesOf } from './sandbox-rules';
import { resolveWorldProfile } from './world-profile';
import { WORLD_VERBS_REGISTRY, type WorldVerbDef, type WorldVerbPlayMode } from './world-verbs';

export const JOB_ROLES_REGISTRY = 'job-roles';
export const CUSTOM_JOB_ROLES_FLAG = 'customJobRoles';
export const WORKFORCE_STATE_FLAG = 'jobWorkforce';

export type JobEmploymentMode = 'shift' | 'freelance' | 'owner';
export type JobRoleSource = 'registry' | 'custom' | 'work-shim' | 'industry-shim' | 'building-shim';

export interface JobTaskBlock {
  id: Id;
  label: string;
  verbId: Id;
  minutes: number;
  skillId?: Id;
  weight?: number;
  plantProcessId?: Id;
}

export interface JobRoleDef {
  id: Id;
  title: string;
  description?: string;
  source?: JobRoleSource;
  employmentModes: readonly JobEmploymentMode[];
  playModes: readonly WorldVerbPlayMode[];
  tasks: readonly JobTaskBlock[];
  wagePerHour: number;
  freelancePay?: number;
  ownerMarginPct?: number;
  shiftWindow?: { days: number[]; from: number; to: number };
  requiredTools?: readonly Id[];
  requiredSkills?: Record<Id, number>;
  workplaceId?: Id;
  eraTags?: readonly string[];
  hireSlots?: number;
}

export interface WorkforceAssignment {
  actorId: Id;
  roleId: Id;
  employmentMode: JobEmploymentMode;
  playMode: WorldVerbPlayMode;
  employerId?: Id;
  wagePerHour: number;
  hiredAt: number;
  shiftsCompleted: number;
  totalEarned: number;
  lastShiftAt?: number;
}

export interface WorkforceState {
  assignments: Record<Id, WorkforceAssignment>;
  totalShiftsRun: number;
  lastTickAt: number;
}

export interface JobShiftResult {
  ok: boolean;
  roleId: Id;
  actorId: Id;
  employmentMode: JobEmploymentMode;
  playMode: WorldVerbPlayMode;
  minutes: number;
  grossPay: number;
  tasksRun: string[];
  xpAwarded: Record<Id, number>;
  notice: string;
}

export interface CreateCustomJobRoleDraft {
  id?: Id;
  title: string;
  description?: string;
  employmentModes?: readonly JobEmploymentMode[];
  playModes?: readonly WorldVerbPlayMode[];
  tasks: readonly JobTaskBlock[];
  wagePerHour: number;
  freelancePay?: number;
  ownerMarginPct?: number;
  requiredTools?: readonly Id[];
  requiredSkills?: Record<Id, number>;
  workplaceId?: Id;
  eraTags?: readonly string[];
  hireSlots?: number;
}

interface DuckWorkJob {
  id: Id;
  title: string;
  placeId: Id;
  wagePerHour: number;
  shifts?: { days: number[]; from: number; to: number }[];
  skill?: string;
  description?: string;
  posts?: number;
}

interface DuckBusiness {
  id: Id;
  name?: string;
  placeId?: Id;
  era?: string;
}

interface DuckHouse {
  id: Id;
  name?: string;
  stage?: string;
  done?: boolean;
  progress?: number;
  placeId?: Id;
}

const EMPTY_WORKFORCE: WorkforceState = { assignments: {}, totalShiftsRun: 0, lastTickAt: 0 };

const round2 = (n: number) => Math.round(n * 100) / 100;
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);

export const CORE_JOB_ROLES: readonly JobRoleDef[] = [
  {
    id: 'role.quarry-miner',
    title: 'Excavation / Quarry Crew',
    description: 'Dig strata seams, shore tunnels, and haul excavated spoils.',
    source: 'registry',
    employmentModes: ['shift', 'freelance', 'owner'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'dig', label: 'Dig face', verbId: 'interact.land', minutes: 45, skillId: 'skill.fitness', weight: 1.2 },
      { id: 'shore', label: 'Shore tunnel', verbId: 'machine.dig', minutes: 30, skillId: 'skill.making', weight: 1.0 },
      { id: 'haul', label: 'Haul spoil', verbId: 'interact.vehicle', minutes: 45, skillId: 'skill.fitness', weight: 1.0 },
    ],
    wagePerHour: 18,
    freelancePay: 44,
    ownerMarginPct: 0.25,
    shiftWindow: { days: [0, 1, 2, 3, 4], from: 420, to: 840 },
    hireSlots: 4,
  },
  {
    id: 'role.workshop-smith',
    title: 'Workshop Artisan',
    description: 'Refine raw stock, craft assemblies, and maintain workstations.',
    source: 'registry',
    employmentModes: ['shift', 'freelance', 'owner'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'refine', label: 'Refine stock', verbId: 'interact.workshop', minutes: 45, skillId: 'skill.making', weight: 1.1 },
      { id: 'craft', label: 'Craft parts', verbId: 'interact.workshop', minutes: 45, skillId: 'skill.making', weight: 1.2 },
      { id: 'maintain', label: 'Maintain bench', verbId: 'interact.station', minutes: 30, skillId: 'skill.making', weight: 0.8 },
    ],
    wagePerHour: 20,
    freelancePay: 48,
    ownerMarginPct: 0.28,
    shiftWindow: { days: [0, 1, 2, 3, 4], from: 540, to: 1020 },
    hireSlots: 3,
  },
  {
    id: 'role.site-builder',
    title: 'Construction Builder',
    description: 'Grade plots, frame structures, and finish roofs and fixtures.',
    source: 'registry',
    employmentModes: ['shift', 'freelance', 'owner'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'grade', label: 'Grade plot', verbId: 'machine.pour', minutes: 30, skillId: 'skill.fitness', weight: 1.0 },
      { id: 'frame', label: 'Frame walls', verbId: 'interact.house', minutes: 60, skillId: 'skill.making', weight: 1.3 },
      { id: 'finish', label: 'Finish trim', verbId: 'machine.crane', minutes: 30, skillId: 'skill.making', weight: 1.0 },
    ],
    wagePerHour: 22,
    freelancePay: 52,
    ownerMarginPct: 0.3,
    shiftWindow: { days: [0, 1, 2, 3, 4], from: 480, to: 960 },
    hireSlots: 5,
  },
  {
    id: 'role.freight-hauler',
    title: 'Freight & Supply Hauler',
    description: 'Load cargo beds, run regional freight routes, and complete deliveries.',
    source: 'registry',
    employmentModes: ['shift', 'freelance', 'owner'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'load', label: 'Load cargo', verbId: 'deck.hitch', minutes: 20, skillId: 'skill.fitness', weight: 0.9 },
      { id: 'transport', label: 'Run route', verbId: 'atlas.travel-region', minutes: 60, weight: 1.3 },
      { id: 'deliver', label: 'Deliver manifest', verbId: 'interact.caravan', minutes: 25, skillId: 'skill.charisma', weight: 1.0 },
    ],
    wagePerHour: 19,
    freelancePay: 45,
    ownerMarginPct: 0.22,
    shiftWindow: { days: [0, 1, 2, 3, 4, 5], from: 480, to: 960 },
    hireSlots: 4,
  },
  {
    id: 'role.market-steward',
    title: 'Shop & Market Clerk',
    description: 'Stock shelves, serve customers, and balance daily trade ledgers.',
    source: 'registry',
    employmentModes: ['shift', 'owner'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'stock', label: 'Stock shelves', verbId: 'interact.business', minutes: 30, weight: 0.9 },
      { id: 'serve', label: 'Serve patrons', verbId: 'interact.person', minutes: 60, skillId: 'skill.charisma', weight: 1.2 },
      { id: 'ledger', label: 'Balance ledger', verbId: 'cat.bank', minutes: 30, skillId: 'skill.charisma', weight: 1.0 },
    ],
    wagePerHour: 15,
    ownerMarginPct: 0.25,
    shiftWindow: { days: [0, 1, 2, 3, 4, 5], from: 540, to: 1080 },
    hireSlots: 3,
  },
  {
    id: 'role.utility-tech',
    title: 'Repair & Utility Technician',
    description: 'Inspect mains, restore power/water/gas faults, and verify safety.',
    source: 'registry',
    employmentModes: ['shift', 'freelance'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'inspect', label: 'Inspect lines', verbId: 'interact.pole', minutes: 30, skillId: 'skill.making', weight: 1.0 },
      { id: 'repair', label: 'Repair fault', verbId: 'interact.plumbing', minutes: 45, skillId: 'skill.making', weight: 1.3 },
      { id: 'test', label: 'Test pressure', verbId: 'interact.gas-valve', minutes: 25, skillId: 'skill.making', weight: 0.9 },
    ],
    wagePerHour: 24,
    freelancePay: 56,
    eraTags: ['industrial', 'modern', 'scifi'],
    shiftWindow: { days: [0, 1, 2, 3, 4], from: 480, to: 960 },
    hireSlots: 3,
  },
  {
    id: 'role.field-hand',
    title: 'Field & Foraging Hand',
    description: 'Tend plots, gather wild harvests, and pack crates for market.',
    source: 'registry',
    employmentModes: ['shift', 'freelance'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'tend', label: 'Tend plots', verbId: 'interact.plot', minutes: 40, skillId: 'skill.fitness', weight: 1.0 },
      { id: 'harvest', label: 'Harvest yield', verbId: 'interact.plant', minutes: 40, skillId: 'skill.fitness', weight: 1.1 },
      { id: 'pack', label: 'Pack crates', verbId: 'interact.item', minutes: 25, weight: 0.8 },
    ],
    wagePerHour: 14,
    freelancePay: 32,
    shiftWindow: { days: [0, 1, 2, 3, 4, 5, 6], from: 360, to: 780 },
    hireSlots: 5,
  },
  {
    id: 'role.civic-warden',
    title: 'Civic & Route Steward',
    description: 'Patrol districts, inspect regional roads, and log civic reports.',
    source: 'registry',
    employmentModes: ['shift'],
    playModes: ['hands-on', 'queued', 'managed'],
    tasks: [
      { id: 'patrol', label: 'Patrol district', verbId: 'interact.civic', minutes: 45, skillId: 'skill.fitness', weight: 1.1 },
      { id: 'inspect-route', label: 'Inspect route', verbId: 'atlas.travel-region', minutes: 45, weight: 1.0 },
      { id: 'report', label: 'File report', verbId: 'interact.civic', minutes: 20, skillId: 'skill.charisma', weight: 0.8 },
    ],
    wagePerHour: 17,
    shiftWindow: { days: [0, 1, 2, 3, 4], from: 540, to: 1020 },
    hireSlots: 3,
  },
];

function cloneRole(r: JobRoleDef): JobRoleDef {
  return {
    ...r,
    employmentModes: [...r.employmentModes],
    playModes: [...r.playModes],
    tasks: r.tasks.map((t) => ({ ...t })),
    ...(r.shiftWindow ? { shiftWindow: { days: [...r.shiftWindow.days], from: r.shiftWindow.from, to: r.shiftWindow.to } } : {}),
    ...(r.requiredTools ? { requiredTools: [...r.requiredTools] } : {}),
    ...(r.requiredSkills ? { requiredSkills: { ...r.requiredSkills } } : {}),
    ...(r.eraTags ? { eraTags: [...r.eraTags] } : {}),
  };
}

function customRolesMapOf(world: World): Record<Id, JobRoleDef> {
  const raw = world.flags[CUSTOM_JOB_ROLES_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, JobRoleDef>;
}

/** Read current workforce state without mutating `world`. */
export function workforceStateOf(world: World): WorkforceState {
  const raw = world.flags[WORKFORCE_STATE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_WORKFORCE;
  const st = raw as unknown as WorkforceState;
  if (!st.assignments || typeof st.assignments !== 'object') return EMPTY_WORKFORCE;
  return st;
}

/** Return sorted list of all active workforce assignments. */
export function workforceRosterOf(world: World): WorkforceAssignment[] {
  return Object.values(workforceStateOf(world).assignments).sort((a, b) => a.actorId.localeCompare(b.actorId));
}

/** Automatic non-duplicating shim adapting `mods/work` `'jobs'` registry entries into `JobRoleDef`s. */
export function deriveWorkJobRoles(game: Game): JobRoleDef[] {
  const jobs = game.content.customRegistry<DuckWorkJob>('jobs')?.all() ?? [];
  return jobs
    .filter((j) => j && j.id && j.title)
    .map((j): JobRoleDef => {
      const firstShift = j.shifts?.[0];
      return {
        id: `work:${j.id}`,
        title: j.title,
        ...(j.description ? { description: j.description } : {}),
        source: 'work-shim',
        employmentModes: ['shift'],
        playModes: ['hands-on', 'queued', 'managed'],
        tasks: [
          {
            id: 'shift-main',
            label: `${j.title} shift`,
            verbId: 'cat.work',
            minutes: firstShift ? Math.max(30, firstShift.to - firstShift.from) : 120,
            ...(j.skill ? { skillId: j.skill } : {}),
            weight: 1,
          },
        ],
        wagePerHour: Math.max(0, Number(j.wagePerHour) || 0),
        ...(firstShift ? { shiftWindow: { days: [...firstShift.days], from: firstShift.from, to: firstShift.to } } : {}),
        workplaceId: j.placeId,
        ...(j.posts !== undefined ? { hireSlots: j.posts } : {}),
      };
    });
}

/** Automatic non-duplicating shim exposing owned/active businesses from duck-typed `world.flags.businesses`. */
export function deriveIndustryBusinessRoles(game: Game): JobRoleDef[] {
  const raw = game.world.flags.businesses as { businesses?: Record<string, DuckBusiness> } | undefined;
  const list = raw && typeof raw === 'object' && raw.businesses && typeof raw.businesses === 'object' ? Object.values(raw.businesses) : [];
  return list
    .filter((b) => b && b.id)
    .map((b): JobRoleDef => ({
      id: `biz:${b.id}`,
      title: `${b.name ?? b.id} Staff`,
      description: `Operate shifts or manage staffing at ${b.name ?? b.id}.`,
      source: 'industry-shim',
      employmentModes: ['shift', 'owner'],
      playModes: ['hands-on', 'queued', 'managed'],
      tasks: [
        { id: 'stock', label: 'Tend counter', verbId: 'interact.business', minutes: 45, skillId: 'skill.charisma', weight: 1.0 },
        { id: 'ops', label: 'Manage ops', verbId: 'interact.business', minutes: 45, skillId: 'skill.making', weight: 1.1 },
      ],
      wagePerHour: 16,
      ownerMarginPct: 0.25,
      ...(b.placeId ? { workplaceId: b.placeId } : {}),
    }));
}

/** Automatic non-duplicating shim exposing unfinished construction sites from duck-typed `world.flags.houses`. */
export function deriveBuildingCrewRoles(game: Game): JobRoleDef[] {
  const raw = game.world.flags.houses as unknown as Record<string, DuckHouse> | undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.values(raw)
    .filter((h) => h && h.id && h.done !== true && (h.progress === undefined || h.progress < 1))
    .map((h): JobRoleDef => ({
      id: `site:${h.id}`,
      title: `${h.name ?? h.id} Build Crew`,
      description: `Work on active construction site ${h.name ?? h.id}.`,
      source: 'building-shim',
      employmentModes: ['shift', 'freelance'],
      playModes: ['hands-on', 'queued', 'managed'],
      tasks: [
        { id: 'frame', label: 'Build structure', verbId: 'interact.house', minutes: 60, skillId: 'skill.making', weight: 1.2 },
        { id: 'haul', label: 'Supply materials', verbId: 'interact.vehicle', minutes: 30, skillId: 'skill.fitness', weight: 1.0 },
      ],
      wagePerHour: 21,
      freelancePay: 46,
      ...(h.placeId ? { workplaceId: h.placeId } : {}),
    }));
}

const SOURCE_PRIORITY: Record<JobRoleSource, number> = {
  custom: 0,
  registry: 1,
  'work-shim': 2,
  'industry-shim': 3,
  'building-shim': 4,
};

/** Resolve all available modular job roles (core + registry + custom + optional legacy shims). */
export function jobRolesOf(
  game: Game,
  opts?: { employmentMode?: JobEmploymentMode; era?: string; includeShims?: boolean; includeCustom?: boolean },
): JobRoleDef[] {
  const byId = new Map<Id, JobRoleDef>();
  for (const r of CORE_JOB_ROLES) byId.set(r.id, cloneRole(r));
  const reg = game.content.customRegistry<JobRoleDef>(JOB_ROLES_REGISTRY)?.all() ?? [];
  for (const r of reg) byId.set(r.id, { ...cloneRole(r), source: r.source ?? 'registry' });

  if (opts?.includeShims !== false) {
    for (const r of deriveWorkJobRoles(game)) if (!byId.has(r.id)) byId.set(r.id, r);
    for (const r of deriveIndustryBusinessRoles(game)) if (!byId.has(r.id)) byId.set(r.id, r);
    for (const r of deriveBuildingCrewRoles(game)) if (!byId.has(r.id)) byId.set(r.id, r);
  }
  if (opts?.includeCustom !== false) {
    for (const r of Object.values(customRolesMapOf(game.world))) {
      byId.set(r.id, { ...cloneRole(r), source: 'custom' });
    }
  }

  const era = opts?.era === 'all' ? null : (opts?.era ?? resolveWorldProfile(game).eraFamily);
  return [...byId.values()]
    .filter((r) => {
      if (opts?.employmentMode && !r.employmentModes.includes(opts.employmentMode)) return false;
      if (era && r.eraTags && r.eraTags.length > 0 && !r.eraTags.includes(era)) return false;
      return true;
    })
    .sort((a, b) => {
      const pa = SOURCE_PRIORITY[a.source ?? 'registry'];
      const pb = SOURCE_PRIORITY[b.source ?? 'registry'];
      return pa - pb || a.id.localeCompare(b.id);
    });
}

export function jobRoleById(game: Game, roleId: Id): JobRoleDef | undefined {
  return jobRolesOf(game, { era: 'all' }).find((r) => r.id === roleId);
}

/** Create and persist a custom composable role in the live world via `world.job-role.define`. */
export function createCustomJobRole(game: Game, draft: CreateCustomJobRoleDraft): JobRoleDef {
  const title = draft.title.trim();
  if (!title) throw new Error('Role title is required.');
  const cleanTasks = draft.tasks
    .map((t, i) => ({
      id: (t.id || `task-${i + 1}`).trim(),
      label: (t.label || t.verbId || `Task ${i + 1}`).trim(),
      verbId: (t.verbId || 'cat.work').trim(),
      minutes: Math.max(5, Math.min(480, Math.round(Number(t.minutes) || 30))),
      ...(t.skillId ? { skillId: t.skillId } : {}),
      ...(t.weight !== undefined ? { weight: Math.max(0.1, Number(t.weight) || 1) } : {}),
      ...(t.plantProcessId ? { plantProcessId: t.plantProcessId } : {}),
    }))
    .filter((t) => t.label.length > 0);
  if (cleanTasks.length === 0) throw new Error('Role requires at least one task block.');

  const id = (draft.id?.trim() || `custom.role.${slugify(title) || 'role'}`).replace(/\s+/g, '-');
  const employmentModes: JobEmploymentMode[] = draft.employmentModes?.length ? [...new Set(draft.employmentModes)] : ['shift', 'freelance'];
  const playModes: WorldVerbPlayMode[] = draft.playModes?.length ? [...new Set(draft.playModes)] : ['hands-on', 'queued', 'managed'];
  const wagePerHour = round2(Math.max(0, Number(draft.wagePerHour) || 0));

  const role: JobRoleDef = {
    id,
    title,
    ...(draft.description?.trim() ? { description: draft.description.trim() } : {}),
    source: 'custom',
    employmentModes,
    playModes,
    tasks: cleanTasks,
    wagePerHour,
    ...(draft.freelancePay !== undefined ? { freelancePay: round2(Math.max(0, draft.freelancePay)) } : {}),
    ...(draft.ownerMarginPct !== undefined ? { ownerMarginPct: Math.max(0, Math.min(2, draft.ownerMarginPct)) } : {}),
    ...(draft.requiredTools?.length ? { requiredTools: [...draft.requiredTools] } : {}),
    ...(draft.requiredSkills ? { requiredSkills: { ...draft.requiredSkills } } : {}),
    ...(draft.workplaceId ? { workplaceId: draft.workplaceId } : {}),
    ...(draft.eraTags?.length ? { eraTags: [...draft.eraTags] } : {}),
    ...(draft.hireSlots !== undefined ? { hireSlots: Math.max(1, Math.round(draft.hireSlots)) } : {}),
  };

  game.emit('world.job-role.define', { role });
  return role;
}

/** Remove a runtime custom role by id. */
export function deleteCustomJobRole(game: Game, roleId: Id): void {
  game.emit('world.job-role.remove', { roleId });
}

/** Export a composable role as a standalone `lifesim-pack` JSON object ready for `packToMod`. */
export function exportJobRolePack(role: JobRoleDef, opts?: { packId?: string; author?: string }) {
  const baseSlug = slugify(role.id.replace(/^custom\.role\./, '') || role.title) || 'custom-role';
  const packId = slugify(opts?.packId ?? `role-pack-${baseSlug}`) || 'custom-role-pack';
  const exportedId = role.id.startsWith(`${packId}.`) ? role.id : `${packId}.${baseSlug}`;
  const cleanRole: JobRoleDef = {
    ...cloneRole(role),
    id: exportedId,
    source: 'registry',
  };
  return {
    format: 'lifesim-pack' as const,
    id: packId,
    name: `${role.title} Role Pack`,
    version: '1.0.0',
    ...(opts?.author ? { author: opts.author } : {}),
    description: role.description ?? `Modular job role pack for ${role.title}.`,
    jobRoles: [cleanRole],
  };
}

/** Assign a character (player or adult NPC) to a modular role via permanent `world.job-role.assign`. */
export function assignJobRole(
  game: Game,
  actorId: Id,
  roleId: Id,
  opts?: { employmentMode?: JobEmploymentMode; playMode?: WorldVerbPlayMode; employerId?: Id; wagePerHour?: number },
): WorkforceAssignment {
  const c = game.world.characters[actorId];
  if (!c) throw new Error(`Unknown character "${actorId}".`);
  if ((c.age ?? ADULT_AGE) < ADULT_AGE) throw new Error(`Character "${actorId}" must be at least ${ADULT_AGE} to hold a role.`);
  const role = jobRoleById(game, roleId);
  if (!role) throw new Error(`Unknown job role "${roleId}".`);

  const employmentMode = opts?.employmentMode && role.employmentModes.includes(opts.employmentMode) ? opts.employmentMode : role.employmentModes[0]!;
  const playMode = opts?.playMode && role.playModes.includes(opts.playMode) ? opts.playMode : role.playModes[0]!;
  const wagePerHour = round2(Math.max(0, opts?.wagePerHour ?? role.wagePerHour));

  const assignment: WorkforceAssignment = {
    actorId,
    roleId: role.id,
    employmentMode,
    playMode,
    ...(opts?.employerId ? { employerId: opts.employerId } : {}),
    wagePerHour,
    hiredAt: game.world.time,
    shiftsCompleted: 0,
    totalEarned: 0,
  };
  game.emit('world.job-role.assign', { assignment });
  return assignment;
}

/** Remove a character's current modular role assignment. */
export function unassignJobRole(game: Game, actorId: Id): void {
  game.emit('world.job-role.unassign', { actorId });
}

/**
 * Shared player & NPC shift/task runner. Supports `shift | freelance | owner` and
 * `hands-on | queued | managed`, awards XP for registered skills, and reconciles wages through `pay`.
 */
export function runJobRoleShift(
  game: Game,
  opts: { actorId: Id; roleId: Id; employmentMode?: JobEmploymentMode; playMode?: WorldVerbPlayMode; employerId?: Id; advanceTime?: boolean },
): JobShiftResult {
  const c = game.world.characters[opts.actorId];
  const role = jobRoleById(game, opts.roleId);
  const employmentMode: JobEmploymentMode = opts.employmentMode ?? role?.employmentModes[0] ?? 'shift';
  const playMode: WorldVerbPlayMode = opts.playMode ?? role?.playModes[0] ?? 'hands-on';

  if (!c) {
    return {
      ok: false,
      roleId: opts.roleId,
      actorId: opts.actorId,
      employmentMode,
      playMode,
      minutes: 0,
      grossPay: 0,
      tasksRun: [],
      xpAwarded: {},
      notice: `Unknown character "${opts.actorId}".`,
    };
  }
  if ((c.age ?? ADULT_AGE) < ADULT_AGE) {
    return {
      ok: false,
      roleId: opts.roleId,
      actorId: opts.actorId,
      employmentMode,
      playMode,
      minutes: 0,
      grossPay: 0,
      tasksRun: [],
      xpAwarded: {},
      notice: `${c.name} must be ${ADULT_AGE}+ to work.`,
    };
  }
  if (!role) {
    return {
      ok: false,
      roleId: opts.roleId,
      actorId: opts.actorId,
      employmentMode,
      playMode,
      minutes: 0,
      grossPay: 0,
      tasksRun: [],
      xpAwarded: {},
      notice: `Unknown role "${opts.roleId}".`,
    };
  }

  const sandbox = sandboxRulesOf(game);
  const bypassChecks = sandbox.freeEdit || sandbox.freeShopping;
  if (!bypassChecks && role.requiredSkills) {
    for (const [skillId, minLvl] of Object.entries(role.requiredSkills)) {
      if (game.content.stats.has(skillId) && game.stat(opts.actorId, skillId) < minLvl) {
        return {
          ok: false,
          roleId: role.id,
          actorId: opts.actorId,
          employmentMode,
          playMode,
          minutes: 0,
          grossPay: 0,
          tasksRun: [],
          xpAwarded: {},
          notice: `Needs ${skillId} ${minLvl}+ for ${role.title}.`,
        };
      }
    }
  }
  const missingTools = !bypassChecks && role.requiredTools ? role.requiredTools.filter((itemId) => (c.inventory[itemId] ?? 0) <= 0) : [];

  const minutes = Math.max(
    15,
    role.tasks.reduce((sum, t) => sum + Math.max(5, t.minutes), 0),
  );
  const hours = minutes / 60;
  const totalWeight = role.tasks.reduce((s, t) => s + (t.weight ?? 1), 0) || 1;
  const avgWeightFactor = Math.max(0.75, Math.min(1.5, totalWeight / Math.max(1, role.tasks.length)));
  const modeBonus = playMode === 'hands-on' ? 1.05 : playMode === 'queued' ? 1.0 : 0.95;

  let grossPay = 0;
  if (employmentMode === 'freelance') {
    grossPay = round2((role.freelancePay ?? role.wagePerHour * hours * 1.15) * modeBonus);
  } else if (employmentMode === 'owner') {
    const margin = role.ownerMarginPct ?? 0.25;
    grossPay = round2(role.wagePerHour * hours * (1 + margin) * avgWeightFactor * modeBonus);
  } else {
    grossPay = round2(role.wagePerHour * hours * avgWeightFactor * modeBonus);
  }
  if (missingTools.length > 0) {
    grossPay = round2(grossPay * 0.85);
  }

  // Deterministic XP awards — only emit for stats registered in `game.content.stats`.
  const xpAwarded: Record<Id, number> = {};
  const tasksRun: string[] = [];
  for (const t of role.tasks) {
    tasksRun.push(t.label);
    if (t.skillId && game.content.stats.has(t.skillId)) {
      const gain = round2(Math.max(0.1, (t.minutes / 60) * (playMode === 'hands-on' ? 1.2 : 0.8)));
      xpAwarded[t.skillId] = round2((xpAwarded[t.skillId] ?? 0) + gain);
    }
  }
  if (Object.keys(xpAwarded).length > 0) {
    game.emit('stats.add', { who: opts.actorId, deltas: xpAwarded });
  }

  // Settle payroll cleanly via `pay` (reconciles ledger automatically for the player).
  const employerId = opts.employerId;
  if (grossPay > 0) {
    if (employerId && employerId !== opts.actorId && game.world.characters[employerId]) {
      const employerBalance = game.stat(employerId, MONEY);
      if (!bypassChecks && employerBalance < grossPay) {
        grossPay = round2(Math.max(0, employerBalance));
      }
      if (grossPay > 0 && !bypassChecks) {
        pay(game, employerId, -grossPay, {
          with: c.name,
          category: 'wages',
          note: `${role.title} (${employmentMode})`,
        });
      }
    }
    if (grossPay > 0) {
      pay(game, opts.actorId, grossPay, {
        with: role.title,
        category: 'wages',
        note: `${employmentMode} · ${playMode}`,
      });
    }
  }

  game.emit('world.job-role.run', {
    actorId: opts.actorId,
    roleId: role.id,
    grossPay,
    minutes,
  });

  if (opts.advanceTime) {
    game.advance(minutes);
  }

  const toolWarn = missingTools.length ? ` (−15% without ${missingTools.join(', ')})` : '';
  const xpText = Object.entries(xpAwarded)
    .map(([k, v]) => `+${v} ${k.replace(/^skill\./, '')}`)
    .join(', ');
  const notice = `${c.name} completed ${role.title} (${employmentMode}, ${minutes}m) for +${grossPay.toFixed(2)}${toolWarn}${xpText ? ` · ${xpText}` : ''}.`;
  return {
    ok: true,
    roleId: role.id,
    actorId: opts.actorId,
    employmentMode,
    playMode,
    minutes,
    grossPay,
    tasksRun,
    xpAwarded,
    notice,
  };
}

/**
 * Deterministic living NPC workforce tick (`diceFor`, zero `game.rng` mutation).
 * Returns `false` with zero emitted events when no non-player NPCs are assigned.
 */
export function stepLivingWorkforce(game: Game): boolean {
  const playerId = game.player.id;
  const npcAssignments = workforceRosterOf(game.world).filter((a) => a.actorId !== playerId && !!game.world.characters[a.actorId]);
  if (npcAssignments.length === 0) return false;

  const bucket = Math.floor(game.world.time / 360);
  let ran = 0;
  for (const asg of npcAssignments) {
    const dice = diceFor(game, `workforce:${bucket}:${asg.actorId}:${asg.roleId}`);
    if (dice.next() > 0.72) continue;
    const res = runJobRoleShift(game, {
      actorId: asg.actorId,
      roleId: asg.roleId,
      employmentMode: asg.employmentMode,
      playMode: 'managed',
      employerId: asg.employerId,
      advanceTime: false,
    });
    if (res.ok) ran++;
  }
  game.emit('world.workforce.tick', { at: game.world.time, shiftsRun: ran });
  return true;
}

const JOB_ROLE_VERBS: readonly WorldVerbDef[] = [
  {
    id: 'role.work-shift',
    label: 'Work modular role shift',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['place', 'business', 'workshop', 'industry', 'station'],
    minutes: 90,
    interruptible: true,
  },
  {
    id: 'role.hire-crew',
    label: 'Hire or assign workforce',
    category: 'Work',
    modes: ['managed'],
    targetKinds: ['person', 'business', 'workshop', 'house'],
    minutes: 15,
    interruptible: true,
  },
];

export function registerJobRoles(api: ModApi): void {
  const reg = api.defineRegistry<JobRoleDef>(JOB_ROLES_REGISTRY);
  for (const role of CORE_JOB_ROLES) reg.add(role);

  const verbs = api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
  for (const v of JOB_ROLE_VERBS) {
    if (!verbs.get(v.id)) verbs.add(v);
  }

  api.event<{ role: JobRoleDef }>({
    id: 'world.job-role.define',
    reduce(world, d) {
      const next = { ...customRolesMapOf(world), [d.role.id]: cloneRole(d.role) };
      world.flags[CUSTOM_JOB_ROLES_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ roleId: Id }>({
    id: 'world.job-role.remove',
    reduce(world, d) {
      const prev = customRolesMapOf(world);
      if (!(d.roleId in prev)) return;
      const next = { ...prev };
      delete next[d.roleId];
      if (Object.keys(next).length === 0) delete world.flags[CUSTOM_JOB_ROLES_FLAG];
      else world.flags[CUSTOM_JOB_ROLES_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ assignment: WorkforceAssignment }>({
    id: 'world.job-role.assign',
    reduce(world, d) {
      const cur = workforceStateOf(world);
      const next: WorkforceState = {
        assignments: { ...cur.assignments, [d.assignment.actorId]: { ...d.assignment } },
        totalShiftsRun: cur.totalShiftsRun,
        lastTickAt: cur.lastTickAt,
      };
      world.flags[WORKFORCE_STATE_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ actorId: Id }>({
    id: 'world.job-role.unassign',
    reduce(world, d) {
      const cur = workforceStateOf(world);
      if (!(d.actorId in cur.assignments)) return;
      const assignments = { ...cur.assignments };
      delete assignments[d.actorId];
      if (Object.keys(assignments).length === 0 && cur.totalShiftsRun === 0) {
        delete world.flags[WORKFORCE_STATE_FLAG];
      } else {
        world.flags[WORKFORCE_STATE_FLAG] = {
          assignments,
          totalShiftsRun: cur.totalShiftsRun,
          lastTickAt: cur.lastTickAt,
        } as unknown as Json;
      }
    },
  });

  api.event<{ actorId: Id; roleId: Id; grossPay: number; minutes: number }>({
    id: 'world.job-role.run',
    reduce(world, d) {
      const cur = workforceStateOf(world);
      const assignments = { ...cur.assignments };
      const existing = assignments[d.actorId];
      if (existing) {
        assignments[d.actorId] = {
          ...existing,
          shiftsCompleted: existing.shiftsCompleted + 1,
          totalEarned: round2(existing.totalEarned + d.grossPay),
          lastShiftAt: world.time,
        };
      }
      world.flags[WORKFORCE_STATE_FLAG] = {
        assignments,
        totalShiftsRun: cur.totalShiftsRun + 1,
        lastTickAt: cur.lastTickAt,
      } as unknown as Json;
    },
  });

  api.event<{ at: number; shiftsRun: number }>({
    id: 'world.workforce.tick',
    noise: true,
    reduce(world, d) {
      const cur = workforceStateOf(world);
      if (Object.keys(cur.assignments).length === 0 && cur.totalShiftsRun === 0) return;
      world.flags[WORKFORCE_STATE_FLAG] = {
        assignments: { ...cur.assignments },
        totalShiftsRun: cur.totalShiftsRun,
        lastTickAt: d.at,
      } as unknown as Json;
    },
  });

  api.system({
    id: 'core-life.living-workforce',
    every: 360,
    offset: 45,
    run(game) {
      stepLivingWorkforce(game);
    },
  });
}

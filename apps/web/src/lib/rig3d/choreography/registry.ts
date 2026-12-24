import { activeEditionAddon, isAdultHooksAllowed } from '@lifesim/bundled';
import type { ActivityGraph, ActorRoleSpec, ActorSlotId, AnchorConstraint, GazeSpec, HandGripSpec, RhythmDriver } from './types';

export interface ChoreographyAccessContext {
  actorAge?: number;
  includeAdult?: boolean;
}

const VALID_CATEGORIES = new Set<ActivityGraph['category']>(['platonic', 'romance', 'group', 'care', 'sparring', 'intimate-18+']);

function graphRequiresAdultGate(graph: ActivityGraph): boolean {
  if (graph.adultOnly || graph.category === 'intimate-18+') return true;
  if (graph.roles.some((r) => r.adultOnly)) return true;
  if (graph.constraints.some((c) => c.adultOnly || c.fromSocket.startsWith('mod:') || c.toSocket.startsWith('mod:'))) return true;
  if (graph.handGrips.some((g) => g.targetSocket.startsWith('mod:'))) return true;
  return false;
}

function isAdultAccessAllowed(ctx?: ChoreographyAccessContext): boolean {
  if (!ctx || ctx.includeAdult !== true) return false;
  const age = ctx.actorAge;
  if (!Number.isFinite(age) || age! < 18) return false;
  return isAdultHooksAllowed(age) && !!activeEditionAddon(age);
}

/** Validate an untrusted or serialized `ActivityGraph` payload. Returns an error string or `null`. */
export function validateActivityGraph(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'ActivityGraph must be an object.';
  const g = raw as Partial<ActivityGraph>;
  if (typeof g.id !== 'string' || !g.id.trim()) return 'ActivityGraph requires a non-empty string id.';
  if (g.version !== 1) return 'ActivityGraph version must be 1.';
  if (typeof g.label !== 'string' || !g.label.trim()) return 'ActivityGraph requires a non-empty label.';
  if (!g.category || !VALID_CATEGORIES.has(g.category)) return 'Invalid ActivityGraph category.';
  if (typeof g.adultOnly !== 'boolean') return 'ActivityGraph adultOnly must be a boolean.';
  if (!Number.isSafeInteger(g.minActors) || g.minActors! < 1) return 'ActivityGraph minActors must be an integer >= 1.';
  if (g.maxActors !== null && (!Number.isSafeInteger(g.maxActors) || g.maxActors! < g.minActors!)) {
    return 'ActivityGraph maxActors must be null (unlimited) or an integer >= minActors.';
  }
  if (!Array.isArray(g.roles) || g.roles.length < 1) return 'ActivityGraph requires at least one role.';
  const roleIds = new Set<string>();
  for (const r of g.roles) {
    if (!r || typeof r.roleId !== 'string' || !r.roleId.trim()) return 'Each role requires a non-empty roleId.';
    if (roleIds.has(r.roleId)) return `Duplicate roleId: ${r.roleId}`;
    roleIds.add(r.roleId);
    if (!Array.isArray(r.preferredStances) || r.preferredStances.length < 1) return `Role ${r.roleId} requires at least one preferredStance.`;
  }
  if (!Array.isArray(g.constraints)) return 'ActivityGraph constraints must be an array.';
  for (const c of g.constraints) {
    if (!c || typeof c.id !== 'string' || !c.id.trim()) return 'Each constraint requires a non-empty id.';
    if (typeof c.fromRole !== 'string' || typeof c.toRole !== 'string') return `Constraint ${c.id} requires role references.`;
  }
  if (!Array.isArray(g.handGrips)) return 'ActivityGraph handGrips must be an array.';
  if (!Array.isArray(g.gaze)) return 'ActivityGraph gaze must be an array.';
  return null;
}

/**
 * Expand an `ActivityGraph`'s roles cleanly to `targetActorCount` participants.
 * Unlimited graphs (`maxActors === null`) clone `expansionRoleTemplate` (or last role)
 * for extra participants without imposing a 4-actor cap.
 */
export function expandActivityGraphRoles(graph: ActivityGraph, targetActorCount: number): ActorRoleSpec[] {
  const clampedMin = Math.max(graph.minActors, Math.floor(targetActorCount));
  const finalCount = graph.maxActors === null ? clampedMin : Math.min(graph.maxActors, clampedMin);
  const out: ActorRoleSpec[] = graph.roles.slice(0, finalCount).map((r) => ({ ...r, preferredStances: [...r.preferredStances] }));
  const tpl = graph.expansionRoleTemplate ?? graph.roles[graph.roles.length - 1]!;
  while (out.length < finalCount) {
    const idx = out.length + 1;
    out.push({
      ...tpl,
      roleId: `${tpl.roleId}-${idx}`,
      label: `${tpl.label} ${idx}`,
      preferredStances: [...tpl.preferredStances],
    });
  }
  return out;
}

/**
 * Remap a declarative `ActivityGraph`'s semantic `roleId`s (`'lead'`, `'partner'`, `'guest-3'`, ...)
 * onto live actor slot IDs (`'A'`, `'B'`, `'C'`, ...) so `solveChoreographyTick` resolves every
 * constraint, hand grip, gaze target, and rhythm driver against the active stage roster.
 */
export function resolveGraphForSlots(
  graph: ActivityGraph,
  slotIds: readonly ActorSlotId[],
): {
  roles: ActorRoleSpec[];
  constraints: AnchorConstraint[];
  handGrips: HandGripSpec[];
  gaze: GazeSpec[];
  rhythm?: RhythmDriver;
} {
  const roles = expandActivityGraphRoles(graph, slotIds.length);
  const roleToSlot = new Map<string, ActorSlotId>();
  for (let i = 0; i < Math.min(roles.length, slotIds.length); i++) {
    roleToSlot.set(roles[i]!.roleId, slotIds[i]!);
    roleToSlot.set(slotIds[i]!, slotIds[i]!);
  }
  const mapRole = (id: string) => {
    if (id === 'scene' || id === 'camera' || id === 'forward') return id;
    return roleToSlot.get(id) ?? id;
  };
  const constraints: AnchorConstraint[] = graph.constraints.map((c) => ({
    ...c,
    fromRole: mapRole(c.fromRole),
    toRole: mapRole(c.toRole),
  }));
  const handGrips: HandGripSpec[] = graph.handGrips.map((g) => ({
    ...g,
    roleId: mapRole(g.roleId),
    targetRole: mapRole(g.targetRole),
  }));
  const gaze: GazeSpec[] = graph.gaze.map((g) => ({
    ...g,
    roleId: mapRole(g.roleId),
    targetRole: mapRole(g.targetRole),
  }));
  const rhythm: RhythmDriver | undefined = graph.rhythm
    ? {
        ...graph.rhythm,
        targets: graph.rhythm.targets.map((t) => ({
          ...t,
          roleId: mapRole(t.roleId),
        })),
      }
    : undefined;
  return { roles, constraints, handGrips, gaze, ...(rhythm ? { rhythm } : {}) };
}

interface RegistryEntry {
  graph: ActivityGraph;
  ownerId: string;
}

/**
 * Central registry for declarative `ActivityGraph` templates.
 * Base registers platonic templates; optional 18+ add-ons register adult-gated
 * graphs via owner IDs and are strictly hidden from minors or disabled editions.
 */
export class ChoreographyRegistry {
  private readonly entries = new Map<string, RegistryEntry>();
  private readonly listeners = new Set<() => void>();

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        /* ignore subscriber failures so registry mutations remain atomic */
      }
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  register(graph: ActivityGraph, ownerId = 'base'): void {
    const err = validateActivityGraph(graph);
    if (err) throw new Error(err);
    this.entries.set(graph.id, { graph, ownerId });
    this.notify();
  }

  unregister(id: string): boolean {
    const removed = this.entries.delete(id);
    if (removed) this.notify();
    return removed;
  }

  unregisterOwner(ownerId: string): number {
    let removed = 0;
    for (const [id, entry] of this.entries) {
      if (entry.ownerId === ownerId) {
        this.entries.delete(id);
        removed++;
      }
    }
    if (removed > 0) this.notify();
    return removed;
  }

  get(id: string, ctx?: ChoreographyAccessContext): ActivityGraph | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (graphRequiresAdultGate(entry.graph) && !isAdultAccessAllowed(ctx)) return null;
    return entry.graph;
  }

  list(ctx?: ChoreographyAccessContext): ActivityGraph[] {
    const allowAdult = isAdultAccessAllowed(ctx);
    const out: ActivityGraph[] = [];
    for (const entry of this.entries.values()) {
      if (graphRequiresAdultGate(entry.graph) && !allowAdult) continue;
      out.push(entry.graph);
    }
    return out;
  }

  expandRoles(graph: ActivityGraph, actorCount: number): ActorRoleSpec[] {
    return expandActivityGraphRoles(graph, actorCount);
  }

  clear(): void {
    if (this.entries.size === 0) return;
    this.entries.clear();
    this.notify();
  }
}

export const defaultChoreographyRegistry = new ChoreographyRegistry();

export function subscribeChoreographyRegistry(fn: () => void): () => void {
  return defaultChoreographyRegistry.subscribe(fn);
}

export function registerActivityGraph(graph: ActivityGraph, ownerId = 'base'): void {
  defaultChoreographyRegistry.register(graph, ownerId);
}

export function unregisterActivityGraph(id: string): boolean {
  return defaultChoreographyRegistry.unregister(id);
}

export function unregisterActivityGraphsByOwner(ownerId: string): number {
  return defaultChoreographyRegistry.unregisterOwner(ownerId);
}

export function getActivityGraph(id: string, ctx?: ChoreographyAccessContext): ActivityGraph | null {
  return defaultChoreographyRegistry.get(id, ctx);
}

export function listActivityGraphs(ctx?: ChoreographyAccessContext): ActivityGraph[] {
  return defaultChoreographyRegistry.list(ctx);
}

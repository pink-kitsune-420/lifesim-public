import {
  defaultChoreographyRegistry,
  expandActivityGraphRoles,
  type ChoreographyAccessContext,
  type ChoreographyRegistry,
  validateActivityGraph,
} from './registry';
import { stanceToBodyLoop } from './solver';
import { FURNITURE_ANCHORS, slotIdForIndex, type ActivityGraph, type ActorRoleSpec, type ActorSlotId, type FurnitureKind } from './types';

export interface DirectorExtraActorLayout {
  id: ActorSlotId;
  x: number;
  y: number;
  z: number;
  turn: number;
  motion: string;
  allow: boolean;
}

export interface DirectorPairLayout {
  actorCount: number;
  furniture: FurnitureKind;
  values: Record<string, number | string>;
  extras: DirectorExtraActorLayout[];
}

export interface DirectorScenePlan {
  graph: ActivityGraph;
  roles: ActorRoleSpec[];
  layout: DirectorPairLayout;
}

/** Minimal `PairSession`-compatible interface for applying or clearing graphs cleanly. */
export interface DirectorSessionTarget {
  setActorCount: (n: number) => void;
  setExtraActor: (id: ActorSlotId, patch: Partial<DirectorExtraActorLayout>) => void;
  release: (force?: boolean) => void;
  doc: { setMany: (values: Record<string, number | string>, label: string) => void };
  furniture: FurnitureKind;
  choreographyGraph: ActivityGraph | null;
}

function yawDegFacing(xMm: number, zMm: number, targetX = 0, targetZ = 0): number {
  return Math.round((Math.atan2(targetX - xMm, targetZ - zMm) * 180) / Math.PI);
}

/**
 * Compute collision-free initial actor staging coordinates (mm), yaw angles (°),
 * preferred stance motions, and furniture kind for an `ActivityGraph` across `2..N` actors.
 * Always leaves `allow: false` — consent is never auto-granted by a template.
 */
export function buildPairLayoutForGraph(graph: ActivityGraph, requestedActorCount?: number): DirectorPairLayout {
  const desired = requestedActorCount ?? graph.minActors;
  const clampedMin = Math.max(2, graph.minActors, Math.floor(desired));
  const actorCount = graph.maxActors === null ? clampedMin : Math.min(Math.max(2, graph.maxActors), clampedMin);
  const roles = expandActivityGraphRoles(graph, actorCount);
  const furniture: FurnitureKind = graph.furniture?.kind ?? 'none';

  const stanceMotion = (idx: number) => stanceToBodyLoop(roles[idx]?.preferredStances[0] ?? 'stand');
  const values: Record<string, number | string> = {
    'pair.y': 0,
    'pair.x': 760,
    'pair.z': 0,
    'pair.turnA': 90,
    'pair.turnB': -90,
    'pair.motionA': stanceMotion(0),
    'pair.motionB': stanceMotion(1),
  };
  const extras: DirectorExtraActorLayout[] = [];

  if (furniture === 'couch' || furniture === 'bench') {
    const spec = FURNITURE_ANCHORS[furniture];
    const maxSpanMm = Math.round((spec.bounds.maxX - spec.bounds.minX) * 1000 * 0.62);
    const defaultPairSpanMm = furniture === 'couch' ? 640 : 720;
    const desiredSpanMm = Math.min(maxSpanMm, actorCount === 2 ? defaultPairSpanMm : Math.max(defaultPairSpanMm, (actorCount - 1) * 480));
    const seatZ = furniture === 'couch' ? 140 : 40;
    const positionsX = Array.from({ length: actorCount }, (_, i) =>
      actorCount === 1 ? 0 : Math.round(-desiredSpanMm * 0.5 + (desiredSpanMm * i) / Math.max(1, actorCount - 1)),
    );
    values['pair.x'] = Math.max(480, Math.min(1800, Math.abs((positionsX[1] ?? 340) - (positionsX[0] ?? -340))));
    values['pair.z'] = 0;
    values['pair.turnA'] = 0;
    values['pair.turnB'] = 0;
    values['pair.motionA'] = 'seated';
    values['pair.motionB'] = 'seated';
    for (let i = 2; i < actorCount; i++) {
      extras.push({
        id: slotIdForIndex(i),
        x: positionsX[i] ?? (i % 2 === 0 ? 780 : -780),
        y: 0,
        z: seatZ + (i >= 4 ? 760 : 0),
        turn: i >= 4 ? 180 : 0,
        motion: i >= 4 ? 'idle' : 'seated',
        allow: false,
      });
    }
    return { actorCount, furniture, values, extras };
  }

  if (furniture === 'table') {
    const rxMm = 1040;
    const rzMm = 740;
    values['pair.x'] = 1800;
    values['pair.z'] = 0;
    values['pair.turnA'] = 90;
    values['pair.turnB'] = -90;
    for (let i = 2; i < actorCount; i++) {
      let x = 0;
      let z = 0;
      if (actorCount === 3) {
        x = 0;
        z = rzMm;
      } else if (actorCount === 4) {
        x = 0;
        z = i === 2 ? rzMm : -rzMm;
      } else {
        const extraIdx = i - 2;
        const extraCount = actorCount - 2;
        const side = extraIdx % 2 === 0 ? 1 : -1;
        const lane = Math.floor(extraIdx / 2);
        const lanesPerSide = Math.ceil(extraCount / 2);
        const t = lanesPerSide === 1 ? 0 : -0.65 + (1.3 * lane) / (lanesPerSide - 1);
        x = Math.round(t * rxMm);
        z = side * rzMm;
      }
      extras.push({
        id: slotIdForIndex(i),
        x: Math.max(-1800, Math.min(1800, x)),
        y: 0,
        z: Math.max(-1500, Math.min(1500, z)),
        turn: yawDegFacing(x, z),
        motion: stanceMotion(i),
        allow: false,
      });
    }
    return { actorCount, furniture, values, extras };
  }

  if (furniture === 'bed') {
    values['pair.x'] = 680;
    values['pair.z'] = 0;
    values['pair.y'] = 0;
    values['pair.turnA'] = 90;
    values['pair.turnB'] = -90;
    for (let i = 2; i < actorCount; i++) {
      const ang = ((i - 1) * Math.PI * 2) / Math.max(3, actorCount);
      const x = Math.round(Math.cos(ang) * 920);
      const z = Math.round(Math.sin(ang) * 780);
      extras.push({
        id: slotIdForIndex(i),
        x: Math.max(-1800, Math.min(1800, x)),
        y: 0,
        z: Math.max(-1500, Math.min(1500, z)),
        turn: yawDegFacing(x, z),
        motion: stanceMotion(i),
        allow: false,
      });
    }
    return { actorCount, furniture, values, extras };
  }

  // Pair presets (2 actors) vs multi-actor circle/mingle staging (3..N actors)
  if (actorCount === 2) {
    if (graph.id === 'base.hug') {
      values['pair.x'] = 440;
      values['pair.turnA'] = 90;
      values['pair.turnB'] = -90;
    } else if (graph.id === 'base.slow-dance') {
      values['pair.x'] = 620;
      values['pair.turnA'] = 85;
      values['pair.turnB'] = -95;
      values['pair.motionA'] = 'dance';
      values['pair.motionB'] = 'dance';
    } else if (graph.id === 'base.shoulder-pat') {
      values['pair.x'] = 580;
      values['pair.turnA'] = 15;
      values['pair.turnB'] = -15;
    } else if (graph.id === 'base.sparring-clinch') {
      values['pair.x'] = 680;
      values['pair.turnA'] = 90;
      values['pair.turnB'] = -90;
      values['pair.motionA'] = 'combat-guard';
      values['pair.motionB'] = 'combat-guard';
    } else if (graph.id === 'base.carry-lift') {
      values['pair.x'] = 520;
      values['pair.turnA'] = 90;
      values['pair.turnB'] = -90;
    } else {
      values['pair.x'] = 860;
      values['pair.turnA'] = 90;
      values['pair.turnB'] = -90;
    }
    return { actorCount, furniture, values, extras };
  }

  // Circle/ring spacing scaled cleanly with N actors so capsules never collide.
  const radiusMm = Math.min(1400, Math.round(680 + Math.max(0, actorCount - 3) * 180));
  values['pair.x'] = Math.min(1800, radiusMm * 2);
  values['pair.z'] = 0;
  values['pair.turnA'] = 90;
  values['pair.turnB'] = -90;
  for (let i = 2; i < actorCount; i++) {
    const ringSlot = i - 2;
    const totalExtra = actorCount - 2;
    const sideSign = ringSlot % 2 === 0 ? 1 : -1;
    const arcStep = Math.floor(ringSlot / 2) + 1;
    const arcCount = Math.ceil(totalExtra / 2) + 1;
    const theta = (arcStep / arcCount) * Math.PI;
    const x = Math.round(Math.cos(theta) * radiusMm * 0.92);
    const z = Math.round(sideSign * Math.sin(theta) * radiusMm);
    extras.push({
      id: slotIdForIndex(i),
      x: Math.max(-1800, Math.min(1800, x)),
      y: 0,
      z: Math.max(-1500, Math.min(1500, z)),
      turn: yawDegFacing(x, z),
      motion: stanceMotion(i),
      allow: false,
    });
  }
  return { actorCount, furniture, values, extras };
}

/**
 * Clean read/write bridge connecting the AI Story Director / gameplay actions
 * with the live `ChoreographyRegistry` and `PairSession`.
 */
export class ChoreographyDirectorBridge {
  constructor(private readonly registry: ChoreographyRegistry = defaultChoreographyRegistry) {}

  listAvailable(ctx?: ChoreographyAccessContext): ActivityGraph[] {
    return this.registry.list(ctx);
  }

  instantiate(graphId: string, opts?: { actorCount?: number; actorAge?: number; includeAdult?: boolean }): DirectorScenePlan | null {
    const graph = this.registry.get(graphId, {
      actorAge: opts?.actorAge,
      includeAdult: opts?.includeAdult,
    });
    if (!graph) return null;
    const layout = buildPairLayoutForGraph(graph, opts?.actorCount);
    const roles = expandActivityGraphRoles(graph, layout.actorCount);
    return { graph, roles, layout };
  }

  applyToSession(
    session: DirectorSessionTarget,
    graphId: string,
    opts?: { actorCount?: number; actorAge?: number; includeAdult?: boolean },
  ): boolean {
    const plan = this.instantiate(graphId, opts);
    if (!plan) return false;
    session.release(true);
    session.setActorCount(plan.layout.actorCount);
    session.furniture = plan.layout.furniture;
    session.choreographyGraph = plan.graph;
    for (const extra of plan.layout.extras) {
      session.setExtraActor(extra.id, { ...extra, allow: false });
    }
    try {
      session.doc.setMany(plan.layout.values, `Apply ${plan.graph.label}`);
    } catch {
      /* ignore out-of-range sliders from custom graphs */
    }
    return true;
  }

  stopOnSession(session: DirectorSessionTarget): void {
    session.release(true);
    session.choreographyGraph = null;
    session.furniture = 'none';
  }

  exportGraphJson(graph: ActivityGraph): string {
    return JSON.stringify(graph, null, 2);
  }

  parseGraphJson(json: string): { graph: ActivityGraph | null; error: string | null } {
    try {
      const parsed = JSON.parse(json) as unknown;
      const err = validateActivityGraph(parsed);
      if (err) return { graph: null, error: err };
      return { graph: parsed as ActivityGraph, error: null };
    } catch (e) {
      return { graph: null, error: e instanceof Error ? e.message : 'Invalid JSON.' };
    }
  }
}

export const choreographyDirector = new ChoreographyDirectorBridge(defaultChoreographyRegistry);

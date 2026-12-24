import { buildPairLayoutForGraph } from './director-bridge';
import { projectChoreographyTo2D, type Choreography2DProjectionOptions, type ProjectedChoreographyFrame2D } from './project-2d';
import { defaultChoreographyRegistry, resolveGraphForSlots, type ChoreographyRegistry } from './registry';
import { LodHysteresisController, solveChoreographyTick } from './solver';
import {
  slotIdForIndex,
  type ActivityGraph,
  type ActorSlotId,
  type ChoreographyActorInput,
  type ChoreographySolveResult,
  type FurniturePlacement,
  type PostureBodyPlanId,
} from './types';

export interface ChoreographyParticipant {
  actorId: string;
  slotId: ActorSlotId;
  roleId?: string;
  age: number;
  bodyPlan?: PostureBodyPlanId | string;
  scale?: number;
  allowContact: boolean;
  position: [number, number, number];
  yawRad: number;
}

export interface StartChoreographyOptions {
  includeAdult?: boolean;
  furniture?: FurniturePlacement;
  origin?: readonly [number, number, number];
  roomId?: string | null;
  registry?: ChoreographyRegistry;
  /** Keep caller-supplied participant positions instead of seeding layout offsets around origin. */
  preservePositions?: boolean;
}

/**
 * Shared stateful multi-actor choreography runtime usable identically across
 * Animation Lab, Scene Studio, Cutscenes, World 3D, World 2.5D, World 2D Side, and World VN.
 */
export class ChoreographySession {
  graph: ActivityGraph | null = null;
  participants: ChoreographyParticipant[] = [];
  furniture: FurniturePlacement | undefined = undefined;
  origin: [number, number, number] = [0, 0, 0];
  timeSeconds = 0;
  lastResult: ChoreographySolveResult | null = null;
  roomId: string | null = null;

  private readonly lodCtrl = new LodHysteresisController();
  private readonly listeners = new Set<() => void>();

  get active(): boolean {
    return this.graph !== null && this.participants.length > 0;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        /* isolate subscriber errors */
      }
    }
  }

  startGraph(graphId: string, participants: readonly Omit<ChoreographyParticipant, 'slotId'>[], opts?: StartChoreographyOptions): boolean {
    if (!participants.length) return false;
    const registry = opts?.registry ?? defaultChoreographyRegistry;
    const minAge = participants.reduce((acc, p) => Math.min(acc, Number.isFinite(p.age) ? p.age : 0), Infinity);
    const graph = registry.get(graphId, {
      actorAge: minAge,
      includeAdult: opts?.includeAdult === true,
    });
    if (!graph) return false;

    const origin: [number, number, number] = opts?.origin ? [opts.origin[0], opts.origin[1], opts.origin[2]] : [0, 0, 0];
    const layout = buildPairLayoutForGraph(graph, participants.length);
    const layoutCount = Math.min(participants.length, graph.maxActors === null ? participants.length : Math.max(graph.minActors, graph.maxActors));
    const used = participants.slice(0, layoutCount);

    const halfX = (Number(layout.values['pair.x'] ?? 760) / 1000) * 0.5;
    const pairY = Number(layout.values['pair.y'] ?? 0) / 1000;
    const pairZ = Number(layout.values['pair.z'] ?? 0) / 1000;
    const turnA = ((Number(layout.values['pair.turnA'] ?? 90) || 0) * Math.PI) / 180;
    const turnB = ((Number(layout.values['pair.turnB'] ?? -90) || 0) * Math.PI) / 180;

    this.participants = used.map((p, i) => {
      const slotId = slotIdForIndex(i);
      let position: [number, number, number] = [p.position[0], p.position[1], p.position[2]];
      let yawRad = p.yawRad;
      if (!opts?.preservePositions) {
        if (i === 0) {
          position = [origin[0] - halfX, origin[1], origin[2]];
          yawRad = turnA;
        } else if (i === 1) {
          position = [origin[0] + halfX, origin[1] + pairY, origin[2] + pairZ];
          yawRad = turnB;
        } else {
          const ext = layout.extras.find((e) => e.id === slotId);
          if (ext) {
            position = [origin[0] + ext.x / 1000, origin[1] + ext.y / 1000, origin[2] + ext.z / 1000];
            yawRad = (ext.turn * Math.PI) / 180;
          }
        }
      }
      return {
        ...p,
        slotId,
        allowContact: p.allowContact === true,
        position,
        yawRad,
      };
    });

    this.graph = graph;
    this.origin = origin;
    this.roomId = opts?.roomId ?? null;
    this.furniture =
      opts?.furniture ??
      (graph.furniture && graph.furniture.kind !== 'none' ? { kind: graph.furniture.kind, position: [...origin], yawRad: 0 } : undefined);
    this.timeSeconds = 0;
    this.lodCtrl.reset();
    this.tick(0);
    this.notify();
    return true;
  }

  addParticipant(p: Omit<ChoreographyParticipant, 'slotId'>): boolean {
    if (!this.graph) return false;
    if (this.graph.maxActors !== null && this.participants.length >= this.graph.maxActors) return false;
    const idx = this.participants.length;
    const slotId = slotIdForIndex(idx);
    const angle = (idx * Math.PI * 2) / Math.max(3, idx + 1);
    const radius = 0.85 + Math.floor(idx / 6) * 0.45;
    const position: [number, number, number] = [
      p.position[0] !== 0 || p.position[2] !== 0 ? p.position[0] : this.origin[0] + Math.cos(angle) * radius,
      p.position[1],
      p.position[0] !== 0 || p.position[2] !== 0 ? p.position[2] : this.origin[2] + Math.sin(angle) * radius,
    ];
    this.participants = [
      ...this.participants,
      {
        ...p,
        slotId,
        allowContact: p.allowContact === true,
        position,
      },
    ];
    this.tick(0);
    this.notify();
    return true;
  }

  removeParticipant(actorId: string): boolean {
    const idx = this.participants.findIndex((p) => p.actorId === actorId);
    if (idx < 0) return false;
    if (this.graph && this.participants.length <= this.graph.minActors) return false;
    const remaining = this.participants.filter((p) => p.actorId !== actorId);
    this.participants = remaining.map((p, i) => ({ ...p, slotId: slotIdForIndex(i) }));
    this.tick(0);
    this.notify();
    return true;
  }

  setConsent(actorId: string, allowed: boolean): void {
    let changed = false;
    this.participants = this.participants.map((p) => {
      if (p.actorId !== actorId) return p;
      const next = allowed === true;
      if (p.allowContact !== next) changed = true;
      return { ...p, allowContact: next };
    });
    if (changed) {
      this.tick(0);
      this.notify();
    }
  }

  withdrawAll(): void {
    let changed = false;
    this.participants = this.participants.map((p) => {
      if (p.allowContact) changed = true;
      return { ...p, allowContact: false };
    });
    if (changed || this.lastResult) {
      this.tick(0);
      this.notify();
    }
  }

  tick(dtSeconds: number, opts?: { cameraPosition?: readonly [number, number, number]; frameMs?: number }): ChoreographySolveResult | null {
    if (!this.graph || !this.participants.length) {
      this.lastResult = null;
      return null;
    }
    if (Number.isFinite(dtSeconds) && dtSeconds > 0) this.timeSeconds += dtSeconds;

    const slots = this.participants.map((p) => p.slotId);
    const resolved = resolveGraphForSlots(this.graph, slots);
    const lodStepDown = opts?.frameMs ? this.lodCtrl.update(opts.frameMs) : this.lodCtrl.currentStepDown;

    const solverActors: ChoreographyActorInput[] = this.participants.map((p, i) => ({
      slotId: p.slotId,
      roleId: p.roleId ?? resolved.roles[i]?.roleId ?? p.slotId,
      position: p.position,
      yawRad: p.yawRad,
      scale: p.scale ?? 1,
      bodyPlan: p.bodyPlan ?? 'plantigrade',
      stance: resolved.roles[i]?.preferredStances[0],
      canEscalatePosture: resolved.roles[i]?.canEscalatePosture ?? true,
      allowContact: p.allowContact,
      age: p.age,
      isCameraFocus: i < 2,
    }));

    this.lastResult = solveChoreographyTick({
      actors: solverActors,
      constraints: resolved.constraints,
      handGrips: resolved.handGrips,
      gaze: resolved.gaze,
      rhythm: resolved.rhythm,
      furniture: this.furniture,
      cameraPosition: opts?.cameraPosition,
      timeSeconds: this.timeSeconds,
      lodStepDown,
    });
    return this.lastResult;
  }

  project2D(opts: Omit<Choreography2DProjectionOptions, 'actorIdBySlot'>): ProjectedChoreographyFrame2D | null {
    if (!this.lastResult) return null;
    const actorIdBySlot: Record<ActorSlotId, string> = {};
    for (const p of this.participants) actorIdBySlot[p.slotId] = p.actorId;
    return projectChoreographyTo2D(this.lastResult, { ...opts, actorIdBySlot });
  }

  stop(): void {
    const wasActive = this.active;
    this.graph = null;
    this.participants = [];
    this.furniture = undefined;
    this.lastResult = null;
    this.roomId = null;
    this.timeSeconds = 0;
    this.lodCtrl.reset();
    if (wasActive) this.notify();
  }
}

/** Shared choreography singleton driving live cross-mode World 3D / 2.5D / 2D Side / VN scenes. */
export const worldChoreographySession = new ChoreographySession();

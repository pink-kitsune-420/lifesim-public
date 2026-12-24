import {
  createDefaultExtraActor,
  createPairDocument,
  DEFAULT_EXTRA_ACTORS,
  indexForSlot,
  sampleCues,
  sampleSeparation,
  separationSeconds,
  slotForIndex,
  type ActorSlot,
  type ExtraActorSpec,
  type GroupLayoutPreset,
  type PairCue,
  type PairTargetLink,
} from './pair';
import { PairCycle } from './pair-cycle';
import type { PairInput, Partner } from '../rig3d/pair-preview';
import type { BodyClearance } from '../rig3d/body-clearance';
import type { ActivityGraph, FurnitureKind, LodTierAssignment } from '../rig3d/choreography';

export class PairSession implements PairInput {
  readonly doc = createPairDocument();
  values = $state.raw(this.doc.current);
  history = $state.raw(this.doc.history);
  canGreet = $state(false);
  phaseA = $state(false);
  phaseB = $state(false);
  allowA = $state(false);
  allowB = $state(false);
  actorCount = $state<number>(2);
  scaleA = $state(1.0);
  scaleB = $state(1.0);
  modAnimA = $state('');
  modAnimB = $state('');
  extraActors = $state<ExtraActorSpec[]>(DEFAULT_EXTRA_ACTORS.map((a) => ({ ...a })));
  targetLinks = $state<PairTargetLink[]>([]);
  furniture = $state<FurnitureKind>('none');
  autoSolveChoreography = $state(true);
  choreographyGraph = $state.raw<ActivityGraph | null>(null);
  lodAssignments = $state.raw<readonly LodTierAssignment[]>([]);
  gesture = $state<PairInput['gesture']>('custom');
  paused = $state(false);
  speed = $state(1);
  overlay = $state(false);
  keepApart = $state(false);
  nativePlayback = $state(false);
  private cycle = $state.raw<PairCycle | null>(null);
  cycleSpeed = $state(1);
  cycleTravel = $state(34);
  get continuousMotion() {
    return this.cycle !== null;
  }
  get cycleOffset() {
    return Number(this.values['pair.z']) - Number(this.doc.current['pair.z']);
  }
  startCycle() {
    const id = this.permittedAction;
    if (!id || this.keepApart || this.playingCues || this.separated || this.cycle) return;
    // Preserve older providers which only encoded the direction in the key.
    const direction = this.actions.find((a) => a.id === id)?.cycleDirection ?? (/(^|:)ba\./.test(id) ? 1 : -1);
    this.cycle = new PairCycle(id, direction);
  }
  stopCycle() {
    if (!this.cycle) return;
    this.cycle = null;
    this.values = this.doc.current;
  }
  extraMm = $state(0);
  unresolved = $state(false);
  incomplete = $state(false);
  reading = $state.raw<(BodyClearance & { slots?: readonly [ActorSlot, ActorSlot] }) | null>(null);
  seconds = $state(0);
  brace = $state(true);
  plantFeet = $state(false);
  fitReach = $state(false);
  supportGuides = $state(false);
  support = $state.raw<import('../rig3d/pose-support').PairSupport | null>(null);
  reachGapMm = $state<number | null>(null);
  showPerformance = $state(false);
  fps = $state(0);
  p95 = $state(0);
  levelSupports() {
    if (!this.support || this.playingCues || Math.abs(this.support.liftMm) > 1500 || this.doc.pending) return;
    this.doc.setMany({ 'pair.y': this.support.liftMm }, 'Match support height');
  }
  action = $state('');
  actions = $state.raw<readonly Omit<import('../rig3d/mod-hooks').PairAction, 'connect'>[]>([]);
  rosterVersion = $state(0);
  actionsForPair: (from: ActorSlot, to: ActorSlot) => readonly Omit<import('../rig3d/mod-hooks').PairAction, 'connect'>[] = () => [];
  get permittedAction(): string | null {
    if (this.allowA !== true || this.allowB !== true || this.phaseA || this.phaseB || !this.action) return null;
    return this.actions.some((item) => item.id === this.action) ? this.action : null;
  }
  get canRelease() {
    return this.allowA || this.allowB || this.extraActors.some((a) => a.allow) || this.targetLinks.length > 0;
  }
  setActorCount(n: number) {
    const next = Math.max(2, Math.floor(Number.isFinite(n) ? n : 2));
    const removed = (slot: ActorSlot) => {
      const idx = indexForSlot(slot);
      return idx >= next;
    };
    if (next > 2) {
      const extras = [...this.extraActors];
      for (let i = 2; i < next; i++) {
        const slot = slotForIndex(i);
        if (!extras.some((e) => e.id === slot)) extras.push(createDefaultExtraActor(i));
      }
      this.extraActors = extras;
    }
    if (next < this.actorCount) {
      this.extraActors = this.extraActors.map((a) => (removed(a.id) ? { ...a, allow: false } : a));
      this.targetLinks = this.targetLinks.filter((l) => !removed(l.from) && !removed(l.to));
    }
    this.actorCount = next;
  }
  addActor(patch?: Partial<ExtraActorSpec>): ActorSlot {
    const nextIndex = this.actorCount;
    const slot = slotForIndex(nextIndex);
    this.setActorCount(nextIndex + 1);
    if (patch) this.setExtraActor(slot, patch);
    return slot;
  }
  removeActor(id?: ActorSlot) {
    if (this.actorCount <= 2) return;
    if (!id) {
      this.setActorCount(this.actorCount - 1);
      return;
    }
    const idx = indexForSlot(id);
    if (idx < 2 || idx >= this.actorCount) return;
    this.extraActors = this.extraActors.map((a) => (a.id === id ? { ...a, allow: false } : a));
    this.targetLinks = this.targetLinks.filter((l) => l.from !== id && l.to !== id);
    this.setActorCount(this.actorCount - 1);
  }
  setExtraActor(id: ActorSlot, patch: Partial<ExtraActorSpec>) {
    const idx = indexForSlot(id);
    const existing = this.extraActors.find((a) => a.id === id);
    if (!existing) {
      if (idx < 2) return;
      const base = createDefaultExtraActor(idx);
      this.extraActors = [...this.extraActors, { ...base, ...patch, id, allow: (patch.allow ?? false) === true }];
      return;
    }
    const replacing = patch.partner !== undefined && patch.partner !== existing.partner;
    if (replacing) this.targetLinks = this.targetLinks.filter((l) => l.from !== id && l.to !== id);
    this.extraActors = this.extraActors.map((a) =>
      a.id === id ? { ...a, ...patch, id, allow: !replacing && (patch.allow ?? a.allow) === true } : a,
    );
  }
  addTargetLink(from: ActorSlot, to: ActorSlot, actionId: string) {
    if (!from || !to || from === to || !actionId) return;
    const id = `${from}->${to}:${actionId}`;
    if (this.targetLinks.some((l) => l.id === id)) return;
    this.targetLinks = [...this.targetLinks, { id, from, to, actionId }];
  }
  removeTargetLink(id: string) {
    this.targetLinks = this.targetLinks.filter((l) => l.id !== id);
  }
  applyGroupLayout(preset: GroupLayoutPreset) {
    this.setActorCount(preset.actorCount);
    if (preset.scaleA !== undefined) this.scaleA = preset.scaleA;
    if (preset.scaleB !== undefined) this.scaleB = preset.scaleB;
    // A placement preset never grants contact, even when loaded from a mod.
    for (const actor of preset.extras ?? []) this.setExtraActor(actor.id, { ...actor, allow: false });
    try {
      this.doc.setMany(preset.values, preset.label);
    } catch {
      /* ignore invalid */
    }
  }
  adjust: (id: string, value?: number | string) => string | null = () => null;
  correction: () => readonly [number, number, number] | null = () => null;
  swept = $state(false);
  reachMm = $state<number | null>(null);
  gestureIssue = $state('');
  status = $state('');
  cues = $state.raw<readonly PairCue[]>([]);
  playingCues = $state(false);
  cueIndex = $state(0);
  private cursor = 0;
  retreat: PairInput['retreat'] = null;
  private separating = -1;
  separated = $state(false);
  returnToMarks() {
    this.retreat = null;
    this.separating = -1;
    this.separated = false;
    if (!this.playingCues) this.values = this.doc.current;
  }
  withdraw() {
    this.stopCycle();
    // Revoke the live link synchronously, including while paused. The return
    // path only moves the preview, so neither history nor exports change.
    const wasActive = this.allowA && this.allowB;
    this.action = '';
    this.gesture = 'custom';
    this.keepApart = false;
    this.status = '';
    this.gestureIssue = '';
    if (!wasActive || this.playingCues || this.doc.pending || !sampleSeparation(this.values, separationSeconds).retreat) return;
    this.separated = true;
    this.separating = 0;
    this.advance(0);
  }
  setCues(list: readonly PairCue[]) {
    this.doc.editState('Edit pair sequence', this.cues, list, (v) => {
      this.cues = v;
    });
  }
  playCues() {
    if (!this.cues.length) return;
    this.stopCycle();
    this.returnToMarks();
    this.cursor = 0;
    this.paused = false;
    this.playingCues = true;
    this.advance(0);
  }
  advance(dt: number) {
    if (this.cycle) {
      if (this.permittedAction !== this.cycle.action || this.keepApart || this.playingCues || this.separated) {
        this.stopCycle();
      } else {
        const placement = this.doc.current;
        const z = this.cycle.sample(Number(placement['pair.z']), this.paused ? 0 : dt * this.speed, this.cycleSpeed, this.cycleTravel);
        if (this.values['pair.z'] !== z) this.values = { ...placement, 'pair.z': z };
        return;
      }
    }
    if (this.separating >= 0) {
      this.separating = this.paused ? separationSeconds : Math.min(separationSeconds, this.separating + dt);
      const sample = sampleSeparation(this.doc.current, this.separating);
      this.retreat = sample.retreat;
      this.values = sample.placement;
      if (this.separating === separationSeconds) this.separating = -1;
      return;
    }
    if (!this.playingCues || this.paused) return;
    const sample = sampleCues(this.cues, this.cursor);
    if (sample.done) {
      this.stopCues();
      return;
    }
    this.cueIndex = sample.index;
    this.values = sample.placement;
    this.cursor += dt * this.speed * 1000;
  }
  stopCues() {
    this.playingCues = false;
    this.values = this.doc.current;
    this.paused = true;
    this.release();
  }
  stageAction() {
    const patch = this.actions.find((x) => x.id === this.action)?.placement;
    if (!patch || !this.allowA || !this.allowB || this.playingCues) return false;
    try {
      this.doc.setMany(patch, 'Stage pair action');
      return true;
    } catch {
      return false;
    }
  }
  align() {
    if (!this.allowA || !this.allowB || !this.action || this.keepApart || this.playingCues) return false;
    const v = this.correction();
    if (!v) return false;
    const offset = (axis: string, index: number) => Math.round(Number(this.values['pair.' + axis]) + v[index]! * 1000);
    try {
      this.doc.setMany({ 'pair.x': offset('x', 0), 'pair.y': offset('y', 1), 'pair.z': offset('z', 2) }, 'Align pair anchors');
      return true;
    } catch {
      return false;
    }
  }
  constructor(
    readonly partner: Partner,
    readonly figures = false,
    readonly suppliedActors = 2,
  ) {
    this.doc.subscribe(() => {
      if (this.playingCues) this.stopCues();
      this.returnToMarks();
      this.history = this.doc.history;
    });
  }
  get gap() {
    const g = this.reading?.gapMm;
    if (g === undefined) return this.incomplete ? 'Incomplete body map' : 'Measuring…';
    return Math.abs(g).toFixed(1) + ' mm ' + (g < 0 ? 'overlap' : 'clearance') + (this.incomplete ? ' · partial' : '');
  }
  release(separate = false) {
    this.stopCycle();
    if (separate) this.withdraw();
    this.action = '';
    this.targetLinks = [];
    this.status = '';
    this.gestureIssue = '';
    this.allowA = false;
    this.allowB = false;
    this.extraActors = this.extraActors.map((a) => ({ ...a, allow: false }));
    this.gesture = 'custom';
    this.keepApart = false;
  }
  interrupt() {
    this.paused = true;
    this.release(true);
    this.doc.cancel();
  }
  dispose() {
    this.interrupt();
    this.correction = () => null;
    this.adjust = () => null;
    this.doc.dispose();
  }
}

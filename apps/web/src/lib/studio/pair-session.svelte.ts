import {
  createPairDocument,
  DEFAULT_EXTRA_ACTORS,
  sampleCues,
  sampleSeparation,
  separationSeconds,
  type ActorSlot,
  type ExtraActorSpec,
  type GroupLayoutPreset,
  type PairCue,
  type PairTargetLink,
} from './pair';
import type { PairInput, Partner } from '../rig3d/pair-preview';
import type { BodyClearance } from '../rig3d/body-clearance';

export class PairSession implements PairInput {
  readonly doc = createPairDocument();
  values = $state.raw(this.doc.current);
  history = $state.raw(this.doc.history);
  allowA = $state(false);
  allowB = $state(false);
  actorCount = $state<2 | 3 | 4>(2);
  scaleA = $state(1.0);
  scaleB = $state(1.0);
  modAnimA = $state('');
  modAnimB = $state('');
  extraActors = $state<ExtraActorSpec[]>(DEFAULT_EXTRA_ACTORS.map((a) => ({ ...a })));
  targetLinks = $state<PairTargetLink[]>([]);
  gesture = $state<PairInput['gesture']>('custom');
  paused = $state(false);
  speed = $state(1);
  overlay = $state(true);
  keepApart = $state(false);
  nativePlayback = $state(false);
  continuousMotion = $state(false);
  extraMm = $state(0);
  unresolved = $state(false);
  reading = $state.raw<BodyClearance | null>(null);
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
  actionsForPair: (from: ActorSlot, to: ActorSlot) => readonly Omit<import('../rig3d/mod-hooks').PairAction, 'connect'>[] = () => [];
  setActorCount(n: 2 | 3 | 4) {
    this.actorCount = n;
  }
  setExtraActor(id: 'C' | 'D', patch: Partial<ExtraActorSpec>) {
    this.extraActors = this.extraActors.map((a) => (a.id === id ? { ...a, ...patch } : a));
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
    this.actorCount = preset.actorCount;
    if (preset.scaleA !== undefined) this.scaleA = preset.scaleA;
    if (preset.scaleB !== undefined) this.scaleB = preset.scaleB;
    if (preset.extras) this.extraActors = preset.extras.map((a) => ({ ...a }));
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
    // Revoke the live link synchronously, including while paused. The return
    // path only moves the preview, so neither history nor exports change.
    const wasActive = this.allowA && this.allowB;
    this.action = '';
    this.gesture = 'custom';
    this.keepApart = false;
    this.status = '';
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
    this.returnToMarks();
    this.cursor = 0;
    this.paused = false;
    this.playingCues = true;
    this.advance(0);
  }
  advance(dt: number) {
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
  ) {
    this.doc.subscribe(() => {
      if (this.playingCues) this.stopCues();
      this.returnToMarks();
      this.history = this.doc.history;
    });
  }
  get gap() {
    const g = this.reading?.gapMm;
    return g === undefined ? 'Measuring…' : Math.abs(g).toFixed(1) + ' mm ' + (g < 0 ? 'overlap' : 'clearance');
  }
  release(separate = false) {
    if (separate) this.withdraw();
    this.action = '';
    this.targetLinks = [];
    this.status = '';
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

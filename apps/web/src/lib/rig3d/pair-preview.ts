import { handActions, receivesHandContact } from './pair-hands';
import { createSpellExchange } from './fantasy-effects';
import { createStageShadow } from './stage-shadow';
import { bench as pad, createBench, raisedSupport } from './brace';
import { fitHandTarget, supportPoint, supportGuide, type PairSupport } from './pose-support';
import * as THREE from 'three';
import { rig3DAttachmentHooksOf, type PairAction } from './mod-hooks';
import {
  isAdultHooksAllowed,
  activeEditionAddon,
  BUILTIN_POSES,
  rigPaletteFromVisualSpec,
  type RigPalette,
  type CharacterVisualSpec,
  type PoseId,
} from '@lifesim/bundled';
import type { BodyAnimationId, Rig3DInstance } from './rig3d-types';
import { measure } from '../studio/profile';
import { actorCapsules, capsuleClearance, fitCapsules, sweptObstruction, type BodyCapsule, type BodyClearance } from './body-clearance';
import { createBodyCollisionGroup, solveCharacterPairInteraction } from './scene-interaction';
import type { Values } from '../studio/registry';
import { indexForSlot, slotForIndex, type ActorSlot, type ExtraActorSpec, type PairTargetLink } from '../studio/pair';
import {
  applyChoreographyToRigs,
  assignChoreographyLod,
  createStageFurnitureProp,
  LodHysteresisController,
  resolveGraphForSlots,
  solveChoreographyTick,
  type ActivityGraph,
  type AnchorConstraint,
  type ChoreographyActorInput,
  type ChoreographySolveResult,
  type FurnitureKind,
  type LodTierAssignment,
  type StageFurnitureProp,
} from './choreography';

export type Partner = 'Rowan' | 'Alex' | 'Match';
export interface PairInput {
  values: Readonly<Values>;
  paused: boolean;
  speed: number;
  overlay: boolean;
  keepApart?: boolean;
  plantFeet?: boolean;
  brace?: boolean;
  retreat?: ReturnType<typeof import('../studio/pair').sampleSeparation>['retreat'];
  supportGuides?: boolean;
  fitReach?: boolean;
  action?: string;
  playingCues?: boolean;
  continuousMotion?: boolean;
  allowA: boolean;
  allowB: boolean;
  gesture: 'custom' | 'handshake' | 'high-five' | 'tentacle-greeting' | 'spell-exchange';
  actorCount?: number;
  scaleA?: number;
  scaleB?: number;
  modAnimA?: string;
  modAnimB?: string;
  extraActors?: readonly ExtraActorSpec[];
  targetLinks?: readonly PairTargetLink[];
  furniture?: FurnitureKind;
  autoSolveChoreography?: boolean;
  choreographyGraph?: ActivityGraph | null;
}
function partnerLook(look: Partial<CharacterVisualSpec>, partner: Partner): Partial<CharacterVisualSpec> {
  return partner === 'Match'
    ? look
    : partner === 'Rowan'
      ? {
          skin: 'chestnut',
          hairStyle: 'curly',
          hairColor: 'black',
          heightPct: '108',
          buildPct: '110',
          shoulderPct: '116',
          waistPct: '92',
          hipPct: '96',
          frameBlendPct: '-45',
          faceArchetype: 'sharp-cool',
          faceShape: 'square',
          eyeShape: 'narrow',
          eyeSizePct: '94',
          browShape: 'thick',
          noseStyle: 'broad',
          jawWidthPct: '112',
        }
      : {
          skin: 'olive',
          hairStyle: 'bob',
          hairColor: 'auburn',
          heightPct: '92',
          buildPct: '92',
          shoulderPct: '92',
          waistPct: '86',
          hipPct: '112',
          frameBlendPct: '40',
          faceArchetype: 'soft-moe',
          faceShape: 'heart',
          eyeShape: 'wide',
          eyeSizePct: '112',
          browShape: 'soft-arch',
          noseStyle: 'button',
          lipFullness: 'full',
          jawWidthPct: '90',
        };
}

export function pairPalettes(look: Partial<CharacterVisualSpec>, age: number, frame: string, partner: Partner): [RigPalette, RigPalette] {
  if (!Number.isFinite(age) || age < 18) throw Error('Pair preview requires an adult character.');
  const other = partnerLook(look, partner);
  function dress(spec: Partial<CharacterVisualSpec>, id: 'A' | 'B') {
    const pal = rigPaletteFromVisualSpec(
      { ...spec, topStyle: 'tee', bottomStyle: 'jeans', shoeStyle: 'sneakers', topLayer: 'worn', bottomLayer: 'worn', shoeLayer: 'worn' },
      {
        actorId: 'pair-' + id,
        age: id === 'A' || partner === 'Match' ? age : 28,
        bodyFrame: id === 'A' || partner === 'Match' ? frame : 'neutral',
        dressState: 'clothed',
      },
    );
    return {
      ...pal,
      top: id === 'A' ? '#147d87' : '#ce613f',
      topAccent: id === 'A' ? '#185664' : '#88352c',
      shoes: '#252839',
      bottom: '#364261',
      bottomShade: '#253048',
    };
  }
  return [dress(look, 'A'), dress(other, 'B')];
}

// Refit the same two translucent meshes, even when the closest segments change.
function highlight() {
  const geometry = new THREE.CapsuleGeometry(1, 1, 5, 16);
  const pos = geometry.getAttribute('position');
  const rest = pos.clone();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.46, depthTest: false, depthWrite: false, toneMapped: false }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  mesh.raycast = () => {};
  const up = new THREE.Vector3(0, 1, 0),
    axis = new THREE.Vector3();
  function fit(c: BodyCapsule | undefined, overlap: boolean) {
    mesh.visible = !!c;
    if (!c) return;
    axis.subVectors(c.end, c.start);
    const half = axis.length() / 2,
      radius = c.radiusMm / 1000;
    for (let i = 0; i < pos.count; i++) {
      const y = rest.getY(i);
      pos.setXYZ(i, rest.getX(i) * radius, y * radius + Math.sign(y) * (half - radius * 0.5), rest.getZ(i) * radius);
    }
    pos.needsUpdate = true;
    mesh.position.copy(c.start).lerp(c.end, 0.5);
    mesh.quaternion.setFromUnitVectors(up, axis.normalize());
    mesh.material.color.set(overlap ? '#ffad29' : '#40ffcc');
  }
  return {
    mesh,
    fit,
    dispose() {
      geometry.dispose();
      mesh.material.dispose();
    },
  };
}

export function canPairFigure(p: RigPalette) {
  return p.dressState === 'uncensored' && Number.isFinite(p.age) && p.age! >= 18 && isAdultHooksAllowed(p.age) && !!activeEditionAddon(p.age);
}
export function createPairPreview(palettes: readonly RigPalette[], factory: (p: RigPalette) => Rig3DInstance, figures = false) {
  const eligible = () =>
    palettes.length >= 2 &&
    palettes.every((p) => (figures ? canPairFigure(p) : Number.isFinite(p.age) && p.age! >= 18 && p.dressState === 'clothed'));
  if (!eligible()) throw Error('Choose at least two eligible adult rigs.');
  const group = new THREE.Group();
  let exchange: ReturnType<typeof createSpellExchange> | undefined;
  function endExchange() {
    exchange?.dispose();
    exchange = undefined;
  }
  const actors: Rig3DInstance[] = [];
  const extraLinks = new Map<
    string,
    { actionId: string; fromSlot: ActorSlot; toSlot: ActorSlot; revoke: () => void; link: NonNullable<ReturnType<PairAction['connect']>> }
  >();
  let activeActorCount = 2;
  const lodCtrl = new LodHysteresisController();
  let lastLodAssignments: LodTierAssignment[] = [];
  let lastChoreography: ChoreographySolveResult | null = null;
  let support: PairSupport | null = null,
    reachGapMm: number | null = null;
  let shade: ReturnType<typeof createStageShadow> | undefined;
  let bench: ReturnType<typeof createBench> | undefined;
  let stageFurniture: StageFurnitureProp | undefined;
  const guides = [supportGuide(0x74e8c5), supportGuide(0xffa577)];
  let lastGuides = false;
  const markers = [highlight(), highlight()];
  const contacts = createBodyCollisionGroup('studio-pair');
  let disposed = false;
  let link: ReturnType<PairAction['connect']> = null;
  let action = '',
    status = '',
    current: PairInput | undefined;
  const actions = new Map<string, PairAction>();
  let generation = 0;
  function endLink() {
    generation++;
    try {
      link?.dispose();
    } catch {
      /* a failed mod must not retain the preview */
    }
    link = null;
    action = '';
    status = '';
  }
  function endExtra(id: string) {
    const entry = extraLinks.get(id);
    if (!entry) return;
    extraLinks.delete(id);
    entry.revoke();
    try {
      entry.link.dispose();
    } catch {
      // A failing extension cannot retain permission or block another release.
    }
  }
  const slotForRoot = (root: THREE.Object3D): ActorSlot | null => {
    const idx = actors.findIndex((a) => a.root === root);
    return idx >= 0 ? slotForIndex(idx) : null;
  };
  const canTouch = (index: number) => {
    const rule = actors[index]?.root.userData.ghostTouch;
    return rule === undefined || rule === 'mutual' || rule === 'solid';
  };
  const slotAllowed = (slot: ActorSlot): boolean => {
    const idx = indexForSlot(slot);
    if (!current || disposed || idx < 0 || !canTouch(idx)) return false;
    if (slot === 'A') return current.allowA === true;
    if (slot === 'B') return current.allowB === true;
    if (idx >= activeActorCount) return false;
    const ext = current.extraActors?.find((e) => e.id === slot);
    return ext?.allow === true;
  };
  const permitted = (root: THREE.Object3D) => {
    if (disposed || !eligible() || !current) return false;
    const slot = slotForRoot(root);
    return (slot === 'A' || slot === 'B') && current.action === action && slotAllowed('A') && slotAllowed('B');
  };
  const EXTRA_TOP_PALETTES: readonly [string, string][] = [
    ['#6366f1', '#4338ca'],
    ['#0d9488', '#115e59'],
    ['#d97706', '#92400e'],
    ['#db2777', '#9d174d'],
    ['#2563eb', '#1d4ed8'],
    ['#65a30d', '#3f6212'],
  ];
  function buildExtraPalette(slot: ActorSlot, partnerKind: Partner): RigPalette {
    // Slot controls identify the actor, while accent colors distinguish
    // roles on stage. Supplied extra palettes bypass this factory entirely.
    const idx = Math.max(2, indexForSlot(slot));
    const actorId = 'pair-' + slot;
    const reference = palettes[0]!;
    const rebuilt: RigPalette =
      partnerKind === 'Match'
        ? { ...reference, actorId }
        : rigPaletteFromVisualSpec(
            {
              ...partnerLook({}, partnerKind),
              topStyle: 'tee',
              bottomStyle: 'jeans',
              shoeStyle: 'sneakers',
              topLayer: 'worn',
              bottomLayer: 'worn',
              shoeLayer: 'worn',
            },
            {
              actorId,
              age: 28,
              bodyFrame: 'neutral',
              dressState: figures ? 'uncensored' : 'clothed',
              customAnatomy: figures ? palettes[idx % 2]?.customAnatomy : undefined,
            },
          );
    const [top, topAccent] = EXTRA_TOP_PALETTES[(idx - 2) % EXTRA_TOP_PALETTES.length]!;
    return figures
      ? rebuilt
      : {
          ...rebuilt,
          top,
          topAccent,
          shoes: '#252839',
          bottom: '#364261',
          bottomShade: '#253048',
        };
  }
  let rosterVersion = 0;
  const builtPartners = new Map<ActorSlot, Partner>();
  function ensureExtraActors(targetCount: number, extras: readonly ExtraActorSpec[] = []) {
    const safeTarget = Math.max(2, Math.floor(targetCount));
    if (activeActorCount !== safeTarget) rosterVersion++;
    activeActorCount = safeTarget;
    for (let idx = 2; idx < safeTarget; ++idx) {
      const slot = slotForIndex(idx);
      const partner = extras.find((e) => e.id === slot)?.partner ?? (idx % 2 === 0 ? 'Alex' : 'Rowan');
      const old = actors[idx];
      // Explicit preset palettes own their identity. Layouts only move them.
      if (old && (palettes[idx] || builtPartners.get(slot) === partner)) continue;
      const rig = factory(buildExtraPalette(slot, partner));
      if (old) {
        for (const [id, entry] of extraLinks) if (entry.fromSlot === slot || entry.toSlot === slot) endExtra(id);
        contacts.dispose();
        old.root.removeFromParent();
        old.dispose();
      }
      builtPartners.set(slot, partner);
      actors[idx] = rig;
      group.add(rig.root);
      rosterVersion++;
    }
    for (let i = 2; i < actors.length; i++) actors[i]!.root.visible = i < safeTarget;
  }
  function actionsForPair(fromSlot: ActorSlot, toSlot: ActorSlot): PairAction[] {
    const idxA = indexForSlot(fromSlot);
    const idxB = indexForSlot(toSlot);
    const aObj = actors[idxA];
    const bObj = actors[idxB];
    if (
      disposed ||
      !eligible() ||
      idxA < 0 ||
      idxB < 0 ||
      idxA >= activeActorCount ||
      idxB >= activeActorCount ||
      !aObj ||
      !bObj ||
      !canTouch(idxA) ||
      !canTouch(idxB) ||
      fromSlot === toSlot
    )
      return [];
    const discovered: PairAction[] = [];
    for (const hook of rig3DAttachmentHooksOf({ actorAge: palettes[0]!.age, includeAdult: figures })) {
      if (!hook.pairActions || (hook.adultOnly && !figures)) continue;
      try {
        for (const opt of hook.pairActions(
          aObj.root,
          bObj.root,
          figures && hook.adultOnly ? { hands: () => handActions(aObj.root, bObj.root) } : undefined,
        )) {
          if (!opt?.id || !opt.label || typeof opt.connect !== 'function') continue;
          discovered.push({ ...opt, id: `${hook.id}:${opt.id}` });
        }
      } catch {
        /* ignore failed hook */
      }
    }
    return discovered;
  }
  let adjustmentPending = false;
  function adjust(id: string, value?: number | string): string | null {
    if (!link?.adjust || !permitted(first.root) || !permitted(second.root)) return null;
    const control = actions.get(action)?.controls?.find((c) => c.id === id);
    if (!control) return null;
    if (control.kind === 'range') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < control.min || value > control.max) return null;
    } else if (control.kind === 'choice') {
      if (typeof value !== 'string' || !control.options.includes(value)) return null;
    } else if (value !== undefined) return null;
    try {
      const result = link.adjust(id, value);
      if (result !== null) adjustmentPending = true;
      return result;
    } catch {
      endLink();
      status = 'Action unavailable';
      return null;
    }
  }
  function correction() {
    if (!link || !permitted(first.root) || !permitted(second.root)) return null;
    try {
      const delta = link.correction?.();
      if (!delta || !Number.isFinite(delta.lengthSq())) return null;
      return [delta.x, delta.y, delta.z] as const;
    } catch {
      return null;
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    endLink();
    for (const id of extraLinks.keys()) endExtra(id);
    contacts.dispose();
    endExchange();
    group.removeFromParent();
    group.clear();
    bench?.dispose();
    stageFurniture?.dispose();
    stageFurniture = undefined;
    shade?.dispose();
    for (const guide of guides) guide.dispose();
    for (const marker of markers) marker.dispose();
    for (const actor of actors) actor.dispose();
  }
  try {
    for (const p of palettes) {
      const actor = factory(p);
      actors.push(actor);
      group.add(actor.root);
    }
    for (const marker of markers) group.add(marker.mesh);
  } catch (e) {
    dispose();
    throw e;
  }
  const first = actors[0]!,
    second = actors[1]!;
  for (const hook of rig3DAttachmentHooksOf({ actorAge: palettes[0].age, includeAdult: figures })) {
    if (!canTouch(0) || !canTouch(1) || !hook.pairActions || (hook.adultOnly && !figures)) continue;
    try {
      for (const option of hook.pairActions(
        first.root,
        second.root,
        figures && hook.adultOnly ? { hands: () => handActions(first.root, second.root) } : undefined,
      )) {
        if (!option?.id || !option.label || typeof option.connect !== 'function') continue;
        const key = hook.id + ':' + option.id;
        if (actions.has(key)) continue;
        const ids = new Set<string>();
        const controls = (option.controls ?? []).filter((c) => {
          if (!c?.id || !c.label || ids.has(c.id)) return false;
          if (
            c.kind !== 'trigger' &&
            !(c.kind === 'choice' && Array.isArray(c.options) && c.options.length > 0 && c.options.includes(c.initial)) &&
            !(
              c.kind === 'range' &&
              [c.min, c.max, c.initial].every(Number.isSafeInteger) &&
              c.min < c.max &&
              c.initial >= c.min &&
              c.initial <= c.max
            )
          )
            return false;
          ids.add(c.id);
          return true;
        });
        actions.set(key, {
          id: option.id,
          label: option.label,
          category: option.category,
          placement: option.placement,
          cycleDirection: option.cycleDirection === 1 || option.cycleDirection === -1 ? option.cycleDirection : undefined,
          controls,
          connect: option.connect.bind(option),
        });
      }
    } catch {
      /* an unavailable extension contributes no additional actions */
    }
  }
  let previous: [BodyCapsule[], BodyCapsule[]] | undefined,
    swept = false,
    reachMm: number | null = null;
  let last: Readonly<Values> | undefined,
    lastMode = '',
    lastOverlay = false,
    seconds = 0;
  let incomplete = false;
  let reading: (BodyClearance & { slots?: readonly [ActorSlot, ActorSlot] }) | null = null;
  let extra = 0,
    unresolved = false,
    frame = 0;
  const canGreet = canTouch(0) && canTouch(1) && !!first.greetWithTentacle && !!second.getInteractionSockets;
  let greetingTime = 0;
  let hand: THREE.Vector3 | null = null;
  let handInset = 0.03;
  // In the posed open hands the opposing pads extend about 26% of the
  // wrist-to-middle-knuckle distance each. Account for unequal hand scales.
  function palmDepth(actor: Rig3DInstance, side: 'left' | 'right', scale = 1) {
    const knuckle = actor.root.getObjectByName((side === 'left' ? 'l' : 'r') + 'Middle1');
    return knuckle ? 0.26 * knuckle.position.length() * THREE.MathUtils.clamp(scale, 0.08, 6) : 0.03;
  }
  let hands: ['left' | 'right', 'left' | 'right'] = ['right', 'right'];
  const axis = new THREE.Vector3();
  const center = new THREE.Vector3();
  function palmCentre(actor: Rig3DInstance) {
    // The grip socket is at the wrist. Follow the open hand towards its
    // second index joint so the stream touches the middle of the palm.
    const s = actor.getInteractionSockets!();
    return s.rHandGrip.position.clone().lerp(s.rFingerTipIndex.position, 0.5);
  }
  function sample(actor: Rig3DInstance) {
    const joints = actor.getJointWorldPositions();
    const capsules = actorCapsules(actor, joints);
    return { joints, capsules };
  }
  // Capsules own their endpoints. Moving these copies never mutates the rig.
  function translate(sampled: ReturnType<typeof sample>, distance: number) {
    if (!distance) return;
    for (const capsule of sampled.capsules) {
      capsule.start.addScaledVector(axis, distance);
      capsule.end.addScaledVector(axis, distance);
    }
  }
  let lowCostTick = 0;
  function step(input: PairInput, dt: number, opts?: { lowCost?: boolean; frameMs?: number }) {
    if (disposed) throw Error('Pair preview is closed.');
    const lowCost = !!opts?.lowCost;
    const throttleChecks = lowCost && lowCostTick++ % 2 === 1;
    const { values: v, paused, speed, overlay, allowA, allowB, gesture } = input;
    current = input;
    if (!eligible()) {
      dispose();
      throw Error('Pair access ended.');
    }
    const requestedCount = Math.max(2, Math.floor(Number.isFinite(input.actorCount) ? input.actorCount! : 2));
    if (requestedCount > 2 || requestedCount !== activeActorCount || (actors.length > 2 && !last)) {
      ensureExtraActors(requestedCount, input.extraActors);
    }
    const contact = allowA === true && allowB === true && canTouch(0) && canTouch(1);
    const selected = contact && input.action && actions.has(input.action) ? input.action : '';
    const switched = selected !== action;
    if (switched) {
      endLink();
      action = selected;
      if (action) {
        try {
          const active = generation;
          link = actions.get(action)!.connect((root) => generation === active && permitted(root));
        } catch {
          link = null;
        }
        if (!link) status = 'Unavailable';
      }
    }
    // Synchronize additive multi-partner target links (including shared-orifice multi-contact on B/C/D)
    const desiredLinks = new Map<string, PairTargetLink>();
    for (const tl of input.targetLinks ?? []) {
      if (tl.from !== tl.to && slotAllowed(tl.from) && slotAllowed(tl.to)) {
        desiredLinks.set(tl.id, tl);
      }
    }
    for (const [id, entry] of extraLinks) {
      const wanted = desiredLinks.get(id);
      if (wanted?.from !== entry.fromSlot || wanted.to !== entry.toSlot || wanted.actionId !== entry.actionId) endExtra(id);
    }
    for (const [id, tl] of desiredLinks) {
      if (extraLinks.has(id)) continue;
      const opt = actionsForPair(tl.from, tl.to).find((a) => a.id === tl.actionId || a.id.endsWith(`:${tl.actionId}`));
      if (!opt) continue;
      const { from, to, actionId } = tl;
      let live = true;
      const revoke = () => {
        live = false;
      };
      try {
        const conn = opt.connect((root) => {
          const slot = slotForRoot(root);
          return live && (slot === from || slot === to) && slotAllowed(from) && slotAllowed(to) && eligible();
        });
        if (conn) extraLinks.set(id, { actionId, fromSlot: from, toSlot: to, revoke, link: conn });
        else revoke();
      } catch {
        revoke();
      }
    }
    // Tangibility affects presentation only after both participants opt in.
    // Clear on withdrawal even during paused playback.
    for (let i = 0; i < activeActorCount; i++) {
      const data = actors[i]!.root.userData;
      if (data.ghostTouch !== 'mutual') continue;
      const slot = slotForIndex(i);
      data.materialized = (i < 2 && contact) || Array.from(extraLinks.values()).some((entry) => entry.fromSlot === slot || entry.toSlot === slot);
    }
    const fit = contact && !!input.keepApart;
    const requested = contact && !selected && !extraLinks.size ? gesture : 'custom';
    const manual = requested === 'handshake' || requested === 'high-five';
    // Decide which wrists a side-by-side gesture would use before issuing
    // either IK target. Never reach across the torso for a substitute.
    const turnA = THREE.MathUtils.degToRad(Number(v['pair.turnA']));
    const turnB = THREE.MathUtils.degToRad(Number(v['pair.turnB']));
    const dx = Number(v['pair.x']),
      dz = Number(v['pair.z']);
    const lateral = (dx * Math.cos(turnA) - dz * Math.sin(turnA)) / (Math.hypot(dx, dz) || 1);
    const sideBySide = manual && Math.cos(turnA - turnB) > 0.75 && Math.abs(lateral) > 0.75;
    const requestedHands: typeof hands = sideBySide ? (lateral > 0 ? ['left', 'right'] : ['right', 'left']) : ['right', 'right'];
    let gestureIssue = '';
    if (requested === 'tentacle-greeting' && !canGreet) {
      gestureIssue = 'A needs a movable tentacle and B needs a palm for this greeting.';
    } else if (requested !== 'custom') {
      for (const index of [0, 1] as const) {
        if (index === 0 && requested === 'tentacle-greeting') continue;
        const actor = index ? second : first;
        const side = requestedHands[index];
        const sockets = actor.getInteractionSockets?.();
        const grip = sockets?.[side === 'left' ? 'lHandGrip' : 'rHandGrip'];
        const tip = requested === 'spell-exchange' ? sockets?.rFingerTipIndex : grip;
        if (!grip || grip.available === false || !tip || tip.available === false || !actor.setHandIkTarget) {
          gestureIssue =
            (index ? 'B' : 'A') +
            '’s ' +
            side +
            ' hand is unavailable. ' +
            (sideBySide ? 'Change the placement or choose Body response.' : 'Choose Body response or change the limb setting.');
          break;
        }
      }
    }
    const mode = !contact || selected || extraLinks.size || gestureIssue ? 'off' : gesture;
    const abreast = sideBySide && !gestureIssue;
    const greeting = mode === 'tentacle-greeting';
    const casting = mode === 'spell-exchange';
    if (!casting) endExchange();
    if (!greeting) greetingTime = 0;
    const adapt = !!input.fitReach && (mode === 'handshake' || mode === 'high-five');
    const raised = !greeting && !casting && input.brace !== false && mode !== 'handshake' && mode !== 'high-five' ? raisedSupport(v) : null;
    const extrasSig = JSON.stringify([
      requestedCount,
      input.scaleA ?? 1,
      input.scaleB ?? 1,
      input.modAnimA ?? '',
      input.modAnimB ?? '',
      input.extraActors ?? [],
      allowA,
      allowB,
      input.targetLinks ?? [],
      input.furniture ?? 'none',
      input.autoSolveChoreography !== false,
      input.choreographyGraph?.id ?? '',
    ]);
    const activeFurniture: FurnitureKind = input.furniture && input.furniture !== 'none' ? input.furniture : 'none';
    const config =
      (raised ? 'supported-' : '') +
      mode +
      (adapt ? '-reach' : '') +
      (fit ? '-fit' : '') +
      (input.plantFeet ? '-plant' : '') +
      '|f=' +
      activeFurniture +
      '|g=' +
      (input.choreographyGraph?.id ?? '') +
      '|' +
      extrasSig;
    const changed = last !== v || lastMode !== config || switched;
    const continuing = (input.playingCues || input.continuousMotion) && lastMode === config && !switched;
    if (changed) {
      if (!continuing) contacts.dispose();
      const x = Number(v['pair.x']),
        z = Number(v['pair.z']);
      if (!continuing) extra = 0;
      unresolved = false;
      axis.set(x, 0, z);
      if (axis.lengthSq() === 0) axis.set(1, 0, 0);
      else axis.normalize();
      if (activeFurniture !== 'none') {
        if (!stageFurniture || stageFurniture.kind !== activeFurniture) {
          stageFurniture?.dispose();
          stageFurniture = createStageFurnitureProp(activeFurniture);
        }
        stageFurniture.place({ kind: activeFurniture, position: [0, 0, 0], yawRad: 0 });
        if (!stageFurniture.group.parent) group.add(stageFurniture.group);
      } else if (stageFurniture) {
        stageFurniture.group.removeFromParent();
      }
      if (raised && activeFurniture === 'none') {
        bench ??= createBench();
        shade ??= createStageShadow();
        if (!shade.mesh.parent) group.add(shade.mesh);
        if (!bench.group.parent) group.add(bench.group);
      } else {
        bench?.group.removeFromParent();
        shade?.mesh.removeFromParent();
      }
      hands = abreast ? requestedHands : ['right', 'right'];
      handInset = abreast ? (palmDepth(first, hands[0], input.scaleA) + palmDepth(second, hands[1], input.scaleB)) / 2 : 0.03;
      hand = solveCharacterPairInteraction(first, second, {
        distanceM: Math.hypot(x, z) / 1000 + extra,
        axisYawRad: Math.atan2(axis.x, axis.z),
        kind: abreast || mode === 'off' || mode === 'tentacle-greeting' || mode === 'spell-exchange' ? 'custom' : mode,
        wristInsetM: 0.03,
      }).handContactWorld;
      if (abreast) {
        const forward = new THREE.Vector3(Math.sin(turnA) + Math.sin(turnB), 0, Math.cos(turnA) + Math.cos(turnB)).normalize();
        hand = forward.multiplyScalar(0.19).setY(mode === 'high-five' ? 1.44 : 1.04);
        const inset = Math.min(handInset, Math.hypot(x, z) / 2000) + extra / 2;
        const grip = 'open';
        first.setHandIkTarget?.(hands[0], hand.clone().addScaledVector(axis, -inset), grip);
        second.setHandIkTarget?.(hands[1], hand.clone().addScaledVector(axis, inset), grip);
      }
      if (greeting) {
        const offer = axis.clone().multiplyScalar(0.075);
        offer.y = 0.96 * (input.scaleB ?? 1) + Number(v['pair.y'] ?? 0) / 1000;
        second.setHandIkTarget?.('right', offer, 'open');
      }
      // The supported actor and furniture stay fixed in world space.
      // Track the midpoint with the camera while the other actor steps back.
      const retreat = raised && !contact ? input.retreat : null;
      const sign = raised?.index === 1 ? -1 : 1;
      center.set(0, 0, 0);
      if (retreat) center.set(retreat.dx, 0, retreat.dz).multiplyScalar(sign * 0.5);
      actors.slice(0, activeActorCount).forEach((actor, i) => {
        if (i < 2) {
          const key = i ? 'B' : 'A';
          const sc = Math.max(0.08, Math.min(6.0, (i === 0 ? input.scaleA : input.scaleB) ?? 1));
          actor.root.scale.setScalar(sc);
          actor.root.position.add(center);
          actor.root.position.y = i ? Number(v['pair.y'] ?? 0) / 1000 : 0;
          actor.root.rotation.y = THREE.MathUtils.degToRad(Number(v['pair.turn' + key]));
          actor.root.updateMatrixWorld(true);
          actor.setLookAtTarget?.(null);
          const motion = String(v['pair.motion' + key]);
          const pose = BUILTIN_POSES[motion as PoseId];
          if (last?.['pair.motion' + key] !== motion || (last?.['pair.turn' + key] !== v['pair.turn' + key] && !continuing))
            actor.applyPose(pose ?? BUILTIN_POSES['squat-stand']);
          actor.setAnimationState?.({
            localFloor: true,
            retreatFeet:
              retreat && i !== raised?.index && retreat.stride.progress < 1
                ? ([retreat.stride.left, retreat.stride.right].map((foot) =>
                    axis
                      .clone()
                      .multiplyScalar(sign * foot.forward)
                      .setY(foot.lift),
                  ) as [THREE.Vector3, THREE.Vector3])
                : null,
            supportStanding: !!raised && raised.index !== i,
            supportSoleDelta: raised?.index === i ? ((i ? first : second).getSolePlane?.() ?? 0) - (actor.getSolePlane?.() ?? 0) : 0,
            supportLift: raised?.index === i ? raised.lift : 0,
            plantFeet: !!input.plantFeet,
            fitHandReach: adapt,
            pairPalm: abreast ? { side: hands[i]!, inward: axis.clone().multiplyScalar(i ? -1 : 1), raised: mode === 'high-five' } : null,
            bodyLoop: pose ? 'pose-static' : (motion as BodyAnimationId),
            activeModAnimationId: (i === 0 ? input.modAnimA : input.modAnimB) || null,
            leftHandPose: raised?.index === i || hands[i] === 'left' ? 'open' : 'relaxed',
            rightHandPose:
              hands[i] === 'left'
                ? 'relaxed'
                : raised?.index === i || abreast
                  ? 'open'
                  : mode === 'handshake'
                    ? 'cylinder-grip'
                    : mode === 'high-five' || casting || (greeting && i === 1)
                      ? 'open'
                      : 'relaxed',
          });
        } else {
          const slotId = slotForIndex(i);
          const ext = input.extraActors?.find((e) => e.id === slotId);
          const sc = Math.max(0.08, Math.min(6.0, ext?.scale ?? 1));
          actor.root.scale.setScalar(sc);
          actor.root.position.set((ext?.x ?? 0) / 1000, (ext?.y ?? 0) / 1000, (ext?.z ?? 760) / 1000);
          actor.root.rotation.y = THREE.MathUtils.degToRad(ext?.turn ?? 180);
          actor.root.updateMatrixWorld(true);
          actor.setLookAtTarget?.(null);
          const motion = ext?.motion || 'idle';
          const pose = BUILTIN_POSES[motion as PoseId];
          actor.applyPose(pose ?? BUILTIN_POSES['squat-stand']);
          actor.setAnimationState?.({
            localFloor: true,
            plantFeet: !!input.plantFeet,
            bodyLoop: pose ? 'pose-static' : (motion as BodyAnimationId),
            activeModAnimationId: ext?.modAnimationId || null,
            leftHandPose: 'relaxed',
            rightHandPose: 'relaxed',
          });
        }
      });
      last = v;
      lastMode = config;
    }
    const update = !paused || changed || adjustmentPending;
    if (update || overlay !== lastOverlay || !!input.supportGuides !== lastGuides) {
      if (lastGuides !== !!input.supportGuides) {
        lastGuides = !!input.supportGuides;
        for (const guide of guides) {
          if (lastGuides) group.add(guide.mesh);
          else guide.mesh.removeFromParent();
        }
      }
      frame++;
      lastOverlay = overlay;
      const delta = paused ? 0 : dt * speed;
      seconds += delta;
      adjustmentPending = false;
      const deferred: (() => void)[] = [];
      const wristInset = () => Math.min(handInset, Math.hypot(Number(v['pair.x']), Number(v['pair.z'])) / 2000) + extra / 2;
      let aim = hand;
      if (update) {
        reachGapMm = null;
        if (adapt && hand) {
          const offset = axis.clone().multiplyScalar(wristInset());
          const wanted = hand.clone();
          wanted.y += Number(v['pair.y'] ?? 0) / 2000;
          const fit = fitHandTarget(first.getJointWorldPositions(), second.getJointWorldPositions(), wanted, offset, hands);
          if (fit) {
            aim = fit.target;
            reachGapMm = fit.gapMm;
            const pose = mode === 'handshake' && hands[0] === hands[1] ? 'cylinder-grip' : 'open';
            first.setHandIkTarget?.(hands[0], aim.clone().sub(offset), pose);
            second.setHandIkTarget?.(hands[1], aim.clone().add(offset), pose);
          }
        }
        if (casting) {
          for (const [i, actor] of [first, second].entries()) {
            const offer = new THREE.Vector3(-0.14, 1.13 + 0.05 * Math.sin((seconds * Math.PI) / 1.6 + i * Math.PI), 0.28);
            actor.setHandIkTarget?.('right', actor.root.localToWorld(offer), 'open');
          }
        }
        const finish = measure('pair rig updates');
        const linkTargets = new Set<string>();
        if (link) {
          linkTargets.add('A');
          linkTargets.add('B');
        }
        for (const entry of extraLinks.values()) {
          linkTargets.add(entry.fromSlot);
          linkTargets.add(entry.toSlot);
        }
        const lodStepDown = opts?.frameMs ? lodCtrl.update(opts.frameMs) : lodCtrl.currentStepDown;
        const activeSlots = Array.from({ length: activeActorCount }, (_, i) => slotForIndex(i));
        const resolvedGraph = input.choreographyGraph ? resolveGraphForSlots(input.choreographyGraph, activeSlots) : null;
        const motionToStance = (m: string): ChoreographyActorInput['stance'] =>
          m === 'seated'
            ? 'sit'
            : m === 'kneeling' || m === 'kneeling-spread'
              ? 'kneel'
              : m === 'lying' || m === 'lying-reclined' || m === 'sleeping'
                ? 'recline'
                : m === 'all-fours'
                  ? 'all-fours'
                  : 'stand';
        const solverActors: ChoreographyActorInput[] = [];
        for (let i = 0; i < activeActorCount; i++) {
          const actor = actors[i]!;
          const slot = slotForIndex(i);
          const ext = i >= 2 ? input.extraActors?.find((e) => e.id === slot) : undefined;
          const sc = i === 0 ? (input.scaleA ?? 1) : i === 1 ? (input.scaleB ?? 1) : (ext?.scale ?? 1);
          const motion = i === 0 ? String(v['pair.motionA'] ?? 'idle') : i === 1 ? String(v['pair.motionB'] ?? 'idle') : (ext?.motion ?? 'idle');
          const roleId = resolvedGraph?.roles[i]?.roleId ?? slot;
          solverActors.push({
            slotId: slot,
            roleId,
            position: [actor.root.position.x, actor.root.position.y, actor.root.position.z],
            yawRad: actor.root.rotation.y,
            scale: Math.max(0.08, Math.min(6, sc)),
            bodyPlan: palettes[i]?.lowerBody ?? 'plantigrade',
            stance: motionToStance(motion),
            allowContact: slotAllowed(slot),
            age: palettes[i]?.age ?? 28,
            isCameraFocus: i < 2 || linkTargets.has(slot),
          });
        }
        const activeLinkCounts = new Map<ActorSlot, number>();
        if (link) {
          activeLinkCounts.set('A', (activeLinkCounts.get('A') ?? 0) + 1);
          activeLinkCounts.set('B', (activeLinkCounts.get('B') ?? 0) + 1);
        }
        for (const entry of extraLinks.values()) {
          activeLinkCounts.set(entry.fromSlot, (activeLinkCounts.get(entry.fromSlot) ?? 0) + 1);
          activeLinkCounts.set(entry.toSlot, (activeLinkCounts.get(entry.toSlot) ?? 0) + 1);
        }
        lastLodAssignments = assignChoreographyLod(solverActors, activeLinkCounts, undefined, lodStepDown);

        // Run hierarchical 4-tier solver when extra links, a choreography graph, or furniture anchors are active.
        const useChoreoSolver =
          input.autoSolveChoreography !== false &&
          (extraLinks.size > 0 || !!input.choreographyGraph || (!!input.furniture && input.furniture !== 'none'));
        if (useChoreoSolver) {
          const constraints: AnchorConstraint[] = [...(resolvedGraph?.constraints ?? [])];
          for (const [id, entry] of extraLinks) {
            constraints.push({
              id: `link:${id}`,
              kind: 'contact',
              fromRole: entry.fromSlot,
              fromSocket: 'pelvis_front',
              toRole: entry.toSlot,
              toSocket: entry.actionId.includes('mouth') || entry.actionId.includes('oral') ? 'mouth' : 'pelvis_front',
              priority: 100,
              targetGapMm: entry.actionId.includes('mouth') || entry.actionId.includes('oral') ? 420 : 480,
              maxTensionMm: 90,
            });
          }
          lastChoreography = solveChoreographyTick({
            actors: solverActors,
            constraints,
            handGrips: resolvedGraph?.handGrips,
            gaze: resolvedGraph?.gaze,
            rhythm: resolvedGraph?.rhythm,
            furniture: input.furniture && input.furniture !== 'none' ? { kind: input.furniture, position: [0, 0, 0] } : undefined,
            timeSeconds: seconds,
            lodStepDown,
          });
          lastLodAssignments = lastChoreography.lodAssignments;
          const rigMap = new Map<ActorSlot, Rig3DInstance>();
          for (let i = 0; i < activeActorCount; i++) rigMap.set(slotForIndex(i), actors[i]!);
          applyChoreographyToRigs(rigMap, lastChoreography);
          if (changed) {
            // Pose newly switched stances/furniture fits first, then re-solve live 2-pass arm IK against
            // the true posed joints so paused initial frames (e.g. couch-cuddle) never use standing heights.
            for (let i = 0; i < activeActorCount; i++) actors[i]!.update(0, seconds);
            applyChoreographyToRigs(rigMap, lastChoreography);
          }
        } else {
          lastChoreography = null;
          for (let i = 0; i < activeActorCount; i++) {
            const actor = actors[i]!;
            const lod = lastLodAssignments[i];
            if (lod && actor.setDetailViewDistance) {
              const dist = lod.tier === 'high' ? 0.5 : lod.tier === 'medium' ? 2.8 : lod.tier === 'low' ? 6.5 : 14;
              actor.setDetailViewDistance(dist);
            }
          }
        }

        for (let i = 0; i < activeActorCount; i++) {
          const actor = actors[i]!;
          const slot = slotForIndex(i);
          const lod = lastLodAssignments[i];
          const shouldSkipLowTick = !changed && !switched && lod && lod.updateStride > 1 && frame % lod.updateStride !== 0 && !linkTargets.has(slot);
          if (lowCost || (lod && lod.tier !== 'high')) actor.fabric?.enable(false);
          actor.setPlayback?.({ paused });
          if (shouldSkipLowTick) continue;
          if (receivesHandContact(actor.root) || linkTargets.has(slot)) actor.update(delta, seconds, (complete) => deferred.push(complete));
          else actor.update(delta, seconds);
        }
        finish();
      }
      if (throttleChecks && !changed && !switched && last !== null && deferred.length === 0) {
        return {
          center,
          braced: !!raised,
          seconds,
          reading,
          incomplete,
          contact,
          frame,
          extraMm: extra * 1000,
          unresolved,
          swept,
          reachMm,
          gestureIssue,
          status,
          support,
          reachGapMm,
          lodAssignments: lastLodAssignments,
          choreography: lastChoreography,
        };
      }
      const finish = measure('pair clearance and colliders');
      const a = sample(first),
        b = sample(second);
      if (fit && update) {
        // The joints already include the previous frame's root movement.
        // Re-evaluate in authored space so the offset cannot accumulate.
        translate(a, extra / 2);
        translate(b, -extra / 2);
        const lower = Math.max(0, extra - 0.25 * delta);
        const next = fitCapsules(a.capsules, b.capsules, axis, lower);
        unresolved = next === null;
        const shift = (next ?? 0) - extra;
        extra = next ?? 0;
        translate(a, -extra / 2);
        translate(b, extra / 2);
        if (shift) {
          actors.slice(0, 2).forEach((actor, i) => {
            const sign = i ? 1 : -1;
            const motion = (sign * shift) / 2;
            actor.root.position.addScaledVector(axis, motion);
            actor.root.updateMatrixWorld(true);
            for (const p of Object.values(i ? b.joints : a.joints)) p.addScaledVector(axis, motion);
            // Keep each reach local to its actor. A shared fixed target
            // would pull both wrists into the obstruction again next frame.
            if (aim)
              actor.setHandIkTarget?.(
                hands[i]!,
                aim.clone().addScaledVector(axis, sign * wristInset()),
                mode === 'handshake' && hands[0] === hands[1] ? 'cylinder-grip' : 'open',
              );
          });
        }
      }
      let dimensions: PairSupport['brace'];
      if (bench && raised) {
        const actor = raised.index ? second : first;
        const joints = raised.index ? b.joints : a.joints;
        const lift = raised.lift - ((raised.index ? first : second).getSolePlane?.() ?? 0);
        const floor = actor.root.position.y - lift;
        const low = Math.min(joints.lAnkle?.y ?? floor, joints.rAnkle?.y ?? floor);
        const fitted = actor.getBraceFit?.();
        bench.place(actor.root, lift, fitted ? floor + fitted.step : low - 0.07, fitted?.top);
        if (lastGuides && fitted && joints.lWrist && joints.rWrist) {
          const error = (point: THREE.Vector3, sign: number) => {
            const wrist = point.clone().applyMatrix4(inverse);
            return Math.hypot(wrist.x - sign * pad.halfSpan, wrist.y - fitted.top - pad.palm, wrist.z - pad.wrist);
          };
          const inverse = actor.root.matrixWorld.clone().invert();
          dimensions = {
            restMm: Math.round((lift + fitted.top) * 1000),
            stepMm: Math.round(fitted.step * 1000),
            wristMm: Math.max(error(joints.lWrist, 1), error(joints.rWrist, -1)) * 1000,
          };
        }
        shade?.feet([a.joints.lAnkle, a.joints.rAnkle, b.joints.lAnkle, b.joints.rAnkle], floor);
      }
      const left = lastGuides ? supportPoint(a.joints) : null,
        right = lastGuides ? supportPoint(b.joints) : null;
      guides[0]!.show(left);
      guides[1]!.show(right);
      support = null;
      if (left && right) {
        const differenceMm = (right.point.y - left.point.y) * 1000;
        support = {
          brace: dimensions,
          first: left.label,
          second: right.label,
          differenceMm,
          liftMm: Math.round(Number(v['pair.y'] ?? 0) - differenceMm),
        };
      }
      const next: [BodyCapsule[], BodyCapsule[]] = [a.capsules, b.capsules];
      reading = capsuleClearance(...next);
      if (update) {
        swept = !!previous && !!reading && !reading.overlaps && sweptObstruction(...previous, ...next);
        previous = reading && !reading.overlaps ? next : undefined;
        const wristErrors = aim
          ? [a, b].map(({ joints }, i) => {
              const goal = aim!.clone().addScaledVector(axis, (i ? 1 : -1) * wristInset());
              return (hands[i] === 'left' ? joints.lWrist : joints.rWrist)?.distanceTo(goal) ?? NaN;
            })
          : [];
        reachMm = hand && wristErrors.every(Number.isFinite) ? Math.max(...wristErrors) * 1000 : null;
        if (link) {
          try {
            if (swept || unresolved) {
              endLink();
              action = selected;
              status = 'Interrupted · reselect action';
            } else status = link.step(delta);
          } catch {
            endLink();
            action = selected;
            status = 'Action unavailable';
          }
        }
        for (const [linkId, entry] of extraLinks) {
          try {
            entry.link.step(delta);
          } catch {
            endExtra(linkId);
          }
        }
      }
      // All links have now committed or released their own channel.
      if (deferred.length) {
        const end = measure('pair receiving surfaces');
        for (const complete of deferred) complete();
        end();
      }
      if (casting && update) {
        if (unresolved || swept) endExchange();
        else {
          exchange ??= createSpellExchange(group);
          exchange.update(palmCentre(first), palmCentre(second), delta);
        }
      }
      if (greeting && update) {
        if (unresolved || swept) greetingTime = 0;
        else {
          greetingTime += delta;
          const phase = greetingTime % 4;
          const weight = THREE.MathUtils.smoothstep(phase, 0.18, 1.36) * (1 - THREE.MathUtils.smoothstep(phase, 2.38, 3.62));
          const palm = second.getInteractionSockets!().rHandGrip.position;
          reachMm = first.greetWithTentacle!(palm, weight);
          // The greeting poses one chain after the approach sweep. The
          // displayed distance and scene contacts must use its final pose.
          a.capsules = actorCapsules(first, a.joints);
          reading = capsuleClearance(a.capsules, b.capsules);
        }
      }
      // Measure every active pair without enabling contact. Swept checks
      // and the optional automatic fit above remain scoped to A and B.
      incomplete = !reading;
      const samples = [a, b];
      let closestFirst = a,
        closestSecond = b;
      for (let i = 2; i < activeActorCount; ++i) {
        const candidate = sample(actors[i]!);
        for (let j = 0; j < i; ++j) {
          const other = samples[j]!;
          const gap = capsuleClearance(other.capsules, candidate.capsules);
          if (!gap) incomplete = true;
          else if (!reading || gap.gapMm < reading.gapMm) {
            reading = { ...gap, slots: [slotForIndex(j), slotForIndex(i)] };
            closestFirst = other;
            closestSecond = candidate;
          }
        }
        samples.push(candidate);
      }
      // Known overlaps are useful even with incomplete data. A positive
      // distance for a subset cannot establish clearance for the group.
      if (incomplete && !reading?.overlaps) reading = null;
      if (contact && update) {
        if (unresolved || swept) contacts.dispose();
        else {
          const activeActors = actors.slice(0, activeActorCount);
          const capMap = new Map<Rig3DInstance, ReturnType<typeof sample>>([
            [first, a],
            [second, b],
          ]);
          for (let i = 2; i < activeActorCount; ++i) capMap.set(activeActors[i]!, samples[i]!);
          contacts.update(
            activeActors.filter((_, i) => slotAllowed(slotForIndex(i))),
            capMap,
          );
        }
      }

      markers[0]!.fit(overlay && reading ? closestFirst.capsules.find((c) => c.id === reading?.first) : undefined, !!reading?.overlaps);
      markers[1]!.fit(overlay && reading ? closestSecond.capsules.find((c) => c.id === reading?.second) : undefined, !!reading?.overlaps);
      finish();
    }
    return {
      center,
      braced: !!raised,
      seconds,
      reading,
      incomplete,
      contact,
      frame,
      extraMm: extra * 1000,
      unresolved,
      swept,
      reachMm,
      gestureIssue,
      status,
      support,
      reachGapMm,
      lodAssignments: lastLodAssignments,
      choreography: lastChoreography,
    };
  }
  return {
    group,
    step,
    dispose,
    correction,
    adjust,
    // Measure the neutral rigs once. The camera stays still during a gait,
    // while allowing for differences in stature and head attachments.
    standingHeights: [first, second].map((actor) => actor.getBoundingMetrics().height),
    tentacleRadii: [first, second].map((actor) => actor.tentacleRadius ?? 0),
    canGreet,
    phaseA: !canTouch(0),
    phaseB: !canTouch(1),
    actionsForPair,
    actorCount: () => activeActorCount,
    rosterVersion: () => rosterVersion,
    lodAssignments: () => lastLodAssignments,
    choreography: () => lastChoreography,
    setInspectionVisibility(opts: { xray?: boolean; cutaway?: boolean; interiorPortId?: string | null; probeLight?: boolean }) {
      for (const actor of actors) actor.setInspectionVisibility?.(opts);
    },
    actions: [...actions].map(([id, v]) => ({
      id,
      label: v.label,
      ...(v.category ? { category: v.category } : {}),
      placement: v.placement,
      ...(v.cycleDirection ? { cycleDirection: v.cycleDirection } : {}),
      controls: v.controls,
    })),
  };
}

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
import { bodyCapsules, capsuleClearance, fitCapsules, sweptObstruction, type BodyCapsule, type BodyClearance } from './body-clearance';
import { createBodyCollisionGroup, solveCharacterPairInteraction } from './scene-interaction';
import type { Values } from '../studio/registry';
import type { ActorSlot, ExtraActorSpec, PairTargetLink } from '../studio/pair';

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
  gesture: 'custom' | 'handshake' | 'high-five';
  actorCount?: 2 | 3 | 4;
  scaleA?: number;
  scaleB?: number;
  modAnimA?: string;
  modAnimB?: string;
  extraActors?: readonly ExtraActorSpec[];
  targetLinks?: readonly PairTargetLink[];
}
export function pairPalettes(look: Partial<CharacterVisualSpec>, age: number, frame: string, partner: Partner): [RigPalette, RigPalette] {
  if (!Number.isFinite(age) || age < 18) throw Error('Pair preview requires an adult character.');
  const other: Partial<CharacterVisualSpec> =
    partner === 'Match'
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
  function fit(c: ReturnType<typeof bodyCapsules>[number] | undefined, overlap: boolean) {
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
  const actors: Rig3DInstance[] = [];
  const extraLinks = new Map<
    string,
    { actionId: string; fromSlot: ActorSlot; toSlot: ActorSlot; link: NonNullable<ReturnType<PairAction['connect']>> }
  >();
  const slotNames: readonly ActorSlot[] = ['A', 'B', 'C', 'D'];
  let activeActorCount = 2;
  let support: PairSupport | null = null,
    reachGapMm: number | null = null;
  let shade: ReturnType<typeof createStageShadow> | undefined;
  let bench: ReturnType<typeof createBench> | undefined;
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
    for (const entry of extraLinks.values()) {
      try {
        entry.link.dispose();
      } catch {
        /* ignore */
      }
    }
    extraLinks.clear();
    action = '';
    status = '';
  }
  const slotForRoot = (root: THREE.Object3D): ActorSlot | null => {
    const idx = actors.findIndex((a) => a.root === root);
    return idx >= 0 && idx < slotNames.length ? slotNames[idx]! : null;
  };
  const slotAllowed = (slot: ActorSlot): boolean => {
    if (!current || disposed) return false;
    if (slot === 'A') return current.allowA === true;
    if (slot === 'B') return current.allowB === true;
    if (activeActorCount < (slot === 'C' ? 3 : 4)) return false;
    const ext = current.extraActors?.find((e) => e.id === slot);
    return ext?.allow === true;
  };
  const permitted = (root: THREE.Object3D) => {
    if (disposed || !eligible() || !current) return false;
    const slot = slotForRoot(root);
    if (!slot) return false;
    if (slot === 'A' || slot === 'B') {
      return current.action === action ? current.allowA === true && current.allowB === true : slotAllowed(slot);
    }
    return slotAllowed(slot);
  };
  function buildExtraPalette(slot: 'C' | 'D', partnerKind: Partner): RigPalette {
    const base = palettes[slot === 'C' ? 1 : 0] ?? palettes[0]!;
    const spec: Partial<CharacterVisualSpec> =
      partnerKind === 'Match'
        ? { skin: 'warm-fair', hairStyle: 'wavy-medium', hairColor: 'dark-brown' }
        : {
            skin: slot === 'C' ? 'warm-ivory' : 'chestnut',
            hairStyle: slot === 'C' ? 'bob' : 'short',
            hairColor: slot === 'C' ? 'blonde' : 'black',
          };
    const rebuilt = rigPaletteFromVisualSpec(
      {
        ...spec,
        topStyle: 'tee',
        bottomStyle: 'jeans',
        shoeStyle: 'sneakers',
        topLayer: 'worn',
        bottomLayer: 'worn',
        shoeLayer: 'worn',
      },
      {
        actorId: `pair-${slot}`,
        age: Math.max(18, base.age || 24),
        dressState: figures ? base.dressState : 'clothed',
        customAnatomy: figures ? base.customAnatomy : undefined,
      },
    );
    return figures
      ? rebuilt
      : {
          ...rebuilt,
          top: slot === 'C' ? '#6366f1' : '#0d9488',
          topAccent: slot === 'C' ? '#4338ca' : '#115e59',
          shoes: '#252839',
          bottom: '#364261',
          bottomShade: '#253048',
        };
  }
  function ensureExtraActors(targetCount: 2 | 3 | 4, extras: readonly ExtraActorSpec[] = []) {
    activeActorCount = targetCount;
    while (actors.length < targetCount) {
      const idx = actors.length;
      const slot = idx === 2 ? 'C' : 'D';
      const spec = extras.find((e) => e.id === slot);
      const pal = palettes[idx] ?? buildExtraPalette(slot, spec?.partner ?? (idx === 2 ? 'Alex' : 'Rowan'));
      const rigInst = factory(pal);
      actors.push(rigInst);
      group.add(rigInst.root);
    }
    for (let i = 2; i < actors.length; i++) {
      actors[i]!.root.visible = i < targetCount;
    }
  }
  function actionsForPair(fromSlot: ActorSlot, toSlot: ActorSlot): PairAction[] {
    const idxA = slotNames.indexOf(fromSlot);
    const idxB = slotNames.indexOf(toSlot);
    const aObj = actors[idxA];
    const bObj = actors[idxB];
    if (!aObj || !bObj || fromSlot === toSlot) return [];
    const discovered: PairAction[] = [];
    for (const hook of rig3DAttachmentHooksOf({ actorAge: palettes[0]!.age, includeAdult: figures })) {
      if (!hook.pairActions || (hook.adultOnly && !figures)) continue;
      try {
        for (const opt of hook.pairActions(aObj.root, bObj.root)) {
          if (!opt?.id || !opt.label || typeof opt.connect !== 'function') continue;
          discovered.push({ ...opt, id: `${hook.id}:${opt.id}` });
        }
      } catch {
        /* ignore failed hook */
      }
    }
    return discovered;
  }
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
      return link.adjust(id, value);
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
    contacts.dispose();
    group.removeFromParent();
    group.clear();
    bench?.dispose();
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
    if (!hook.pairActions || (hook.adultOnly && !figures)) continue;
    try {
      for (const option of hook.pairActions(first.root, second.root)) {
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
  let reading: BodyClearance | null = null;
  let extra = 0,
    unresolved = false,
    frame = 0;
  let hand: THREE.Vector3 | null = null;
  const axis = new THREE.Vector3();
  const center = new THREE.Vector3();
  function sample(actor: Rig3DInstance) {
    const joints = actor.getJointWorldPositions();
    const capsules = bodyCapsules(joints);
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
  function step(input: PairInput, dt: number) {
    if (disposed) throw Error('Pair preview is closed.');
    const { values: v, paused, speed, overlay, allowA, allowB, gesture } = input;
    current = input;
    if (!eligible()) {
      dispose();
      throw Error('Pair access ended.');
    }
    const requestedCount = input.actorCount === 4 ? 4 : input.actorCount === 3 ? 3 : 2;
    if (requestedCount > actors.length || requestedCount !== activeActorCount) {
      ensureExtraActors(requestedCount, input.extraActors);
    }
    const contact = allowA === true && allowB === true;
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
    for (const [id, activeEntry] of extraLinks) {
      if (!desiredLinks.has(id) || !slotAllowed(activeEntry.fromSlot) || !slotAllowed(activeEntry.toSlot)) {
        try {
          activeEntry.link.dispose();
        } catch {
          /* ignore */
        }
        extraLinks.delete(id);
      }
    }
    for (const [id, tl] of desiredLinks) {
      if (extraLinks.has(id)) continue;
      const opt = actionsForPair(tl.from, tl.to).find((a) => a.id === tl.actionId || a.id.endsWith(`:${tl.actionId}`));
      if (!opt) continue;
      try {
        const active = generation;
        const conn = opt.connect((root) => generation === active && slotAllowed(slotForRoot(root) ?? tl.from));
        if (conn) extraLinks.set(id, { actionId: tl.actionId, fromSlot: tl.from, toSlot: tl.to, link: conn });
      } catch {
        /* ignore failed extra link */
      }
    }
    const fit = contact && !!input.keepApart;
    const mode = contact && !selected ? gesture : 'off';
    const adapt = !!input.fitReach && (mode === 'handshake' || mode === 'high-five');
    const raised = input.brace !== false && mode !== 'handshake' && mode !== 'high-five' ? raisedSupport(v) : null;
    const extrasSig = JSON.stringify([
      requestedCount,
      input.scaleA ?? 1,
      input.scaleB ?? 1,
      input.modAnimA ?? '',
      input.modAnimB ?? '',
      input.extraActors ?? [],
    ]);
    const config =
      (raised ? 'supported-' : '') + mode + (adapt ? '-reach' : '') + (fit ? '-fit' : '') + (input.plantFeet ? '-plant' : '') + '|' + extrasSig;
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
      if (raised) {
        bench ??= createBench();
        shade ??= createStageShadow();
        if (!shade.mesh.parent) group.add(shade.mesh);
        if (!bench.group.parent) group.add(bench.group);
      } else {
        bench?.group.removeFromParent();
        shade?.mesh.removeFromParent();
      }
      hand = solveCharacterPairInteraction(first, second, {
        distanceM: Math.hypot(x, z) / 1000 + extra,
        axisYawRad: Math.atan2(axis.x, axis.z),
        kind: contact && !selected ? gesture : 'custom',
        wristInsetM: 0.03,
      }).handContactWorld;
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
            bodyLoop: pose ? 'pose-static' : (motion as BodyAnimationId),
            activeModAnimationId: (i === 0 ? input.modAnimA : input.modAnimB) || null,
            leftHandPose: raised?.index === i ? 'open' : 'relaxed',
            rightHandPose: raised?.index === i ? 'open' : mode === 'handshake' ? 'cylinder-grip' : mode === 'high-five' ? 'open' : 'relaxed',
          });
        } else {
          const slotId = i === 2 ? 'C' : 'D';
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
    if (!paused || changed || overlay !== lastOverlay || !!input.supportGuides !== lastGuides) {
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
      const update = !paused || changed;
      const wristInset = () => Math.min(0.03, Math.hypot(Number(v['pair.x']), Number(v['pair.z'])) / 2000) + extra / 2;
      let aim = hand;
      if (update) {
        reachGapMm = null;
        if (adapt && hand) {
          const offset = axis.clone().multiplyScalar(wristInset());
          const wanted = hand.clone();
          wanted.y += Number(v['pair.y'] ?? 0) / 2000;
          const fit = fitHandTarget(first.getJointWorldPositions(), second.getJointWorldPositions(), wanted, offset);
          if (fit) {
            aim = fit.target;
            reachGapMm = fit.gapMm;
            const pose = mode === 'handshake' ? 'cylinder-grip' : 'open';
            first.setHandIkTarget?.('right', aim.clone().sub(offset), pose);
            second.setHandIkTarget?.('right', aim.clone().add(offset), pose);
          }
        }
        const finish = measure('pair rig updates');
        for (const actor of actors.slice(0, activeActorCount)) {
          actor.setPlayback?.({ paused });
          actor.update(delta, seconds);
        }
        finish();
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
                'right',
                aim.clone().addScaledVector(axis, sign * wristInset()),
                mode === 'handshake' ? 'cylinder-grip' : 'open',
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
              return joints.rWrist?.distanceTo(goal) ?? 0;
            })
          : [];
        reachMm = hand ? Math.max(...wristErrors) * 1000 : null;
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
            try {
              entry.link.dispose();
            } catch {
              /* ignore */
            }
            extraLinks.delete(linkId);
          }
        }
      }
      if (contact && update) {
        if (unresolved || swept) contacts.dispose();
        else {
          const activeActors = actors.slice(0, activeActorCount);
          const capMap = new Map<Rig3DInstance, ReturnType<typeof sample>>([
            [first, a],
            [second, b],
          ]);
          for (const extraActor of activeActors.slice(2)) capMap.set(extraActor, sample(extraActor));
          contacts.update(activeActors, capMap);
        }
      }

      markers[0]!.fit(overlay && reading ? a.capsules.find((c) => c.id === reading?.first) : undefined, !!reading?.overlaps);
      markers[1]!.fit(overlay && reading ? b.capsules.find((c) => c.id === reading?.second) : undefined, !!reading?.overlaps);
      finish();
    }
    return {
      center,
      braced: !!raised,
      seconds,
      reading,
      contact,
      frame,
      extraMm: extra * 1000,
      unresolved,
      swept,
      reachMm,
      status,
      support,
      reachGapMm,
    };
  }
  return {
    group,
    step,
    dispose,
    correction,
    adjust,
    actionsForPair,
    actorCount: () => activeActorCount,
    setInspectionVisibility(opts: { xray?: boolean; cutaway?: boolean; interiorPortId?: string | null; probeLight?: boolean }) {
      for (const actor of actors) actor.setInspectionVisibility?.(opts);
    },
    actions: [...actions].map(([id, v]) => ({
      id,
      label: v.label,
      ...(v.category ? { category: v.category } : {}),
      placement: v.placement,
      controls: v.controls,
    })),
  };
}

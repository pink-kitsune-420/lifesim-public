<script lang="ts">
  import * as THREE from 'three';
  import { onMount, untrack } from 'svelte';
  import {
    CHIBI_PRESETS,
    boxOfSolids,
    designSolids,
    designUses,
    resolveArtStyle,
    rigPaletteFromVisualSpec,
    type FurnitureBook,
    type FurnitureDesign,
    type ScaleTraditionDef,
    type SpeciesModelId,
    type WorldKitId,
  } from '@lifesim/bundled';
  import { snapPart } from '../../lib/creator/furniture-edit';
  import { getActiveAnatomyDetail } from '../../lib/rig3d/anatomy-detail';
  import { buildProceduralAnimeRig } from '../../lib/rig3d/procedural-anime-rig';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import type { Rig3DInstance } from '../../lib/rig3d/rig3d-types';
  import { CHIBI_SCALE, buildChibiRig, seatLift } from '../../lib/world/chibi-figure';
  import { designGroup } from '../../lib/world/furniture-mesh';
  import { drawDesign, hipsOn } from '../../lib/world/furniture-parts';
  import { createWorldMaterials, disposeParts, type WorldMaterials } from '../../lib/world/prop-mesh';
  import { roomTheme } from '../../lib/world/room-themes';
  import { worldStyleOf } from '../../lib/world/world-style';
  import { paintParts, tone } from '../world/prop-paint-2d';

  export type StageView = 'split' | '3d' | '2d';
  export type FigurePose = 'none' | 'stand' | 'use';

  let {
    design,
    book,
    kit = null,
    artStyleId = 'semi-realistic-anime',
    view = 'split',
    tradition,
    pose = 'stand',
    room = true,
    selected = $bindable<string | null>(null),
    locked = false,
    onmove,
    ondrop,
    onkey,
  }: {
    design: FurnitureDesign;
    book: FurnitureBook;
    kit?: WorldKitId | null;
    artStyleId?: string;
    view?: StageView;
    /** Whose measures the figure has. */
    tradition: ScaleTraditionDef;
    pose?: FigurePose;
    room?: boolean;
    selected?: string | null;
    /** Look, but nothing can be moved: a draft nobody has taken yet. */
    locked?: boolean;
    onmove?: (part: string, to: { x: number; y: number; z: number }) => void;
    ondrop?: () => void;
    onkey?: (e: KeyboardEvent) => void;
  } = $props();

  let canvas3D = $state<HTMLCanvasElement>();
  let canvas2D = $state<HTMLCanvasElement>();
  let failed = $state('');
  const show3D = $derived(view !== '2d' && !failed);
  const show2D = $derived(view !== '3d' || !!failed);
  const art = $derived(resolveArtStyle(artStyleId));

  let renderer: THREE.WebGLRenderer | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  const sun = new THREE.DirectionalLight('#fff3df', 2.3);
  const sky = new THREE.HemisphereLight('#ffffff', '#b8a890', 0.95);
  const marker = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#ffb64d'));
  let mats: WorldMaterials | null = null;
  let model: THREE.Group | null = null;
  let shell: THREE.Group | null = null;
  let figure: Rig3DInstance | null = null;
  let figureKey = '';
  let figureScale = 1;

  // ---- camera
  const eye = { yaw: 0.55, pitch: 0.38, dist: 3.4 };
  let fitted = '';
  const box = () => boxOfSolids(designSolids(design, book));
  /** What the camera looks at. It stays put while parts are moved, so that they move and not the view. */
  const focus = new THREE.Vector3();
  /** What the person is on. Four legs don't fold onto a seat: they stand beside it. */
  const used = () =>
    pose === 'use'
      ? designUses(design, book).find((u) => u.kind === 'lie' || (u.kind === 'sit' && tradition.occupant.bodyPlan !== 'quadruped'))
      : undefined;
  export function fit() {
    const b = box();
    const on = used();
    if (on) {
      const { heightM } = tradition.occupant;
      b.maxY = Math.max(b.maxY, on.y + (on.kind === 'sit' ? heightM * 0.58 : 0.4));
      if (on.kind === 'sit') b.maxZ += 0.35;
    } else if (pose !== 'none') {
      b.maxX += 0.45 + tradition.occupant.widthM;
      b.maxZ = Math.max(b.maxZ, b.minZ + tradition.occupant.depthM + 0.3);
      b.maxY = Math.max(b.maxY, tradition.occupant.heightM);
    }
    focus.set((b.minX + b.maxX) / 2, Math.max(0.25, b.maxY * 0.48), (b.minZ + b.maxZ) / 2);
    eye.dist = Math.max(1.4, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ, b.maxY) * 1.85);
    draw();
  }
  export function zoom(k: number) {
    eye.dist = Math.max(0.5, Math.min(18, eye.dist * k));
    draw();
  }

  let due = 0;
  function draw() {
    due ||= requestAnimationFrame(() => {
      due = 0;
      if (show3D) draw3D();
      if (show2D) draw2D();
    });
  }

  function size(canvas: HTMLCanvasElement) {
    return { w: Math.max(120, canvas.clientWidth), h: Math.max(120, canvas.clientHeight), dpr: Math.min(window.devicePixelRatio || 1, 2) };
  }

  function start(): boolean {
    if (renderer) return true;
    if (!canvas3D) return false;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas3D, antialias: true, preserveDrawingBuffer: true });
    } catch {
      failed = 'This browser can’t draw in 3D here, so this is the 2D view.';
      return false;
    }
    renderer.shadowMap.enabled = true;
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.015;
    marker.userData.isStageHelper = true;
    (marker.material as THREE.LineBasicMaterial).depthTest = false;
    marker.renderOrder = 10;
    scene.add(sun, sun.target, sky, marker);
    rebuildAll();
    return true;
  }
  function stop() {
    cancelAnimationFrame(due);
    due = 0;
    if (model) disposeParts(model);
    dropShell();
    dropFigure();
    mats?.dispose();
    renderer?.dispose();
    scene.clear();
    renderer = mats = model = null;
  }

  function rebuildAll() {
    const style = resolveRenderStyleFromRender(art.render);
    mats?.dispose();
    mats = createWorldMaterials({
      cel: style.shading.toneBands > 0,
      ink: style.lineArt.lineArtAmount > 0.1 ? style.lineArt.inkColor : null,
      style: worldStyleOf(style),
    });
    mats.setLight(1, true);
    rebuildModel();
    rebuildShell();
    rebuildFigure();
  }
  function rebuildModel() {
    if (!mats) return;
    if (model) {
      scene.remove(model);
      disposeParts(model);
    }
    model = designGroup(design, mats, { book, kit });
    scene.add(model);
  }
  function dropShell() {
    shell?.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    if (shell) scene.remove(shell);
    shell = null;
  }
  const look = $derived(roomTheme('living', kit));
  function rebuildShell() {
    dropShell();
    shell = new THREE.Group();
    const hue = (c: string) => mats?.hue(c) ?? c;
    const sheet = (g: THREE.BufferGeometry, c: string) => {
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: hue(c), roughness: 0.9 }));
      m.receiveShadow = true;
      shell!.add(m);
      return m;
    };
    const b = box();
    if (room) {
      const back = b.minZ - 0.06;
      const w = Math.max(7, (b.maxX - b.minX) * 3);
      const floor = sheet(new THREE.PlaneGeometry(w, 7), look.floorHex);
      floor.rotation.x = -Math.PI / 2;
      floor.position.z = back + 3.5;
      sheet(new THREE.PlaneGeometry(w, 2.8), look.wallHex).position.set(0, 1.4, back);
      sheet(new THREE.BoxGeometry(w, 0.1, 0.02), look.trimHex).position.set(0, 0.05, back + 0.01);
      scene.background = new THREE.Color(hue(look.wallHex)).multiplyScalar(0.8);
    } else {
      const floor = sheet(new THREE.CircleGeometry(Math.max(2.2, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) * 1.4), 48), '#cfc8bb');
      floor.rotation.x = -Math.PI / 2;
      scene.background = new THREE.Color('#e7e2d8');
    }
    scene.add(shell);
  }

  const SPECIES: Partial<Record<ScaleTraditionDef['occupant']['bodyPlan'], SpeciesModelId>> = {
    quadruped: 'centaur',
    digitigrade: 'harpy-avian',
    serpentine: 'lamia-naga',
  };
  function dropFigure() {
    if (figure) {
      scene.remove(figure.root);
      figure.dispose();
    }
    figure = null;
    figureKey = '';
  }
  function rebuildFigure() {
    if (pose === 'none') return dropFigure();
    const key = `${tradition.id}|${art.id}`;
    if (key !== figureKey) {
      dropFigure();
      const { occupant } = tradition;
      const palette = {
        ...rigPaletteFromVisualSpec(
          { speciesModel: SPECIES[occupant.bodyPlan] ?? 'human', topStyle: 'long-sleeve' },
          { actorId: 'furniture-scale', age: 30, dressState: 'clothed' },
        ),
        hair: '#4a3b36',
        top: '#8d99a8',
        bottom: '#4b5563',
      };
      if (tradition.visualDefault === 'chibi' && CHIBI_PRESETS.length) {
        const style = resolveRenderStyleFromRender(art.render);
        figure = buildChibiRig({ ...palette, expression: 'neutral' }, art.render, {
          cel: style.shading.toneBands > 0,
          ink: style.lineArt.lineArtAmount > 0.1 ? style.lineArt.inkColor : '#2a1622',
          lift: (m) => m,
        });
        figureScale = CHIBI_SCALE;
      } else {
        figure = buildProceduralAnimeRig(palette, art.render, {
          detailPreset: { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false },
        });
        figureScale = occupant.bodyPlan === 'biped' ? occupant.heightM / 1.7 : 1;
      }
      figure.root.scale.setScalar(figureScale);
      figure.root.traverse((o) => (o.castShadow = true));
      figureKey = key;
      scene.add(figure.root);
    }
    placeFigure();
  }
  /** On it if it can be sat or lain on and that is asked for; otherwise beside it. */
  function placeFigure() {
    if (!figure) return;
    const use = used();
    const b = box();
    const { root } = figure;
    if (use) {
      const bodyLoop = use.kind === 'lie' ? 'lying' : 'seated';
      const hips = hipsOn(use);
      root.position.set(hips.x, 0, hips.z);
      root.rotation.y = ((use.turns ?? 0) * Math.PI) / 2;
      figure.setAnimationState?.({ bodyLoop });
      figure.setFurnitureSupport?.({ bodyLoop, seatHeightM: use.y / figureScale }, true);
    } else {
      root.position.set(b.maxX + 0.25 + tradition.occupant.widthM / 2, 0, Math.max(Math.min(0.2, b.maxZ), b.minZ + tradition.occupant.depthM));
      root.rotation.y = 0;
      figure.setAnimationState?.({ bodyLoop: 'idle' });
      figure.setFurnitureSupport?.(undefined, true);
    }
    // A pose is eased into: let it arrive.
    for (let i = 0; i < 24; i++) figure.update(0.05, i * 0.05, undefined, false);
    // Short legs don't reach the floor from up there: they rest on it, as in the game.
    if (use && !figure.setFurnitureSupport) {
      root.updateMatrixWorld(true);
      const { lHip, rHip } = figure.getJointWorldPositions();
      if (lHip && rHip) root.position.y += seatLift(use.kind === 'lie' ? 'lying' : 'seated', (lHip.y + rHip.y) / 2, use.y);
    }
  }

  function draw3D() {
    if (!start() || !renderer || !canvas3D) return;
    const { w, h, dpr } = size(canvas3D);
    renderer.setPixelRatio(dpr);
    const now = renderer.getSize(new THREE.Vector2());
    if (now.x !== w || now.y !== h) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const b = box();
    const at = focus;
    const far = eye.dist * Math.max(1, 1.15 / Math.max(0.4, camera.aspect));
    camera.position.set(
      at.x + Math.sin(eye.yaw) * Math.cos(eye.pitch) * far,
      Math.max(0.06, at.y + Math.sin(eye.pitch) * far),
      at.z + Math.cos(eye.yaw) * Math.cos(eye.pitch) * far,
    );
    camera.lookAt(at);
    const reach = Math.max(2, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ), b.maxY);
    sun.position.set(at.x + reach * 0.9, reach * 1.9, at.z + reach * 1.5);
    sun.target.position.copy(at);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 6 });
    sun.shadow.camera.updateProjectionMatrix();
    const part = selected && !locked ? model?.children.find((c) => c.name === selected) : undefined;
    marker.visible = !!part;
    if (part) marker.box.setFromObject(part).expandByScalar(0.008);
    // From behind, the wall would be in the way.
    if (shell && room) for (const o of shell.children.slice(1)) o.visible = Math.cos(eye.yaw) > 0.05;
    renderer.render(scene, camera);
  }

  function draw2D() {
    const ctx = canvas2D?.getContext('2d');
    if (!ctx || !canvas2D) return;
    const { w, h, dpr } = size(canvas2D);
    if (canvas2D.width !== Math.round(w * dpr) || canvas2D.height !== Math.round(h * dpr)) {
      canvas2D.width = Math.round(w * dpr);
      canvas2D.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const d = drawDesign(design, book, kit);
    const [kz, ky] = [0.5, 0.9];
    const s = Math.min((w * 0.8) / Math.max(0.6, d.w), (h * 0.74) / Math.max(0.6, d.h * ky + d.d * kz), 420);
    const style = resolveRenderStyleFromRender(art.render);
    const paper = worldStyleOf(style);
    const foot = h * 0.9 - (d.d / 2) * s * kz;
    const wall = foot - (d.d / 2 + 0.06) * s * kz;
    ctx.fillStyle = room ? look.wallHex : '#e7e2d8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = room ? look.floorHex : '#cfc8bb';
    ctx.fillRect(0, wall, w, h - wall);
    if (room) {
      ctx.fillStyle = look.trimHex;
      ctx.fillRect(0, wall - 0.1 * s * ky, w, 0.1 * s * ky);
      ctx.fillStyle = tone(look.floorHex, -0.14);
      ctx.fillRect(0, wall, w, 1);
    }
    ctx.fillStyle = 'rgba(30, 22, 30, 0.16)';
    ctx.beginPath();
    ctx.ellipse(w / 2, foot, (d.w / 2 + 0.05) * s, (d.d / 2 + 0.05) * s * kz, 0, 0, Math.PI * 2);
    ctx.fill();
    paintParts(
      ctx,
      d.parts,
      0,
      0,
      0,
      { s, ox: w / 2, oy: foot, kz, ky },
      { ink: style.lineArt.lineArtAmount > 0.1 ? style.lineArt.inkColor : null, daylight: 1, style: paper },
    );
  }

  /** A small picture of it by itself, for lists. */
  export function picture(): string | undefined {
    const from = canvas3D && renderer ? canvas3D : canvas2D;
    if (!from) return undefined;
    const held = { pose: figure?.root.visible, marker: marker.visible };
    if (figure) figure.root.visible = false;
    const was = selected;
    selected = null;
    if (from === canvas3D) draw3D();
    else draw2D();
    const out = document.createElement('canvas');
    [out.width, out.height] = [192, 144];
    const k = Math.max(192 / from.width, 144 / from.height);
    out.getContext('2d')!.drawImage(from, (192 - from.width * k) / 2, (144 - from.height * k) / 2, from.width * k, from.height * k);
    if (figure && held.pose) figure.root.visible = true;
    selected = was;
    draw();
    return out.toDataURL('image/jpeg', 0.82);
  }

  // ---- hands on
  const ray = new THREE.Raycaster();
  const at = new THREE.Vector2();
  let held: {
    part: string;
    from: { x: number; y: number; z: number };
    plane: THREE.Plane;
    grip: THREE.Vector3;
    side: 1 | -1;
    up: boolean;
    moved: boolean;
  } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let apart = 0;
  let turning = false;
  /** Moving up and down instead of about the floor. */
  let lifting = $state(false);

  function aim(e: PointerEvent) {
    const r = canvas3D!.getBoundingClientRect();
    at.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(at, camera);
  }
  function down(e: PointerEvent) {
    canvas3D!.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size > 1) {
      held = null;
      apart = gap();
      return;
    }
    turning = true;
    if (locked || !model || e.button > 0) return;
    aim(e);
    const hit = ray.intersectObject(model, true).find((i) => i.object.userData.part && (i.object as THREE.Mesh).isMesh);
    const id = hit?.object.userData.part as string | undefined;
    if (!hit || !id) {
      tapped = { x: e.clientX, y: e.clientY };
      return;
    }
    // A finger first picks a part and then moves it, so that turning the view doesn't push things about.
    const mine = e.pointerType === 'mouse' || selected === id;
    selected = id;
    const part = design.parts.find((p) => p.id === id);
    if (!mine || !part) return;
    turning = false;
    const up = e.shiftKey || lifting;
    const normal = up ? new THREE.Vector3(Math.sin(eye.yaw), 0, Math.cos(eye.yaw)) : new THREE.Vector3(0, 1, 0);
    const side = part.mirror && Math.abs(hit.point.x + part.x) < Math.abs(hit.point.x - part.x) ? -1 : 1;
    held = {
      part: id,
      from: { x: part.x, y: part.y, z: part.z },
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point),
      grip: hit.point.clone(),
      side,
      up,
      moved: false,
    };
  }
  let tapped: { x: number; y: number } | null = null;
  const gap = () => {
    const [a, b] = [...touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  function move(e: PointerEvent) {
    const last = touches.get(e.pointerId);
    if (!last) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size > 1) {
      const now = gap();
      if (apart > 0 && now > 0) zoom(apart / now);
      apart = now;
      return;
    }
    if (held) {
      aim(e);
      const p = ray.ray.intersectPlane(held.plane, new THREE.Vector3());
      if (!p) return;
      const by = p.sub(held.grip);
      if (!held.moved && by.length() < 0.012) return;
      held.moved = true;
      const to = held.up ? { y: held.from.y + by.y } : { x: held.from.x + by.x * held.side, z: held.from.z + by.z };
      onmove?.(held.part, snapPart(design, held.part, to));
      return;
    }
    if (!turning) return;
    eye.yaw -= (e.clientX - last.x) * 0.009;
    eye.pitch = Math.max(-0.1, Math.min(1.45, eye.pitch + (e.clientY - last.y) * 0.007));
    draw();
  }
  function up(e: PointerEvent) {
    touches.delete(e.pointerId);
    if (held?.moved) ondrop?.();
    held = null;
    turning = false;
    if (tapped && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 5) selected = null;
    tapped = null;
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022));
  }

  onMount(() => {
    const seen = new ResizeObserver(draw);
    if (canvas3D) seen.observe(canvas3D);
    if (canvas2D) seen.observe(canvas2D);
    // Here rather than in the markup, where the browser wouldn't let it keep the page from scrolling.
    canvas3D?.addEventListener('wheel', wheel, { passive: false });
    return () => {
      seen.disconnect();
      canvas3D?.removeEventListener('wheel', wheel);
      stop();
    };
  });

  $effect(() => {
    void [art, kit, book];
    untrack(() => {
      if (renderer) rebuildAll();
      draw();
    });
  });
  $effect(() => {
    void design;
    untrack(() => {
      if (design.id !== fitted) {
        fitted = design.id;
        fit();
      }
      if (!renderer) return draw();
      rebuildModel();
      rebuildShell();
      placeFigure();
      draw();
    });
  });
  $effect(() => {
    void [tradition, pose];
    untrack(fit);
  });
  $effect(() => {
    void [tradition, pose, room];
    untrack(() => {
      if (renderer) {
        rebuildShell();
        rebuildFigure();
      }
      draw();
    });
  });
  $effect(() => {
    void [selected, view, locked, failed];
    untrack(draw);
  });
</script>

<div class="stage" class:split={show3D && show2D}>
  <!-- Both stay in the page, so that switching views doesn't cost the 3D one its graphics card context. -->
  <div class="pane" hidden={!show3D}>
    <canvas
      bind:this={canvas3D}
      data-testid="furniture-3d"
      tabindex="0"
      aria-label="3D view. Drag a part to move it, drag beside it to look around. Arrow keys move the chosen part."
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      onkeydown={onkey}
    ></canvas>
    <div class="tools">
      <button type="button" aria-pressed={lifting} title="Drag up and down (or hold Shift)" onclick={() => (lifting = !lifting)}>Lift</button>
      <button type="button" aria-label="Closer" onclick={() => zoom(0.8)}>+</button>
      <button type="button" aria-label="Further away" onclick={() => zoom(1.25)}>−</button>
      <button type="button" onclick={fit}>Fit</button>
    </div>
  </div>
  <div class="pane" hidden={!show2D}>
    <canvas bind:this={canvas2D} data-testid="furniture-2d" aria-label="2D view"></canvas>
    <span class="tag">{failed || '2D'}</span>
  </div>
</div>

<style>
  .stage {
    display: grid;
    gap: 8px;
    height: 100%;
    min-height: 0;
  }
  .stage.split {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
  .pane {
    position: relative;
    min-width: 0;
    min-height: 0;
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid #2b3446;
  }
  .pane[hidden] {
    display: none;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
  }
  canvas:focus-visible {
    outline: 2px solid #ffb64d;
    outline-offset: -2px;
  }
  .tools {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: flex;
    gap: 4px;
  }
  .tools button,
  .tag {
    background: rgba(15, 19, 28, 0.82);
    color: #f4f1ea;
    border: 1px solid #36435e;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 600;
  }
  .tools button {
    min-width: 32px;
    min-height: 32px;
    padding: 4px 9px;
    cursor: pointer;
  }
  .tools button[aria-pressed='true'] {
    background: #ffb64d;
    color: #221704;
  }
  .tag {
    position: absolute;
    left: 8px;
    top: 8px;
    padding: 3px 8px;
    pointer-events: none;
  }
  @media (max-width: 700px) {
    .stage.split {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(0, 3fr) minmax(0, 2fr);
    }
  }
</style>

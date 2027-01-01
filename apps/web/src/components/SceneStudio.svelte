<script lang="ts">
  let { embedded = false }: { embedded?: boolean } = $props();
  import SceneStudio3D from './SceneStudio3D.svelte';
  import {
    consumeScene2DHandoff,
    consumeScene3DHandoff,
    listLocationsForWorld,
    listStudioWorldPacks,
    resolveStudioWorldGame,
    sync2DLayersTo3DActors,
    syncWorldLocation2DTo3D,
    syncWorldLocation3DTo2D,
    parkScene3D,
    parkedScene3D,
    propWaits,
  } from '../lib/scene3d/scene3d-bridge';
  import { SCENE3D_TIME_PRESETS, SCENE3D_WEATHER_OPTIONS, createDefaultScene3DProject, type Scene3DProject } from '../lib/scene3d/scene3d-types';
  import { listWorld2DHotspots, renderWorld2DPlateDataUrl } from '../lib/scene2d/world-stage-2d';
  import { exportScene2DBlenderZip, exportScene2DPsd, exportScene2DRigBundleZip, exportScene2DWebm } from '../lib/export/scene2d-exporter';
  import { session } from '../lib/session.svelte';
  import PuppetAnimator from './PuppetAnimator.svelte';
  import { defaultPuppetKeys, newKey, expressions, type PuppetKey } from '../lib/scene2d/puppet-timeline';
  let puppetCanvas = $state<HTMLCanvasElement>();
  let puppetKeys = $state<PuppetKey[]>(defaultPuppetKeys());

  function mapSceneActionToPose(action: string): string {
    if (action.includes('walk') || action.includes('run') || action.includes('jog')) return 'sprint-left';
    if (action.includes('sit') || action.includes('chair') || action.includes('cafe')) return 'sit-cafe-idle';
    if (action.includes('squat') || action.includes('crouch')) return 'squat-stand';
    if (action.includes('wave') || action.includes('paint')) return 'stand-paint-stroke';
    if (action.includes('inhale') || action.includes('cheer')) return 'flow-inhale';
    if (action.includes('kick')) return 'combat-kick';
    if (action.includes('punch') || action.includes('jab')) return 'combat-jab';
    return 'studio-stand';
  }

  function mapSceneFace(face: string): keyof typeof expressions {
    if (face in expressions) return face as keyof typeof expressions;
    if (face.includes('smile') || face.includes('joy') || face.includes('laugh')) return 'happy';
    if (face.includes('frown') || face.includes('upset')) return 'sad';
    if (face.includes('shock') || face.includes('wow')) return 'surprised';
    if (face.includes('blush') || face.includes('fluster')) return 'shy';
    return 'neutral';
  }

  function seedPuppetKeysFromLayer(target: Layer): PuppetKey[] {
    if (!target.keys.length) return defaultPuppetKeys();
    const sorted = [...target.keys].sort((a, b) => a.frame - b.frame);
    const seeded: PuppetKey[] = sorted.map((k, idx) => {
      const next = sorted[idx + 1];
      const dur = next ? Math.max(4, Math.min(120, next.frame - k.frame)) : Math.max(12, Math.min(60, Math.max(12, p.frames - k.frame)));
      return {
        ...newKey(),
        pose: mapSceneActionToPose(k.action),
        yaw: target.yaw,
        face: mapSceneFace(k.face),
        frames: dur,
      };
    });
    if (seeded.length === 1) {
      seeded.push({ ...seeded[0]!, pose: 'stand-paint-stroke', face: 'happy', mouth: 'E', frames: 14 });
    }
    return seeded;
  }

  import { resolveArtStyle } from '@lifesim/bundled';
  import { scenePalette } from '../lib/scene2d/renderer';
  let puppetDialog: HTMLDialogElement;
  let puppetOpen = $state(false);
  let puppetSceneBackdrop = $state<string | null>(null);
  let studioMode = $state<'2d' | '3d'>('2d');
  let project3D = $state<Scene3DProject>(createDefaultScene3DProject(scenePalette(initial().layers[0]!)));
  function ensureWorldScene2D() {
    if (!p.worldScene) p.worldScene = defaultWorldScene2D();
    return p.worldScene;
  }
  function formatClock2D(mins: number): string {
    const m = ((Math.round(mins) % 1440) + 1440) % 1440;
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, '0');
    return `${h % 12 || 12}:${mm} ${h >= 12 ? 'PM' : 'AM'}`;
  }
  function switchStudioMode(next: '2d' | '3d') {
    if (next === studioMode) return;
    play = false;
    if (next === '3d') {
      project3D.actors = sync2DLayersTo3DActors(p.layers, project3D.actors);
      if (p.backdrop === 'world' && p.worldScene) syncWorldLocation2DTo3D(p.worldScene, project3D);
    } else {
      p.worldScene = syncWorldLocation3DTo2D(project3D, p.worldScene);
      if (p.backdrop === 'world') revision += 1;
    }
    studioMode = next;
  }
  function handleSnap3DBackdrop(dataUrl: string, label: string) {
    p.backdrop = dataUrl;
    p.name = label.slice(0, 64);
    studioMode = '2d';
    void reload().catch(notice);
    status = `Captured 3D backdrop from ${label}`;
  }
  onDestroy(() => parkScene3D($state.snapshot(project3D) as Scene3DProject));
  onMount(() => {
    const handoff2D = consumeScene2DHandoff();
    if (handoff2D) {
      p.worldScene = handoff2D.worldScene;
      p.backdrop = 'world';
      p.name = handoff2D.name.slice(0, 64);
      if (handoff2D.layers.length) {
        p.layers = handoff2D.layers;
        selected = handoff2D.layers[0]!.id;
      }
      syncWorldLocation2DTo3D(handoff2D.worldScene, project3D);
      studioMode = '2d';
      status = `Loaded ${handoff2D.worldScene.label} in 2D Stage`;
      return;
    }
    const handoff = consumeScene3DHandoff();
    if (handoff.project) {
      project3D = handoff.project;
      p.worldScene = syncWorldLocation3DTo2D(handoff.project, p.worldScene);
      if (handoff.openIn3D) studioMode = '3d';
    } else if (propWaits()) {
      project3D = parkedScene3D() ?? project3D;
      studioMode = '3d';
    }
  });

  import '../lib/scene2d/studio.css';
  import { onMount, onDestroy } from 'svelte';
  import { modelShapes, styleLibrary, packSetting, fromSetting, type StylePack } from '@lifesim/images';
  import SceneActorStyle from './SceneActorStyle.svelte';
  import { ensembles } from '../lib/rig2d/vector-parts';
  import SceneModel from './SceneModel.svelte';
  import SceneStyle from './SceneStyle.svelte';
  import SceneMotion from './SceneMotion.svelte';
  import SceneArt from './SceneArt.svelte';
  import { SceneRenderer, width, height } from '../lib/scene2d/renderer';
  import { ChoreographySession, listActivityGraphs } from '../lib/rig3d/choreography';
  import {
    at,
    initial,
    defaultWorldScene2D,
    actorStyle,
    shaders,
    vectorMode,
    modes,
    modeLabels,
    sceneMode,
    key,
    layer,
    place,
    readProject,
    resize,
    species,
    actions,
    faces,
    tones,
    looks,
    pins,
    spriteIndex,
    type Layer,
    type Key,
    type Project,
    type Pin,
    type WorldView2DAngle,
    type WorldWeather2D,
  } from '../lib/scene2d/project';
  import type { Artwork } from '../lib/scene2d/art';
  import { download, png, bake } from '../lib/scene2d/export';
  function openingScene() {
    const scene = initial();
    const params = new URLSearchParams(window.location.search);
    const pack = styleLibrary().find((s) => s.label === params.get('look'));
    if (pack) {
      scene.pack = pack;
      scene.style = pack.base;
    }
    const design = Object.entries(modelShapes).find(([name]) => name === params.get('design'));
    if (design && scene.pack) scene.pack.shape = { ...design[1] };
    for (const l of scene.layers) l.mode = sceneMode(params.get('view'));
    const kit = Object.entries(ensembles).find(([name]) => name === params.get('parts'));
    const shader = shaders.find((v) => v.id === params.get('shader'));
    if (kit) scene.layers[0]!.parts = { ...kit[1] };
    if (shader) scene.layers[0]!.shader = shader.id;
    if (params.get('mixed') === '1') {
      const [a, b] = scene.layers;
      a!.mode = 'cel';
      b!.mode = 'model';
      b!.shader = shader?.id ?? 'comic-halftone';
      a!.parts = { ...(kit?.[1] ?? ensembles.Mariner) };
      b!.style3D = styleLibrary().find((s) => s.label === 'Graphic Comic');
    }
    const angle = params.get('angle');
    if (angle && ['-80', '-32', '0', '32', '80'].includes(angle)) scene.layers[0]!.yaw = Number(angle);
    return scene;
  }
  let p = $state(openingScene()),
    selected = $state(1),
    frame = $state(0),
    play = $state(false),
    status = $state(''),
    ready = $state(false);
  let motion = $state(false);
  let prior = $state.raw<{ id: number; keys: Key[] } | null>(null);
  function applyMotion(draft: Key[]) {
    prior = { id: selected, keys: $state.snapshot(keys) };
    keys.splice(0, keys.length, ...draft);
    motion = false;
    move(0);
  }
  let desk = $state<'Draw' | 'Import' | 'Generate' | null>(null);
  let zoom = $state(new URLSearchParams(window.location.search).get('portrait') === '1');
  let detail = $state<HTMLCanvasElement | undefined>(undefined);
  let beforeHead = $state('');
  let stage = $state<HTMLCanvasElement | undefined>(undefined);
  let file: HTMLInputElement, menu: HTMLDetailsElement;
  let renderer: SceneRenderer;
  let job = $state.raw<AbortController | null>(null),
    progress = $state(0);
  let revision = $state(0);
  let current = $derived(p.layers.find((l) => l.id === selected));
  const puppetLayer = $derived(current?.type === 'rig' ? current : p.layers.find((l) => l.type === 'rig'));
  const canZoom = $derived(current?.type === 'rig' && !current.hidden && (current.mode === 'model' || vectorMode(current.mode)));
  const closeup = $derived(canZoom && zoom);
  let keys = $derived(current?.keys ?? p.camera);
  let now = $derived(at(keys, frame));
  let exact = $derived(keys.some((k) => k.frame === frame));
  let rigs = $derived(p.layers.filter((l) => l.type === 'rig'));
  let percent = $derived((frame / (p.frames - 1)) * 100);
  let dragging: { x: number; y: number; key: Key } | null = null;
  const styles = styleLibrary();
  let editing = $state(false),
    split = $state(0),
    before = $state('');
  let original: StylePack | undefined;
  let oldBase: Project['style'];
  let inspector = $state<HTMLElement | undefined>(undefined);
  const active = $derived(
    styles.find((s) => (p.pack ? JSON.stringify(s) === JSON.stringify({ ...p.pack, shape: undefined }) : s.base === p.style))?.label ?? '',
  );
  const packs2D = $derived(listStudioWorldPacks(session.game));
  const world2DPack = $derived(p.worldScene?.packId ?? 'city');
  const world2DGame = $derived(resolveStudioWorldGame(world2DPack, session.game));
  const locations2D = $derived(listLocationsForWorld(world2DGame, world2DPack));
  const activeLoc2DKey = $derived(
    p.worldScene
      ? p.worldScene.mode === 'interior' && p.worldScene.roomId
        ? `in:${p.worldScene.placeId}:${p.worldScene.roomId}`
        : `ex:${p.worldScene.placeId}`
      : '',
  );
  const hotspots2D = $derived(p.backdrop === 'world' && p.worldScene ? listWorld2DHotspots(p.worldScene, width, height, session.game) : []);
  $effect(() => {
    if (p.backdrop !== 'world' || !p.worldScene || !locations2D.length) return;
    if (!locations2D.some((l) => l.key === activeLoc2DKey)) {
      const first = locations2D[0]!;
      p.worldScene.placeId = first.placeId;
      p.worldScene.roomId = first.roomId;
      p.worldScene.mode = first.mode;
      p.worldScene.worldX = first.worldX;
      p.worldScene.worldZ = first.worldZ;
      p.worldScene.label = first.label;
      if (p.name === 'Your Flat — Living Room') p.name = first.label.slice(0, 64);
    }
  });
  function resetSnapped2DActors() {
    for (const actor of p.layers) {
      if (actor.type !== 'rig') continue;
      for (const k of actor.keys) {
        if (k.action === 'seated' || k.action === 'sleeping') {
          k.action = 'idle';
          if (k.y < 84) k.y = 86;
        }
      }
    }
  }
  function onWorld2DPackChange(val: string) {
    if (val === 'preset:harbor' || val === 'preset:none') {
      p.backdrop = val === 'preset:harbor' ? 'harbor' : 'none';
      void reload().catch(notice);
      return;
    }
    const ws = ensureWorldScene2D();
    const nextGame = resolveStudioWorldGame(val, session.game);
    const nextLocs = listLocationsForWorld(nextGame, val);
    const first = nextLocs[0];
    ws.packId = val;
    if (first) {
      ws.placeId = first.placeId;
      ws.roomId = first.roomId;
      ws.mode = first.mode;
      ws.worldX = first.worldX;
      ws.worldZ = first.worldZ;
      ws.label = first.label;
      p.name = first.label.slice(0, 64);
    }
    resetSnapped2DActors();
    p.backdrop = 'world';
    status = `Loaded ${ws.label}`;
    revision += 1;
  }
  function onWorld2DLocationChange(locKey: string) {
    const found = locations2D.find((l) => l.key === locKey);
    if (!found) return;
    const ws = ensureWorldScene2D();
    ws.placeId = found.placeId;
    ws.roomId = found.roomId;
    ws.mode = found.mode;
    ws.worldX = found.worldX;
    ws.worldZ = found.worldZ;
    ws.label = found.label;
    resetSnapped2DActors();
    p.backdrop = 'world';
    p.name = found.label.slice(0, 64);
    status = `Loaded ${found.label}`;
    revision += 1;
  }
  function setWorld2DView(next: WorldView2DAngle) {
    const ws = ensureWorldScene2D();
    ws.view = next;
    ws.tilt = next === 'top-down' ? 1 : next === 'angled-2d' ? 0.5 : 0;
    p.backdrop = 'world';
    revision += 1;
  }
  function choose(label: string) {
    const entry = styles.find((s) => s.label === label);
    if (entry) {
      const shape = p.pack?.shape;
      p.pack = structuredClone(entry);
      if (shape) p.pack.shape = shape;
      p.style = entry.base;
    }
  }
  let local = $state.raw<{ layer: Layer; key: 'style2D' | 'style3D' } | null>(null);
  const workshop = $derived(local ? local.layer[local.key] : p.pack);
  const artPack = $derived(actorStyle(current) ?? p.pack);
  $effect(() => {
    if (editing && local && local.layer.id !== selected) closeStyle();
  });
  function editStyle(actor?: Layer) {
    if (editing) {
      closeStyle();
      return;
    }
    play = false;
    split = 0;
    local = actor ? { layer: actor, key: actor.mode === 'model' ? 'style3D' : 'style2D' } : null;
    original = $state.snapshot(workshop);
    oldBase = p.style;
    before = stage?.toDataURL() ?? '';
    if (canZoom && ready && detail) {
      renderer.draw(detail.getContext('2d')!, p, frame, selected, true, session.game);
      beforeHead = detail.toDataURL();
    }
    if (local) {
      if (!local.layer[local.key]) {
        const copy = $state.snapshot(p.pack) ?? fromSetting({ id: p.style });
        copy.finish.technique = 'original';
        local.layer[local.key] = copy;
      }
    } else p.pack ??= fromSetting({ id: p.style });
    editing = true;
    if (inspector) {
      inspector.scrollTop = 0;
      const el = inspector;
      if (innerWidth <= 680) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
    }
  }
  function closeStyle(revert = false) {
    if (local) {
      if (revert) {
        if (original) local.layer[local.key] = original;
        else delete local.layer[local.key];
      }
      local = null;
    } else if (revert) {
      p.pack = original;
      p.style = oldBase;
    } else if (p.pack) p.style = p.pack.base;
    editing = false;
    split = 0;
    before = '';
    beforeHead = '';
    original = undefined;
    if (inspector) inspector.scrollTop = 0;
  }
  let choreoTemplates = $derived(listActivityGraphs({ actorAge: 28, includeAdult: false }));
  let choreoGraphId = $state('base.hug');
  let choreoActors = $state(2);
  const sceneChoreoSession = new ChoreographySession();
  const VALID_SCENE_ACTIONS = new Set<string>(actions);

  function toSceneAction(loop: string): Key['action'] {
    if (VALID_SCENE_ACTIONS.has(loop)) return loop as Key['action'];
    if (loop === 'squat-deep' || loop === 'all-fours' || loop === 'kneeling-spread') return 'kneeling';
    if (loop === 'lying' || loop === 'lying-reclined') return 'sleeping';
    return 'idle';
  }

  function applySceneChoreography(graphId = choreoGraphId, requestedCount?: number): boolean {
    const graph = choreoTemplates.find((g) => g.id === graphId);
    if (!graph) return false;
    const count = Math.max(
      graph.minActors,
      Math.min(
        4,
        graph.maxActors === null
          ? (requestedCount ?? Math.max(choreoActors, graph.minActors))
          : Math.min(graph.maxActors, requestedCount ?? choreoActors),
      ),
    );
    const participants = Array.from({ length: count }, (_, i) => ({
      actorId: `scene-actor-${i + 1}`,
      age: 28,
      bodyPlan: 'plantigrade' as const,
      allowContact: false,
      position: [0, 0, 0] as [number, number, number],
      yawRad: 0,
    }));
    if (!sceneChoreoSession.startGraph(graph.id, participants, { includeAdult: false })) return false;
    const projected = sceneChoreoSession.project2D({
      stageWidth: 100,
      stageHeight: 100,
      originX: 50,
      groundY: 87,
      baseFigureHeightPx: 48,
      pixelsPerMetre: 24,
      depthPerspective: 0.08,
    });
    if (!projected) return false;

    const paletteCycle = ['#2d9596', '#d96b4f', '#6366f1', '#d97706'];
    while (p.layers.filter((l) => l.type === 'rig').length < projected.actors.length && p.layers.length < 16) {
      const idx = p.layers.filter((l) => l.type === 'rig').length;
      const added = layer(nextId());
      added.tint = paletteCycle[idx % paletteCycle.length]!;
      added.name = `Actor ${idx + 1}`;
      p.layers.push(added);
    }
    const existingRigs = p.layers.filter((l) => l.type === 'rig');
    const nonRigs = p.layers.filter((l) => l.type !== 'rig');
    const orderedRigs: Layer[] = [];
    for (let i = 0; i < projected.actors.length; i++) {
      const pa = projected.actors[i]!;
      const actorLayer = existingRigs[i];
      if (!actorLayer) continue;
      actorLayer.yaw = Math.max(-80, Math.min(80, Math.round(pa.yawDeg)));
      const clampedX = Math.max(8, Math.min(92, Math.round(pa.screenX)));
      const clampedY = Math.max(55, Math.min(94, Math.round(pa.groundY)));
      const nextScale = Math.max(70, Math.min(130, Math.round(pa.scaleFactor * 100)));
      const act = toSceneAction(pa.bodyLoop);
      const existingKey = actorLayer.keys.find((k) => k.frame === frame);
      if (existingKey) {
        existingKey.x = clampedX;
        existingKey.y = clampedY;
        existingKey.scale = nextScale;
        existingKey.action = act;
      } else {
        actorLayer.keys = [{ ...key(frame, clampedX, clampedY), scale: nextScale, action: act }, ...actorLayer.keys].sort(
          (a, b) => a.frame - b.frame,
        );
      }
      orderedRigs.push(actorLayer);
    }
    const untouchedRigs = existingRigs.slice(projected.actors.length);
    p.layers = [...nonRigs, ...orderedRigs, ...untouchedRigs];
    choreoGraphId = graph.id;
    choreoActors = projected.actors.length;
    status = `Choreography applied: ${graph.label} (${projected.actors.length} actors).`;
    revision += 1;
    return true;
  }

  function nextId() {
    return Math.max(0, ...p.layers.map((l) => l.id)) + 1;
  }
  function notice(e: unknown) {
    status = e instanceof Error ? e.message : 'The scene could not be opened.';
  }
  function move(to: number) {
    play = false;
    frame = Math.max(0, Math.min(p.frames - 1, Math.round(to)));
  }
  function change(patch: Partial<Key>) {
    play = false;
    place(keys, { ...now, ...patch });
  }
  function remove() {
    if (!current) return;
    prior = null;
    for (const l of p.layers) if (l.parent === selected) bindPin(l, 0);
    p.layers = p.layers.filter((l) => l.id !== selected);
    selected = p.layers.at(-1)?.id ?? 0;
    void reload();
  }
  function shift(n: number) {
    const i = p.layers.findIndex((l) => l.id === selected);
    if (i < 0 || !p.layers[i + n]) return;
    const [l] = p.layers.splice(i, 1);
    p.layers.splice(i + n, 0, l!);
  }
  function bindPin(l: Layer, parent: number) {
    l.parent = parent;
    l.keys = l.keys.map((k) => ({ ...k, x: parent ? 0 : 50, y: parent ? 0 : 70 }));
  }
  function rig() {
    play = false;
    const l = layer(nextId());
    l.mode = (current?.type === 'rig' ? current : rigs[0])?.mode ?? 'model';
    p.layers.push(l);
    selected = l.id;
  }
  async function reload() {
    await renderer.prepare(p);
    revision++;
  }
  async function artwork(a: Artwork) {
    const candidate = $state.snapshot(p);
    let id = 0;
    if (a.role === 'backdrop') candidate.backdrop = a.src;
    else {
      if (p.layers.length >= 16) throw Error('Remove a layer before adding more.');
      const l = layer(nextId(), 'image');
      id = l.id;
      Object.assign(l, { name: a.name, src: a.src, cols: a.cols, rows: a.rows, count: a.count, chroma: a.chroma });
      if (a.role === 'part' && rigs.length) {
        l.pin = 'leftArm';
        l.fit = true;
        l.pivotY = 0;
        bindPin(l, current?.type === 'rig' ? current.id : rigs[0]!.id);
      }
      candidate.layers.push(l);
    }
    await openProject(candidate, id, frame);
  }
  async function openProject(next: Project, id = next.layers[0]?.id ?? 0, position = 0) {
    play = false;
    const checked = readProject(JSON.stringify({ ...next, style: next.pack?.base ?? next.style }));
    await renderer.prepare(checked);
    prior = null;
    if (editing) closeStyle();
    p = checked;
    frame = position;
    selected = id;
    status = '';
    revision++;
  }
  async function load(f?: File) {
    if (!f) return;
    try {
      if (f.size > 48000000) throw Error('Project is over 48 MB.');
      await openProject(readProject(await f.text()));
    } catch (e) {
      notice(e);
    }
    file.value = '';
  }
  function save() {
    try {
      const data = JSON.stringify({ ...p, style: p.pack?.base ?? p.style });
      readProject(data);
      download(new Blob([data], { type: 'application/json' }), 'lifesim.scene.json');
    } catch (e) {
      notice(e);
    }
  }
  async function outputExternal2D(kind: 'webm' | 'psd' | 'rigzip' | 'blender') {
    menu.open = false;
    play = false;
    status = '';
    const active = (job = new AbortController());
    progress = 0;
    try {
      if (kind === 'webm') {
        if (!stage) return;
        const res = await exportScene2DWebm(stage, $state.snapshot(p), renderer, active.signal, (n) => (progress = n), session.game);
        if (!active.signal.aborted) {
          download(res.blob, res.filename);
          status = `Saved ${res.filename}`;
        }
      } else if (kind === 'psd') {
        const res = await exportScene2DPsd($state.snapshot(p), frame, session.game);
        download(res.blob, res.filename);
        status = `Saved ${res.filename}`;
      } else if (kind === 'rigzip') {
        const res = await exportScene2DRigBundleZip($state.snapshot(p), frame, session.game);
        download(res.blob, res.filename);
        status = `Saved ${res.filename}`;
      } else {
        const res = await exportScene2DBlenderZip($state.snapshot(p), frame, session.game);
        download(res.blob, res.filename);
        status = `Saved ${res.filename}`;
      }
    } catch (e) {
      notice(e);
    } finally {
      job = null;
    }
  }
  async function output(scope: 'still' | 'layer' | 'all') {
    menu.open = false;
    play = false;
    status = '';
    if (scope === 'still') {
      if (!stage) return;
      try {
        download(await png(stage), 'frame-' + frame + '.png');
      } catch (e) {
        notice(e);
      }
      return;
    }
    progress = 0;
    const active = (job = new AbortController());
    try {
      const blob = await bake($state.snapshot(p), scope === 'layer' ? selected : 0, active.signal, (n) => (progress = n), session.game);
      if (!active.signal.aborted) download(blob, 'lifesim-animation.zip');
    } catch (e) {
      notice(e);
    } finally {
      job = null;
    }
  }
  function startDrag(e: PointerEvent) {
    if (job || !stage) return;
    play = false;
    stage.setPointerCapture(e.pointerId);
    dragging = { x: e.clientX, y: e.clientY, key: now };
  }
  function drag(e: PointerEvent) {
    if (!dragging || !stage || !stage.hasPointerCapture(e.pointerId)) return;
    const r = stage.getBoundingClientRect(),
      k = dragging.key;
    const scale = (selected ? at(p.camera, frame).scale : -k.scale) / 100;
    const parent = current?.parent ? p.layers.find((l) => l.id === current?.parent) : undefined;
    if (parent) {
      const anchor = at(parent.keys, frame);
      const delta = new DOMPoint(((e.clientX - dragging.x) * width) / r.width, ((e.clientY - dragging.y) * height) / r.height);
      const local = new DOMMatrix()
        .rotate(anchor.angle)
        .scale((scale * anchor.scale) / 100)
        .inverse()
        .transformPoint(delta);
      const bound = (v: number) => Math.max(-200, Math.min(300, v));
      change({ x: bound(k.x + (local.x * 100) / width), y: bound(k.y + (local.y * 100) / height) });
      return;
    }
    const clamp = (v: number) => Math.max(-200, Math.min(300, Math.round(v * 10) / 10));
    change({
      x: clamp(k.x + ((e.clientX - dragging.x) * 100) / r.width / scale),
      y: clamp(k.y + ((e.clientY - dragging.y) * 100) / r.height / scale),
    });
  }
  function pinToggle() {
    if (!exact) change({});
    else if (frame > 0)
      keys.splice(
        keys.findIndex((k) => k.frame === frame),
        1,
      );
  }
  onMount(() => {
    const host = window as unknown as {
      __lifesimSceneStudioProbe?: {
        applyActivityGraph: (graphId: string, actorCount?: number) => Promise<boolean>;
        getLayerCount: () => number;
      };
    };
    host.__lifesimSceneStudioProbe = {
      applyActivityGraph: async (graphId, actorCount) => {
        const ok = applySceneChoreography(graphId, actorCount);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return ok;
      },
      getLayerCount: () => p.layers.filter((l) => l.type === 'rig').length,
    };
    renderer = new SceneRenderer();
    void reload()
      .then(() => (ready = true))
      .catch(notice);
    return () => renderer.dispose();
  });
  onDestroy(() => {
    delete (window as unknown as { __lifesimSceneStudioProbe?: unknown }).__lifesimSceneStudioProbe;
    sceneChoreoSession.stop();
    job?.abort();
  });
  $effect(() => {
    if (!ready || !stage) return;
    void revision;
    try {
      renderer.draw(stage.getContext('2d')!, p, frame, 0, false, session.game);
      if (closeup && detail) renderer.draw(detail.getContext('2d')!, p, frame, selected, true, session.game);
      if (renderer.fallback) status = 'WebGL unavailable. Displaying the illustrated rigs.';
    } catch (e) {
      play = false;
      notice(e);
    }
  });
  $effect(() => {
    if (!play) return;
    let start = performance.now(),
      accum = 0,
      handle = 0;
    function tick(time: number) {
      if (document.hidden) {
        handle = 0;
        return;
      }
      accum += (Math.min(200, time - start) * p.fps) / 1000;
      start = time;
      if (accum >= 1) {
        frame = (frame + Math.floor(accum)) % p.frames;
        accum %= 1;
      }
      handle = requestAnimationFrame(tick);
    }
    const onVisibility = () => {
      if (!document.hidden && !handle) {
        start = performance.now();
        handle = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    handle = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(handle);
      handle = 0;
    };
  });
  function keyboard(e: KeyboardEvent) {
    if (
      motion ||
      desk ||
      job ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLButtonElement
    )
      return;
    if (e.key === ' ') {
      e.preventDefault();
      play = !play;
    }
    if (e.key === 'ArrowRight') move(frame + 1);
    if (e.key === 'ArrowLeft') move(frame - 1);
  }
</script>

<svelte:window onkeydown={keyboard} />
{#snippet icon(name: string, size = 16)}
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {#if name === 'layers'}<path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5" />
    {:else if name === 'pen'}<path d="M4 15L17 2l5 5L9 20l-7 2zM14 5l5 5M4 15l5 5" />
    {:else if name === 'actor'}<circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 6 0 0 1 16 0v2z" />
    {:else if name === 'art'}<rect x="2" y="3" width="20" height="18" rx="3" /><path d="M3 17l6-6 5 5 3-3 5 5" /><circle cx="16" cy="8" r="1.5" />
    {:else if name === 'spark'}<path d="M9 5Q10 13 17 14Q10 15 9 22Q8 15 1 14Q8 13 9 5ZM18 1v8M14 5h8" />
    {:else if name === 'camera'}<rect x="2" y="6" width="15" height="13" rx="3" /><path d="M17 10l5-3v11l-5-3z" />
    {:else if name === 'out'}<path d="M12 3v13m-5-5 5 5 5-5M3 16v5h18v-5" />
    {:else if name === 'eye'}<path d="M2 12Q12-3 22 12Q12 27 2 12z" /><circle cx="12" cy="12" r="3" />
    {:else if name === 'sliders'}<path d="M3 7h5m4 0h9M3 17h9m4 0h5" /><circle cx="10" cy="7" r="2" /><circle cx="14" cy="17" r="2" />
    {:else if name === 'hide'}<path d="M2 2l20 20M2 12Q12-3 22 12Q12 27 2 12z" />
    {:else if name === 'play'}<path d="M6 4v16l14-8z" fill="currentColor" />
    {:else if name === 'pause'}<path d="M8 5v14M16 5v14" stroke-width="4" />
    {:else if name === 'prev'}<path d="M5 5v14M19 5 8 12l11 7z" />
    {:else if name === 'next'}<path d="M19 5v14M5 5l11 7-11 7z" />{/if}
  </svg>
{/snippet}
{#snippet slider(label: string, val: number, min: number, max: number, apply: (v: number) => void, suffix = '')}
  <label class="slider">
    <span>{label}</span><input
      type="range"
      aria-label={label}
      {min}
      {max}
      value={val}
      oninput={(e) => apply(e.currentTarget.valueAsNumber)}
    /><output>{Math.round(val)}{suffix}</output>
  </label>
{/snippet}
<main class="scene" class:editing class:embedded>
  <header>
    <a
      class="home"
      href="./"
      title="Return to LifeSim"
      aria-label="Return to LifeSim"
      onclick={(e) => {
        e.preventDefault();
        window.location.hash = '';
      }}
    >
      ‹
    </a>
    <div class="brand"><i>{@render icon('layers', 22)}</i>Scene Studio</div>
    <div
      class="mode-switch"
      role="group"
      aria-label="Studio dimension mode"
      style="display:flex;gap:4px;background:#141821;padding:3px;border-radius:9px;border:1px solid #ffffff1c"
    >
      <button
        type="button"
        data-testid="studio-mode-2d"
        aria-pressed={studioMode === '2d'}
        style={studioMode === '2d'
          ? 'background:#ffb64d;color:#221704;font-weight:700;border-radius:6px;padding:4px 10px;border:0;cursor:pointer'
          : 'background:transparent;color:#c6cfdf;border-radius:6px;padding:4px 10px;border:0;cursor:pointer'}
        onclick={() => switchStudioMode('2d')}
      >
        2D Stage
      </button>
      <button
        type="button"
        data-testid="studio-mode-3d"
        aria-pressed={studioMode === '3d'}
        style={studioMode === '3d'
          ? 'background:#ffb64d;color:#221704;font-weight:700;border-radius:6px;padding:4px 10px;border:0;cursor:pointer'
          : 'background:transparent;color:#c6cfdf;border-radius:6px;padding:4px 10px;border:0;cursor:pointer'}
        onclick={() => switchStudioMode('3d')}
      >
        3D Stage
      </button>
    </div>
    <input class="title" aria-label="Scene name" maxlength="64" bind:value={p.name} />
    <div class="tools">
      <input hidden type="file" bind:this={file} accept=".json" onchange={() => void load(file.files?.[0])} />
      <button onclick={() => file.click()}>Open</button>
      <button onclick={save}>Save</button>
      <details bind:this={menu}>
        <summary>{@render icon('out')} Export</summary>
        <div class="popup">
          <button
            disabled={!puppetLayer}
            onclick={() => {
              play = false;
              menu.open = false;
              if (puppetLayer) puppetKeys = seedPuppetKeysFromLayer(puppetLayer);
              puppetSceneBackdrop =
                p.backdrop === 'world' && p.worldScene
                  ? renderWorld2DPlateDataUrl(p.worldScene, p.style, p.pack, session.game)
                  : p.backdrop !== 'none'
                    ? p.backdrop
                    : null;
              puppetOpen = true;
              puppetDialog.showModal();
            }}
          >
            2D Puppet Animator
          </button>
          <button onclick={() => output('still')}>Current frame · PNG</button>
          <button onclick={() => output('all')}>Scene sheets · ZIP</button>
          <button disabled={!current || current.hidden} onclick={() => output('layer')}>Layer sheets · ZIP</button>
          <button data-testid="scene2d-export-webm" onclick={() => void outputExternal2D('webm')}>WebM Video (.webm)</button>
          <button data-testid="scene2d-export-psd" onclick={() => void outputExternal2D('psd')}>Layered PSD (.psd)</button>
          <button data-testid="scene2d-export-rigzip" onclick={() => void outputExternal2D('rigzip')}>2D Cutout Rig Bundle (.zip)</button>
          <button data-testid="scene2d-export-blender" onclick={() => void outputExternal2D('blender')}>Blender 2D Scene Bundle (.zip)</button>
          <small>Open formats compatible with Blender, Godot, Krita, Live2D, Clip Studio, Spine/DragonBones JSON &amp; Photoshop.</small>
        </div>
      </details>
    </div>
  </header>
  {#if studioMode === '3d'}
    <div style="grid-column:1 / -1;grid-row:2 / -1;min-width:0;min-height:0;overflow:auto">
      <SceneStudio3D bind:project={project3D} onSnapBackdrop={handleSnap3DBackdrop} onSwitch2D={() => switchStudioMode('2d')} />
    </div>
  {:else}
    <aside class="layers">
      <h2>{@render icon('layers')}Layers <span>{p.layers.length}</span></h2>
      <div class="add">
        <button onclick={rig} disabled={rigs.length >= 4 || p.layers.length >= 16} title="Up to four rigs per scene">
          {@render icon('actor')}Actor
        </button>
        <button
          onclick={() => {
            play = false;
            desk = 'Import';
          }}
        >
          {@render icon('art')}Import
        </button>
        <button
          onclick={() => {
            play = false;
            desk = 'Draw';
          }}
        >
          {@render icon('pen')}Draw
        </button>
        <button
          class="generate"
          onclick={() => {
            play = false;
            desk = 'Generate';
          }}
        >
          {@render icon('spark')}AI art
        </button>
      </div>
      <button
        class="motion"
        onclick={() => {
          play = false;
          motion = true;
        }}
      >
        {@render icon('spark')}AI motion
      </button>
      <details class="scene-choreo" data-scene-choreo>
        <summary>Choreography</summary>
        <div style="display:grid;gap:0.35rem;padding:0.35rem 0;">
          <select aria-label="Scene choreography template" bind:value={choreoGraphId}>
            {#each choreoTemplates as tpl (tpl.id)}
              <option value={tpl.id}>{tpl.label} ({tpl.minActors}–{tpl.maxActors === null ? '∞' : tpl.maxActors})</option>
            {/each}
          </select>
          <div style="display:flex;gap:0.35rem;align-items:center;">
            <input type="number" min="2" max="4" aria-label="Actor count" bind:value={choreoActors} style="width:3.8rem;" />
            <button type="button" onclick={() => applySceneChoreography()}>Apply</button>
          </div>
        </div>
      </details>
      <div class="stack">
        {#each [...p.layers].reverse() as l (l.id)}
          <div class="layer" class:chosen={selected === l.id}>
            <button class="pick" onclick={() => (selected = l.id)}>
              <i style:background={l.type === 'rig' ? l.tint : '#4d536a'}>{@render icon(l.type === 'rig' ? 'actor' : 'art', 18)}</i>
              <span>
                {l.name}<small>
                  {l.type === 'rig'
                    ? species.find((s) => s.id === l.species)?.label
                    : l.parent
                      ? 'Pinned art'
                      : l.count > 1
                        ? 'Sprite sheet'
                        : 'Cutout'}
                </small>
              </span>
            </button>
            <button aria-label={(l.hidden ? 'Show ' : 'Hide ') + l.name} onclick={() => (l.hidden = !l.hidden)}>
              {@render icon(l.hidden ? 'hide' : 'eye')}
            </button>
          </div>
        {/each}
        <button class="layer sceneTab" class:chosen={selected === 0} onclick={() => (selected = 0)}>
          {@render icon('camera', 19)}Camera &amp; scene
        </button>
      </div>
      <div class="order">
        <button disabled={!current || p.layers.at(-1) === current} onclick={() => shift(1)} aria-label="Move forward">↑</button>
        <button disabled={!current || p.layers[0] === current} onclick={() => shift(-1)} aria-label="Move backward">↓</button>
        <button disabled={!current} onclick={remove}>Remove</button>
      </div>
      <label class="style">
        Scene art direction<select aria-label="Scene art direction" value={active} onchange={(e) => choose(e.currentTarget.value)}>
          {#if !active}<option value="" disabled>{p.pack?.label ?? 'Custom'} · edited</option>{/if}
          {#each styles as s}<option value={s.label}>{s.label}</option>{/each}
        </select>
      </label>
      <button class="editstyle" class:chosen={editing} onclick={() => editStyle()}>
        {@render icon('sliders')}
        {editing ? 'Back to inspector' : 'Edit scene style'}
      </button>
      <small class="style-scope">Lighting, grade and finish for the whole scene. Actors follow it unless they have their own style.</small>
      <a href="#creator-studio">Creator Hub ↗</a>
      <a href="#animation-lab">Animation Lab ↗</a>
    </aside>
    <section class="viewport">
      <div class="topline">
        <span class="live"></span>Stage <span class="sep">/</span>
        {current?.name ?? 'Camera'}<small>
          {#if canZoom}<button class="zoom" aria-pressed={zoom} onclick={() => (zoom = !zoom)}>{zoom ? 'Full scene' : 'Portrait'}</button>{:else}1280
            × 720{/if}
        </small>
      </div>
      <div class="w2d-bar" role="region" aria-label="In-game 2D world controls">
        <label>
          World
          <select
            aria-label="2D World pack"
            data-testid="scene2d-world-select"
            value={p.backdrop === 'world'
              ? world2DPack
              : p.backdrop === 'harbor'
                ? 'preset:harbor'
                : p.backdrop === 'none'
                  ? 'preset:none'
                  : world2DPack}
            onchange={(e) => onWorld2DPackChange(e.currentTarget.value)}
          >
            {#each packs2D as pk (pk.id)}<option value={pk.id}>{pk.label}</option>{/each}
            <option value="preset:harbor">Backdrop · Evening Harbor</option>
            <option value="preset:none">Backdrop · Transparent</option>
          </select>
        </label>
        {#if p.backdrop === 'world'}
          <label class="w2d-grow">
            Location
            <select
              aria-label="2D Location"
              data-testid="scene2d-location-select"
              value={activeLoc2DKey}
              onchange={(e) => onWorld2DLocationChange(e.currentTarget.value)}
            >
              {#each locations2D as loc (loc.key)}<option value={loc.key}>{loc.label}</option>{/each}
            </select>
          </label>
          <div class="w2d-views" role="group" aria-label="2D view angle">
            <button
              type="button"
              data-testid="scene2d-view-side"
              class:active={p.worldScene?.view === 'side-2d'}
              onclick={() => setWorld2DView('side-2d')}
            >
              Side / VN
            </button>
            <button
              type="button"
              data-testid="scene2d-view-angled"
              class:active={p.worldScene?.view === 'angled-2d'}
              onclick={() => setWorld2DView('angled-2d')}
            >
              Angled
            </button>
            <button
              type="button"
              data-testid="scene2d-view-topdown"
              class:active={p.worldScene?.view === 'top-down'}
              onclick={() => setWorld2DView('top-down')}
            >
              Top-Down
            </button>
          </div>
        {/if}
      </div>
      <div class="canvaswrap">
        <canvas
          bind:this={stage}
          {width}
          {height}
          aria-label="Scene preview"
          onpointerdown={startDrag}
          onpointermove={drag}
          onlostpointercapture={() => (dragging = null)}
        ></canvas>
        <canvas bind:this={detail} {width} {height} class="portrait" class:show={closeup} aria-label="Portrait preview"></canvas>
        {#if editing && split > 0}
          <div class="baseline">
            <img
              class:neutral={closeup}
              src={closeup ? beforeHead : before}
              alt="Opening frame"
              style:clip-path={'inset(0 ' + (100 - split) + '% 0 0)'}
            />
            <div class="guide" style:left={split + '%'}></div>
          </div>
        {/if}
      </div>
      <div class="transport">
        <button aria-label="Previous frame" onclick={() => move(frame - 1)}>{@render icon('prev')}</button>
        <button class="play" aria-label={play ? 'Pause' : 'Play'} onclick={() => (play = !play)}>{@render icon(play ? 'pause' : 'play', 18)}</button>
        <button aria-label="Next frame" onclick={() => move(frame + 1)}>{@render icon('next')}</button>
        <span>{(frame / p.fps).toFixed(2)}s <b>/</b> {(p.frames / p.fps).toFixed(2)}s</span>
        <button class="key" disabled={!frame && exact} onclick={pinToggle}>{exact ? '◆ Keyframe' : '◇ Add key'}</button>
      </div>
      {#if status}<button class="status" onclick={() => (status = '')}>{status} ×</button>{/if}
    </section>
    <section class="timeline">
      <div class="ruler">
        <strong>Timeline</strong>
        <input type="range" min="0" max={p.frames - 1} aria-label="Playhead" value={frame} oninput={(e) => move(e.currentTarget.valueAsNumber)} />
        <span>{frame + 1} / {p.frames}</span>
      </div>
      {#each [...p.layers].reverse() as l (l.id)}
        <div class="line" class:active={selected === l.id}>
          <button onclick={() => (selected = l.id)}>{l.name}</button>
          <div class="track"><div class="clip">{@render track(l.keys, l.id)}</div></div>
        </div>
      {/each}
      <div class="line" class:active={!selected}>
        <button onclick={() => (selected = 0)}>Camera</button>
        <div class="track"><div class="clip cam">{@render track(p.camera, 0)}</div></div>
      </div>
    </section>
    <aside class="inspector" bind:this={inspector}>
      {#if editing && workshop}
        <h2>{@render icon('sliders')}Style workshop</h2>
        <small>
          {local
            ? local.layer.name + ' · own ' + (local.key === 'style2D' ? '2D' : '3D') + ' style, overrides the scene'
            : 'Scene art direction · every actor that follows the scene'}
        </small>
        <SceneStyle
          actor={!!local}
          vector={!local || vectorMode(local.layer.mode)}
          bind:pack={
            () => workshop!,
            (v) => {
              if (local) local.layer[local.key] = v;
              else p.pack = v;
            }
          }
          bind:split
          done={() => closeStyle()}
          revert={() => closeStyle(true)}
        />
      {:else}
        <h2>{@render icon('sliders')}Inspector</h2>
        {#if current}
          {@const l = current}
          <label>Name<input maxlength="48" bind:value={l.name} /></label>
          {#if l.type === 'rig'}
            <div class="modehead">
              Look
              <button
                disabled={rigs.every((actor) => actor.mode === l.mode)}
                title="Copy this presentation to all actors"
                onclick={() => {
                  for (const actor of rigs) actor.mode = l.mode;
                }}
              >
                Apply to cast
              </button>
            </div>
            <div class="modes presentation" role="group" aria-label="Presentation">
              <button class:active={l.mode === 'model'} aria-pressed={l.mode === 'model'} onclick={() => (l.mode = 'model')}>
                {modeLabels.model}
              </button>
              <span class="mode-group-label">2D drawing</span>
              {#each modes.filter((m) => m !== 'model') as mode}
                <button class:active={l.mode === mode} aria-pressed={l.mode === mode} onclick={() => (l.mode = mode)}>{modeLabels[mode]}</button>
              {/each}
            </div>
            {@const facingAngle = Math.abs(l.yaw) > 0 && Math.abs(l.yaw) <= 90 ? Math.abs(l.yaw) : 54}
            <div class="facing" role="group" aria-label="Facing">
              <button aria-pressed={l.yaw < 0 && l.yaw >= -90} onclick={() => (l.yaw = -facingAngle)}>Face left</button>
              <button aria-pressed={l.yaw === 0} onclick={() => (l.yaw = 0)}>Front</button>
              <button aria-pressed={l.yaw > 0 && l.yaw <= 90} onclick={() => (l.yaw = facingAngle)}>Face right</button>
            </div>
            {@render slider('View', l.yaw, -180, 180, (v) => (l.yaw = v), '°')}
            <SceneActorStyle scene={p.pack} layer={l} update={(patch) => Object.assign(l, patch)} edit={() => editStyle(l)} />
            {#if vectorMode(l.mode)}
              <SceneModel
                bind:value={
                  () => l.style2D?.shape ?? p.pack?.shape,
                  (v) => {
                    if (l.style2D) {
                      l.style2D.shape = v;
                      return;
                    }
                    p.pack ??= fromSetting({ id: p.style });
                    p.pack.shape = v;
                  }
                }
              />
              <small>{l.style2D ? 'This actor’s 2D design.' : 'Shared by Ink, Painted and Anime cel.'}</small>
            {/if}
            <label>
              Species<select bind:value={l.species}>
                {#each species as s}<option value={s.id}>{s.label}</option>{/each}
              </select>
            </label>
            {#if l.species !== 'human' && l.species !== 'centaur'}
              <label class="check"><input type="checkbox" bind:checked={l.speciesColors} />Use species colors</label>
            {/if}
            <div class="pair">
              <label>
                Action<select aria-label="Action" value={now.action} onchange={(e) => change({ action: e.currentTarget.value as Key['action'] })}>
                  {#each actions as a}<option>{a}</option>{/each}
                </select>
              </label>
              <label>
                Face<select aria-label="Face" value={now.face} onchange={(e) => change({ face: e.currentTarget.value as Key['face'] })}>
                  {#each faces as a}<option>{a}</option>{/each}
                </select>
              </label>
            </div>

            <div class="pair">
              <label>
                Hair<select bind:value={l.hair}>
                  {#each looks as v}<option>{v}</option>{/each}
                </select>
              </label>
              <label>
                Skin<select disabled={l.speciesColors && l.species !== 'human' && l.species !== 'centaur'} bind:value={l.tone}>
                  {#each tones as v}<option>{v}</option>{/each}
                </select>
              </label>
            </div>
            <div class="colors">
              <label>Hair<input type="color" bind:value={l.hairColor} /></label><label>Top<input type="color" bind:value={l.tint} /></label>
              {#if l.species === 'centaur'}<label>Coat<input type="color" bind:value={l.coat} /></label>{/if}
            </div>
            <label class="check"><input type="checkbox" bind:checked={l.bones} />Show joints</label>
            {#if p.backdrop === 'world' && hotspots2D.length > 0}
              <label>
                Snap furniture
                <select
                  aria-label="Snap 2D actor to furniture"
                  data-testid="scene2d-snap-furniture"
                  value=""
                  onchange={(e) => {
                    const spot = hotspots2D.find((h) => h.id === e.currentTarget.value);
                    if (!spot) return;
                    change({ x: spot.xPct, y: spot.yPct, action: spot.suggestedAction });
                    status = `Snapped ${l.name} to ${spot.label}`;
                    e.currentTarget.value = '';
                  }}
                >
                  <option value="">Choose spot…</option>
                  {#each hotspots2D as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
                </select>
              </label>
            {/if}
          {:else}
            <label>
              Attach to<select aria-label="Attach to" value={l.parent} onchange={(e) => bindPin(l, +e.currentTarget.value)}>
                <option value="0">Free layer</option>{#each rigs as r}<option value={r.id}>{r.name}</option>{/each}
              </select>
            </label>
            {#if l.parent}
              <label>
                Joint<select bind:value={l.pin}>
                  {#each Object.keys(pins) as pin}<option value={pin}>{pin.replace(/[A-Z]/g, (c) => ' ' + c)}</option>{/each}
                </select>
              </label>
              <label class="check"><input type="checkbox" bind:checked={l.fit} />Fit along bone</label>
              <small>Draw from top to bottom for a fitted part. Hide the actor to use only your pieces.</small>
            {/if}
            <h3>Sprite sheet</h3>
            <div class="pair">
              <label>
                Columns<select
                  value={l.cols}
                  onchange={(e) => {
                    l.cols = +e.currentTarget.value;
                    l.count = l.cols * l.rows;
                  }}
                >
                  {#each Array(32) as _, i}<option>{i + 1}</option>{/each}
                </select>
              </label>
              <label>
                Rows<select
                  value={l.rows}
                  onchange={(e) => {
                    l.rows = +e.currentTarget.value;
                    l.count = l.cols * l.rows;
                  }}
                >
                  {#each Array(32) as _, i}<option>{i + 1}</option>{/each}
                </select>
              </label>
            </div>
            {#if l.cols * l.rows > 1}
              {@const n = spriteIndex(l, frame / p.fps)}
              {@render slider('Frames', l.count, 1, l.cols * l.rows, (v) => (l.count = v))}
              {@render slider('Rate', l.rate, 1, 60, (v) => (l.rate = v))}
              <label>
                Playback<select bind:value={l.cycle}>
                  {#each ['loop', 'once', 'reverse', 'ping-pong'] as cycle}<option>{cycle}</option>{/each}
                </select>
              </label>
              {@render slider('Hold ' + (n + 1), l.holds[n] ?? 1, 1, 30, (v) => {
                while (l.holds.length <= n) l.holds.push(1);
                l.holds[n] = v;
              })}
            {/if}
            {@render slider('Pivot X', l.pivotX, 0, 100, (v) => (l.pivotX = v), '%')}
            {@render slider('Pivot Y', l.pivotY, 0, 100, (v) => (l.pivotY = v), '%')}
            {@render slider('Matte', l.chroma, 0, 180, (v) => (l.chroma = v))}
          {/if}
        {:else}
          <label>
            Backdrop<select
              value={p.backdrop === 'world' ? 'world' : p.backdrop === 'harbor' ? 'harbor' : p.backdrop === 'none' ? 'none' : 'custom'}
              onchange={(e) => {
                const val = e.currentTarget.value;
                if (val === 'custom') return;
                if (val === 'world') ensureWorldScene2D();
                p.backdrop = val;
                void reload().catch(notice);
              }}
            >
              <option value="world">In-game 2D world</option>
              <option value="harbor">Evening harbor</option>
              <option value="none">Transparent</option>
              {#if p.backdrop !== 'world' && p.backdrop !== 'harbor' && p.backdrop !== 'none'}<option value="custom">
                  My artwork / 3D snap
                </option>{/if}
            </select>
          </label>
          {#if p.backdrop === 'world' && p.worldScene}
            <h3>In-game 2D set</h3>
            {@render slider(
              'Tilt',
              p.worldScene.tilt * 100,
              0,
              100,
              (v) => {
                if (!p.worldScene) return;
                p.worldScene.tilt = v / 100;
                p.worldScene.view = v < 25 ? 'side-2d' : v < 75 ? 'angled-2d' : 'top-down';
                revision += 1;
              },
              '%',
            )}
            {@render slider(
              'View zoom',
              p.worldScene.zoom * 100,
              60,
              200,
              (v) => {
                if (!p.worldScene) return;
                p.worldScene.zoom = v / 100;
                revision += 1;
              },
              '%',
            )}
            <div class="pair">
              <label>
                Pan X<input type="number" step="0.5" min="-12" max="12" bind:value={p.worldScene.panX} oninput={() => (revision += 1)} />
              </label>
              <label>
                Pan Y<input type="number" step="0.5" min="-8" max="8" bind:value={p.worldScene.panY} oninput={() => (revision += 1)} />
              </label>
            </div>
            <div class="w2d-time-row" role="group" aria-label="2D time presets">
              {#each SCENE3D_TIME_PRESETS as tp}
                <button
                  type="button"
                  class:active={Math.abs((p.worldScene?.timeMinutes ?? 0) - tp.minutes) < 35}
                  onclick={() => {
                    if (!p.worldScene) return;
                    p.worldScene.timeMinutes = tp.minutes;
                    revision += 1;
                  }}
                >
                  {tp.label}
                </button>
              {/each}
            </div>
            <label>
              Time · {formatClock2D(p.worldScene.timeMinutes)}<input
                type="range"
                min="0"
                max="1439"
                step="5"
                aria-label="2D time of day"
                bind:value={p.worldScene.timeMinutes}
                oninput={() => (revision += 1)}
              />
            </label>
            <label>
              Weather<select
                aria-label="2D weather"
                value={p.worldScene.weather}
                onchange={(e) => {
                  if (!p.worldScene) return;
                  p.worldScene.weather = e.currentTarget.value as WorldWeather2D;
                  revision += 1;
                }}
              >
                {#each SCENE3D_WEATHER_OPTIONS as wx}<option value={wx.id}>{wx.label}</option>{/each}
              </select>
            </label>
            <label class="check">
              <input type="checkbox" bind:checked={p.worldScene.depthSort} onchange={() => (revision += 1)} />
              Depth-sort furniture
            </label>
          {/if}
          {@render slider('Warmth', p.light, -50, 50, (v) => (p.light = v))}
          <label class="check"><input type="checkbox" bind:checked={p.motes} />Floating lights</label>
          <label>
            Frame rate<select bind:value={p.fps}>
              {#each [6, 8, 12, 15, 24, 30, 60] as rate}<option value={rate}>{rate} fps</option>{/each}
            </select>
          </label>
          <label>
            Duration in frames<input
              type="number"
              min="2"
              max="720"
              value={p.frames}
              onchange={(e) => {
                const n = e.currentTarget.valueAsNumber;
                if (e.currentTarget.validity.valid && n >= 2) {
                  prior = null;
                  resize(p, n);
                  move(frame);
                } else e.currentTarget.value = String(p.frames);
              }}
            />
          </label>
          <small>Shortening a scene removes keys after the new end.</small>
        {/if}
        {#if prior?.id === selected}<button
            onclick={() => {
              if (prior) {
                keys.splice(0, keys.length, ...prior.keys);
                prior = null;
                move(0);
              }
            }}
          >
            Undo AI motion
          </button>{/if}
        <h3>{current ? 'Transform' : 'Camera'} <span>◆</span></h3>
        {@render slider('X', now.x, -50, 150, (v) => change({ x: v }), '%')}
        {@render slider('Y', now.y, -50, 150, (v) => change({ y: v }), '%')}
        {@render slider(current ? 'Scale' : 'Zoom', now.scale, 1, 300, (v) => change({ scale: v }), '%')}
        {#if current}{@render slider('Rotate', now.angle, -180, 180, (v) => change({ angle: v }), '°')}{/if}
        <small>Drag the preview to move the selection. Changing motion or position sets a key at the playhead.</small>
      {/if}
    </aside>
    {#if motion}<SceneMotion layer={current} {p} accept={applyMotion} close={() => (motion = false)} />{/if}
    {#if desk}<SceneArt
        initial={desk}
        actorMode={current?.type === 'rig' ? current.mode : undefined}
        style={artPack ? packSetting(artPack) : p.style}
        accept={artwork}
        close={() => (desk = null)}
      />{/if}
    {#if job}<div class="busy">
        <div>
          Rendering {progress} / {p.frames}<progress max={p.frames} value={progress}></progress><button onclick={() => job?.abort()}>Cancel</button>
        </div>
      </div>{/if}
  {/if}
</main>
<dialog bind:this={puppetDialog} onclose={() => (puppetOpen = false)} aria-label="Puppet animation">
  <button class="puppet-close" onclick={() => puppetDialog.close()}>Close</button>
  {#if puppetOpen && puppetLayer}
    {@const puppetPack = actorStyle(puppetLayer) ?? p.pack}
    <div class="puppet-view">
      <canvas class="puppet-stage" data-testid="puppet-stage" width="640" height="800" aria-label="Puppet preview" bind:this={puppetCanvas}></canvas>
      <PuppetAnimator
        canvas={puppetCanvas}
        bind:keys={puppetKeys}
        name={puppetLayer.name}
        palette={scenePalette(puppetLayer)}
        style={resolveArtStyle(puppetPack ? packSetting(puppetPack) : p.style)}
        initialLook={puppetLayer.mode === 'model' ? 'auto' : puppetLayer.mode}
        shape={puppetPack?.shape ?? p.pack?.shape}
        parts={puppetLayer.parts}
        sceneBackdropSrc={puppetSceneBackdrop}
      />
    </div>
  {/if}
</dialog>
{#snippet track(ks: Key[], id: number)}
  <button
    class="seek"
    aria-label="Seek track {id}"
    onclick={(e) => {
      selected = id;
      move(((p.frames - 1) * e.offsetX) / e.currentTarget.clientWidth);
    }}
  ></button>
  {#each ks as k}
    <button
      class="diamond"
      class:here={k.frame === frame}
      style:left={(k.frame / (p.frames - 1)) * 100 + '%'}
      aria-label="Frame {k.frame + 1} on track {id}"
      title={k.action + ' · ' + (k.frame + 1)}
      onclick={() => {
        selected = id;
        move(k.frame);
      }}
    ></button>
  {/each}
  <i class="cursor" style:left={percent + '%'}></i>
{/snippet}

<style>
  .puppet-stage {
    display: block;
    margin: auto;
    width: 100%;
    height: min(68dvh, 740px);
    object-fit: contain;
    min-width: 0;
    background: radial-gradient(ellipse at center, #414e65, #181e2a);
    border-radius: 1rem;
  }
  @media (max-width: 960px) {
    .puppet-stage {
      height: 34dvh;
    }
  }
  dialog {
    width: min(980px, 96vw);
    max-height: 94dvh;
    overflow: auto;
    padding: 1rem;
    background: #151a23;
    color: #fafafa;
    border: 1px solid #484f66;
    border-radius: 1rem;
  }
  dialog::backdrop {
    background: #05070bc9;
  }
  .puppet-view {
    display: grid;
    grid-template-columns: 1fr minmax(340px, 48%);
    gap: 0.6rem;
  }
  .puppet-close {
    display: block;
    margin-left: auto;
    background: #252c3b;
    color: white;
    border: 1px solid #64718a;
    border-radius: 0.5rem;
    padding: 0.45rem 0.9rem;
    cursor: pointer;
  }
  @media (max-width: 760px) {
    .puppet-view {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .w2d-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px;
    padding: 8px 10px;
    margin-bottom: 6px;
    background: #141821;
    border: 1px solid #2b3446;
    border-radius: 10px;
    max-width: 100%;
    box-sizing: border-box;
  }
  .w2d-bar label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 11px;
    color: #9aa8bf;
    min-width: 0;
  }
  .w2d-bar label.w2d-grow {
    flex: 1 1 180px;
  }
  .w2d-bar select {
    background: #1d2330;
    color: #f4f1ea;
    border: 1px solid #334057;
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 12px;
    max-width: 100%;
  }
  .w2d-views,
  .w2d-time-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .w2d-views button,
  .w2d-time-row button {
    background: #1d2330;
    color: #cbd5e1;
    border: 1px solid #334057;
    border-radius: 6px;
    padding: 5px 9px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .w2d-views button.active,
  .w2d-time-row button.active {
    background: #ffb64d;
    color: #221704;
    border-color: #ffb64d;
  }
  @media (max-width: 680px) {
    .w2d-bar {
      padding: 6px 8px;
      gap: 6px;
    }
    .w2d-bar label,
    .w2d-bar label.w2d-grow {
      flex: 1 1 100%;
    }
    .w2d-views {
      width: 100%;
    }
    .w2d-views button {
      flex: 1 1 auto;
      padding: 5px 6px;
      font-size: 11px;
    }
  }
</style>

import { describe, expect, it, vi } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { PERF_PROFILES } from '../src/lib/perf-presets';
import { VRHandsBridge } from '../src/lib/vr/vr-hands';
import { formatVRHudSnapshot, hitTestVRHudUv } from '../src/lib/vr/vr-hud';
import { sampleTeleportArc, VRLocomotionController } from '../src/lib/vr/vr-locomotion';
import { applyVRPerfPreset, resolveVRPerfProfile } from '../src/lib/vr/vr-perf';
import { checkVRSupport, VRSessionManager } from '../src/lib/vr/vr-session';
import { effectiveEyeOffsetM, readVRSettings, VR_DEFAULT_SETTINGS, VR_SEATED_EYE_BOOST_M } from '../src/lib/vr/vr-settings';
import { createMockXRSystem, MockXRWebGLLayer } from '../src/lib/vr/xr-emulator';
import { VR_EXPERIMENTAL_NOTICE, type VRControllerState, type VRHandedness, type XRRendererLike } from '../src/lib/vr/xr-types';
import { WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);

function makeController(side: VRHandedness, patch: Partial<VRControllerState> = {}): VRControllerState {
  return {
    handedness: side,
    connected: true,
    pose: {
      position: { x: side === 'left' ? -0.25 : 0.25, y: 1.15, z: 0.45 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 },
      forward: { x: 0, y: -0.1, z: -1 },
      up: { x: 0, y: 1, z: 0 },
    },
    grip: 0,
    trigger: 0,
    stickX: 0,
    stickY: 0,
    velocity: { x: 0, y: 0, z: 0 },
    speed: 0,
    ...patch,
  };
}

function makeRoomGame(): { game: Game; ctrl: WorldController } {
  const game = Game.create(content, 'city.new-in-town', {
    seed: 17,
    player: { name: 'Kai', age: 26, pronouns: 'they' },
  });
  game.emit('move', { who: game.player.id, to: game.player.homeId! });
  game.emit('world.position', { place: game.player.homeId!, room: 'living', x: 0, z: 0, yaw: 0 });
  game.emit('home.arrange', {
    place: game.player.homeId!,
    room: 'living',
    layout: {
      w: 8,
      d: 8,
      pieces: [
        { key: 'table', of: 'table', x: 0, z: 0.9, turn: 0, w: 1.4, d: 0.85, h: 0.75 },
        { key: 'bookcase', of: 'bookcase', x: 1.2, z: 1.1, turn: 0, w: 0.9, d: 0.35, h: 1.9 },
      ],
    },
  });
  const ctrl = new WorldController(game, 'clothed');
  ctrl.syncFromGame(true);
  return { game, ctrl };
}

function makeFakeRenderer(): XRRendererLike & { pixelRatio: number; foveation: number; xrEnabled: boolean } {
  const state = {
    pixelRatio: 2,
    foveation: 0,
    xrEnabled: false,
    getPixelRatio: () => state.pixelRatio,
    setPixelRatio: (v: number) => {
      state.pixelRatio = v;
    },
    setAnimationLoop: () => {},
    xr: {
      get enabled() {
        return state.xrEnabled;
      },
      set enabled(v: boolean) {
        state.xrEnabled = v;
      },
      setReferenceSpaceType: () => {},
      setFoveation: (v: number) => {
        state.foveation = v;
      },
      setSession: async () => {},
      getReferenceSpace: () => null,
    },
  };
  return state;
}

describe('VR settings & stereo perf presets', () => {
  it('reads defaults and clamps invalid values cleanly', () => {
    expect(readVRSettings(null)).toEqual(VR_DEFAULT_SETTINGS);
    expect(readVRSettings('not-json')).toEqual(VR_DEFAULT_SETTINGS);
    const parsed = readVRSettings(
      JSON.stringify({
        locomotion: 'teleport',
        turnMode: 'smooth',
        snapAngleDeg: 999,
        smoothTurnDegPerSec: 400,
        vignette: 'strong',
        playStyle: 'seated',
        heightOffsetM: -2,
        perfMode: 'auto-72hz',
        hudHand: 'floating',
      }),
    );
    expect(parsed.locomotion).toBe('teleport');
    expect(parsed.turnMode).toBe('smooth');
    expect(parsed.snapAngleDeg).toBe(30);
    expect(parsed.smoothTurnDegPerSec).toBe(180);
    expect(parsed.vignette).toBe('strong');
    expect(parsed.playStyle).toBe('seated');
    expect(parsed.heightOffsetM).toBe(-0.6);
    expect(effectiveEyeOffsetM(parsed)).toBeCloseTo(VR_SEATED_EYE_BOOST_M - 0.6, 5);
  });

  it('applies 72+ Hz stereo profile and restores desktop settings cleanly', () => {
    const renderer = makeFakeRenderer();
    const appliedProfiles: string[] = [];
    const autoProf = resolveVRPerfProfile({ perfMode: 'auto-72hz' }, PERF_PROFILES.high);
    expect(autoProf.maxDpr).toBe(1.0);
    expect(autoProf.shadowQuality).toBe('low');

    const applied = applyVRPerfPreset(renderer, { perfMode: 'auto-72hz' }, PERF_PROFILES.high, (p) => appliedProfiles.push(p.label));
    expect(renderer.pixelRatio).toBe(1.0);
    expect(renderer.foveation).toBe(0.6);
    expect(appliedProfiles).toEqual(['VR 72+ Hz']);

    applied.restore();
    expect(renderer.pixelRatio).toBe(2);
    expect(renderer.foveation).toBe(0);
    expect(appliedProfiles).toEqual(['VR 72+ Hz', 'High']);
  });
});

describe('VR session manager & clean-room WebXR emulator', () => {
  it('falls back gracefully when WebXR is unavailable', async () => {
    expect(await checkVRSupport({})).toBe(false);
    const mgr = new VRSessionManager();
    expect(await mgr.checkSupport({})).toBe(false);
    expect(mgr.status).toBe('unsupported');
    expect(await mgr.enter(makeFakeRenderer(), { nav: {} })).toBe(false);
    expect(mgr.active).toBe(false);
  });

  it('enters, reads stereo viewports and controller poses/velocities, and exits cleanly', async () => {
    const { xr, driver, stepFrame } = createMockXRSystem({ manualFrames: true });
    const renderer = makeFakeRenderer();
    const mgr = new VRSessionManager();
    expect(await mgr.checkSupport({ xr })).toBe(true);

    const endSpy = vi.fn();
    expect(await mgr.enter(renderer, { nav: { xr }, onSessionEnd: endSpy })).toBe(true);
    expect(mgr.active).toBe(true);
    expect(renderer.xrEnabled).toBe(true);

    // Side-by-side stereo layer check
    const layer = new MockXRWebGLLayer({ canvas: { width: 1280, height: 720 } });
    const proj = new Float32Array(16);
    const fakeTransform = {
      position: { x: 0, y: 0, z: 0 },
      orientation: { x: 0, y: 0, z: 0, w: 1 },
      matrix: new Float32Array(16),
      inverse: { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, matrix: new Float32Array(16) },
    };
    expect(layer.getViewport({ eye: 'left', projectionMatrix: proj, transform: fakeTransform })).toEqual({ x: 0, y: 0, width: 640, height: 720 });
    expect(layer.getViewport({ eye: 'right', projectionMatrix: proj, transform: fakeTransform })).toEqual({ x: 640, y: 0, width: 640, height: 720 });

    let capturedLeftSpeed = 0;
    let capturedGrip = 0;
    mgr.session!.requestAnimationFrame((_t, frame) => {
      const hands = mgr.readControllers(frame, mgr.refSpace!, { x: 0, y: 0, z: 0 }, 0, 1 / 60);
      capturedGrip = hands.right.grip;
    });
    driver.setHandInput('right', { grip: 0.9 });
    driver.setHandPose('right', { x: 0.3, y: 1.2, z: -0.4 });
    stepFrame(100);
    expect(capturedGrip).toBeCloseTo(0.9, 2);

    mgr.session!.requestAnimationFrame((_t, frame) => {
      const hands = mgr.readControllers(frame, mgr.refSpace!, { x: 0, y: 0, z: 0 }, 0, 1 / 60);
      capturedLeftSpeed = hands.right.speed;
    });
    driver.setHandPose('right', { x: 0.35, y: 1.2, z: -0.4 });
    stepFrame(116);
    expect(capturedLeftSpeed).toBeGreaterThan(0.5);

    await mgr.exit();
    expect(mgr.active).toBe(false);
    expect(renderer.xrEnabled).toBe(false);
    expect(endSpy).toHaveBeenCalledTimes(1);
  });
});

describe('VR comfort locomotion', () => {
  it('rotates smooth walk vectors by head yaw and performs snap turn with hysteresis', () => {
    const loco = new VRLocomotionController();
    const res1 = loco.step(1 / 60, {
      controllers: {
        left: makeController('left', { stickY: -1 }),
        right: makeController('right', { stickX: 0.8 }),
      },
      headYawRad: 0,
      settings: { ...VR_DEFAULT_SETTINGS, snapAngleDeg: 30 },
      groundAt: () => 0,
      isBlocked: () => false,
    });
    expect(res1.moveZ).toBeCloseTo(-1, 3);
    expect(res1.snappedDeg).toBe(-30);
    expect(res1.vignetteAlpha).toBeGreaterThan(0);

    // Still held above release threshold — must NOT snap again
    const res2 = loco.step(1 / 60, {
      controllers: {
        left: makeController('left'),
        right: makeController('right', { stickX: 0.8 }),
      },
      headYawRad: 0,
      settings: { ...VR_DEFAULT_SETTINGS, snapAngleDeg: 30 },
      groundAt: () => 0,
      isBlocked: () => false,
    });
    expect(res2.snappedDeg).toBe(0);

    // Return below release threshold then snap left
    loco.step(1 / 60, {
      controllers: { left: makeController('left'), right: makeController('right', { stickX: 0.1 }) },
      headYawRad: 0,
      settings: { ...VR_DEFAULT_SETTINGS, snapAngleDeg: 30 },
      groundAt: () => 0,
      isBlocked: () => false,
    });
    const res3 = loco.step(1 / 60, {
      controllers: { left: makeController('left'), right: makeController('right', { stickX: -0.9 }) },
      headYawRad: 0,
      settings: { ...VR_DEFAULT_SETTINGS, snapAngleDeg: 30 },
      groundAt: () => 0,
      isBlocked: () => false,
    });
    expect(res3.snappedDeg).toBe(30);
    expect(res3.rigYawOffsetRad).toBeCloseTo(0, 5);
  });

  it('samples teleport arc, rejects blocked walls, and teleports on release without RNG drift', () => {
    const blocked = sampleTeleportArc(
      { x: 0, y: 1.2, z: 0 },
      { x: 0, y: 0, z: -1 },
      () => 0,
      (x, _y, z) => Math.abs(z) > 1.0,
    );
    expect(blocked.valid).toBe(false);

    const open = sampleTeleportArc(
      { x: 0, y: 1.2, z: 0 },
      { x: 0, y: -0.2, z: -1 },
      () => 0,
      () => false,
    );
    expect(open.valid).toBe(true);
    expect(open.target).not.toBeNull();

    const loco = new VRLocomotionController();
    let teleportedTo: { x: number; y: number; z: number } | null = null;
    const aim = loco.step(1 / 60, {
      controllers: { left: makeController('left'), right: makeController('right', { stickY: -0.9 }) },
      headYawRad: 0,
      settings: { ...VR_DEFAULT_SETTINGS, locomotion: 'teleport' },
      groundAt: () => 0,
      isBlocked: () => false,
      onTeleport: (t) => {
        teleportedTo = t;
      },
    });
    expect(aim.teleportAiming).toBe(true);
    expect(aim.teleportValid).toBe(true);

    const release = loco.step(1 / 60, {
      controllers: { left: makeController('left'), right: makeController('right', { stickY: 0 }) },
      headYawRad: 0,
      settings: { ...VR_DEFAULT_SETTINGS, locomotion: 'teleport' },
      groundAt: () => 0,
      isBlocked: () => false,
      onTeleport: (t) => {
        teleportedTo = t;
      },
    });
    expect(release.teleported).toBe(true);
    expect(teleportedTo).not.toBeNull();
  });
});

describe('VR 2-hand Step 4 physics bridge & HUD', () => {
  it('grabs, carries, throws a mug, updates IK, and never mutates game.rng', () => {
    const { game, ctrl } = makeRoomGame();
    const rngSpy = vi.spyOn(game.rng, 'next');

    // Place a mug and stand right beside its live settled position (table may push it clear).
    game.emit('world.ground.add', { id: 'vr-mug', place: game.player.homeId!, room: 'living', x: 0.15, z: 0.45 });
    game.emit('item.add', { who: game.player.id, item: 'small.mug', qty: 1 });
    game.emit('storage.transfer', { who: game.player.id, from: 'person', to: 'ground:vr-mug', item: 'small.mug', qty: 1 });
    ctrl.syncFromGame(true);
    ctrl.step(1 / 60, {});
    const mug = ctrl.getThingsAbout().find((t) => t.id === 'vr-mug')!;
    expect(mug).toBeDefined();
    ctrl.teleportPlayer(mug.x, mug.z - 0.35);
    ctrl.step(1 / 60, {});

    const bridge = new VRHandsBridge();
    const grabRight = makeController('right', {
      pose: {
        position: { x: mug.x, y: mug.y + 0.08, z: mug.z },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        forward: { x: 0, y: 0, z: 1 },
        up: { x: 0, y: 1, z: 0 },
      },
      grip: 0.9,
    });
    const idleLeft = makeController('left');
    bridge.step(1 / 60, { left: idleLeft, right: grabRight }, { ctrl, mutate: (fn) => fn() });
    expect(bridge.heldSummary).toBe('vr-mug');
    expect(ctrl.getHands().byHand).toBe(true);

    const ik = bridge.getHandsAt(ctrl.getPlayer());
    expect(ik?.right).toBeDefined();
    expect(ik?.left).toBeDefined();

    // Release with high velocity -> throw
    const throwRight = makeController('right', {
      pose: {
        position: { x: mug.x, y: 1.2, z: mug.z + 0.15 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        forward: { x: 0, y: 0, z: 1 },
        up: { x: 0, y: 1, z: 0 },
      },
      grip: 0.1,
      velocity: { x: 0, y: 1.2, z: 4.5 },
      speed: Math.hypot(0, 1.2, 4.5),
    });
    bridge.step(1 / 60, { left: idleLeft, right: throwRight }, { ctrl, mutate: (fn) => fn() });
    expect(ctrl.getHands().byHand).toBe(false);
    expect(bridge.heldSummary).toBeNull();
    expect(rngSpy).not.toHaveBeenCalled();

    // Clean teleport clamp inside room bounds
    expect(ctrl.teleportPlayer(100, -100)).toBe(true);
    expect(Math.abs(ctrl.getPlayer().x)).toBeLessThan(4.1);
    expect(Math.abs(ctrl.getPlayer().z)).toBeLessThan(4.1);
    expect(rngSpy).not.toHaveBeenCalled();

    bridge.releaseAll(ctrl);
  });

  it('shoves loose items with an open-hand swipe without mutating game.rng', () => {
    const { game, ctrl } = makeRoomGame();
    const rngSpy = vi.spyOn(game.rng, 'next');
    game.emit('world.ground.add', { id: 'swipe-mug', place: game.player.homeId!, room: 'living', x: 0.15, z: -0.6 });
    game.emit('item.add', { who: game.player.id, item: 'small.mug', qty: 1 });
    game.emit('storage.transfer', { who: game.player.id, from: 'person', to: 'ground:swipe-mug', item: 'small.mug', qty: 1 });
    ctrl.syncFromGame(true);
    ctrl.step(1 / 60, {});
    const mug = ctrl.getThingsAbout().find((t) => t.id === 'swipe-mug')!;
    expect(mug).toBeDefined();
    ctrl.teleportPlayer(mug.x, mug.z - 0.35);
    ctrl.step(1 / 60, {});

    const bridge = new VRHandsBridge();
    const shoveSpy = vi.spyOn(ctrl.getHands(), 'shove');
    const swipeRight = makeController('right', {
      pose: {
        position: { x: mug.x, y: mug.y + 0.08, z: mug.z },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        forward: { x: 0, y: 0, z: 1 },
        up: { x: 0, y: 1, z: 0 },
      },
      grip: 0,
      velocity: { x: 2.2, y: 0, z: 0.4 },
      speed: Math.hypot(2.2, 0, 0.4),
    });
    bridge.step(1 / 60, { left: makeController('left'), right: swipeRight }, { ctrl, mutate: (fn) => fn() });
    expect(shoveSpy).toHaveBeenCalledTimes(1);
    expect(rngSpy).not.toHaveBeenCalled();
    bridge.releaseAll(ctrl);
  });

  it('supports two-handed furniture grab, heavy lift, and push-over tip', () => {
    const game = Game.create(content, 'city.new-in-town', {
      seed: 17,
      player: { name: 'Kai', age: 26, pronouns: 'they' },
    });
    game.emit('move', { who: game.player.id, to: game.player.homeId! });
    game.emit('world.position', { place: game.player.homeId!, room: 'living', x: 0, z: 0, yaw: 0 });
    game.emit('home.arrange', {
      place: game.player.homeId!,
      room: 'living',
      layout: {
        w: 8,
        d: 8,
        pieces: [{ key: 'wardrobe', of: 'wardrobe', x: 1.2, z: 1.1, turn: 0, w: 0.9, d: 0.55, h: 1.9 }],
      },
    });
    const ctrl = new WorldController(game, 'clothed');
    ctrl.syncFromGame(true);
    const rngSpy = vi.spyOn(game.rng, 'next');
    // Stand directly beside the wardrobe at (1.2, 1.1) facing +z.
    ctrl.teleportPlayer(1.2, 0.5);
    ctrl.step(1 / 60, { facingYawRad: 0, strafeMode: true });
    // Ensure player is looking toward the wardrobe so pieceInReach() picks it up.
    const me = ctrl.getPlayer();
    const piece = ctrl.pieceInReach();
    expect(piece).not.toBeNull();

    const bridge = new VRHandsBridge();
    const leftGrab = makeController('left', {
      pose: {
        position: { x: me.x - 0.25, y: 1.0, z: me.z + 0.3 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        forward: { x: 0, y: -1, z: 0 },
        up: { x: 0, y: 0, z: 1 },
      },
      grip: 0.9,
    });
    const rightGrab = makeController('right', {
      pose: {
        position: { x: me.x + 0.25, y: 1.0, z: me.z + 0.3 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        forward: { x: 0, y: -1, z: 0 },
        up: { x: 0, y: 0, z: 1 },
      },
      grip: 0.9,
    });
    // First hand grabs furniture, second hand joins two-handed hold.
    bridge.step(1 / 60, { left: makeController('left'), right: rightGrab }, { ctrl, mutate: (fn) => fn() });
    expect(bridge.heldSummary).toBe('furniture');
    bridge.step(1 / 60, { left: leftGrab, right: rightGrab }, { ctrl, mutate: (fn) => fn() });
    expect(bridge.twoHandFurnitureHold).toBe(true);

    // Raise both hands > 0.12 m -> calls liftPiece()
    const liftSpy = vi.spyOn(ctrl, 'liftPiece');
    const pushOverSpy = vi.spyOn(ctrl, 'pushOverPiece');
    bridge.step(
      1 / 60,
      {
        left: makeController('left', { pose: { ...leftGrab.pose, position: { x: me.x - 0.25, y: 1.22, z: me.z + 0.3 } }, grip: 0.9 }),
        right: makeController('right', {
          pose: { ...rightGrab.pose, position: { x: me.x + 0.25, y: 1.22, z: me.z + 0.3 } },
          grip: 0.9,
          trigger: 0.8,
          velocity: { x: 0, y: 0, z: 1.9 },
          speed: 1.9,
        }),
      },
      { ctrl, mutate: (fn) => fn() },
    );
    expect(liftSpy).toHaveBeenCalled();
    expect(pushOverSpy).toHaveBeenCalled();
    expect(rngSpy).not.toHaveBeenCalled();

    // Release both hands cleanly
    bridge.releaseAll(ctrl);
    expect(bridge.heldSummary).toBeNull();
    expect(bridge.twoHandFurnitureHold).toBe(false);
  });

  it('formats HUD snapshot with mandatory experimental notice and hit-tests buttons', () => {
    const snap = formatVRHudSnapshot(VR_DEFAULT_SETTINGS, {
      location: 'Living Room',
      heldLabel: 'Mug',
      bagCount: 3,
      hoveredButton: 'exit',
    });
    expect(snap.notice).toBe(VR_EXPERIMENTAL_NOTICE);
    expect(snap.heldLabel).toBe('Mug');
    expect(snap.bagCount).toBe(3);

    expect(hitTestVRHudUv(0.25, 0.52)).toBe('locomotion');
    expect(hitTestVRHudUv(0.72, 0.52)).toBe('turn');
    expect(hitTestVRHudUv(0.25, 0.72)).toBe('vignette');
    expect(hitTestVRHudUv(0.72, 0.72)).toBe('playStyle');
    expect(hitTestVRHudUv(0.5, 0.9)).toBe('exit');
    expect(hitTestVRHudUv(0.1, 0.1)).toBeNull();
  });
});

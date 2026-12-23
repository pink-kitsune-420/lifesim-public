import { describe, expect, it } from 'vitest';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import * as THREE from 'three';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { createWorldCameraController } from '../src/lib/rig3d/world-camera';
import { buildArchitecturalRoom } from '../src/lib/world/room-architect';
import { buildInteriorZone } from '../src/lib/world/world-controller';
import { resolveVnSpeakerLabel } from '../src/components/world/world-stage-state';

describe('Phase 2B — Per-mode visual & interactive craft', () => {
  it('resolveVnSpeakerLabel credits Narrator on arrival/narration and NPC only when speaking', () => {
    const npc = { name: 'Elena Vance', shortName: 'Elena' };
    expect(
      resolveVnSpeakerLabel({
        entries: [{ kind: 'narration', text: 'You arrive at Bean & Bloom.' }],
        focusedNpc: npc,
      }),
    ).toBe('Narrator');

    expect(
      resolveVnSpeakerLabel({
        entries: [{ kind: 'narration', text: 'Your first morning in Linden City.' }],
        focusedNpc: npc,
      }),
    ).toBe('Narrator');

    expect(
      resolveVnSpeakerLabel({
        entries: [{ kind: 'choice', text: 'Bus to Bean & Bloom' }],
        focusedNpc: npc,
      }),
    ).toBe('Narrator');

    expect(
      resolveVnSpeakerLabel({
        entries: [{ kind: 'narration', text: 'Elena smiles. "Morning! The usual?"' }],
        focusedNpc: npc,
      }),
    ).toBe('Elena');

    expect(
      resolveVnSpeakerLabel({
        entries: [{ kind: 'narration', text: 'You arrive at Bean & Bloom.' }],
        focusedNpc: npc,
        dialogSpeaker: 'Barista',
      }),
    ).toBe('Barista');
  });

  it('hides front-wall portal frames in third-person cutaway and shows them in first-person', () => {
    const { content } = loadMods(BUNDLED_MODS, [...DEFAULT_MODS]);
    const scenarioId = content.scenarios.all()[0]!.id;
    const game = Game.create(content, scenarioId, { seed: 7, player: { name: 'Test', pronouns: 'they', age: 24 } });
    const place = game.world.places[game.player.location]!;
    const room = place.rooms?.[0] ?? { id: 'living', name: 'Living Room', kind: 'living', description: '' };
    const zone = buildInteriorZone(place, room);

    const third = buildArchitecturalRoom({
      mats: createWorldMaterials({ cel: false, ink: null }),
      game,
      place,
      zone,
      cameraMode: 'third-person',
      actorAge: 24,
      allowAdultProps: false,
    });
    expect(third.frontPortalFrames.length).toBeGreaterThan(0);
    for (const f of third.frontPortalFrames) expect(f.visible).toBe(false);
    third.dispose();

    const first = buildArchitecturalRoom({
      mats: createWorldMaterials({ cel: false, ink: null }),
      game,
      place,
      zone,
      cameraMode: 'first-person',
      actorAge: 24,
      allowAdultProps: false,
    });
    for (const f of first.frontPortalFrames) expect(f.visible).toBe(true);
    first.dispose();
  });

  it('supports third-person front cutaway pullback and centers 2.5D isometric framing', () => {
    const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 45);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 20);
    const bounds = { minX: -3, maxX: 3, minZ: -2.5, maxZ: 2.5, ceilingY: 2.8 };

    const ctrl = createWorldCameraController({ mode: 'third-person', distanceM: 3.4, yawRad: 0, pitchRad: 0.34 });
    ctrl.update({
      camera: cam,
      orthoCamera: ortho,
      aspect: 16 / 9,
      dtSeconds: 1,
      elapsedSeconds: 1,
      playerPos: { x: 0, y: 0, z: 1.8 },
      playerYawRad: 0,
      locomotion: 'idle',
      roomBounds: bounds,
      allowFrontCutaway: false,
    });
    expect(cam.position.z).toBeLessThanOrEqual(bounds.maxZ - 0.17);

    ctrl.update({
      camera: cam,
      orthoCamera: ortho,
      aspect: 16 / 9,
      dtSeconds: 1,
      elapsedSeconds: 1,
      playerPos: { x: 0, y: 0, z: 1.8 },
      playerYawRad: 0,
      locomotion: 'idle',
      roomBounds: bounds,
      allowFrontCutaway: true,
    });
    expect(cam.position.z).toBeGreaterThan(bounds.maxZ);

    ctrl.setMode('isometric-25d');
    const iso = ctrl.update({
      camera: cam,
      orthoCamera: ortho,
      aspect: 16 / 9,
      dtSeconds: 0.016,
      elapsedSeconds: 1,
      playerPos: { x: -2.4, y: 0, z: 1.5 },
      playerYawRad: 0,
      locomotion: 'idle',
      roomBounds: bounds,
    });
    expect(iso.isOrtho25D).toBe(true);
    expect(ortho.right - ortho.left).toBeGreaterThan(4);
  });
});

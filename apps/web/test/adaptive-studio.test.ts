import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig, positionCameraForRig } from '../src/lib/rig3d';
import { applyPatch, characterRegistry, project } from '../src/lib/studio/character';

const render = resolveArtStyle('soft-anime-cel').render;
const options = { age: 25, dressState: 'basewear' };

describe('Adaptive Studio look and rig', () => {
  it('round-trips genetic choices and keeps older custom fields intact', () => {
    const patch = {
      'lifesim.look.subdermalVeins': 'cyan-bio',
      'lifesim.look.horns': 'swept-draconic',
      'lifesim.look.eyePattern': 'glowing-cyber-ring',
      'lifesim.look.gills': 'neck',
      'lifesim.look.dorsalNodes': 'spine',
    };
    const source = applyPatch({ look: {}, fields: {}, traits: {} }, patch);
    expect(project(characterRegistry([]), source)).toEqual(patch);
    const legacy = Object.freeze({ geneticHornStyle: 'curved-ram', moduleAccentColor: '#ff0088' });
    const opts = { ...options, customAnatomy: legacy };
    const palette = rigPaletteFromVisualSpec(source.look, opts);
    expect(palette.customAnatomy).toMatchObject({
      geneticHornStyle: 'swept-draconic',
      geneticEyePattern: 'glowing-cyber-ring',
      geneticVeinColor: '#38e8ff',
      bioluminescentVeinsPct: 80,
      geneticGills: true,
      geneticDorsalNodes: true,
      moduleAccentColor: '#ff0088',
    });
    expect(rigPaletteFromVisualSpec({}, opts).customAnatomy).toEqual(legacy);
    expect(rigPaletteFromVisualSpec({ horns: 'none', subdermalVeins: 'none' }, opts).customAnatomy).toMatchObject({
      geneticHornStyle: 'none',
      bioluminescentVeinsPct: 0,
    });
  });

  it('ends each sleeve at its own joint through a pose change', () => {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec(
        {
          leftArmSlot: 'bionic-chrome',
          rightLegSlot: 'bionic-matte',
          heightPct: '112',
          buildPct: '106',
        },
        options,
      ),
      render,
    );
    try {
      for (const t of [0.1, 1.4]) {
        rig.update(1 / 60, t);
        rig.root.updateMatrixWorld(true);
        for (const [part, joint] of [
          ['l_upper_arm', 'lForearm'],
          ['l_forearm', 'lHand'],
          ['r_thigh', 'rShin'],
          ['r_shin', 'rFoot'],
        ] as const) {
          const sleeve = rig.root.getObjectByName('bionic_' + part) as THREE.Mesh<THREE.CylinderGeometry>;
          const tip = sleeve.localToWorld(new THREE.Vector3(0, -sleeve.geometry.parameters.height / 2, 0));
          const target = rig.root.getObjectByName(joint)!.getWorldPosition(new THREE.Vector3());
          expect(tip.distanceTo(target)).toBeLessThan(1e-5);
        }
      }
    } finally {
      rig.dispose();
    }
  });

  it('connects all four upper legs to the barrel and lines the joints up with their child bones', () => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: 'centaur' }, options), render);
    try {
      rig.update(1 / 60, 0.5);
      rig.root.updateMatrixWorld(true);
      const barrel = rig.root.getObjectByName('species_centaur_equine_barrel') as THREE.Mesh;
      const ray = new THREE.Raycaster();
      for (const tag of ['FL', 'FR', 'BL', 'BR']) {
        const upper = rig.root.getObjectByName('taur' + tag + '_upper')!;
        const origin = upper.getWorldPosition(new THREE.Vector3());
        for (const sign of [-1, 1]) {
          ray.set(origin, new THREE.Vector3(0, sign, 0));
          expect(ray.intersectObject(barrel).length).toBeGreaterThan(0);
        }
        const mesh = rig.root.getObjectByName('species_centaur_leg_' + tag + '_upper') as THREE.Mesh;
        const positions = mesh.geometry.getAttribute('position');
        const cap = mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(positions, positions.count - 1));
        expect(cap.distanceTo(rig.root.getObjectByName('taur' + tag + '_lower')!.getWorldPosition(new THREE.Vector3()))).toBeLessThan(1e-5);
      }
    } finally {
      rig.dispose();
    }
  });

  it('frames the coil in full view and leaves hidden legs free of clothing and prosthetics', () => {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec(
        { speciesModel: 'lamia-naga', leftLegSlot: 'bionic-chrome', bottomStyle: 'jeans', shoeStyle: 'sneakers' },
        { age: 25, dressState: 'clothed' },
      ),
      render,
    );
    try {
      for (const name of ['thigh', 'shin', 'shoes', 'bionic_l_thigh', 'bionic_l_foot_chassis']) {
        expect(rig.root.getObjectByName(name)).toBeUndefined();
      }
      expect(rig.root.getObjectByName('underwear_bottom')).toBeDefined();
      const camera = new THREE.PerspectiveCamera(32, 1.33, 0.01, 100);
      rig.setAnimationState?.({ bodyLoop: 'serpentine-coil' });
      rig.update(1 / 60, 1);
      for (const yaw of [0, Math.PI / 2, Math.PI]) {
        positionCameraForRig(camera, rig, 'full', yaw, 0.08, 1);
        const mesh = rig.root.getObjectByName('species_lamia_coil_0') as THREE.SkinnedMesh;
        const p = new THREE.Vector3();
        let edge = 0;
        for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) {
          mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).project(camera);
          edge = Math.max(edge, Math.abs(p.x), Math.abs(p.y));
        }
        expect(edge).toBeLessThan(1);
      }
    } finally {
      rig.dispose();
    }
  });

  it.each([
    ['lamia-naga', 'species_lamia_coil_0', 'serpentine-coil'],
    ['dragonkin', 'species_wing_L_0', 'avian-wing-flap'],
    ['cecaelia', 'species_cecaelia_tentacle_0_0', 'tentacle-sway'],
    ['merfolk', 'species_merfolk_fin_0', 'aquatic-swim'],
  ] as const)('keeps the %s skin continuous and finite during animation', (speciesModel, name, bodyLoop) => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, options), render);
    try {
      const mesh = rig.root.getObjectByName(name) as THREE.SkinnedMesh;
      expect(mesh.isSkinnedMesh).toBe(true);
      expect(mesh.skeleton).toBe((rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh).skeleton);
      rig.setAnimationState?.({ bodyLoop });
      for (const t of [0, 0.4, 1.1]) {
        rig.update(1 / 30, t);
        rig.root.updateMatrixWorld(true);
        const positions = mesh.geometry.getAttribute('position');
        const points = Array.from({ length: positions.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()));
        const triangles = mesh.geometry.getIndex()!;
        let longest = 0;
        for (let i = 0; i < triangles.count; i++) {
          const next = i % 3 === 2 ? i - 2 : i + 1;
          longest = Math.max(longest, points[triangles.getX(i)]!.distanceTo(points[triangles.getX(next)]!));
        }
        expect(longest).toBeLessThan(0.23);
      }
    } finally {
      rig.dispose();
    }
  });
});

it.each([
  ['centaur', 'species_centaur_waist_collar'],
  ['lamia-naga', 'species_lamia_coil_0'],
  ['merfolk', 'species_merfolk_fin_0'],
  ['arachne-insectoid', 'species_arachne_waist_bridge'],
  ['cecaelia', 'species_cecaelia_pelvic_mantle'],
] as const)('tucks the %s replacement root inside the fitted waist and widens below the hem', (speciesModel, meshName) => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { ...options, dressState: 'clothed' }), render);
  try {
    rig.update(1 / 60, 0.5);
    rig.root.updateMatrixWorld(true);
    const mesh = rig.root.getObjectByName(meshName) as THREE.Mesh;
    const hips = rig.root.getObjectByName('hips')!;
    const inv = hips.matrixWorld.clone().invert();
    const uv = mesh.geometry.getAttribute('uv');
    let width = 0,
      depth = 0,
      below = 0;
    const p = new THREE.Vector3();
    for (let i = 0; i < uv.count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
      if (uv.getY(i) === 0) {
        width = Math.max(width, Math.abs(p.x));
        depth = Math.max(depth, Math.abs(p.z));
      }
      if (p.y < -0.135 && p.y > -0.23) below = Math.max(below, Math.abs(p.x));
    }
    expect(width).toBeGreaterThan(0.08);
    expect(width).toBeLessThan(0.15);
    expect(depth).toBeLessThan(0.09);
    expect(below).toBeGreaterThan(width);
  } finally {
    rig.dispose();
  }
});

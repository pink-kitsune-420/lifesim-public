import { describe, it, expect } from 'vitest';
import * as T from 'three';
import { characterRegistry, prefix } from '../src/lib/studio/character';
import { sculptFields, resolveSurface, stepValue, sculptValue } from '../src/lib/studio/sculpt';
import { bodyField, surfaceAt, surfaceMarker } from '../src/lib/rig3d/studio-pick';
import { pickSurface } from '../src/lib/rig3d/studio-camera';

const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const joints = { lHip: vec(0, 0, 1), rHip: vec(0, 0, -1), neck: vec(2) };
const fields = sculptFields(characterRegistry([]), () => undefined);
describe('direct editing', () => {
  it('resolves all 40 bounded, public proportions, with a stable default per triangle', () => {
    expect(fields).toHaveLength(40);
    for (const d of fields) expect(resolveSurface(fields, { region: d.region, owner: d.owner, property: d.id })).toBe(d);
    const d = fields.find((f) => f.id === prefix + 'armPct')!;
    expect(sculptValue(d, 100, -4, 310)).toBe(100);
    expect(sculptValue(d, 100, 50, 310)).toBeGreaterThan(100);
    expect(sculptValue(d, 100, 4000, 310)).toBe(d.max);
    expect(sculptValue(d, 100, -4000, 310)).toBe(d.min);
    expect(stepValue({ ...d, step: 0.1 }, 90.1, 1)).toBe(90.2);
    expect(stepValue({ ...d, step: 5 }, 86, -1)).toBe(81);
  });
  it('checks availability and exact provider, region and id for mod targets', () => {
    const registry = characterRegistry([]);
    const def = { ...fields[0]!, owner: 'ext', region: 'Back', id: 'ext:fin' };
    const remove = registry.register(
      def,
      { ...def, id: 'ext:dev', level: 'developer' },
      { ...def, id: 'ext:private', private: true },
      { ...def, id: 'ext:blocked', available: () => 'Disabled' },
    );
    const list = sculptFields(registry, () => undefined);
    expect(list.filter((d) => d.owner === 'ext').map((d) => d.id)).toEqual(['ext:fin']);
    const hit = { owner: 'ext', region: 'Back', property: 'ext:fin' };
    expect(resolveSurface(list, hit)?.id).toBe('ext:fin');
    expect(resolveSurface(list, { ...hit, property: 'ext:blocked' })).toBeUndefined();
    expect(resolveSurface(list, { ...hit, owner: 'other' })).toBeUndefined();
    expect(resolveSurface(list, { ...hit, region: 'Elsewhere' })).toBeUndefined();
    remove();
    expect(
      resolveSurface(
        sculptFields(registry, () => undefined),
        hit,
      ),
    ).toBeUndefined();
  });
  it('uses the trunk axis in a horizontal pose and rejects missing or degenerate joints', () => {
    expect([0, 0.8, 1.5, 2.3].map((x) => bodyField('spine', vec(x), joints))).toEqual(['hipPct', 'waistPct', 'chestPct', 'headPct']);
    expect(bodyField('spine', vec(), {})).toBeUndefined();
    expect(bodyField('spine', vec(), { ...joints, neck: vec() })).toBeUndefined();
  });
  it.each([
    ['head', 'headPct'],
    ['rShoulder', 'shoulderPct'],
    ['lUpperArm', 'armPct'],
    ['rForearm', 'forearmLenPct'],
    ['rHand', 'handPct'],
    ['lIndex2', 'handPct'],
    ['lThigh', 'thighPct'],
    ['rShin', 'calfPct'],
    ['lFoot', 'footPct'],
  ])('maps %s across poses', (bone, key) => {
    expect(bodyField(bone!, vec(), joints)).toBe(key);
  });
  it('weights the hit triangle and gives an explicit attachment tag precedence', () => {
    const geo = new T.BufferGeometry();
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], 4));
    geo.setAttribute('skinWeight', new T.Float32BufferAttribute([1, 0, 0, 0, 0, 1, 0, 0, 0.2, 0.8, 0, 0], 4));
    const mesh = new T.SkinnedMesh(geo);
    const bones = [new T.Bone(), new T.Bone()];
    bones[0]!.name = 'lThigh';
    bones[1]!.name = 'lShin';
    mesh.bind(new T.Skeleton(bones));
    const hit: T.Intersection = { distance: 1, object: mesh, point: vec(), face: { a: 0, b: 1, c: 2, normal: vec(0, 0, 1), materialIndex: 0 } };
    expect(surfaceAt(hit, joints)?.target.property).toBe(prefix + 'calfPct');
    const root = new T.Group();
    root.add(mesh);
    root.userData.studioPick = { owner: 'example', region: 'Tail' };
    expect(surfaceAt(hit, joints)?.target).toEqual(root.userData.studioPick);
  });
  it('selects only the nearest visible material and ignores helpers, outlines and background', () => {
    const root = new T.Group();
    const surface = (z: number) => {
      const mesh = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial());
      mesh.position.z = z;
      root.add(mesh);
      return mesh;
    };
    surface(-5);
    const front = surface(-4);
    surface(-3).userData.isOutline = true;
    surface(-2).userData.isStageHelper = true;
    surface(-1).material.visible = false;
    const clear = surface(-0.5);
    clear.material.transparent = true;
    clear.material.opacity = 0;
    root.updateMatrixWorld();
    expect(pickSurface(new T.Raycaster(vec(), vec(0, 0, -1)), root)?.object).toBe(front);
    expect(pickSurface(new T.Raycaster(vec(), vec(1)), root)).toBeUndefined();
  });
  it('tracks a posed marker across rig replacement and drops a removed attachment', () => {
    const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    const root = new T.Group(),
      bone = new T.Bone();
    bone.name = 'head';
    root.add(bone);
    const project = surfaceMarker(bone, vec(0.3, 0, -1));
    expect(project(root, cam)?.x).toBeCloseTo(0.3);
    bone.position.x = 0.2;
    root.updateMatrixWorld();
    expect(project(root, cam)?.x).toBeCloseTo(0.5);
    const next = root.clone();
    next.position.x = 0.4;
    next.updateMatrixWorld();
    expect(project(next, cam)?.x).toBeCloseTo(0.9);
    expect(project(new T.Group(), cam)).toBeUndefined();
  });
});

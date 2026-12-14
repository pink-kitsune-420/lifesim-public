import { describe, it, expect } from 'vitest';
import { ShaderLib, type MeshStandardMaterial, type SkinnedMesh, type Vector4 } from 'three';
import { rigPaletteFromVisualSpec, visualSpecFromCharacter, type CharacterVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { nailBedAttribute } from '../src/lib/rig3d/nail-beds';
import { getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
import { characterRegistry, prefix, applyPatch } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { captureKey } from '../src/lib/studio/appearance';
import { readClip, exportClip, sample, defaultPlayback } from '../src/lib/studio/timeline';
import { render } from './port-test-utils';
const hands = prefix + 'fingernails',
  feet = prefix + 'toenails';

describe('nail finishes', () => {
  it('finds all twenty sculpted beds on both sides, including every UV seam', () => {
    const a = getUniversalHumanAsset();
    const colors = nailBedAttribute(a);
    expect(colors.count).toBe(a.torsoSrc.length);
    expect(colors.normalized).toBe(true);
    const used = new Map<number, number[]>(),
      counts: Record<string, number> = {};
    for (let i = 0; i < a.torsoSrc.length; i++) {
      if (colors.getZ(i) === 0) continue;
      const src = a.torsoSrc[i]!;
      const name = a.meta.boneNames[a.bodySkinIdx[src * 4]!]!;
      const sample = [colors.getX(i), colors.getY(i), colors.getZ(i), colors.getW(i)];
      expect(sample[3]).toBe(name.endsWith('Toe') ? 1 : 0);
      if (used.has(src)) expect(sample).toEqual(used.get(src));
      else counts[name] = (counts[name] ?? 0) + 1;
      used.set(src, sample);
    }
    for (const side of ['l', 'r']) {
      expect(counts[side + 'Toe']).toBe(75);
      expect(counts[side + 'Thumb2']).toBe(12);
      for (const key of ['Index', 'Middle', 'Ring', 'Pinky']) expect(counts[side + key + '2']).toBe(18);
    }
    expect(used.size).toBe(318);
    for (let i = 0; i < a.torsoSrc.length; i++) if (used.has(a.torsoSrc[i]!)) expect(colors.getZ(i)).toBe(1);
    colors.array.fill(0);
    expect(nailBedAttribute(a).array.some((x) => x > 0)).toBe(true);
  });
  it('keeps old looks sparse, validates saved choices and ignores identity', () => {
    const old = visualSpecFromCharacter({ id: 'plain', flags: { visualLook: {} } });
    expect(old).not.toHaveProperty('fingernails');
    expect(old).not.toHaveProperty('toenails');
    for (const pronouns of ['she', 'he', 'they'] as const) {
      const look = visualSpecFromCharacter({ id: 'test', pronouns, flags: { visualLook: { fingernails: 'ink', toenails: 'invalid' } } });
      expect(look.fingernails).toBe('ink');
      expect(look).not.toHaveProperty('toenails');
      expect(rigPaletteFromVisualSpec({ ...look, toenails: 'lagoon' }, { pronouns })).toMatchObject({ fingernails: 'ink', toenails: 'lagoon' });
    }
  });
  it('updates only shader uniforms on the existing fitted rig and can clear both', () => {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ fingernails: 'plain', toenails: 'lagoon', shoeStyle: 'sandals' }, { age: 32, dressState: 'clothed' }),
      render,
    );
    try {
      const mesh = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial;
      const g = mesh.geometry,
        buf = g.getAttribute('position'),
        bed = g.getAttribute('nailBed');
      expect(bed.count).toBe(buf.count);
      const shader = {
        uniforms: {} as Record<string, { value: Vector4 }>,
        vertexShader: ShaderLib.standard.vertexShader,
        fragmentShader: ShaderLib.standard.fragmentShader,
      };
      mat.onBeforeCompile(shader as never, undefined as never);
      const fingers = shader.uniforms.uFingerFinish!.value,
        toes = shader.uniforms.uToeFinish!.value;
      expect(fingers.w).toBeLessThan(0);
      expect(toes.w).toBeGreaterThan(0.9);
      const old = toes.clone();
      rig.setNailFinishes!({ fingernails: 'cherry', toenails: 'lagoon' });
      expect(fingers.x).toBeGreaterThan(fingers.z);
      expect(toes.equals(old)).toBe(true);
      rig.setNailFinishes!({});
      expect(fingers.w).toBe(0);
      expect(toes.w).toBe(0);
      expect(mesh.geometry.getAttribute('position')).toBe(buf);
      expect(mesh.geometry.getAttribute('nailBed')).toBe(bed);
    } finally {
      rig.dispose();
    }
  });
  it('round trips hand and foot selections as independent choices in history, presets and stepped animation', () => {
    const registry = characterRegistry([]),
      d = new StudioDocument(registry);
    d.set(hands, 'cherry');
    d.set(feet, 'ivory');
    d.undo();
    expect(d.read(hands)).toBe('cherry');
    expect(d.read(feet)).toBe('natural');
    d.redo();
    const copy = StudioDocument.parse(registry, d.serialize());
    expect(copy.current).toEqual({ [hands]: 'cherry', [feet]: 'ivory' });
    const other = new StudioDocument(registry);
    other.paste(copy.copy());
    expect(other.current).toEqual(d.current);
    expect(() => other.set(feet, 'no-such-color')).toThrow();
    const look = applyPatch({ look: {}, fields: {}, traits: {} }, d.current).look;
    const key = (label: string, values: Partial<CharacterVisualSpec>) =>
      captureKey(label, registry, { look: values, fields: {}, traits: {} }, rigPaletteFromVisualSpec(values), []);
    const line = { points: [key('Start', look), key('End', { ...look, toenails: 'ink' })], playback: defaultPlayback() };
    const restored = readClip(exportClip(line, registry), registry);
    expect(sample(restored, 0.49, registry)).toMatchObject({ [hands]: 'cherry', [feet]: 'ivory' });
    expect(sample(restored, 0.5, registry)).toMatchObject({ [hands]: 'cherry', [feet]: 'ink' });
    restored.playback.tracks[feet] = 'hold';
    expect(sample(restored, 0.95, registry)).toMatchObject({ [hands]: 'cherry', [feet]: 'ivory' });
    expect(sample(restored, 1, registry)).toMatchObject({ [hands]: 'cherry', [feet]: 'ink' });
  });
});

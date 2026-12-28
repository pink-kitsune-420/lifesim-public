import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle } from '@lifesim/bundled';
import { BUILTIN_RENDER_STYLES } from '../src/lib/rig3d/render-styles';
import { resolveStudioLighting } from '../src/lib/rig3d/style-profile';
import { worldLights } from '../src/lib/world/close-shade';
import { LampLight } from '../src/lib/world/lamp-light';
import { dress, gradeRgb, hue, PLAIN_STYLE, worldStyleOf } from '../src/lib/world/world-style';

const styles = [...BUILTIN_RENDER_STYLES];
const looks = styles.map(worldStyleOf);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
/** How far a colour is from grey, 0 to 1. */
const strength = (hex: string) => (Math.max(...rgb(hex)) - Math.min(...rgb(hex))) / 255;
const light = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

describe('the world in every art style', () => {
  it('each style has a look of its own', () => {
    expect(new Set(looks.map((l) => l.key)).size).toBe(looks.length);
    const grass = looks.filter((l) => l.grade).map((l) => hue(l, '#6fae5a'));
    expect(new Set(grass).size).toBe(grass.length);
  });

  it('keeps things recognisable: grass green, roads grey, snow pale and night dark', () => {
    for (const l of looks) {
      const [r, g, b] = rgb(hue(l, '#6fae5a'));
      expect(g, `${l.key} grass`).toBeGreaterThan(Math.max(r, b));
      expect(strength(hue(l, '#6b6f76')), `${l.key} road`).toBeLessThan(0.16);
      expect(light(hue(l, '#f4f7fa')), `${l.key} snow`).toBeGreaterThan(0.85);
      expect(light(hue(l, '#15131f')), `${l.key} night`).toBeLessThan(0.3);
    }
  });

  it('never leaves the screen’s range, however strong the colour', () => {
    for (const l of looks)
      for (const c of [
        [1, 1, 0],
        [0, 0, 1],
        [1, 0, 0],
        [0, 0, 0],
        [1, 1, 1],
      ] as const)
        // prettier-ignore
        for (const v of gradeRgb(c, l.grade)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
  });

  it('gives colours back in the form they came, and leaves the rest alone', () => {
    const l = looks.find((x) => x.grade)!;
    expect(hue(l, '#6fae5a')).toMatch(/^#[0-9a-f]{6}$/);
    expect(hue(l, 'rgb(111 174 90)')).toMatch(/^rgb\(\d+ \d+ \d+\)$/);
    expect(hue(l, 'rgba(0, 0, 0, 0.2)')).toBe('rgba(0, 0, 0, 0.2)');
    expect(hue(PLAIN_STYLE, '#6fae5a')).toBe('#6fae5a');
    const theme = { wall: '#6fae5a', pts: ['#6fae5a'], wide: 3 };
    expect(dress(theme, l)).toBe(dress(theme, l));
    expect(dress(theme, l)).toMatchObject({ wall: hue(l, '#6fae5a'), pts: theme.pts, wide: 3 });
  });

  it('a style somebody made themselves takes the nearest look', () => {
    const base = styles.find((s) => s.id === 'watercolor')!;
    expect(worldStyleOf({ ...base, id: 'my-own' as never }).finish).toBe('wash');
    const plain = worldStyleOf({ ...base, id: 'my-own' as never, lineArt: { ...base.lineArt, lineArtAmount: 0 } });
    expect(plain.pen).toBeNull();
  });

  it('daylight has next to no colour of its own, whatever the lamps in the studio', () => {
    for (const s of styles) {
      const { render } = resolveArtStyle(s.id);
      const out = worldLights(resolveStudioLighting(render), 'outside');
      // The same answer every frame.
      expect(worldLights(resolveStudioLighting(render), 'outside')).toEqual(out);
      for (const hex of [out.keyColor, out.hemiSky]) {
        const { r, g, b } = new THREE.Color(hex);
        expect(Math.min(r, g, b) / Math.max(r, g, b), `${s.id} ${hex}`).toBeGreaterThan(0.68);
      }
    }
  });
});

describe('light under the street lamps', () => {
  it('comes on after dark, one drawing for a whole piece of street, and is gone by day', () => {
    const light = new LampLight();
    expect(light.over([])).toEqual([]);
    const pools = light.over([
      { x: 1, y: 0, z: 2 },
      { x: 9, y: 1, z: 2 },
    ]);
    expect(pools).toHaveLength(1);
    const pool = pools[0]!;
    expect(pool.count).toBe(2);
    expect(pool.visible).toBe(false);
    light.setDaylight(0.05);
    expect(pool.visible).toBe(true);
    expect(light.over([{ x: 0, y: 0, z: 0 }])[0]!.visible).toBe(true);
    light.setDaylight(0.9);
    expect(pool.visible).toBe(false);
    // Brightest under the lamp and nothing at the edge, so that it has no rim.
    const colour = pool.geometry.getAttribute('color');
    expect(colour.getX(0)).toBeGreaterThan(0.9);
    expect(colour.getX(colour.count - 1)).toBeLessThan(0.001);
    light.drop(pool);
    light.dispose();
  });
});

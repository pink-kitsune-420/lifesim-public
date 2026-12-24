import { describe, expect, it } from 'vitest';
import { SkinnedMesh, Vector3 } from 'three';
import { resolveArtStyle, type RigPalette } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d/procedural-anime-rig';
import { ANATOMY_DETAIL_PRESETS } from '../src/lib/rig3d/anatomy-detail';
import { SD_SCALE, sdLift, sdPalette, sdRender } from '../src/lib/world/super-deformed';

const pal: RigPalette = {
  skin: '#e8b596',
  skinShade: '#c48a6c',
  hair: '#3a2418',
  top: '#a63a22',
  topAccent: '#e0a040',
  bottom: '#1c2740',
  shoes: '#e8e8ee',
  aura: '#88aaff',
  outfitKind: 'casual',
  age: 26,
  chestStyle: 'flat',
};
const render = resolveArtStyle('soft-anime-cel').render;
const build = (p: RigPalette, r = render) => buildProceduralAnimeRig(p, r, { detailPreset: ANATOMY_DETAIL_PRESETS.low, styledProportions: false });
/** How far forward a part of the figure reaches. */
function front(rig: ReturnType<typeof build>, name: string) {
  const mesh = rig.root.getObjectByName(name) as SkinnedMesh;
  const at = new Vector3();
  let z = -Infinity;
  for (let i = 0; i < mesh.geometry.attributes.position!.count; i++) z = Math.max(z, at.fromBufferAttribute(mesh.geometry.attributes.position!, i).z);
  return z;
}

describe('super-deformed figures', () => {
  it('are short and big-headed, but tall enough to see over a counter', () => {
    const [plain, sd] = [build(pal), build(sdPalette(pal), sdRender(render))];
    const head = (r: typeof plain) => r.getJointWorldPositions().head!.y;
    expect(head(sd) / head(plain)).toBeLessThan(0.7);
    expect(head(sd) * SD_SCALE).toBeGreaterThan(1.05);
    for (const r of [plain, sd]) r.dispose();
  });

  it('wear a shirt that follows the chest, however big the head above it', () => {
    const short: RigPalette = { ...pal, torsoLenScale: 0.6, legLenScale: 0.5 };
    const [small, big] = [build(short), build({ ...short, headScale: 2.6 })];
    expect(front(big, 'torso_clothing')).toBeCloseTo(front(small, 'torso_clothing'), 2);
    for (const r of [small, big]) r.dispose();
  });

  it('sit on a seat rather than in it, and stay on the floor otherwise', () => {
    expect(sdLift('seated', 0.3)).toBeCloseTo(0.24);
    expect(sdLift('seated', 0.7)).toBe(0);
    expect(sdLift('walk', 0.3)).toBe(0);
  });
});

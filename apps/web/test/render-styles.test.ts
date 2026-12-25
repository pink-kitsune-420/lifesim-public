import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  artStyleOf,
  normalizeArtStyleSetting,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  setWorldArtStyle,
} from '@lifesim/bundled';
import {
  BUILTIN_RENDER_STYLES,
  DEFAULT_RENDER_STYLE_ID,
  alignRigToFurniture,
  buildProceduralAnimeRig,
  getRenderStyle,
  inkHullPx,
  lineArtAmount,
  listRenderStyles,
  registerRenderStyle,
  renderStyleIdFromArtSetting,
  renderStyleToArtSetting,
  resolveEffectiveFlat2DStyle,
  resolveFlatAnimeStyleParams,
  resolveRenderStyle,
  resolveRenderStyleFromRender,
  resolveStyleProfile,
  resolveStudioLighting,
  unregisterRenderStyle,
  type RenderStyle,
} from '../src/lib/rig3d';
import { ANIME_PROPORTION_TARGETS, CHIBI_PROPORTION_TARGETS, bodyShapeCacheKey, styledProportions } from '../src/lib/rig3d/anime-body-shape';
import { createPairPreview } from '../src/lib/rig3d/pair-preview';
import { designedShadingAmount, designedShadingStyle } from '../src/lib/rig3d/shade-proxy';

const REQUIRED_IDS = [
  'modern-anime-cel',
  'hard-cel',
  'soft-anime-cel',
  'semi-realistic-illustrated',
  'painterly-cozy',
  'editorial-realism',
  'watercolor',
  'comic-halftone',
  'pixel-art',
  'pixel-modern',
  'chibi',
] as const;

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);

function assertFiniteTree(obj: import('three').Object3D, label: string) {
  obj.updateMatrixWorld(true);
  obj.traverse((node) => {
    const pos = node.position;
    expect(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z), `${label}:${node.name}:pos`).toBe(true);
    const sc = node.scale;
    expect(Number.isFinite(sc.x) && Number.isFinite(sc.y) && Number.isFinite(sc.z), `${label}:${node.name}:scale`).toBe(true);
    const mesh = node as import('three').Mesh;
    if (mesh.isMesh && mesh.geometry?.attributes?.position) {
      const attr = mesh.geometry.attributes.position;
      for (let i = 0; i < Math.min(attr.count, 128); i++) {
        expect(Number.isFinite(attr.getX(i)) && Number.isFinite(attr.getY(i)) && Number.isFinite(attr.getZ(i)), `${label}:${node.name}:v${i}`).toBe(
          true,
        );
      }
    }
  });
}

describe('unified RenderStyle profile registry (Phase 6)', () => {
  it('registers all 11 built-in profiles with unique IDs and complete metadata across all renderers', () => {
    const styles = listRenderStyles();
    const ids = styles.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of REQUIRED_IDS) {
      const rs = getRenderStyle(id);
      expect(rs, id).toBeDefined();
      expect(rs!.renderers).toEqual(['3d', '2.5d', 'flat-2d', 'sprite']);
      expect(rs!.bodyShape.amount).toBeGreaterThanOrEqual(0);
      expect(rs!.bodyShape.amount).toBeLessThanOrEqual(1);
      expect(['smooth', '24fps', '12fps']).toContain(rs!.motion.cadence);
      expect(rs!.lineArt.inkColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(rs!.shading.lighting.exposure).toBeGreaterThan(0.5);
    }
    expect(DEFAULT_RENDER_STYLE_ID).toBe('modern-anime-cel');
  });

  it('resolves legacy aliases and round-trips through ArtStyleSetting and replayable saves', () => {
    expect(resolveRenderStyle('semi-realistic-anime').id).toBe('modern-anime-cel');
    expect(resolveRenderStyle('drawn-anime').id).toBe('modern-anime-cel');
    expect(resolveRenderStyle('cel').id).toBe('hard-cel');
    expect(resolveRenderStyle('hard-anime-cel').id).toBe('hard-cel');
    expect(resolveRenderStyle('graphic-comic').id).toBe('semi-realistic-illustrated');
    expect(resolveRenderStyle('studio-photo').id).toBe('editorial-realism');
    expect(resolveRenderStyle('retro-pixel').id).toBe('pixel-art');
    expect(resolveRenderStyle('modern-pixel').id).toBe('pixel-modern');
    expect(resolveRenderStyle('watercolor-wash').id).toBe('watercolor');
    expect(resolveRenderStyle('unknown-style').id).toBe('modern-anime-cel');

    const g = Game.create(content, 'city.new-in-town', { seed: 42, player: { name: 'Sora', pronouns: 'they', age: 25 } });
    for (const id of REQUIRED_IDS) {
      const setting = renderStyleToArtSetting(id);
      const normalized = normalizeArtStyleSetting(setting);
      expect(renderStyleIdFromArtSetting(normalized), id).toBe(id);
      const preset = resolveArtStyle(normalized);
      expect(resolveRenderStyleFromRender(preset.render).id, id).toBe(id);

      setWorldArtStyle(g, setting);
      expect(renderStyleIdFromArtSetting(artStyleOf(g)), `live:${id}`).toBe(id);
    }
    const replayed = Game.replay(content, g.log);
    expect(replayed.world.flags.artStyle).toEqual(g.world.flags.artStyle);
    expect(renderStyleIdFromArtSetting(artStyleOf(Game.load(content, g.save()).game))).toBe('chibi');

    // Legacy string saves with expanded IDs migrate seamlessly.
    expect(normalizeArtStyleSetting('modern-anime-cel')).toEqual({ id: 'semi-realistic-anime' });
    expect(normalizeArtStyleSetting('hard-cel')).toEqual({ id: 'soft-anime-cel', renderStyleId: 'hard-cel' });
    expect(normalizeArtStyleSetting('chibi')).toEqual({ id: 'soft-anime-cel', renderStyleId: 'chibi' });
  });

  it('decouples semi-realistic-illustrated bodyShapeAmount = 0 from the stylization curve', () => {
    const illPreset = resolveArtStyle(renderStyleToArtSetting('semi-realistic-illustrated'));
    const illProfile = resolveStyleProfile(illPreset.render);
    expect(illProfile.bodyShapeAmount).toBe(0);
    expect(illProfile.stylization).toBeGreaterThan(0.1);
    const pal = { headScale: 1, legLenScale: 1, footPct: 100 };
    expect(styledProportions(pal, illProfile)).toBe(pal);
  });

  it('keeps Editorial Realism its own height and palette, lit so its shadows show, with no drawn shading or lines', () => {
    const edPreset = resolveArtStyle(renderStyleToArtSetting('editorial-realism'));
    const edProfile = resolveStyleProfile(edPreset.render);
    expect(edProfile.bodyShapeAmount).toBe(0);
    expect(edProfile.celMix).toBe(0);
    expect(edProfile.outlineWeight).toBe(0);
    expect(edProfile.motion?.cadence).toBe('smooth');
    expect(designedShadingAmount(edProfile)).toBe(0);
    expect(lineArtAmount(edProfile)).toBe(0);
    const lighting = resolveStudioLighting(edPreset.render);
    expect(lighting.keyIntensity).toBeGreaterThan(lighting.hemiIntensity * 8);
    expect(lighting.backdrop).toBe('#0f1218');
    expect(lighting.envIntensity).toBeLessThan(0.3);

    const pal = { headScale: 1, legLenScale: 1 };
    expect(styledProportions(pal, edProfile)).toBe(pal);

    const edRig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans' }, { actorId: 'ed-check', age: 28, dressState: 'clothed' }),
      edPreset.render,
    );
    const edUnshaped = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans' }, { actorId: 'ed-check', age: 28, dressState: 'clothed' }),
      edPreset.render,
      { styledProportions: false },
    );
    try {
      expect(edRig.getBoundingMetrics().height).toBeCloseTo(edUnshaped.getBoundingMetrics().height, 5);
    } finally {
      edRig.dispose();
      edUnshaped.dispose();
    }
  });

  it('configures Anime Hard Cel with hard 2-tone shadows, bold tapered ink, and stepped 12fps default', () => {
    const hardCelPreset = resolveArtStyle(renderStyleToArtSetting('hard-cel'));
    const hardCelProfile = resolveStyleProfile(hardCelPreset.render);
    const hardCelDesign = designedShadingStyle(hardCelProfile);
    expect(hardCelProfile.renderStyleId).toBe('hard-cel');
    expect(hardCelProfile.toneBands).toBe(2);
    expect(hardCelProfile.celMix).toBe(1);
    expect(hardCelDesign.amount).toBe(1);
    expect(hardCelDesign.core).toBe(0);
    expect(inkHullPx(hardCelProfile)).toBeGreaterThan(1.8);
    expect(lineArtAmount(hardCelProfile)).toBe(1);
    expect(hardCelProfile.motion?.cadence).toBe('12fps');
    expect(hardCelProfile.motion?.stepCameraTurn).toBe(true);
    expect(resolveEffectiveFlat2DStyle('auto', hardCelProfile)).toBe('cel');
    expect(resolveFlatAnimeStyleParams(hardCelPreset.render, hardCelProfile, 'auto').inkGain).toBeGreaterThan(1.3);
  });

  it('gives distinct bodyShapeCacheKey values across chibi, soft anime, modern anime, and illustrated', () => {
    const keyOf = (id: string) => bodyShapeCacheKey(resolveStyleProfile(resolveArtStyle(renderStyleToArtSetting(id)).render));
    const keys = ['chibi', 'soft-anime-cel', 'modern-anime-cel', 'semi-realistic-illustrated'].map(keyOf);
    expect(new Set(keys).size).toBe(4);
    expect(CHIBI_PROPORTION_TARGETS.head).toBeGreaterThan(ANIME_PROPORTION_TARGETS.head);
    expect(CHIBI_PROPORTION_TARGETS.leg).toBeLessThan(ANIME_PROPORTION_TARGETS.leg);
  });

  it('builds Chibi cleanly with shorter stature, larger head, garments, hair, chair/recline support, and pair framing', () => {
    const edRender = resolveArtStyle(renderStyleToArtSetting('editorial-realism')).render;
    const chibiRender = resolveArtStyle(renderStyleToArtSetting('chibi')).render;
    const chibiProfile = resolveStyleProfile(chibiRender);
    expect(chibiProfile.chibiMode).toBe(true);

    const edPal = rigPaletteFromVisualSpec(
      { topStyle: 'tee', bottomStyle: 'jeans', hairStyle: 'long' },
      { actorId: 'st-ed', age: 26, dressState: 'clothed' },
    );
    const chibiTeePal = rigPaletteFromVisualSpec(
      { topStyle: 'tee', bottomStyle: 'jeans', hairStyle: 'long' },
      { actorId: 'st-chibi', age: 26, dressState: 'clothed' },
    );
    const chibiBlazerPal = rigPaletteFromVisualSpec(
      { topStyle: 'blazer', bottomStyle: 'skirt', hairStyle: 'braids' },
      { actorId: 'st-chibi-b', age: 26, dressState: 'clothed' },
    );

    const edRig = buildProceduralAnimeRig(edPal, edRender);
    const chibiTee = buildProceduralAnimeRig(chibiTeePal, chibiRender);
    const chibiBlazer = buildProceduralAnimeRig(chibiBlazerPal, chibiRender);

    try {
      const edH = edRig.getBoundingMetrics().height;
      const chibiH = chibiTee.getBoundingMetrics().height;
      const ratio = chibiH / edH;
      expect(ratio).toBeGreaterThan(0.68);
      expect(ratio).toBeLessThan(0.9);
      assertFiniteTree(chibiTee.root, 'chibi-tee-stand');
      assertFiniteTree(chibiBlazer.root, 'chibi-blazer-braids');

      // Head-to-body ratio check via crown height above head joint
      const edBounds = edRig.getBoundingMetrics();
      const chBounds = chibiTee.getBoundingMetrics();
      const edJoints = edRig.getJointWorldPositions();
      const chJoints = chibiTee.getJointWorldPositions();
      const edHeadRatio = (edBounds.maxY - edJoints.head!.y) / edH;
      const chHeadRatio = (chBounds.maxY - chJoints.head!.y) / chibiH;
      expect(chHeadRatio).toBeGreaterThan(edHeadRatio * 1.3);

      // Seated chair support & recline support stay finite without explosion
      alignRigToFurniture(chibiTee, 'chair');
      for (let i = 0; i < 30; i++) chibiTee.update(1 / 30, i / 30);
      assertFiniteTree(chibiTee.root, 'chibi-chair');

      alignRigToFurniture(chibiBlazer, 'desk-chair');
      for (let i = 0; i < 30; i++) chibiBlazer.update(1 / 30, i / 30);
      assertFiniteTree(chibiBlazer.root, 'chibi-desk-chair');

      chibiTee.setAnimationState?.({ bodyLoop: 'lying-reclined', localFloor: true });
      for (let i = 0; i < 30; i++) chibiTee.update(1 / 30, 1.0 + i / 30);
      assertFiniteTree(chibiTee.root, 'chibi-recline');

      // Pair framing with two chibi actors
      const pair = createPairPreview([chibiTeePal, chibiBlazerPal], (p) => buildProceduralAnimeRig(p, chibiRender));
      try {
        expect(pair.standingHeights.length).toBe(2);
        for (const h of pair.standingHeights) {
          expect(Number.isFinite(h)).toBe(true);
          expect(h).toBeGreaterThan(1.0);
          expect(h).toBeLessThan(1.7);
        }
        assertFiniteTree(pair.group, 'chibi-pair');
      } finally {
        pair.dispose();
      }
    } finally {
      edRig.dispose();
      chibiTee.dispose();
      chibiBlazer.dispose();
    }
  });

  it('allows mod RenderStyle registration and protects built-in IDs and aliases', () => {
    const base = BUILTIN_RENDER_STYLES[0]!;
    const modStyle: Omit<RenderStyle, 'builtin'> = {
      ...base,
      id: 'mod-noir-ink',
      label: 'Mod Noir Ink',
      shortLabel: 'Noir',
      aliases: ['noir-test'],
    };
    expect(() => registerRenderStyle({ ...modStyle, id: 'editorial-realism', aliases: [] })).toThrow(/built-in/i);
    expect(() => registerRenderStyle({ ...modStyle, id: 'custom-alias-clash', aliases: ['hard-cel'] })).toThrow(/built-in/i);
    expect(() => unregisterRenderStyle('modern-anime-cel')).toThrow(/built-in/i);

    const remove = registerRenderStyle(modStyle);
    try {
      expect(getRenderStyle('mod-noir-ink')?.label).toBe('Mod Noir Ink');
      expect(getRenderStyle('noir-test')?.id).toBe('mod-noir-ink');
      expect(listRenderStyles().some((s) => s.id === 'mod-noir-ink')).toBe(true);
    } finally {
      remove();
    }
    expect(getRenderStyle('mod-noir-ink')).toBeUndefined();
    expect(getRenderStyle('noir-test')).toBeUndefined();
  });
});

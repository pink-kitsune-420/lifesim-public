import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { ComfySource, lookOf, type ImageRequest, type ImageSource } from '@lifesim/images';
import { messagesWithContext } from '@lifesim/mod-ai';
import { continuityFor } from '@lifesim/mod-ai-dialogue';
import {
  buildAdaptiveLiveCutscene,
  buildAiContinuityContext,
  BUNDLED_MODS,
  chronicHealthOf,
  compileVideoRequest,
  compileVisualRequest,
  DEFAULT_MODS,
  registerEditionAddon,
  renderCutsceneMedia,
  setEditionAddonEnabled,
  setIdentityAnatomy,
  setStoryDirectorConfig,
  setWorldArtStyle,
  stableSeed,
  tendMicroNeeds,
  toggleChronicCondition,
  unregisterEditionAddon,
  visualBibleOf,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 31) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Noor', pronouns: 'she', age: 31 } });

afterEach(() => {
  setEditionAddonEnabled('test.art-direction', false);
  unregisterEditionAddon('test.art-direction');
});

describe('AI continuity context', () => {
  it('states who, where, when, how the player is, the story direction and what just happened', () => {
    const g = start();
    setStoryDirectorConfig(g, { pinnedThreads: ['Win back the old bakery'], directorPrompt: 'Gentle small-town mystery' });
    const asthma = 'asthma';
    toggleChronicCondition(g, 'player', asthma, true);
    g.emit('chronic.update', { who: 'player', map: { [asthma]: { ...chronicHealthOf(g, 'player')[asthma]!, flare: 90 } } });
    tendMicroNeeds(g, 'player', { 'airway-comfort': 5 }, 'set');
    g.narrate('A delivery van double-parks outside, hazard lights blinking.');
    const ctx = buildAiContinuityContext(g, { purpose: 'narration' });
    const place = g.world.places[g.player.location]!.name;
    expect(ctx.text).toMatch(/^Continuity/);
    expect(ctx.text).toContain(place);
    expect(ctx.text).toContain('Noor (she/her, 31)');
    expect(ctx.text).toMatch(/flaring/);
    expect(ctx.text).toContain('breathing feels uncomfortable');
    expect(ctx.text).toContain('Win back the old bakery');
    expect(ctx.text).toContain('Gentle small-town mystery');
    expect(ctx.text).toContain('delivery van');
    expect(ctx.facts.when).toMatch(/day 1/);
    // Creation tools get the facts but not the running story; every block respects its cap.
    expect(buildAiContinuityContext(g, { purpose: 'creation' }).facts.recent).toEqual([]);
    expect(buildAiContinuityContext(g, { purpose: 'story', maxChars: 300 }).text.length).toBeLessThanOrEqual(300);
  });

  it('is pure: building it never changes the world', () => {
    const g = start();
    const before = g.log.length;
    buildAiContinuityContext(g, { purpose: 'dialogue', about: Object.keys(g.world.characters).slice(0, 3) });
    expect(g.log.length).toBe(before);
  });

  it('dialogue gets a compact block naming the person spoken to', () => {
    const g = start();
    const npc = Object.values(g.world.characters).find((c) => !c.isPlayer)!;
    const text = continuityFor(g, 'dialogue', [npc.id]);
    expect(text).toContain(npc.name);
    expect(text.length).toBeLessThanOrEqual(700);
    expect(text).not.toContain('Just happened');
  });

  it('keeps the static instructions cacheable and puts continuity on the user turn', () => {
    const msgs = [
      { role: 'system' as const, content: 'You are the narrator.' },
      { role: 'user' as const, content: 'Go on.' },
    ];
    const input = { messages: msgs, context: 'Continuity: x' };
    expect(messagesWithContext(input)).toEqual([msgs[0], { role: 'user', content: 'Continuity: x\n\nGo on.' }]);
    expect(messagesWithContext({ ...input, messages: [msgs[0]!] })).toEqual([msgs[0], { role: 'user', content: input.context }]);
    expect(messagesWithContext({ messages: msgs })).toEqual(msgs);
    expect(messagesWithContext({ messages: msgs, context: '  ' })).toEqual(msgs);
  });
});

describe('visual identity bible', () => {
  it('compiles stable, styled requests with deterministic seeds', () => {
    const g = start();
    setWorldArtStyle(g, { id: 'soft-anime-cel' });
    const bible = visualBibleOf(g);
    expect(bible.style.id).toBe('soft-anime-cel');
    const a = compileVisualRequest(bible, { kind: 'cutscene', sequence: 'milestone:arrival', beat: 'b1', action: 'unpacking boxes' });
    const again = compileVisualRequest(visualBibleOf(g), { kind: 'cutscene', sequence: 'milestone:arrival', beat: 'b1', action: 'unpacking boxes' });
    const b2 = compileVisualRequest(bible, { kind: 'cutscene', sequence: 'milestone:arrival', beat: 'b2', action: 'unpacking boxes' });
    expect(a.seed).toBe(again.seed);
    expect(a.key).toBe(again.key);
    expect(b2.seed).not.toBe(a.seed);
    expect(a.prompt).toContain('Noor');
    expect(a.prompt).toContain(bible.style.positive);
    expect(a.negative).toContain(bible.style.negative);
    expect(Number.isInteger(a.seed) && a.seed >= 0).toBe(true);
    const video = compileVideoRequest(a, { startImage: 'data:image/png;base64,AA' });
    expect(video.seed).toBe(a.seed);
    expect(video.prompt).toContain(bible.style.motion);
    // Another life draws the same moment with another seed; a portrait has the player's own seed.
    expect(compileVisualRequest(visualBibleOf(start(32)), { kind: 'cutscene', sequence: 'milestone:arrival', beat: 'b1' }).seed).not.toBe(a.seed);
    expect(stableSeed(1, 'x')).toBe(stableSeed(1, 'x'));
  });

  it("keeps the player's likeness from their portrait and follows an add-on's art direction", () => {
    const g = start();
    g.setFlag('player', 'customPortrait', 'data:image/webp;base64,UklGRg==');
    const req = compileVisualRequest(visualBibleOf(g), { kind: 'portrait' });
    expect(req.characterRef).toEqual({ image: 'data:image/webp;base64,UklGRg==', weight: 0.6 });

    registerEditionAddon({
      id: 'test.art-direction',
      label: 'Art direction',
      description: 'Test add-on',
      ageGate: 18,
      promptPolicy: 'relaxed',
      promptPresets: { recommendedPromptTags: 'film grain', negativeSafetyGuard: 'minor, child' },
      artStyleAliases: { 'cinematic-realism': 'editorial-realism' },
    });
    setEditionAddonEnabled('test.art-direction', true);
    setIdentityAnatomy(g, 'player', { customAnatomy: { 'test.art-direction:aiArtStyle': 'cinematic-realism' } });
    const bible = visualBibleOf(g);
    expect(bible.style.id).toBe('editorial-realism');
    const styled = compileVisualRequest(bible, { kind: 'scene', baseNegative: 'text, watermark' });
    expect(styled.prompt).toContain('film grain');
    expect(styled.negative).toMatch(/^text, watermark, .*minor, child$/);
  });

  it('cutscenes carry the bible: styled prompts, likeness and the same seeds every time', async () => {
    const g = start();
    setWorldArtStyle(g, { id: 'editorial-realism' });
    const plan = buildAdaptiveLiveCutscene(g, 'sharing a pot of tea');
    expect(plan.visual?.styleId).toBe('editorial-realism');
    const seen: ImageRequest[] = [];
    const source: ImageSource = { id: 'probe', draw: async (r) => (seen.push(r), 'data:image/png;base64,AA') };
    const opts = { imageSource: source, useCache: false, useGpuQueue: false, sourceMode: 'base-model' as const };
    await renderCutsceneMedia(plan, opts);
    const first = seen.splice(0);
    await renderCutsceneMedia(plan, opts);
    expect(seen.map((r) => r.seed)).toEqual(first.map((r) => r.seed));
    expect(new Set(first.map((r) => r.seed)).size).toBe(first.length);
    for (const r of first) {
      expect(r.prompt).toContain(plan.visual!.positive);
      expect(r.prompt).not.toMatch(/painterly|storybook/);
    }
  });
});

describe('ComfyUI graph', () => {
  const comfy = new ComfySource({ endpoint: 'x', checkpoint: 'm', steps: 4, controlNetPoseModel: 'pose.pth', controlNetMapModel: 'lineart.pth' });
  const base: ImageRequest = { key: 'k', prompt: 'p', negative: 'n', seed: -7.5, width: 64, height: 64 };

  it('chains LoRAs, a likeness reference, and pose plus map ControlNets', () => {
    const g = comfy.workflow(
      {
        ...base,
        loras: [
          { name: 'style.safetensors', strength: 0.7 },
          { name: 'face.safetensors', strength: 5 },
        ],
        characterRef: { image: 'data:image/png;base64,AA', weight: 0.5 },
        pose: { image: 'data:image/png;base64,AA' },
        init: { image: 'data:image/png;base64,AA' },
      },
      undefined,
      'pose.png',
      'init.png',
      'ref.png',
    );
    expect(g.lora0!.inputs).toMatchObject({ model: ['ckpt', 0], clip: ['ckpt', 1], lora_name: 'style.safetensors', strength_model: 0.7 });
    expect(g.lora1!.inputs).toMatchObject({ model: ['lora0', 0], clip: ['lora0', 1], strength_model: 2 });
    expect(g.pos!.inputs.clip).toEqual(['lora1', 1]);
    expect(g.refLoader!.inputs.model).toEqual(['lora1', 0]);
    expect(g.sample!.inputs.model).toEqual(['refIpa', 0]);
    expect(g.refIpa!.inputs).toMatchObject({ weight: 0.5, weight_type: 'linear' });
    expect(g.mapApply!.inputs.positive).toEqual(['poseApply', 0]);
    expect(g.sample!.inputs.positive).toEqual(['mapApply', 0]);
    expect(g.sample!.inputs.seed).toBe(7);
  });

  it('keeps the cache key of a picture without the new references', () => {
    const plain = lookOf(base);
    expect(lookOf({ ...base, loras: [] })).toBe(plain);
    expect(lookOf({ ...base, loras: [{ name: 'a' }] })).not.toBe(plain);
    expect(lookOf({ ...base, characterRef: { image: 'data:image/png;base64,AA' } })).not.toBe(plain);
  });
});

describe('story director', () => {
  it('mounts one cutscene player, not one per section', () => {
    const src = readFileSync(new URL('../../../apps/web/src/components/StoryDirectorPanel.svelte', import.meta.url), 'utf8');
    expect(src.match(/<CutscenePlayerModal\b/g)).toHaveLength(1);
  });
});

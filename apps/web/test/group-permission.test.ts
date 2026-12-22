import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { isAdultHooksAllowed, activeEditionAddon, setEditionAddonEnabled } from '@lifesim/bundled';
import { registerRig3DAttachmentHook, unregisterRig3DAttachmentHook, buildProceduralAnimeRig, type Rig3DInstance } from '../src/lib/rig3d';
import { createPairPreview, type PairInput } from '../src/lib/rig3d/pair-preview';
import { createPairDocument, groupLayouts, DEFAULT_EXTRA_ACTORS } from '../src/lib/studio/pair';
import { adultPalette, useAdultEdition } from './port-test-utils';

const addon = 'test.group.permission';
useAdultEdition(addon);
it('keeps layout data separate from permission', () => {
  for (const layout of groupLayouts) for (const actor of layout.extras ?? []) expect(actor.allow).toBe(false);
});
it('rejects invalid actor ages and a disabled edition before constructing rigs', () => {
  const make = vi.fn(buildProceduralAnimeRig);
  for (const age of [17, NaN, Infinity, -Infinity, '24' as unknown as number]) {
    expect(() => createPairPreview([adultPalette(), { ...adultPalette(), age }], make, true)).toThrow();
    expect(isAdultHooksAllowed(age)).toBe(false);
    expect(activeEditionAddon(age)).toBeNull();
  }
  setEditionAddonEnabled(addon, false);
  try {
    expect(() => createPairPreview([adultPalette(), adultPalette()], make, true)).toThrow();
  } finally {
    setEditionAddonEnabled(addon, true);
  }
  expect(make).not.toHaveBeenCalled();
});
it('limits each live grant to its two roots and releases only the affected connection while paused', () => {
  const calls: {
    a: THREE.Object3D;
    b: THREE.Object3D;
    permit: (root: THREE.Object3D) => boolean;
    close: ReturnType<typeof vi.fn>;
    step: ReturnType<typeof vi.fn>;
  }[] = [];
  const id = 'test.grant';
  registerRig3DAttachmentHook({
    id,
    adultOnly: true,
    mount() {},
    pairActions(a, b, tools) {
      return [
        {
          id: 'sample',
          label: 'Sample',
          connect(permit) {
            const close = vi.fn(),
              step = vi.fn(() => 'OK');
            calls.push({ a, b, permit, close, step });
            return { dispose: close, step };
          },
        },
        ...(tools?.hands() ?? []),
      ];
    },
  });
  const actors: Rig3DInstance[] = [];
  const pair = createPairPreview(
    [adultPalette(), adultPalette()],
    (p) => {
      const actor = buildProceduralAnimeRig(p);
      actors.push(actor);
      return actor;
    },
    true,
  );
  const doc = createPairDocument();
  const input: PairInput = {
    values: doc.current,
    paused: true,
    speed: 1,
    overlay: false,
    allowA: true,
    allowB: true,
    gesture: 'custom',
    actorCount: 4,
    extraActors: DEFAULT_EXTRA_ACTORS.map((a) => ({ ...a, allow: true })),
    targetLinks: [{ id: 'one', from: 'C', to: 'D', actionId: id + ':sample' }],
  };
  const tick = () => pair.step(input, 0);
  try {
    tick();
    const extra = calls[0]!;
    expect(extra.permit(extra.a)).toBe(true);
    expect(extra.permit(extra.b)).toBe(true);
    expect(extra.permit(actors[0]!.root)).toBe(false);
    expect(extra.permit(new THREE.Group())).toBe(false);
    input.action = id + ':sample';
    tick();
    expect(extra.close).not.toHaveBeenCalled();
    expect(calls).toHaveLength(2);
    expect(calls[1]!.permit(extra.a)).toBe(false);
    input.allowA = false;
    tick();
    expect(calls[1]!.close).toHaveBeenCalledOnce();
    expect(extra.close).not.toHaveBeenCalled();
    input.targetLinks = [];
    tick();
    expect(extra.close).toHaveBeenCalledOnce();
    expect(extra.permit(extra.a)).toBe(false);
    input.targetLinks = [{ id: 'two', from: 'C', to: 'D', actionId: id + ':sample' }];
    tick();
    expect(calls[2]!.step).toHaveBeenCalled();
    input.targetLinks = [{ id: 'two', from: 'B', to: 'D', actionId: id + ':sample' }];
    tick();
    expect(calls[2]!.close).toHaveBeenCalledOnce();
    expect(calls[3]!.a).toBe(actors[1]!.root);
    input.actorCount = 3;
    tick();
    expect(calls[3]!.close).toHaveBeenCalledOnce();
    expect(pair.actionsForPair('C', 'D')).toEqual([]);
    expect(pair.actionsForPair('B', 'C').some((a) => a.id.endsWith('ab.hand.mouth'))).toBe(true);
  } finally {
    pair.dispose();
    doc.dispose();
    unregisterRig3DAttachmentHook(id);
  }
});

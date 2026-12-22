import { it, expect } from 'vitest';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook, type Rig3DInstance } from '../src/lib/rig3d';
import { createPairPreview, type PairInput } from '../src/lib/rig3d/pair-preview';
import { createPairDocument } from '../src/lib/studio/pair';
import { useAdultEdition, adultPalette, render } from './port-test-utils';
import { setEditionAddonEnabled } from '@lifesim/bundled';

const addon = 'test.bound.hands';
useAdultEdition(addon);
function setup(reverse = false, speciesModel: 'skeleton' | 'human' = 'skeleton') {
  const id = 'pair.guide.hands';
  registerRig3DAttachmentHook({ id, adultOnly: true, mount() {}, pairActions: (_a, _b, tools) => tools?.hands() ?? [] });
  const actors: Rig3DInstance[] = [];
  const palettes = [{ ...adultPalette(), speciesModel }, adultPalette()];
  if (reverse) palettes.reverse();
  const pair = createPairPreview(
    palettes,
    (p) => {
      const r = buildProceduralAnimeRig(p, render);
      actors.push(r);
      return r;
    },
    true,
  );
  const source = actors[reverse ? 1 : 0]!,
    target = actors[reverse ? 0 : 1]!;
  const action = pair.actions.find((x) => x.id.endsWith((reverse ? 'ba' : 'ab') + '.hand.mouth'))!;
  const doc = createPairDocument();
  doc.setMany(action.placement!);
  const input: PairInput = {
    values: doc.current,
    paused: false,
    speed: 1,
    overlay: false,
    allowA: true,
    allowB: false,
    gesture: 'custom',
    action: action.id,
  };
  const frame = (n = 1) => {
    let r = pair.step(input, 1 / 60);
    for (let i = 1; i < n; i++) r = pair.step(input, 1 / 60);
    return r;
  };
  const contacts = () =>
    target
      .getInspectionPort?.('mouth')
      ?.getContacts()
      .filter((c) => c.id.startsWith('pair-hand:')) ?? [];
  const dispose = () => {
    pair.dispose();
    unregisterRig3DAttachmentHook(id);
  };
  return { frame, input, source, target, contacts, pair, dispose };
}
for (const reverse of [false, true])
  it(
    'stops the linked hand and clears the correct channel when consent changes ' + reverse,
    () => {
      const { pair, frame, input, source, target, contacts, dispose } = setup(reverse);
      try {
        frame(2);
        expect(contacts()).toEqual([]);
        expect(pair.adjust('depth', 10)).toBeNull();
        expect(source.getOrifices?.()).toEqual([]);
        input.allowB = true;
        frame(2);
        expect(pair.adjust('depth', 10)).not.toBeNull();
        const state = frame(28);
        expect(state.status).toMatch(/Reached/);
        expect(contacts()).toHaveLength(1);
        expect(contacts()[0]!.depthMm).toBeGreaterThan(5);
        expect(source.getPortFingers?.()[0]?.source).toBe('self-right');
        expect(pair.adjust('surface', 'Hand and forearm')).not.toBeNull();
        expect(frame(22).status).toMatch(/Limited/);
        expect(contacts()[0]!.depthMm).toBeLessThan(0);
        target.getInspectionPort?.('mouth')!.setContacts([{ id: 'unrelated', kind: 'finger', depthMm: 0 }], 'keep');
        input.paused = true;
        if (reverse) input.allowB = false;
        else input.allowA = false;
        frame();
        expect(source.getPortFingers?.()).toEqual([]);
        expect(contacts()).toEqual([]);
        expect(
          target
            .getInspectionPort?.('mouth')!
            .getContacts()
            .some((c) => c.id === 'unrelated'),
        ).toBe(true);
        expect(pair.adjust('depth', 15)).toBeNull();
      } finally {
        dispose();
      }
    },
    30000,
  );
it('scales the contact to the receiver and rechecks eligibility every frame', () => {
  const { pair, frame, input, source, contacts, dispose } = setup();
  try {
    input.scaleA = 1.04;
    input.allowB = true;
    frame(2);
    pair.adjust('depth', 7);
    frame(30);
    expect(contacts()).toHaveLength(1);
    expect(contacts()[0]!.radiusMm).toBeCloseTo(8 * 1.04, 2);
    setEditionAddonEnabled(addon, false);
    expect(() => frame()).toThrow();
    expect(source.getPortFingers?.()).toEqual([]);
  } finally {
    setEditionAddonEnabled(addon, true);
    dispose();
  }
}, 30000);

it('uses the same elbow direction for wrist planning and final contact on both sides', () => {
  const { pair, input, frame, contacts, dispose } = setup(false, 'human');
  try {
    input.allowB = true;
    frame(2);
    pair.adjust('depth', 12);
    for (const side of ['Right', 'Left']) {
      pair.adjust('side', side);
      pair.adjust('surface', 'Index');
      expect(frame(30).status).toMatch(/Reached/);
      expect(contacts()).toHaveLength(1);
      expect(contacts()[0]!.depthMm).toBeGreaterThan(8);
      pair.adjust('surface', 'Closed hand');
      expect(frame(30).status).toMatch(/Limited/);
      expect(contacts()[0]!.depthMm).toBeLessThan(0);
    }
  } finally {
    dispose();
  }
}, 30000);

for (const reverse of [false, true]) {
  it(
    'solves newly staged hand contacts in the displayed frame, including paused edits ' + reverse,
    () => {
      const { frame, input, target, contacts, pair, dispose } = setup(reverse);
      const solved = () =>
        target.getInspectionPort!('mouth')!
          .getMetrics()
          .contacts.filter((c) => c.id.startsWith('pair-hand:'));
      try {
        input.allowB = true;
        frame(2);
        expect(pair.adjust('depth', 10)).not.toBeNull();
        let first = 0;
        for (let i = 1; i <= 32; i++) {
          frame();
          if (contacts().length) {
            first = i;
            expect.soft(solved().map((c) => c.id)).toEqual(contacts().map((c) => c.id));
            break;
          }
        }
        expect(first).toBeGreaterThan(0);
        frame(28);
        input.paused = true;
        frame();
        expect(pair.adjust('surface', 'Two fingers')).not.toBeNull();
        expect(contacts()).toHaveLength(0);
        frame();
        expect.soft(contacts()).toHaveLength(2);
        expect.soft(solved()).toHaveLength(2);
        input.allowB = false;
        frame();
        expect(contacts()).toEqual([]);
        expect(solved()).toEqual([]);
      } finally {
        dispose();
      }
    },
    30000,
  );
}

import { expect, it } from 'vitest';
import { setEditionAddonEnabled } from '@lifesim/bundled';
import { applyPortScene, releasePortScene } from '../src/lib/rig3d';
import { adultPalette, useAdultEdition, examplePortSpec, withPortRig } from './port-test-utils';

const edition = 'test.runtime-ownership';
useAdultEdition(edition);
const portId = 'example.port';
const hand = { source: 'examiner-1', portId, spread: 'together', fingerCount: 1, depthMm: 5 } as const;
const other = { ...hand, source: 'examiner-2' } as const;
const scene = { version: 1, ports: [{ portId, hands: [hand] }] };
it('preserves an independent hand through scene apply and release', () => {
  withPortRig(adultPalette(), [examplePortSpec()], (_, rig) => {
    expect(rig.setPortFingers!(other.source, other)).toBe(true);
    expect(applyPortScene(rig, scene).refused).toEqual([]);
    rig.update(0, 0);
    expect(rig.getPortFingers!()).toHaveLength(2);
    releasePortScene(rig.root);
    expect(rig.getPortFingers!().map((h) => h.source)).toEqual([other.source]);
  });
});
it('leaves a later replacement of the same hand alone', () => {
  withPortRig(adultPalette(), [examplePortSpec()], (_, rig) => {
    applyPortScene(rig, scene);
    expect(rig.setPortFingers!(hand.source, { ...hand, depthMm: 3 })).toBe(true);
    rig.update(0, 0);
    releasePortScene(rig.root);
    expect(rig.getPortFingers!()[0]?.depthMm).toBe(3);
  });
});
it('releases restricted scene and independent restricted hand on a frozen update, without auto-resume', () => {
  withPortRig(adultPalette(), [examplePortSpec()], (_, rig) => {
    const restricted = { ...scene, adultOnly: true };
    expect(applyPortScene(rig, restricted, { actorAge: 28 }).refused).toEqual([]);
    const manual = { ...other, adultOnly: true };
    expect(rig.setPortFingers!(other.source, manual)).toBe(true);
    rig.update(0, 0);
    expect(rig.getPortFingers!()).toHaveLength(2);
    setEditionAddonEnabled(edition, false);
    try {
      rig.update(0, 0);
      expect.soft(rig.getPortFingers!()).toEqual([]);
      expect.soft(rig.adultContactsAllowed).toBe(false);
      expect.soft(rig.setPortFingers!(other.source, manual)).toBe(false);
      expect(applyPortScene(rig, restricted, { actorAge: 28 }).refused.length).toBeGreaterThan(0);
    } finally {
      setEditionAddonEnabled(edition, true);
    }
    rig.update(0, 0);
    expect(rig.getPortFingers!()).toEqual([]);
  });
});
it('refuses restricted ports even when incoming scene omits its own flag and age', () => {
  withPortRig(adultPalette(), [examplePortSpec({ adultOnly: true })], (_, rig) => {
    expect(applyPortScene(rig, scene).applied).toEqual([]);
    rig.update(0, 0);
    expect(rig.getPortFingers!()).toEqual([]);
  });
});
it('rejects malformed direct inputs without replacing a valid request', () => {
  withPortRig(adultPalette(), [examplePortSpec()], (_, rig) => {
    expect(rig.setPortFingers!(hand.source, hand)).toBe(true);
    for (const bad of [
      { spread: 'unknown' },
      { fingerCount: 0 },
      { fingerCount: 1.5 },
      { fingerCount: 5 },
      { rollDeg: NaN },
      { pullMm: Infinity },
      { limb: 'unknown' },
      { fingerRadiusMm: NaN },
    ]) {
      expect.soft(rig.setPortFingers!(hand.source, { ...hand, ...bad } as typeof hand)).toBe(false);
    }
    rig.update(0, 0);
    expect(rig.getPortFingers!()[0]?.depthMm).toBe(5);
  });
});

it('keeps an absent hand out of the solver without disabling other sources', () => {
  withPortRig({ ...adultPalette(), leftForearm: 'residual' }, [examplePortSpec()], (_, rig) => {
    for (const limb of ['fingers', 'fist', 'forearm'] as const)
      expect.soft(rig.setPortFingers!('self-left', { ...hand, source: 'self-left', limb })).toBe(false);
    expect(rig.setPortFingers!('self-right', { ...hand, source: 'self-right' })).toBe(true);
    expect(rig.setPortFingers!(other.source, other)).toBe(true);
    expect(rig.setPortFingers!('self-left', null)).toBe(true);
  });
});

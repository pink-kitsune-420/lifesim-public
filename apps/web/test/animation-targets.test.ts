import { describe, it, expect } from 'vitest';
import { Group, Vector3 } from 'three';
import { AnimationTargets } from '../src/lib/rig3d/animation-targets';
import type { Rig3DAnimationHook, Rig3DModFrameContext } from '../src/lib/rig3d/mod-hooks';

describe('temporary clip targets', () => {
  const frame = { palette: {} } as Rig3DModFrameContext;
  it('keeps local points on a rotated actor and skips absent hands', () => {
    const root = new Group();
    root.rotation.y = Math.PI / 2;
    root.position.set(-2, 1, 3);
    const intent = new AnimationTargets(root, (side) => side !== 'right');
    const clip: Rig3DAnimationHook = {
      id: 'neutral',
      label: 'Test',
      apply(ctx) {
        const p = ctx.rigLocalToWorld!({ x: 0, y: 0, z: 0.25 });
        ctx.setHandIkTarget!('left', p);
        ctx.setHandIkTarget!('right', p);
        ctx.setLookAtTarget!(p);
        p.x = 100;
      },
    };
    intent.sample(clip, frame);
    expect(intent.left!.distanceTo(new Vector3(-1.75, 1, 3))).toBeLessThan(1e-8);
    expect(intent.right).toBeNull();
    expect(intent.gaze).toEqual(intent.left);
    intent.select(undefined, frame.palette, {});
    expect(intent.left).toBeNull();
    expect(intent.gaze).toBeNull();
  });

  it('clears stale output on replacement, revocation, invalid values and provider errors', () => {
    const intent = new AnimationTargets(new Group(), () => true);
    let eligible = true;
    const clip: Rig3DAnimationHook = {
      id: 'test',
      label: 'Test',
      available: () => eligible,
      apply(ctx) {
        ctx.setPhysiologyOverride!({ breathDepthScale: 0.8 });
        ctx.setLookAtTarget!(new Vector3(NaN, 0, 0));
      },
    };
    intent.sample(clip, frame);
    expect(intent.gaze).toBeNull();
    expect(intent.physiology?.breathDepthScale).toBe(0.8);
    intent.select({ ...clip }, frame.palette, {});
    expect(intent.physiology).toBeNull();
    intent.sample(clip, frame);
    eligible = false;
    expect(intent.select(clip, frame.palette, {})).toBeUndefined();
    expect(intent.physiology).toBeNull();
    expect(() =>
      intent.sample(
        {
          ...clip,
          apply(ctx) {
            clip.apply!(ctx);
            throw Error('cancel');
          },
        },
        frame,
      ),
    ).toThrow('cancel');
    expect(intent.physiology).toBeNull();
  });
});

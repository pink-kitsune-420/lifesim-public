/** Keep the authored motion close to real time on software GL without
 * oversized physics steps or rendering intermediate poses. Bound recovery
 * after a stall. Returning false ends the leg immediately, even mid-frame. */
export function advanceGarmentFrame(scene: { advance(dt: number): boolean; redraw(): void }, seconds: number) {
  const elapsed = Math.min(0.24, Math.max(0, seconds));
  if (!Number.isFinite(elapsed)) throw Error('Invalid frame interval');
  const steps = Math.max(1, Math.ceil(elapsed / 0.08));
  let playing = true;
  for (let i = 0; playing && i < steps; i++) playing = scene.advance(elapsed / steps);
  scene.redraw();
  return playing;
}

/** One meter per preview leg. Omit the initialization callback, count only
 * rendered frames and use wall time before the simulation's catch-up cap. */
export function createFrameMeter() {
  let start: number | undefined,
    reported = 0,
    frames = 0;
  return {
    reset() {
      start = undefined;
      frames = 0;
      reported = 0;
    },
    sample(now: number, done: boolean) {
      if (frames++ === 0) return;
      if (start === undefined) {
        start = reported = now;
        return;
      }
      if (now <= start || (!done && now - reported < 400)) return;
      reported = now;
      return (1000 * (frames - 2)) / (now - start);
    },
  };
}

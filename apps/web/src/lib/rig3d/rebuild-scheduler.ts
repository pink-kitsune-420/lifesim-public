// Rig rebuild scheduling for live sliders (T-2554). Changes coalesce to one build per animation frame with the latest
// values, and a build never re-enters. A build is a quick draft while changes keep coming; once they stop for
// `settleMs` the draft is raised to full quality in place. Changes the rig can take live (attachment-owned anatomy)
// skip the build and only enter draft mode, so attachments put off their costly re-plans until the settle.

export interface RebuildSchedulerHooks {
  /** Quiet time after the last change before the draft is raised to full quality (ms). */
  settleMs: number;
  /** A slow frame can outlast the quiet interval during an active drag. */
  dragging?: () => boolean;
  /** Nothing changed since the rig on screen was built or last took a live change. */
  unchanged: () => boolean;
  /** Take the change without a build (and enter draft mode); false when it needs a build. */
  applyLive: () => boolean;
  /** Build the rig from the latest values: a draft (no region refinement) or full quality. */
  build: (draft: boolean) => Promise<void> | void;
  /** The changes have stopped: raise the draft rig to full quality in place; true when it was only a preview and needs a full build. */
  settle: () => boolean | void;
  requestFrame?: (cb: () => void) => number;
  cancelFrame?: (id: number) => void;
  setTimer?: (cb: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export interface RebuildScheduler {
  /** Something the rig is built from changed. */
  request(): void;
  /** The user let go (a slider's change event): settle now instead of after the quiet time. */
  settleNow(): void;
  /** True while a build is queued or running. */
  readonly busy: boolean;
  dispose(): void;
}

export function createRebuildScheduler(hooks: RebuildSchedulerHooks): RebuildScheduler {
  const requestFrame = hooks.requestFrame ?? ((cb: () => void) => requestAnimationFrame(cb));
  const cancelFrame = hooks.cancelFrame ?? ((id: number) => cancelAnimationFrame(id));
  const setTimer = hooks.setTimer ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const clearTimer = hooks.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let frame = 0;
  let running = false;
  let again = false;
  let settleTimer: unknown = null;
  let disposed = false;

  const settle = () => {
    settleTimer = null;
    if (disposed) return;
    // A build is still queued or running: it is full quality now that the timer has gone.
    if (running || frame) return;
    // A preview (no build behind it): build the rig at full quality now.
    if (hooks.settle() === true) frame = requestFrame(run);
  };

  const quiet = () => {
    if (disposed) return;
    if (hooks.dragging?.()) settleTimer = setTimer(quiet, hooks.settleMs);
    else settle();
  };

  const run = () => {
    frame = 0;
    if (disposed) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    // Draft while the settle timer runs (it always does after a change); the timer raises the last draft.
    const draft = settleTimer !== null;
    const done = () => {
      running = false;
      if (again && !disposed) {
        again = false;
        frame = requestFrame(run);
      }
    };
    try {
      const result = hooks.build(draft);
      if (result && typeof (result as Promise<void>).then === 'function') void (result as Promise<void>).finally(done);
      else done();
    } catch (error) {
      done();
      throw error;
    }
  };

  return {
    request() {
      if (disposed) return;
      const idle = !frame && !running;
      if (idle && hooks.unchanged()) return;
      if (settleTimer !== null) clearTimer(settleTimer);
      settleTimer = setTimer(quiet, hooks.settleMs);
      if (idle && hooks.applyLive()) return;
      if (running) {
        again = true;
        return;
      }
      if (!frame) frame = requestFrame(run);
    },
    settleNow() {
      if (disposed || settleTimer === null) return;
      clearTimer(settleTimer);
      settle();
    },
    get busy() {
      return running || frame !== 0;
    },
    dispose() {
      disposed = true;
      if (frame) cancelFrame(frame);
      frame = 0;
      if (settleTimer !== null) clearTimer(settleTimer);
      settleTimer = null;
    },
  };
}

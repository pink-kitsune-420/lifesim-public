/** The part of WebGL 2 that tells when a picture is finished. */
export type PictureFence = Pick<
  WebGL2RenderingContext,
  'fenceSync' | 'getSyncParameter' | 'deleteSync' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'SYNC_STATUS' | 'SIGNALED'
>;

/** 0: keeps up. 1: slow. 2: so slow that the page itself would come to a halt behind it. */
export type PictureStrain = 0 | 1 | 2;

/** A picture that takes longer than this, in ms, is slow, or a standstill. */
const SLOW = 60;
const STANDSTILL = 150;
/** How much of the full size a picture is drawn at once it comes to that: soft, but it moves. */
export const STANDSTILL_SIZE = 0.6;
/** This quick for this many pictures running, and it can take more again. */
const EASY = 25;
const EASY_FOR = 150;

/**
 * How long the graphics card takes over a picture. The page's own work doesn't show it: the card draws after that, and the
 * page only notices once so many pictures are waiting that nothing else gets a turn, clicks and keys included.
 */
export class PicturePace {
  strain: PictureStrain = 0;
  /** What a picture takes lately, in ms. */
  took = 16;
  private fence: WebGLSync | null = null;
  private since = 0;
  private done = 0;
  private lately: number[] = [];
  private easy = 0;
  /** Went back to full strain once and couldn't hold it: going back and forth would only flicker. */
  private relapsed = false;
  private eased = false;

  constructor(private readonly gl: PictureFence) {}

  /** Every frame, drawn or not: is the last picture finished? Returns true when the strain has changed. */
  look(nowMs: number): boolean {
    if (!this.fence) return false;
    // A card that has gone away never answers.
    const lost = nowMs - this.since > 10_000;
    if (!lost && this.gl.getSyncParameter(this.fence, this.gl.SYNC_STATUS) !== this.gl.SIGNALED) return false;
    this.gl.deleteSync(this.fence);
    this.fence = null;
    this.done = nowMs;
    return this.note(nowMs - this.since);
  }

  /** Whether to draw another one now. Behind a very slow card the page gets time of its own between two pictures. */
  ready(nowMs: number): boolean {
    return this.strain < 2 || (!this.fence && nowMs - this.done >= Math.min(250, this.took * 0.5));
  }

  /** A picture has just been handed over. */
  drawn(nowMs: number): void {
    if (this.fence) return;
    this.fence = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.since = nowMs;
  }

  private note(ms: number): boolean {
    // The middle one of five: one long wait while something loads says nothing.
    this.lately = [...this.lately.slice(-4), ms];
    const inOrder = [...this.lately].sort((a, b) => a - b);
    // Three standstills in a row are enough: two more could take half a minute.
    if (inOrder.length < 5 && !(inOrder.length > 2 && inOrder[0]! > STANDSTILL)) return false;
    this.took = inOrder[inOrder.length >> 1]!;
    this.easy = ms < EASY ? this.easy + 1 : 0;
    const was = this.strain;
    if (was < 2 && this.took > (was ? STANDSTILL : SLOW)) {
      this.strain = this.took > STANDSTILL ? 2 : 1;
      if (this.eased) this.relapsed = true;
    } else if (was && !this.relapsed && this.easy >= EASY_FOR) {
      this.strain = (was - 1) as PictureStrain;
      this.eased = true;
    }
    if (this.strain === was) return false;
    this.lately = [];
    this.easy = 0;
    return true;
  }
}

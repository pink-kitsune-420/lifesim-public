import { canTrack, clock, emptyTimeline, insertKey, sample, trackIds, type Timeline, type Key, type Playback } from './timeline';
import { framePatch } from './appearance';
import type { StudioDocument } from './document';
import type { Values } from './registry';
import { timed } from './profile';

type Selection = { line: Timeline; at: number };
type Origin = { at: number; start: Readonly<Values>; effective: Values };
export function createTransport(
  getDocument: () => StudioDocument,
  capture: (label: string) => Key,
  run: (fn: (doc: StudioDocument) => void) => void,
  safe: (fn: () => void) => void,
) {
  let line = $state.raw<Timeline>(emptyTimeline());
  let at = $state(0);
  let playing = $state<1 | -1 | 0>(0);
  let preview = $state<'looks' | 'sequence' | null>(null);
  let origin: Origin | undefined;
  let scrub: Origin | undefined;
  let frame = 0;
  const timing = $derived(clock(line));
  const available = $derived(trackIds(line).every((id) => canTrack(getDocument().registry.get(id))));
  const current = (): Selection => ({ line, at });
  function assign(s: Selection) {
    line = s.line;
    at = s.at;
  }
  function pause() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    playing = 0;
  }
  function finish(keep = false) {
    pause();
    if (!preview) return;
    preview = null;
    if (!keep && origin) at = origin.at;
    origin = undefined;
    if (keep) getDocument().commit();
    else getDocument().cancel();
  }
  function start(): Origin {
    return { at, start: getDocument().current, effective: capture('').fields };
  }
  function patch(clip: Timeline, x: number, base: Origin) {
    const doc = getDocument();
    return timed('timeline sample', () => framePatch(sample(clip, x, doc.registry), base.start, base.effective, doc.current));
  }
  function change(label: string, next: Timeline, position = at, display = false) {
    run((d) => {
      const before = current();
      const after = { line: next, at: Math.max(0, Math.min(next.points.length - 1, position)) };
      const delta = display && next.points.length ? patch(next, after.at, start()) : {};
      d.editState(label, before, after, assign, delta);
    });
  }
  function seek(x: number) {
    if (!available || !line.points.length || !Number.isFinite(x)) return;
    const apply = (d: StudioDocument) => {
      const position = Math.max(0, Math.min(line.points.length - 1, x));
      d.setMany(patch(line, position, scrub ?? start()), 'Blend looks');
      at = position;
    };
    if (scrub) safe(() => apply(getDocument()));
    else run(apply);
  }
  function beginPreview(kind: 'looks' | 'sequence') {
    if (!available || line.points.length < 2 || scrub) return false;
    if (preview !== kind) {
      finish();
      if (getDocument().pending) return false;
      origin = start();
      getDocument().begin('Keep appearance frame');
      preview = kind;
    }
    return true;
  }
  function previewAt(position: number, kind: 'looks' | 'sequence') {
    safe(() => {
      if (!beginPreview(kind)) return;
      getDocument().preview(patch(line, position, origin!));
      at = position;
    });
  }
  function play(direction: 1 | -1) {
    pause();
    if (!beginPreview('looks')) return;
    const last = line.points.length - 1;
    previewAt(direction === 1 && at >= last ? 0 : direction === -1 && at <= 0 ? last : at, 'looks');
    if (!preview) return;
    playing = direction;
    let previous = performance.now();
    function step(time: number) {
      if (!playing || !available || globalThis.document.hidden) {
        pause();
        return;
      }
      const next = timing.advance(at, Math.max(0, time - previous) / 1000, direction);
      previous = time;
      previewAt(next.position, 'looks');
      if (next.done || !preview) pause();
      else frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
  }
  function update(i: number, key: Key, label: string) {
    const points = line.points.slice();
    points[i] = key;
    change(label, { ...line, points }, i);
  }
  return {
    get line() {
      return line;
    },
    get points() {
      return line.points;
    },
    get at() {
      return at;
    },
    get timing() {
      return timing;
    },
    get available() {
      return available;
    },
    get scrubbing() {
      return !!scrub;
    },
    get playing() {
      return playing;
    },
    get preview() {
      return preview;
    },
    install(next: Timeline) {
      assign({ line: next, at: 0 });
    },
    change,
    show: seek,
    play,
    pause,
    finish,
    update,
    beginScrub() {
      scrub = start();
    },
    endScrub(cancel: boolean) {
      if (scrub && cancel) at = scrub.at;
      scrub = undefined;
    },
    follow(t: number) {
      if (Number.isFinite(t)) previewAt(timing.position(t * timing.total), 'sequence');
    },
    stopped() {
      if (preview) {
        pause();
        if (origin) at = origin.at;
        preview = null;
        origin = undefined;
      }
      scrub = undefined;
    },
    save(name: string, index?: number) {
      const key = capture(name);
      if (index === undefined) change('Save look', insertKey(line, line.points.length, key), line.points.length);
      else update(index, { ...key, seconds: line.points[index]!.seconds }, 'Update look');
    },
    duplicate(i: number) {
      const key = line.points[i]!;
      change('Duplicate look', insertKey(line, i + 1, { ...key, label: key.label.slice(0, 43) + ' copy' }), i + 1);
    },
    remove(i: number) {
      const points = line.points.filter((_, j) => i !== j);
      change('Remove look', points.length ? { ...line, points } : emptyTimeline(), i < at ? at - 1 : at);
    },
    move(i: number, offset: 1 | -1) {
      const points = line.points.slice();
      points.splice(i + offset, 0, ...points.splice(i, 1));
      change('Move look', { ...line, points }, i + offset, true);
    },
    settings(next: Playback, display = false) {
      change('Change timeline settings', { ...line, playback: next }, at, display);
    },
  };
}

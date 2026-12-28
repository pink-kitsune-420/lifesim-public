/** A piece of something said: spoken words, or what the speaker does while saying them. */
export interface SpeechPart {
  text: string;
  act: boolean;
}

/**
 * Split a line into speech and stage business. Written lines put speech in quotes ('Mara nods. "Hi."'); people typing
 * put what they do between asterisks ("*waves* hi"). `written`: words outside quotes are narration even without any.
 */
export function speechParts(line: string, written = false): SpeechPart[] {
  const out: SpeechPart[] = [];
  const push = (text: string, act: boolean) => {
    const t = text.trim();
    if (t) out.push({ text: t, act });
  };
  const quoted = [...line.matchAll(/["“]([^"”]+)["”]/g)];
  if (quoted.length) {
    let at = 0;
    for (const m of quoted) {
      push(line.slice(at, m.index), true);
      push(m[1]!, false);
      at = m.index + m[0].length;
    }
    push(line.slice(at), true);
  } else if (/\*[^*]+\*/.test(line)) line.split(/\*([^*]+)\*/).forEach((text, i) => push(text, i % 2 === 1));
  else push(line, written);
  return out;
}

/** How long something said stays up, in milliseconds: long enough to read, not so long it hides the street. */
export const readingMs = (text: string): number => Math.min(14_000, 2_800 + text.length * 65);

/** How much of the time gone by counts as time to read. While the page stood still, or was out of sight, nobody read anything. */
export const readFor = (gapMs: number, hidden = false): number => (hidden ? 0 : Math.max(0, Math.min(400, gapMs)));

export interface BubbleBox {
  /** Where the tail points: the top of the speaker's head. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How far below the top of a head the face reaches. */
const FACE = 46;

/** Top left corners for bubbles, inside the view, clear of each other, of `faces` and of the buttons in `keepOut`. The first ones get the best places. */
export function placeBubbles(
  boxes: readonly BubbleBox[],
  width: number,
  height: number,
  faces: readonly { x: number; y: number }[] = [],
  gap = 6,
  keepOut: readonly BubbleBox[] = [],
): { x: number; y: number }[] {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  return boxes.map(({ x, y, w, h }) => {
    const fit = (v: number) => Math.max(gap, Math.min(width - w - gap, v));
    let left = fit(x - w / 2);
    let top = Math.min(height - h - gap, y - h);
    const covers = (at: number) =>
      faces.find((f) => Math.hypot(f.x - x, f.y - y) > 1 && at < f.x + 26 && at + w > f.x - 26 && top < f.y + FACE && top + h > f.y - 8);
    const face = covers(left);
    if (face) {
      const beside = [fit(face.x - 28 - w), fit(face.x + 28)].sort((a, b) => Math.abs(a + w / 2 - x) - Math.abs(b + w / 2 - x));
      left = beside.find((at) => !covers(at)) ?? left;
    }
    // Move up past whatever is in the way.
    for (const p of [...placed, ...keepOut].sort((a, b) => b.y - a.y))
      if (left < p.x + p.w && left + w > p.x && top < p.y + p.h + gap && top + h + gap > p.y) top = p.y - h - gap;
    if (top < gap) {
      top = gap;
      // No room above: beside whatever is already up there, on the side with space.
      const hit = placed.find((p) => left < p.x + p.w && left + w > p.x && top < p.y + p.h + gap && top + h + gap > p.y);
      const beside = hit && [hit.x - gap - w, hit.x + hit.w + gap].filter((at) => at >= gap && at + w <= width - gap);
      if (beside?.length) left = beside.sort((a, b) => Math.abs(a - left) - Math.abs(b - left))[0]!;
      else if (hit) top = hit.y + hit.h + gap;
    }
    placed.push({ x: left, y: top, w, h });
    return { x: left, y: top };
  });
}

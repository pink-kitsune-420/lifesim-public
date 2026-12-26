// Hands-on, piece-by-piece building directly in the world: snap and place a piece as a blueprint draft, work through the
// world-age method's steps one by one, take pieces out (with collapse warning and salvage), and paint them.
import type { Game, Id } from '@lifesim/engine';
import { diceFor, isStormy, say, useCharge, workingTool } from '@lifesim/mod-core-life';
import {
  besideEdge,
  cantPlace,
  edgeOf,
  fallsWith,
  frameBounds,
  frameId,
  inOrder,
  STOREYS,
  underFlight,
  UNIT,
  WAY,
  type Axis,
  type Frame,
  type FrameKind,
  type Placed,
} from './frame';
import { goodsFor, housesOf, itemHours, itemNeeds, methodForItem, patchHouse, stageOf, takeFrom, wholeFrame, worksOn, type House } from './house';
import { activeMachinesOn } from './machines';
import type { BuildMethod, BuildMotion, BuildStep } from './methods';
import { kitOf, partBook, partsFor, reachOf, type PartNeed } from './parts';
import type { Side } from './plan';
import { wontStand } from './structure';
import { BUILDING, settleHouse } from './work';

export interface PaintSwatch {
  id: string;
  label: string;
  /** Undefined resets to the material's natural colour. */
  c?: string;
}

export const PAINT_SWATCHES: readonly PaintSwatch[] = [
  { id: 'raw', label: 'Natural' },
  { id: 'cream', label: 'Cream', c: '#d9d0c0' },
  { id: 'terracotta', label: 'Terracotta', c: '#b6654e' },
  { id: 'sage', label: 'Sage', c: '#6b8170' },
  { id: 'slate', label: 'Slate blue', c: '#5c728a' },
  { id: 'ochre', label: 'Ochre', c: '#d4b46a' },
  { id: 'cedar', label: 'Cedar', c: '#7a5a44' },
  { id: 'charcoal', label: 'Charcoal', c: '#4a4f55' },
  { id: 'whitewash', label: 'Whitewash', c: '#e9e6de' },
];

export const KIND_LABEL: Record<FrameKind, string> = {
  footing: 'footing',
  floor: 'floor',
  post: 'post',
  wall: 'wall',
  low: 'low wall',
  beam: 'beam',
  stairs: 'stairs',
  ladder: 'ladder',
  roof: 'roof',
};

/** Human-friendly label for one placed piece. */
export function pieceLabel(p: Pick<Placed, 'kind' | 'opening'>): string {
  if (p.kind === 'wall' && p.opening === 'door') return 'doorway wall';
  if (p.kind === 'wall' && p.opening === 'window') return 'window wall';
  if (p.kind === 'wall' && p.opening === 'wide') return 'wide window wall';
  return KIND_LABEL[p.kind];
}

/** A freehand starter plot with one unbuilt footing at the peg so players can build piece by piece without a preset plan. */
export function newEmptyHouse(game: Game, who: Id, spot: { x: number; z: number; district: Id }): House {
  const first = game.char(who).name.split(' ')[0]!;
  const footingPart = partsFor(game, 'footing')[0]?.id ?? 'footing.concrete';
  const starter: Placed = { kind: 'footing', level: 0, x: 0, z: 0, part: footingPart };
  return {
    id: `${Math.round(spot.x * 10)}.${Math.round(spot.z * 10)}`,
    own: who,
    name: `${first}${first.endsWith('s') ? '’' : '’s'} house`,
    at: { x: spot.x - UNIT / 2, z: spot.z - UNIT / 2 },
    district: spot.district,
    frame: {},
    draft: { [frameId(starter)]: starter },
    into: 0,
    stock: {},
    worn: {},
    at0: game.world.time,
  };
}

/** Why `piece` cannot be placed onto `h` (checking both `cantPlace` rules and structural stability), or null if valid. */
export function canPlaceAt(game: Game, h: Pick<House, 'frame' | 'draft'>, piece: Placed): string | null {
  const book = partBook(game);
  const all = wholeFrame(h);
  const why = cantPlace(all, piece, reachOf(book));
  if (why) return why;
  return wontStand({ ...all, [frameId(piece)]: piece }, book);
}

const hasTag = (game: Game, who: Id, tags: readonly string[]): boolean =>
  Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.some((t) => tags.includes(t)));

/** Whether `who` carries a tool matching a `methods.ts` step requirement (handling toolbox & rechargeable power tools). */
function stepToolIssue(game: Game, who: Id, method: BuildMethod, step: BuildStep): string | null {
  if (method.by === 'bot' || (method.by === 'machine' && step.motion === 'guiding') || !step.tool) return null;
  if (step.tool === 'tool:digging') {
    if (kitOf(game.world) === 'station') return null;
    return hasTag(game, who, ['tool:digging']) ? null : 'You need a spade.';
  }
  if (step.tool === 'tool:hammer' || step.tool === 'tool:fixing') {
    return hasTag(game, who, ['tool:hammer', 'tool:fixing']) ? null : 'You need a hammer or toolbox.';
  }
  if (step.tool === 'tool:saw') {
    if (hasTag(game, who, ['tool:saw', 'tool:cutting']) || workingTool(game, who, 'tool:power')) return null;
    return 'You need a saw or toolbox.';
  }
  if (step.tool === 'tool:drill') {
    if (workingTool(game, who, 'tool:drill') || hasTag(game, who, ['tool:fixing', 'tool:hammer'])) return null;
    return 'You need a cordless drill or toolbox.';
  }
  if (step.tool === 'tool:cutting') {
    return hasTag(game, who, ['tool:cutting', 'tool:saw', 'tool:axe']) ? null : 'You need a cutting tool or toolbox.';
  }
  return hasTag(game, who, [step.tool]) ? null : 'You need the right tool for that step.';
}

const singular = (n: number, label: string): string => {
  if (n !== 1) return label;
  return label
    .replace(/^bales\b/, 'bale')
    .replace(/^bundles\b/, 'bundle')
    .replace(/^bags\b/, 'bag')
    .replace(/^loads\b/, 'load')
    .replace(/^packs\b/, 'pack')
    .replace(/^panes\b/, 'pane')
    .replace(/^metal sheets\b/, 'metal sheet')
    .replace(/^hull panels\b/, 'hull panel')
    .replace(/^planks\b/, 'plank')
    .replace(/^beams\b/, 'beam')
    .replace(/^logs\b/, 'log');
};

const needText = (needs: readonly PartNeed[]): string =>
  needs
    .slice(0, 4)
    .map((n) => `${n.n} ${singular(n.n, n.label)}`)
    .join(', ');

export interface StepInfo {
  pieceId: string;
  piece: Placed;
  method: BuildMethod;
  step: BuildStep;
  nextStep: BuildStep | null;
  stepIndex: number;
  totalSteps: number;
  /** Progress through the whole piece, 0 to 1. */
  progress: number;
  /** Hours left on the whole piece. */
  hoursLeft: number;
  /** Hours required to finish the current step. */
  stepHours: number;
  toolMissing: string | null;
  materialShort: PartNeed[];
  /** Portion of needed materials pulled from `who`'s bag when starting the piece. */
  fromBag: Record<Id, number>;
  /** Combined reason why the step cannot run right now, or null. */
  blocked: string | null;
}

/** Describe the current `methods.ts` step for an unbuilt draft piece. */
export function stepInfoFor(game: Game, h: House, pieceId: string, who: Id = h.own): StepInfo | null {
  const piece = h.draft[pieceId];
  if (!piece) return null;
  const machines = activeMachinesOn(game, h);
  const method = methodForItem(game, piece, { machines }) ?? {
    id: 'hand.basic',
    label: 'By hand',
    about: 'Set it up by hand.',
    kinds: [piece.kind],
    from: 'primitive',
    pace: 1,
    steps: [{ says: 'putting it in place', motion: 'hammering' as const, share: 1 }],
  };
  const steps = method.steps.length ? method.steps : [{ says: 'putting it in place', motion: 'hammering' as const, share: 1 }];
  const takes = Math.max(0.05, itemHours(game, { id: pieceId, kind: 'piece', piece }, { machines }));
  const doneHours = h.working === pieceId ? Math.max(0, h.into) : 0;
  const progress = Math.min(1, doneHours / takes);
  const totalShare = steps.reduce((sum, s) => sum + s.share, 0) || 1;
  let cum = 0;
  let stepIndex = steps.length - 1;
  let stepEnd = takes;
  for (let i = 0; i < steps.length; i++) {
    cum += steps[i]!.share;
    const end = (takes * cum) / totalShare;
    if (doneHours < end - 0.001 || i === steps.length - 1) {
      stepIndex = i;
      stepEnd = end;
      break;
    }
  }
  const step = steps[stepIndex]!;
  const nextStep = steps[stepIndex + 1] ?? null;
  const stepHours = Math.max(0.01, stepEnd - doneHours);
  const toolMissing = stepToolIssue(game, who, method, step);

  let materialShort: PartNeed[] = [];
  const fromBag: Record<Id, number> = {};
  if (doneHours <= 0.001) {
    const needs = itemNeeds(game, { id: pieceId, kind: 'piece', piece });
    const fromStock = takeFrom(game, h.stock, needs);
    if (fromStock.short.length) {
      const bagTake = takeFrom(game, game.char(who).inventory, fromStock.short);
      Object.assign(fromBag, bagTake.use);
      materialShort = bagTake.short;
    }
  }

  let blocked: string | null = null;
  if (method.by !== 'bot' && isStormy(game.world)) blocked = 'Not in this weather.';
  else if (!worksOn(game, who, h)) blocked = 'This isn’t your house to build.';
  else if (method.by !== 'bot' && game.stat(who, 'need.energy') < 6) blocked = 'You are too tired to work.';
  else if (toolMissing) blocked = toolMissing;
  else if (materialShort.length) blocked = `Needs ${needText(materialShort)}.`;

  return {
    pieceId,
    piece,
    method,
    step,
    nextStep,
    stepIndex,
    totalSteps: steps.length,
    progress,
    hoursLeft: Math.max(0, takes - doneHours),
    stepHours,
    toolMissing,
    materialShort,
    fromBag,
    blocked,
  };
}

/** Place a piece as a blueprint draft on `h`, validating structural support and placement rules. */
export function placePieceByHand(game: Game, who: Id, houseId: string, piece: Placed): { ok: true; id: string } | { ok: false; reason: string } {
  const h = housesOf(game.world)[houseId];
  if (!h) return { ok: false, reason: 'That house isn’t here.' };
  if (!worksOn(game, who, h)) return { ok: false, reason: 'This isn’t your house to build.' };
  const why = canPlaceAt(game, h, piece);
  if (why) return { ok: false, reason: why };
  const id = frameId(piece);
  game.emit('building.house', { id: houseId, put: structuredClone(piece), built: false });
  return { ok: true, id };
}

/** Perform one `methods.ts` step on a blueprint piece in `h.draft`. */
export function workPieceStep(
  game: Game,
  who: Id,
  houseId: string,
  pieceId: string,
):
  { ok: true; finished: boolean; step: BuildStep; nextStep: BuildStep | null; motion: BuildMotion; message: string } | { ok: false; reason: string } {
  const h = housesOf(game.world)[houseId];
  if (!h) return { ok: false, reason: 'That house isn’t here.' };
  const info = stepInfoFor(game, h, pieceId, who);
  if (!info) return { ok: false, reason: 'That piece isn’t waiting to be built.' };
  if (info.blocked) return { ok: false, reason: info.blocked };

  const starting = h.working !== pieceId || h.into <= 0.001;
  const use: Record<Id, number> = {};
  if (starting) {
    const needs = itemNeeds(game, { id: pieceId, kind: 'piece', piece: info.piece });
    const stock = { ...h.stock };
    // Move any materials carried by the player onto the site before recording `Step.use` so replay stays exact.
    const moved: Record<Id, number> = {};
    for (const [itemId, n] of Object.entries(info.fromBag)) {
      if (n <= 0) continue;
      game.give(who, itemId, -n);
      stock[itemId] = (stock[itemId] ?? 0) + n;
      moved[itemId] = n;
    }
    if (Object.keys(moved).length) patchHouse(game, houseId, { stock });
    const taken = takeFrom(game, stock, needs);
    if (taken.short.length) return { ok: false, reason: `Needs ${needText(taken.short)}.` };
    Object.assign(use, taken.use);
  }

  const skill = game.stat(who, BUILDING);
  const speed = 0.6 + Math.min(100, skill) / 160;
  const power = info.method.by === 'bot' ? null : workingTool(game, who, 'tool:power');
  const pace = info.method.by === 'bot' ? 1 : speed * (power ? 1.3 : 1);
  const minutes = info.method.by === 'bot' ? Math.max(1, Math.round(info.stepHours * 60)) : Math.max(2, Math.round((info.stepHours / pace) * 60));
  if (power) useCharge(game, who, power, Math.max(2, (minutes / 60) * 15));

  game.advance(minutes);
  if (info.method.by !== 'bot') {
    const drain = info.method.by === 'machine' ? 0.55 : 1;
    game.addStats(who, {
      'need.energy': (-7 * drain * minutes) / 60,
      'need.hygiene': (-7 * drain * minutes) / 60,
      'need.fun': (3 * minutes) / 60,
      [BUILDING]: (Math.max(0.25, 2.2 - skill / 40) * minutes) / 60,
    });
  } else {
    game.addStats(who, { [BUILDING]: (0.5 * minutes) / 60 });
  }

  const finished = info.stepIndex >= info.totalSteps - 1;
  const doneHours = h.working === pieceId ? Math.max(0, h.into) : 0;
  const nextInto = finished ? 0 : Math.round((doneHours + info.stepHours) * 1000) / 1000;
  const dice = diceFor(game, `building-step|${houseId}|${pieceId}|${info.stepIndex}`);
  const worn = finished
    ? (() => {
        const good = Math.round(Math.min(100, 68 + skill * 0.75 + dice.next() * 18));
        return good < 96 ? { [pieceId]: good } : undefined;
      })()
    : undefined;

  game.emit('building.house', {
    id: houseId,
    done: finished ? [pieceId] : [],
    into: nextInto,
    ...(finished ? {} : { working: pieceId }),
    use,
    ...(worn ? { worn } : {}),
  });
  if (finished) settleHouse(game, houseId);

  const label = pieceLabel(info.piece);
  const message = finished
    ? info.method.by === 'bot'
      ? `The ${label} is formed and locked in.`
      : `You finish ${info.step.says}: the ${label} is up.`
    : `${info.method.label}: ${info.step.says} done (${info.stepIndex + 1}/${info.totalSteps}).`;
  game.narrate(message, finished ? 'good' : 'info');
  return { ok: true, finished, step: info.step, nextStep: info.nextStep, motion: info.step.motion, message };
}

/** Preview removing a built or draft piece, including every dependent piece that would come down with it. */
export function previewRemove(
  game: Game,
  h: Pick<House, 'frame' | 'draft'>,
  pieceId: string,
): { piece: Placed; built: boolean; falls: string[] } | null {
  if (h.draft[pieceId]) return { piece: h.draft[pieceId]!, built: false, falls: [] };
  if (!h.frame[pieceId]) return null;
  const falls = fallsWith(h.frame, pieceId, reachOf(partBook(game)));
  return { piece: h.frame[pieceId]!, built: true, falls };
}

/** Remove a piece (draft immediately; built with collapse cascade and 50% material salvage). */
export function removePieceByHand(
  game: Game,
  who: Id,
  houseId: string,
  pieceId: string,
): { ok: true; removed: string[]; salvaged: Record<Id, number> } | { ok: false; reason: string } {
  const h = housesOf(game.world)[houseId];
  if (!h) return { ok: false, reason: 'That house isn’t here.' };
  if (!worksOn(game, who, h)) return { ok: false, reason: 'This isn’t your house to change.' };
  const prev = previewRemove(game, h, pieceId);
  if (!prev) return { ok: false, reason: 'There is no piece there.' };
  if (!prev.built) {
    game.emit('building.house', { id: houseId, remove: [pieceId] });
    return { ok: true, removed: [pieceId], salvaged: {} };
  }
  const removed = [pieceId, ...prev.falls];
  const salvaged: Record<Id, number> = {};
  for (const rid of removed) {
    const p = h.frame[rid];
    if (!p) continue;
    for (const need of itemNeeds(game, { id: rid, kind: 'piece', piece: p })) {
      const half = Math.floor(need.n / 2);
      if (half <= 0) continue;
      const g = goodsFor(game, need);
      if (g) salvaged[g.item] = (salvaged[g.item] ?? 0) + half;
    }
  }
  game.advance(10);
  game.emit('building.house', { id: houseId, remove: removed });
  if (Object.keys(salvaged).length) {
    const now = housesOf(game.world)[houseId];
    if (now) {
      const stock = { ...now.stock };
      for (const [id, n] of Object.entries(salvaged)) stock[id] = (stock[id] ?? 0) + n;
      patchHouse(game, houseId, { stock });
    }
  }
  settleHouse(game, houseId);
  const more = prev.falls.length ? ` ${prev.falls.length} piece${prev.falls.length > 1 ? 's' : ''} above came down with it.` : '';
  game.narrate(`You take out the ${pieceLabel(prev.piece)}.${more}`, prev.falls.length ? 'warn' : 'info');
  return { ok: true, removed, salvaged };
}

/** Paint a built or draft piece, or pass undefined to restore its natural material colour. */
export function paintPieceByHand(
  game: Game,
  who: Id,
  houseId: string,
  pieceId: string,
  color?: string,
): { ok: true } | { ok: false; reason: string } {
  const h = housesOf(game.world)[houseId];
  if (!h) return { ok: false, reason: 'That house isn’t here.' };
  if (!worksOn(game, who, h)) return { ok: false, reason: 'This isn’t your house to paint.' };
  const p = h.frame[pieceId] ?? h.draft[pieceId];
  if (!p) return { ok: false, reason: 'There is no piece there.' };
  game.advance(5);
  game.emit('building.house', { id: houseId, paint: { piece: pieceId, ...(color ? { c: color } : {}) } });
  const swatch = PAINT_SWATCHES.find((s) => s.c === color);
  game.narrate(
    color
      ? `You paint the ${pieceLabel(p)} ${swatch?.label.toLowerCase() ?? 'a fresh coat'}.`
      : `You strip the ${pieceLabel(p)} back to its natural finish.`,
    'info',
  );
  return { ok: true };
}

/** Pick smart candidate slots adjacent to the existing frame for Text/VN hand placement choices. */
export function handPlaceCandidates(game: Game, h: House, limit = 8): { key: string; label: string; piece: Placed; reason: string | null }[] {
  const all = wholeFrame(h);
  const book = partBook(game);
  const b = frameBounds(all);
  const defaultPart = (kind: FrameKind) => partsFor(game, kind === 'low' ? 'wall' : kind)[0]?.id ?? `${kind}.default`;
  const candidates: { label: string; piece: Placed }[] = [];
  const push = (label: string, piece: Placed) => {
    const id = frameId(piece);
    if (all[id] || candidates.some((c) => frameId(c.piece) === id)) return;
    candidates.push({ label, piece });
  };
  // 1. Expand a footing beside the north/south/east/west edge.
  for (const [dx, dz, side] of [
    [1, 0, 'east'],
    [0, 1, 'south'],
    [-1, 0, 'west'],
    [0, -1, 'north'],
  ] as const) {
    const p: Placed = {
      kind: 'footing',
      level: 0,
      x: side === 'east' ? b.x1 : side === 'west' ? b.x0 - 1 : b.x0,
      z: side === 'south' ? b.z1 : side === 'north' ? b.z0 - 1 : b.z0,
      part: defaultPart('footing'),
    };
    push(`Footing (${side})`, p);
    if (dx || dz) break;
  }
  // 2. First open floor square over a footing, or upper floor square.
  for (const p of Object.values(all)) {
    if (p.kind === 'footing' && !all[`floor:0:${p.x}:${p.z}`]) {
      push(`Ground floor (${p.x},${p.z})`, { kind: 'floor', level: 0, x: p.x, z: p.z, part: defaultPart('floor') });
      break;
    }
  }
  // 3. Walls / door / window on first bare exterior ground edge.
  let foundEdge: { x: number; z: number; axis: Axis } | null = null;
  for (const [, p] of inOrder(all)) {
    if (p.kind !== 'floor' && p.kind !== 'footing') continue;
    for (const side of ['s', 'e', 'n', 'w'] as Side[]) {
      const e = edgeOf(p.x, p.z, side);
      const [[ax, az], [bx, bz]] = besideEdge(e.x, e.z, e.axis) as [[number, number], [number, number]];
      const hasA = !!all[`floor:${p.level}:${ax}:${az}`] || (p.level === 0 && !!all[`footing:0:${ax}:${az}`]);
      const hasB = !!all[`floor:${p.level}:${bx}:${bz}`] || (p.level === 0 && !!all[`footing:0:${bx}:${bz}`]);
      if (hasA !== hasB && !all[`wall:${p.level}:${e.x}:${e.z}:${e.axis}`]) {
        foundEdge = e;
        push(`Wall (${p.level},${e.x},${e.z})`, { kind: 'wall', level: p.level, x: e.x, z: e.z, axis: e.axis, part: defaultPart('wall') });
        push(`Door (${p.level},${e.x},${e.z})`, {
          kind: 'wall',
          level: p.level,
          x: e.x,
          z: e.z,
          axis: e.axis,
          opening: 'door',
          part: defaultPart('wall'),
        });
        push(`Window (${p.level},${e.x},${e.z})`, {
          kind: 'wall',
          level: p.level,
          x: e.x,
          z: e.z,
          axis: e.axis,
          opening: 'window',
          part: defaultPart('wall'),
        });
        push(`Low wall (${p.level},${e.x},${e.z})`, { kind: 'low', level: p.level, x: e.x, z: e.z, axis: e.axis, part: defaultPart('low') });
        break;
      }
    }
    if (foundEdge) break;
  }
  // 4. Offer a roof square over a ground floor square (explicitly shows cantPlace when walls aren't up yet).
  const firstFloor = Object.values(all).find((p) => p.kind === 'floor' && p.level === 0);
  if (firstFloor && !all[`roof:1:${firstFloor.x}:${firstFloor.z}`]) {
    push(`Flat roof (${firstFloor.x},${firstFloor.z})`, {
      kind: 'roof',
      level: 1,
      x: firstFloor.x,
      z: firstFloor.z,
      part: defaultPart('roof'),
    });
  }
  // 5. Offer a post on the first outer corner.
  push(`Post (0,${b.x0},${b.z0})`, { kind: 'post', level: 0, x: b.x0, z: b.z0, part: defaultPart('post') });
  // 6. Offer stairs on a free ground square, or ladder along an outer wall.
  if (firstFloor && !all[`stairs:0:${firstFloor.x}:${firstFloor.z}`] && !underFlight(firstFloor).some(([x, z]) => !!all[`floor:1:${x}:${z}`])) {
    push(`Stairs (${firstFloor.x},${firstFloor.z})`, {
      kind: 'stairs',
      level: 0,
      x: firstFloor.x,
      z: firstFloor.z,
      to: 'e',
      part: defaultPart('stairs'),
    });
  }
  if (foundEdge && !all[`ladder:0:${foundEdge.x}:${foundEdge.z}:${foundEdge.axis}`]) {
    push(`Ladder (${foundEdge.x},${foundEdge.z})`, {
      kind: 'ladder',
      level: 0,
      x: foundEdge.x,
      z: foundEdge.z,
      axis: foundEdge.axis,
      part: defaultPart('ladder'),
    });
  }
  return candidates.slice(0, limit).map((c) => ({
    key: frameId(c.piece),
    label: c.label,
    piece: c.piece,
    reason: canPlaceAt(game, h, c.piece),
  }));
}

export { STOREYS };

import {
  architectureForTradition,
  canPlaceAt,
  frameId,
  HOUSE_UNIT as UNIT,
  houseScaleTraditionOf,
  housesOf,
  isStandardTradition,
  lieOfHouse,
  PAINT_SWATCHES,
  paintPieceByHand,
  partBook,
  partsFor,
  pieceLabel,
  placePieceByHand,
  previewRemove,
  removePieceByHand,
  stepInfoFor,
  STOREY,
  STOREYS,
  toCome,
  wholeFrame,
  workPieceStep,
  worksOn,
  type ArchitectureMetrics,
  type BuildingPart,
  type Frame,
  type FrameKind,
  type House,
  type HouseSide,
  type Placed,
  type StepInfo,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { session } from '../session.svelte';
import { draftOutlineParts, houseStorey, piecePreviewParts, plinthOf } from './house-parts';
import type { PropPart } from './prop-parts';
import { recordWorldPosition, type WorldController } from './world-controller';

export type BuildMode = 'place' | 'work' | 'remove' | 'paint';

export interface BuildCursor {
  houseId: string;
  at: { x: number; z: number; groundY: number };
  targetId: string | null;
  piece: Placed | null;
  label: string;
  reason: string | null;
  stepInfo: StepInfo | null;
  falls: string[];
  /** World height of the plane used for pointer raycasting/unprojection. */
  worldY: number;
  /** Preview parts relative to `(at.x, at.groundY, at.z)`. */
  previewParts: PropPart[];
  /** Blueprint outline parts for `h.draft` relative to `(at.x, at.groundY, at.z)`. */
  draftParts: PropPart[];
  /** Stable key so 3D only rebuilds meshes when the preview changes. */
  previewKey: string;
}

const DIRS: readonly HouseSide[] = ['n', 'e', 's', 'w'];
const MODES: readonly BuildMode[] = ['place', 'work', 'remove', 'paint'];

const pieceCentre = (h: House, p: Placed, storeyH = STOREY): { x: number; z: number; y: number } => {
  const flat = (p.axis ?? 'x') === 'x';
  const gx =
    p.kind === 'post'
      ? p.x
      : p.kind === 'wall' || p.kind === 'low' || p.kind === 'beam' || p.kind === 'ladder'
        ? flat
          ? p.x + 0.5
          : p.x
        : p.x + 0.5;
  const gz =
    p.kind === 'post'
      ? p.z
      : p.kind === 'wall' || p.kind === 'low' || p.kind === 'beam' || p.kind === 'ladder'
        ? flat
          ? p.z
          : p.z + 0.5
        : p.z + 0.5;
  return { x: h.at.x + gx * UNIT, z: h.at.z + gz * UNIT, y: p.level * storeyH };
};

const archOfHouse = (game: Game, h: House): ArchitectureMetrics | undefined => {
  const trad = houseScaleTraditionOf(game.world, h);
  return isStandardTradition(trad) ? undefined : architectureForTradition(trad);
};

const motionOf = (m: string): 'gardening' | 'sawing' | 'hammering' => (m === 'digging' ? 'gardening' : m === 'sawing' ? 'sawing' : 'hammering');

/** Shared hands-on build mode state across 3D, 2.5D, 2D Side, and Top-Down views (keyboard, mouse, and touch). */
export class HouseBuildState {
  active = $state(false);
  houseId = $state<string | null>(null);
  mode = $state<BuildMode>('place');
  kind = $state<FrameKind>('wall');
  opening = $state<'none' | 'door' | 'window' | 'wide'>('none');
  partId = $state('');
  dir = $state<0 | 1 | 2 | 3>(0);
  pitched = $state(true);
  level = $state(0);
  swatch = $state('cream');
  cursor = $state.raw<BuildCursor | null>(null);
  notice = $state<string | null>(null);

  private pointer: { x: number; z: number } | null = null;
  private walkOrigin: { x: number; z: number } | null = null;
  private ctrl: WorldController | null = null;

  open(houseId: string, mode?: BuildMode, ctrl?: WorldController): void {
    const game = session.game;
    const h = game && housesOf(game.world)[houseId];
    if (!game || !h || !worksOn(game, game.player.id, h)) return;
    this.houseId = houseId;
    this.active = true;
    this.mode = mode ?? (Object.keys(h.draft).length ? 'work' : 'place');
    this.pointer = null;
    this.walkOrigin = null;
    this.notice = null;
    const c = ctrl ?? this.ctrl;
    if (c) {
      const me = c.getPlayer();
      const storeyH = houseStorey({ architecture: archOfHouse(game, h) });
      const relY = me.y - c.groundAt(me.x, me.z);
      this.level = Math.max(0, Math.min(STOREYS - 1, Math.floor(relY / storeyH)));
      this.walkOrigin = { x: me.x, z: me.z };
    }
    this.syncPart(game);
    if (c) this.update(c);
  }

  close(): void {
    this.active = false;
    this.cursor = null;
    this.pointer = null;
    this.notice = null;
  }

  setMode(mode: BuildMode): void {
    this.mode = mode;
    this.notice = null;
    const game = session.game;
    if (game) {
      if (this.kind === 'roof' && this.level < 1) this.level = 1;
      this.syncPart(game);
    }
    if (this.ctrl) this.update(this.ctrl);
  }

  setKind(kind: FrameKind, opening: 'none' | 'door' | 'window' | 'wide' = 'none'): void {
    this.kind = kind;
    this.opening = kind === 'wall' ? opening : 'none';
    if (kind === 'footing') this.level = 0;
    else if (kind === 'roof' && this.level < 1) this.level = 1;
    else if (kind !== 'roof' && this.level >= STOREYS) this.level = STOREYS - 1;
    const game = session.game;
    if (game) this.syncPart(game);
    if (this.ctrl) this.update(this.ctrl);
  }

  setPart(partId: string): void {
    this.partId = partId;
    if (this.ctrl) this.update(this.ctrl);
  }

  setLevel(level: number): void {
    const min = this.kind === 'roof' ? 1 : 0;
    const max = this.kind === 'footing' ? 0 : this.kind === 'roof' ? STOREYS : STOREYS - 1;
    this.level = Math.max(min, Math.min(max, level));
    if (this.ctrl) this.update(this.ctrl);
  }

  setSwatch(id: string): void {
    this.swatch = id;
    if (this.ctrl) this.update(this.ctrl);
  }

  togglePitched(): void {
    this.pitched = !this.pitched;
    if (this.ctrl) this.update(this.ctrl);
  }

  rotate(): void {
    this.dir = ((this.dir + 1) % 4) as 0 | 1 | 2 | 3;
    if (this.ctrl) this.update(this.ctrl);
  }

  setPointer(worldX: number, worldZ: number): void {
    this.pointer = { x: worldX, z: worldZ };
    const me = this.ctrl?.getPlayer();
    if (me) this.walkOrigin = { x: me.x, z: me.z };
    if (this.ctrl) this.update(this.ctrl);
  }

  /** Available kit parts for the currently selected piece kind. */
  partChoices(): BuildingPart[] {
    const game = session.game;
    if (!game) return [];
    const slot = this.kind === 'low' ? 'wall' : this.kind;
    return partsFor(game, slot);
  }

  private syncPart(game: Game): void {
    const slot = this.kind === 'low' ? 'wall' : this.kind;
    const list = partsFor(game, slot);
    if (!list.some((p) => p.id === this.partId)) this.partId = list[0]?.id ?? `${slot}.default`;
  }

  private snapPlace(h: House, wx: number, wz: number): Placed {
    const fx = (wx - h.at.x) / UNIT;
    const fz = (wz - h.at.z) / UNIT;
    const part = this.partId || `${this.kind}.default`;
    const side = DIRS[this.dir]!;
    const axis = this.dir % 2 === 0 ? 'x' : 'z';
    if (this.kind === 'post') return { kind: 'post', level: this.level, x: Math.round(fx), z: Math.round(fz), part };
    if (this.kind === 'wall' || this.kind === 'low' || this.kind === 'beam' || this.kind === 'ladder') {
      const gx = axis === 'x' ? Math.floor(fx) : Math.round(fx);
      const gz = axis === 'x' ? Math.round(fz) : Math.floor(fz);
      return {
        kind: this.kind,
        level: this.level,
        x: gx,
        z: gz,
        axis,
        ...(this.kind === 'wall' && this.opening !== 'none' ? { opening: this.opening } : {}),
        part,
      };
    }
    const gx = Math.floor(fx);
    const gz = Math.floor(fz);
    if (this.kind === 'stairs') return { kind: 'stairs', level: this.level, x: gx, z: gz, to: side, part };
    if (this.kind === 'roof') {
      if (!this.pitched) return { kind: 'roof', level: this.level, x: gx, z: gz, part };
      const all = wholeFrame(h);
      const prev = Object.values(all).find(
        (p) => p.kind === 'roof' && p.level === this.level && p.step !== undefined && p.to === side && Math.abs(p.x - gx) + Math.abs(p.z - gz) === 1,
      );
      let step = 0;
      if (prev && prev.step !== undefined) {
        const [dx, dz] = side === 'n' ? [0, -1] : side === 's' ? [0, 1] : side === 'e' ? [1, 0] : [-1, 0];
        step = Math.max(0, prev.step + (gx - prev.x) * dx + (gz - prev.z) * dz);
      }
      return { kind: 'roof', level: this.level, x: gx, z: gz, to: side, step, part };
    }
    return { kind: this.kind, level: this.kind === 'footing' ? 0 : this.level, x: gx, z: gz, part };
  }

  private nearestTarget(h: House, wx: number, wz: number, pool: Frame, preferLevel: number): { id: string; piece: Placed } | null {
    const entries = Object.entries(pool);
    if (!entries.length) return null;
    const score = (id: string, p: Placed, bonus: number) => {
      const c = pieceCentre(h, p);
      return Math.hypot(c.x - wx, c.z - wz) + bonus;
    };
    const sameLevel = entries.filter(([, p]) => p.level === preferLevel);
    const pickFrom = (list: [string, Placed][]) => list.map(([id, p]) => ({ id, piece: p, d: score(id, p, 0) })).sort((a, b) => a.d - b.d)[0] ?? null;
    const best = pickFrom(sameLevel);
    if (best && best.d <= 3.8) return { id: best.id, piece: best.piece };
    const any = pickFrom(entries);
    return any && any.d <= 4.5 ? { id: any.id, piece: any.piece } : null;
  }

  update(ctrl: WorldController): void {
    this.ctrl = ctrl;
    const game = session.game;
    if (!this.active || !game || !this.houseId) {
      if (this.cursor) this.cursor = null;
      return;
    }
    const h = housesOf(game.world)[this.houseId];
    if (!h || !worksOn(game, game.player.id, h)) {
      this.close();
      return;
    }
    const me = ctrl.getPlayer();
    if (this.walkOrigin && Math.hypot(me.x - this.walkOrigin.x, me.z - this.walkOrigin.z) > 0.35) {
      this.pointer = null;
      this.walkOrigin = { x: me.x, z: me.z };
    }
    const aim = this.pointer ?? { x: me.x + Math.sin(me.yawRad) * 2.2, z: me.z + Math.cos(me.yawRad) * 2.2 };
    const { low, high } = lieOfHouse(game.world, h);
    const fall = high - low;
    const base = plinthOf(fall);
    const architecture = archOfHouse(game, h);
    const storeyH = houseStorey({ architecture });
    const worldY = low + base + this.level * storeyH;

    let targetId: string | null = null;
    let piece: Placed | null = null;
    let label = '';
    let reason: string | null = null;
    let stepInfo: StepInfo | null = null;
    let falls: string[] = [];
    let color = '#22c55e';

    if (this.mode === 'place') {
      this.syncPart(game);
      piece = this.snapPlace(h, aim.x, aim.z);
      targetId = frameId(piece);
      label = pieceLabel(piece);
      reason = canPlaceAt(game, h, piece);
      color = reason ? '#ef4444' : '#22c55e';
    } else if (this.mode === 'work') {
      const target = this.nearestTarget(h, aim.x, aim.z, h.draft, this.level);
      const fallback =
        target ??
        (() => {
          const next = toCome(game, h).find((i) => i.kind === 'piece');
          return next && h.draft[next.id] ? { id: next.id, piece: h.draft[next.id]! } : null;
        })();
      if (fallback) {
        targetId = fallback.id;
        piece = fallback.piece;
        stepInfo = stepInfoFor(game, h, fallback.id, game.player.id);
        label = pieceLabel(fallback.piece);
        reason = stepInfo?.blocked ?? null;
        color = reason ? '#ef4444' : '#fbbf24';
      } else {
        label = 'No blueprint piece';
        reason = 'Place a piece first.';
      }
    } else if (this.mode === 'remove') {
      const all = wholeFrame(h);
      const target = this.nearestTarget(h, aim.x, aim.z, all, this.level);
      if (target) {
        const prev = previewRemove(game, h, target.id);
        targetId = target.id;
        piece = target.piece;
        falls = prev?.falls ?? [];
        label = `${pieceLabel(target.piece)}${prev?.built ? '' : ' (plan)'}`;
        color = '#ef4444';
      } else {
        label = 'Aim at a piece';
        reason = 'No piece in reach.';
      }
    } else if (this.mode === 'paint') {
      const all = wholeFrame(h);
      const target = this.nearestTarget(h, aim.x, aim.z, all, this.level);
      if (target) {
        targetId = target.id;
        piece = target.piece;
        label = pieceLabel(target.piece);
        const sw = PAINT_SWATCHES.find((s) => s.id === this.swatch);
        color = sw?.c ?? '#cbd5e1';
      } else {
        label = 'Aim at a piece';
        reason = 'No piece in reach.';
      }
    }

    const previewParts = piece ? piecePreviewParts(piece, fall, color, architecture) : [];
    const draftParts = draftOutlineParts(h, fall, this.mode === 'work' ? (targetId ?? undefined) : undefined, architecture);
    const draftKey = Object.keys(h.draft).sort().join(',');
    const previewKey = [this.houseId, this.mode, targetId ?? '', color, piece?.opening ?? '', piece?.to ?? '', piece?.step ?? '', draftKey].join('|');

    if (
      this.cursor?.previewKey === previewKey &&
      this.cursor.reason === reason &&
      this.cursor.stepInfo?.stepIndex === stepInfo?.stepIndex &&
      this.cursor.stepInfo?.progress === stepInfo?.progress &&
      this.cursor.falls.length === falls.length
    ) {
      return;
    }
    this.cursor = {
      houseId: h.id,
      at: { x: h.at.x, z: h.at.z, groundY: low },
      targetId,
      piece,
      label,
      reason,
      stepInfo,
      falls,
      worldY,
      previewParts,
      draftParts,
      previewKey,
    };
  }

  act(ctrl?: WorldController): void {
    const c = ctrl ?? this.ctrl;
    const cur = this.cursor;
    const game = session.game;
    if (!this.active || !cur || !game) return;
    if (this.mode === 'place' && cur.piece) {
      const piece = cur.piece;
      const box: { res: ReturnType<typeof placePieceByHand> | null } = { res: null };
      session.mutate((g) => {
        const r = placePieceByHand(g, g.player.id, cur.houseId, piece);
        box.res = r;
        if (r.ok) recordWorldPosition(g);
      });
      this.notice = box.res && !box.res.ok ? box.res.reason : `Outlined ${cur.label}.`;
    } else if (this.mode === 'work' && cur.targetId) {
      const tid = cur.targetId;
      const box: { res: ReturnType<typeof workPieceStep> | null } = { res: null };
      session.mutate((g) => {
        const r = workPieceStep(g, g.player.id, cur.houseId, tid);
        box.res = r;
        if (r.ok) recordWorldPosition(g);
      });
      const res = box.res;
      if (res?.ok && c && cur.piece) {
        const h = housesOf(game.world)[cur.houseId];
        if (h) {
          const at = pieceCentre(h, cur.piece);
          c.workAt(at.x, at.z, motionOf(res.motion), 1.4);
        }
      }
      this.notice = res ? (res.ok ? res.message : res.reason) : null;
    } else if (this.mode === 'remove' && cur.targetId) {
      const tid = cur.targetId;
      const box: { res: ReturnType<typeof removePieceByHand> | null } = { res: null };
      session.mutate((g) => {
        const r = removePieceByHand(g, g.player.id, cur.houseId, tid);
        box.res = r;
        if (r.ok) recordWorldPosition(g);
      });
      const res = box.res;
      this.notice = res ? (res.ok ? `Removed ${cur.label}${res.removed.length > 1 ? ` (${res.removed.length - 1} fell)` : ''}.` : res.reason) : null;
    } else if (this.mode === 'paint' && cur.targetId) {
      const tid = cur.targetId;
      const sw = PAINT_SWATCHES.find((s) => s.id === this.swatch);
      const box: { res: ReturnType<typeof paintPieceByHand> | null } = { res: null };
      session.mutate((g) => {
        const r = paintPieceByHand(g, g.player.id, cur.houseId, tid, sw?.c);
        box.res = r;
        if (r.ok) recordWorldPosition(g);
      });
      const res = box.res;
      this.notice = res ? (res.ok ? `Painted ${cur.label} ${sw?.label.toLowerCase() ?? ''}.` : res.reason) : null;
    }
    if (c) this.update(c);
  }

  press(e: KeyboardEvent, ctrl?: WorldController): boolean {
    if (!this.active) return false;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      e.preventDefault();
      this.close();
      return true;
    }
    if (k === 'r') {
      e.preventDefault();
      this.rotate();
      return true;
    }
    if (k === 'g' || k === 'enter') {
      e.preventDefault();
      if (!e.repeat) this.act(ctrl);
      return true;
    }
    if (k === '[') {
      e.preventDefault();
      this.setLevel(this.level - 1);
      return true;
    }
    if (k === ']') {
      e.preventDefault();
      this.setLevel(this.level + 1);
      return true;
    }
    if (k === 'tab') {
      e.preventDefault();
      const idx = MODES.indexOf(this.mode);
      this.setMode(MODES[(idx + (e.shiftKey ? MODES.length - 1 : 1)) % MODES.length]!);
      return true;
    }
    return false;
  }
}

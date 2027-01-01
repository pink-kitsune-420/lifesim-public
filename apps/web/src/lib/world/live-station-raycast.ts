// Direct in-world 3D/2.5D raycastable station props & 2D Side canvas hotspots for live stations.
// Zero idle triangles: 3D meshes are constructed ONLY while a live station session is active and disposed cleanly on exit.
// Zero `game.rng` mutation.

import * as THREE from 'three';
import {
  carriedPlateOf,
  closetGarmentsOf,
  dishwareStateOf,
  fridgeShelvesOf,
  homeLiveOf,
  kitchenLiveOf,
  plateKitchenMeal,
  roomClutterOf,
  setCouchProp,
  stepBedLive,
  stepGroomingLive,
  stepKitchenPrep,
  stepKitchenStove,
  stepLaundryLive,
  stepSinkDishwashLive,
  stepTidyLive,
  stepCafeBarLive,
  stepDeskLive,
  stepWorkoutLive,
  stepWorkstationLive,
  tabletopSessionForActor,
  takePlatedBite,
  toggleFridgePick,
  wearClosetItem,
  workLiveOf,
  type CardCensorStyle,
  type CarriedPlateState,
  type CouchPropKind,
  type HomeLiveState,
  type KitchenLiveState,
  type LiveInteractionSession,
  type WorkLiveState,
} from '@lifesim/bundled';
import { SLOTS, type Game, type PanelBlock } from '@lifesim/engine';
import type { Perch } from './perches';

export interface LivePickPayload {
  kind:
    | 'board-square'
    | 'card-peek'
    | 'kitchen-chop'
    | 'kitchen-mix'
    | 'kitchen-rinse'
    | 'kitchen-season'
    | 'kitchen-stir'
    | 'kitchen-oven-door'
    | 'kitchen-plate'
    | 'kitchen-bite'
    | 'kitchen-wash-step'
    | 'kitchen-dry-rack'
    | 'fridge-pick'
    | 'home-bed-step'
    | 'home-groom-step'
    | 'home-wardrobe-pick'
    | 'home-laundry-step'
    | 'home-tidy-sweep'
    | 'home-couch-prop'
    | 'work-craft-step'
    | 'work-cafe-step'
    | 'work-desk-step'
    | 'work-train-step';
  index?: number;
  itemId?: string;
  seasoningId?: string;
  label: string;
}

export interface LivePickResult {
  payload: LivePickPayload;
  label: string;
  run: (game: Game, perform: (key: string) => unknown, onPeek?: () => void) => void;
}

export interface StationHotspot2D {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  payload: LivePickPayload;
}

const CENSOR_BACK_HEX: Record<CardCensorStyle, number> = {
  'classic-back': 0x244c72,
  'pixel-blur': 0x64748b,
  'frosted-bar': 0x94a3b8,
  'custom-pack': 0x4c1d95,
};

function boardBlockOf(game: Game): Extract<PanelBlock, { type: 'board' }> | null {
  const panels = game.panels(SLOTS.dialog, { viewer: game.world.playerId });
  for (const p of panels) {
    for (const b of p.blocks) {
      if (b.type === 'board') return b;
    }
  }
  return null;
}

function disposeGroup(group: THREE.Group): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geos.add(obj.geometry);
      if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
      else mats.add(obj.material);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  group.clear();
}

export class LiveStation3DProps {
  readonly group = new THREE.Group();
  readonly stepStoolGroup = new THREE.Group();
  readonly carriedPlateGroup = new THREE.Group();
  private pickables: THREE.Object3D[] = [];
  private signature = '';
  private stoolSig = '';
  private carriedSig = '';
  private selectedSquare: number | null = null;

  constructor() {
    this.group.name = 'live-station-3d-props';
    this.stepStoolGroup.name = 'live-step-stool-3d';
    this.carriedPlateGroup.name = 'live-carried-plate-3d';
  }

  get active(): boolean {
    return this.pickables.length > 0;
  }

  clearSelection(): void {
    this.selectedSquare = null;
    this.signature = '';
  }

  private syncStepStool(scene: THREE.Scene, at: { x: number; y: number; z: number; liftM: number } | null | undefined): void {
    if (!at || at.liftM <= 0.02) {
      if (this.stepStoolGroup.parent) scene.remove(this.stepStoolGroup);
      if (this.stoolSig) {
        disposeGroup(this.stepStoolGroup);
        this.stoolSig = '';
      }
      return;
    }
    if (!this.stepStoolGroup.parent) scene.add(this.stepStoolGroup);
    this.stepStoolGroup.position.set(at.x, at.y, at.z);
    const sig = at.liftM.toFixed(2);
    if (sig === this.stoolSig) return;
    this.stoolSig = sig;
    disposeGroup(this.stepStoolGroup);
    const h = at.liftM;
    const w = 0.44;
    const d = 0.34;
    const oak = new THREE.MeshStandardMaterial({ color: 0xb9854f, roughness: 0.72 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.78 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.036, d), oak);
    top.position.set(0, h - 0.018, 0);
    this.stepStoolGroup.add(top);
    const legGeo = new THREE.BoxGeometry(0.042, Math.max(0.06, h - 0.03), 0.042);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(sx * (w / 2 - 0.04), (h - 0.03) / 2, sz * (d / 2 - 0.04));
        this.stepStoolGroup.add(leg);
      }
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.026, 0.032), legMat);
    bar.position.set(0, h * 0.42, 0);
    this.stepStoolGroup.add(bar);
  }

  private syncCarriedPlate(
    scene: THREE.Scene,
    worldPos: { x: number; y: number; z: number; yawRad: number },
    carried: CarriedPlateState | null,
    isChibi = false,
  ): void {
    if (!carried || carried.setDownAt) {
      if (this.carriedPlateGroup.parent) scene.remove(this.carriedPlateGroup);
      if (this.carriedSig) {
        disposeGroup(this.carriedPlateGroup);
        this.carriedSig = '';
      }
      return;
    }
    if (!this.carriedPlateGroup.parent) scene.add(this.carriedPlateGroup);
    const ahead = isChibi ? 0.28 : 0.36;
    const fx = Math.sin(worldPos.yawRad) * ahead;
    const fz = Math.cos(worldPos.yawRad) * ahead;
    this.carriedPlateGroup.position.set(worldPos.x + fx, worldPos.y + (isChibi ? 0.62 : 0.94), worldPos.z + fz);
    this.carriedPlateGroup.rotation.y = worldPos.yawRad;
    const sig = carried.ateFromPan ? 'pan' : carried.meal.qualityKind;
    if (sig === this.carriedSig) return;
    this.carriedSig = sig;
    disposeGroup(this.carriedPlateGroup);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.115, 0.024, 18),
      new THREE.MeshStandardMaterial({ color: carried.ateFromPan ? 0x334155 : 0xf8fafc, roughness: 0.35 }),
    );
    const foodColor =
      carried.meal.qualityKind === 'burnt'
        ? 0x292524
        : carried.meal.qualityKind === 'spiced-feast'
          ? 0xd97706
          : carried.meal.qualityKind === 'raw'
            ? 0xfca5a5
            : 0xf59e0b;
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), new THREE.MeshStandardMaterial({ color: foodColor, roughness: 0.55 }));
    food.scale.set(1.25, 0.52, 1.0);
    food.position.set(0, 0.026, 0);
    this.carriedPlateGroup.add(plate, food);
  }

  sync(
    scene: THREE.Scene,
    game: Game | null,
    live: LiveInteractionSession | null,
    worldPos: { x: number; y: number; z: number; yawRad: number },
    opts?: {
      censorStyle?: CardCensorStyle;
      censorActive?: boolean;
      perch?: Perch | null;
      approaching?: boolean;
      stepStoolAt?: { x: number; y: number; z: number; liftM: number } | null;
      carriedPlate?: CarriedPlateState | null;
      isChibi?: boolean;
    },
  ): void {
    const activeCarried = opts?.carriedPlate !== undefined ? opts.carriedPlate : game ? carriedPlateOf(game.world, game.player.id) : null;
    this.syncCarriedPlate(scene, worldPos, activeCarried, Boolean(opts?.isChibi));
    this.syncStepStool(scene, opts?.approaching ? null : opts?.stepStoolAt);
    const kEarly = game ? kitchenLiveOf(game.world, game.player.id) : null;
    if (!game || !live || opts?.approaching || kEarly?.stage === 'picker') {
      if (this.group.parent) scene.remove(this.group);
      if (this.signature) {
        disposeGroup(this.group);
        this.pickables = [];
        this.signature = '';
        this.selectedSquare = null;
      }
      return;
    }

    if (!this.group.parent) scene.add(this.group);
    const perchOn = opts?.perch?.on ?? null;
    let snappedTurns = 0;
    let frontW = 0.76;
    let frontHalfD = 0.35;
    if (perchOn) {
      const dx = worldPos.x - perchOn.foot.x;
      const dz = worldPos.z - perchOn.foot.z;
      const askew = perchOn.yaw - (perchOn.turns * Math.PI) / 2;
      snappedTurns =
        Math.hypot(dx, dz) >= 0.12 ? ((Math.round((Math.atan2(dx, dz) - askew) / (Math.PI / 2)) % 4) + 4) % 4 : ((perchOn.turns % 4) + 4) % 4;
      frontW = snappedTurns % 2 ? perchOn.foot.d : perchOn.foot.w;
      frontHalfD = (snappedTurns % 2 ? perchOn.foot.w : perchOn.foot.d) / 2;
      this.group.position.set(perchOn.foot.x, worldPos.y, perchOn.foot.z);
      this.group.rotation.y = (snappedTurns * Math.PI) / 2 + askew;
    } else {
      const fx = Math.sin(worldPos.yawRad) * 0.88;
      const fz = Math.cos(worldPos.yawRad) * 0.88;
      this.group.position.set(live.x || worldPos.x + fx, worldPos.y, live.z || worldPos.z + fz);
      this.group.rotation.y = live.yaw ?? worldPos.yawRad;
    }

    const tt = tabletopSessionForActor(game.world, game.player.id);
    const kState = kitchenLiveOf(game.world, game.player.id);
    const hState = homeLiveOf(game.world, game.player.id);
    const wState = workLiveOf(game.world, game.player.id);
    const board = tt && (tt.gameKind === 'chess' || tt.gameKind === 'checkers' || tt.gameKind === 'custom-board') ? boardBlockOf(game) : null;
    const censorStyle = opts?.censorStyle ?? 'classic-back';
    const hasPerch = perchOn ? 1 : 0;
    const shelfCount = kState?.stage === 'fridge' ? fridgeShelvesOf(game, game.player.id).length : 0;
    const nextSig = board
      ? `b:${hasPerch}:${tt!.gameId}:${board.cells.map((c) => c.mark).join('')}:${this.selectedSquare ?? -1}:${board.forced ?? -1}`
      : tt
        ? `c:${hasPerch}:${tt.gameKind}:${tt.moveCount}:${censorStyle}:${opts?.censorActive ? 1 : 0}`
        : kState
          ? `k:${hasPerch}:${snappedTurns}:${kState.stage}:${kState.sinkState?.step ?? ''}:${kState.sinkState?.waterFilled ? 1 : 0}:${kState.sinkState?.washedCount ?? 0}:${kState.stage === 'sink' ? `${dishwareStateOf(game.world, kState.placeId).dirtyQueue?.length ?? 0}:${dishwareStateOf(game.world, kState.placeId).dryingPlates}` : ''}:${kState.cookingStyle ?? ''}:${kState.gatherIndex ?? 0}:${kState.miseEnPlaceReady ? 1 : 0}:${kState.counterMessLevel ?? 0}:${kState.midCookDash?.active ? 1 : 0}:${kState.prepMethod ?? ''}:${kState.cookMethod ?? ''}:${kState.ovenDoorOpen ? 1 : 0}:${kState.panScorched ? 1 : 0}:${kState.rinsed ? 1 : 0}:${kState.mixed ? 1 : 0}:${kState.chopsDone}:${kState.donenessPct}:${kState.pickedItems.join(',')}:${kState.seasoningIds.join(',')}:${shelfCount}`
          : hState
            ? `h:${hasPerch}:${snappedTurns}:${hState.domain}:${hState.step}:${hState.restPose ?? ''}:${hState.blanketOn ? 1 : 0}:${hState.bedAttire ?? ''}:${hState.doorOpen ? 1 : 0}:${hState.groomingActivity ?? ''}:${hState.laundryStage ?? ''}:${hState.couchProp ?? ''}:${hState.domain === 'tidy' ? roomClutterOf(game.world, hState.placeId, hState.roomId) : 0}:${hState.heldGarmentId ?? ''}`
            : wState
              ? `w:${hasPerch}:${snappedTurns}:${wState.domain}:${wState.step}:${wState.playMode}:${wState.workstationDefId ?? ''}:${wState.cafeMode ?? ''}:${wState.deskMode ?? ''}:${wState.workoutMode ?? ''}:${wState.stockStaged ? 1 : 0}`
              : `s:${hasPerch}:${live.stationKind}:${live.stepIndex}`;

    if (nextSig === this.signature) return;
    this.signature = nextSig;
    disposeGroup(this.group);
    this.pickables = [];

    const surfaceY = perchOn ? perchOn.surface : 0.78;
    const needsPedestal =
      !perchOn &&
      (Boolean(board) ||
        Boolean(tt) ||
        Boolean(
          hState &&
          hState.domain === 'grooming' &&
          hState.groomingActivity !== 'shower' &&
          hState.groomingActivity !== 'bath' &&
          hState.groomingActivity !== 'toilet',
        ) ||
        Boolean(wState && (wState.domain === 'cafe-bar' || wState.domain === 'desk')));
    if (needsPedestal) {
      this.addGroundedPedestal(surfaceY, Boolean(tt || board) ? 0.82 : 0.74, Boolean(tt || board) ? 0.62 : 0.5);
    }
    if (board) {
      this.buildInteractiveBoard(board, surfaceY);
    } else if (tt) {
      this.buildCardTable(surfaceY, censorStyle);
    } else if (kState) {
      this.buildKitchenProps(game, kState, surfaceY, Boolean(perchOn), frontW, frontHalfD);
    } else if (hState) {
      this.buildHomeProps(game, hState, surfaceY, Boolean(perchOn), frontW, frontHalfD);
    } else if (wState) {
      this.buildWorkProps(wState, surfaceY, Boolean(perchOn));
    }
  }

  private addGroundedPedestal(surfaceY: number, w: number, d: number): void {
    const legH = Math.max(0.2, surfaceY - 0.04);
    const wood = new THREE.MeshStandardMaterial({ color: 0x5d4029, roughness: 0.78 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.82 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), wood);
    top.position.set(0, surfaceY - 0.0225, 0);
    this.group.add(top);
    const legGeo = new THREE.BoxGeometry(0.055, legH, 0.055);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(sx * (w / 2 - 0.07), legH / 2, sz * (d / 2 - 0.07));
        this.group.add(leg);
      }
    }
  }

  private buildInteractiveBoard(board: Extract<PanelBlock, { type: 'board' }>, surfaceY: number): void {
    const cols = Math.max(1, board.columns || 8);
    const rows = Math.ceil(board.cells.length / cols);
    const boardSize = 0.54;
    const tile = boardSize / Math.max(cols, rows);
    const origin = board.forced ?? this.selectedSquare;
    const destSet = new Set(board.moves.filter((m) => m.from === origin).map((m) => m.to));
    const movableSet = new Set(board.moves.map((m) => m.from));

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(boardSize + 0.06, 0.028, boardSize + 0.06),
      new THREE.MeshStandardMaterial({ color: 0x5d3d26, roughness: 0.72 }),
    );
    frame.position.y = surfaceY;
    this.group.add(frame);

    const tileGeo = new THREE.BoxGeometry(tile * 0.96, 0.012, tile * 0.96);
    // Distinct recognizable 3D silhouettes for Chess pieces & Checker discs (zero idle tris — disposed when idle).
    const pawnStemGeo = new THREE.CylinderGeometry(tile * 0.14, tile * 0.28, tile * 0.48, 12);
    const pawnHeadGeo = new THREE.SphereGeometry(tile * 0.18, 10, 8);
    const rookColGeo = new THREE.CylinderGeometry(tile * 0.24, tile * 0.3, tile * 0.64, 10);
    const rookCapGeo = new THREE.CylinderGeometry(tile * 0.28, tile * 0.26, tile * 0.18, 8);
    const knightBaseGeo = new THREE.CylinderGeometry(tile * 0.2, tile * 0.3, tile * 0.44, 10);
    const knightHeadGeo = new THREE.BoxGeometry(tile * 0.22, tile * 0.32, tile * 0.44);
    const bishopColGeo = new THREE.CylinderGeometry(tile * 0.15, tile * 0.29, tile * 0.72, 12);
    const bishopTipGeo = new THREE.ConeGeometry(tile * 0.2, tile * 0.32, 10);
    const royalColGeo = new THREE.CylinderGeometry(tile * 0.17, tile * 0.32, tile * 0.88, 12);
    const queenCrownGeo = new THREE.TorusGeometry(tile * 0.19, tile * 0.055, 6, 12);
    const orbGeo = new THREE.SphereGeometry(tile * 0.14, 10, 8);
    const crossVGeo = new THREE.BoxGeometry(tile * 0.08, tile * 0.28, tile * 0.08);
    const crossHGeo = new THREE.BoxGeometry(tile * 0.22, tile * 0.075, tile * 0.08);
    const checkerGeo = new THREE.CylinderGeometry(tile * 0.34, tile * 0.36, tile * 0.16, 16);

    const lightMat = new THREE.MeshStandardMaterial({ color: 0xebd9b8, roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x8f7154, roughness: 0.65 });
    const legalMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x15803d, emissiveIntensity: 0.55, roughness: 0.4 });
    const activeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.55, roughness: 0.4 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.08 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.12 });

    const classifyPiece = (label: string, mark: string): 'pawn' | 'rook' | 'knight' | 'bishop' | 'queen' | 'king' | 'checker-king' | 'checker' => {
      const l = label.toLowerCase();
      if (l.includes('checker') || l.includes('draught') || mark === '●' || (mark === '♛' && l.includes('king'))) {
        if (l.includes('checker') || l.includes('draught')) return l.includes('king') ? 'checker-king' : 'checker';
      }
      if (l.includes('pawn') || mark === '♟' || mark === '♙') return 'pawn';
      if (l.includes('rook') || mark === '♜' || mark === '♖') return 'rook';
      if (l.includes('knight') || mark === '♞' || mark === '♘') return 'knight';
      if (l.includes('bishop') || mark === '♝' || mark === '♗') return 'bishop';
      if (l.includes('queen') || mark === '♛' || mark === '♕') return 'queen';
      if (l.includes('king') || mark === '♚' || mark === '♔') return 'king';
      return 'pawn';
    };

    for (let i = 0; i < board.cells.length; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cell = board.cells[i]!;
      const x = (c - (cols - 1) / 2) * tile;
      const z = (r - (rows - 1) / 2) * tile;
      const isDark = (r + c) % 2 === 1;
      const mat = origin === i ? activeMat : destSet.has(i) ? legalMat : isDark ? darkMat : lightMat;
      const sq = new THREE.Mesh(tileGeo, mat);
      sq.position.set(x, surfaceY + 0.018, z);
      const canClick = movableSet.has(i) || destSet.has(i);
      if (canClick) {
        sq.userData.livePick = {
          kind: 'board-square',
          index: i,
          label: cell.label || `Square ${i + 1}`,
        } satisfies LivePickPayload;
        this.pickables.push(sq);
      }
      this.group.add(sq);

      if (cell.mark && cell.mark.trim()) {
        const pm = cell.side === 1 ? whiteMat : blackMat;
        const kind = classifyPiece(cell.label ?? '', cell.mark);
        const y0 = surfaceY + 0.024;
        const parts: THREE.Mesh[] = [];
        if (kind === 'checker' || kind === 'checker-king') {
          const disc = new THREE.Mesh(checkerGeo, pm);
          disc.position.set(x, y0 + tile * 0.08, z);
          parts.push(disc);
          if (kind === 'checker-king') {
            const topDisc = new THREE.Mesh(checkerGeo, pm);
            topDisc.position.set(x, y0 + tile * 0.25, z);
            parts.push(topDisc);
          }
        } else if (kind === 'rook') {
          const colM = new THREE.Mesh(rookColGeo, pm);
          colM.position.set(x, y0 + tile * 0.32, z);
          const capM = new THREE.Mesh(rookCapGeo, pm);
          capM.position.set(x, y0 + tile * 0.72, z);
          parts.push(colM, capM);
        } else if (kind === 'knight') {
          const baseM = new THREE.Mesh(knightBaseGeo, pm);
          baseM.position.set(x, y0 + tile * 0.22, z);
          const headM = new THREE.Mesh(knightHeadGeo, pm);
          headM.position.set(x, y0 + tile * 0.56, z + (cell.side === 1 ? -tile * 0.08 : tile * 0.08));
          headM.rotation.x = cell.side === 1 ? -0.35 : 0.35;
          parts.push(baseM, headM);
        } else if (kind === 'bishop') {
          const colM = new THREE.Mesh(bishopColGeo, pm);
          colM.position.set(x, y0 + tile * 0.36, z);
          const tipM = new THREE.Mesh(bishopTipGeo, pm);
          tipM.position.set(x, y0 + tile * 0.86, z);
          parts.push(colM, tipM);
        } else if (kind === 'queen') {
          const colM = new THREE.Mesh(royalColGeo, pm);
          colM.position.set(x, y0 + tile * 0.44, z);
          const crownM = new THREE.Mesh(queenCrownGeo, pm);
          crownM.rotation.x = Math.PI / 2;
          crownM.position.set(x, y0 + tile * 0.9, z);
          const orbM = new THREE.Mesh(orbGeo, pm);
          orbM.position.set(x, y0 + tile * 1.02, z);
          parts.push(colM, crownM, orbM);
        } else if (kind === 'king') {
          const colM = new THREE.Mesh(royalColGeo, pm);
          colM.position.set(x, y0 + tile * 0.44, z);
          const cv = new THREE.Mesh(crossVGeo, pm);
          cv.position.set(x, y0 + tile * 1.04, z);
          const ch = new THREE.Mesh(crossHGeo, pm);
          ch.position.set(x, y0 + tile * 1.08, z);
          parts.push(colM, cv, ch);
        } else {
          const stem = new THREE.Mesh(pawnStemGeo, pm);
          stem.position.set(x, y0 + tile * 0.24, z);
          const head = new THREE.Mesh(pawnHeadGeo, pm);
          head.position.set(x, y0 + tile * 0.56, z);
          parts.push(stem, head);
        }
        for (const p of parts) {
          if (canClick) {
            p.userData.livePick = sq.userData.livePick;
            this.pickables.push(p);
          }
          this.group.add(p);
        }
      }
    }
  }

  private buildCardTable(surfaceY: number, censorStyle: CardCensorStyle): void {
    // Framed wooden card table with emerald felt inlay, community card slots, chip stacks, opponent backs & local card fan
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.032, 0.52), new THREE.MeshStandardMaterial({ color: 0x5c3820, roughness: 0.7 }));
    frame.position.y = surfaceY - 0.004;
    const felt = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.018, 0.44), new THREE.MeshStandardMaterial({ color: 0x165142, roughness: 0.92 }));
    felt.position.y = surfaceY + 0.012;
    this.group.add(frame, felt);

    // 5 subtle community card slot outlines in the center of the felt
    const slotGeo = new THREE.BoxGeometry(0.068, 0.004, 0.098);
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x226856, roughness: 0.85 });
    for (let i = 0; i < 5; i++) {
      const slot = new THREE.Mesh(slotGeo, slotMat);
      slot.position.set(-0.16 + i * 0.08, surfaceY + 0.022, -0.01);
      this.group.add(slot);
    }

    // Pot chip stacks beside community slots
    const chipGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.007, 12);
    const chipColors = [0xdc2626, 0x2563eb, 0xf59e0b];
    chipColors.forEach((hex, stack) => {
      const cm = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.15 });
      for (let h = 0; h < 4 - stack; h++) {
        const chip = new THREE.Mesh(chipGeo, cm);
        chip.position.set(-0.26 + stack * 0.052, surfaceY + 0.025 + h * 0.008, 0.09);
        this.group.add(chip);
      }
    });

    const cardGeo = new THREE.BoxGeometry(0.085, 0.008, 0.12);
    const backMat = new THREE.MeshStandardMaterial({ color: CENSOR_BACK_HEX[censorStyle] ?? 0x244c72, roughness: 0.45 });
    const faceMat = new THREE.MeshStandardMaterial({ color: 0xfffdf5, roughness: 0.4 });

    // Opponent hole-card stack (always face-down/censored in-world!)
    for (let i = 0; i < 2; i++) {
      const card = new THREE.Mesh(cardGeo, backMat);
      card.position.set(-0.045 + i * 0.09, surfaceY + 0.025 + i * 0.003, -0.14);
      card.rotation.y = (i - 0.5) * 0.18;
      this.group.add(card);
    }

    // Local clickable tilted card fan for Hold-to-Peek
    for (let i = 0; i < 2; i++) {
      const card = new THREE.Mesh(cardGeo, i === 0 ? faceMat : backMat);
      card.position.set(-0.035 + i * 0.068, surfaceY + 0.082, 0.175);
      card.rotation.x = -0.78;
      card.rotation.z = (i - 0.5) * -0.22;
      card.userData.livePick = { kind: 'card-peek', label: 'Peek held cards (Space)' } satisfies LivePickPayload;
      this.pickables.push(card);
      this.group.add(card);
    }
  }

  private buildKitchenProps(game: Game, kState: KitchenLiveState, surfaceY: number, hasPerch: boolean, frontW: number, frontHalfD: number): void {
    const addHotspot = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, payload: LivePickPayload, emissive = 0.14) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, roughness: 0.45 }));
      mesh.position.set(x, y, z);
      mesh.userData.livePick = payload;
      this.pickables.push(mesh);
      this.group.add(mesh);
    };
    const stage = kState.stage;
    if (stage === 'gather') {
      const step = kState.gatherSteps?.[kState.gatherIndex ?? 0];
      if (hasPerch && step?.isCold) {
        const innerW = Math.min(0.56, Math.max(0.4, frontW - 0.18));
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(innerW, 0.04, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0xbae6fd, emissiveIntensity: 0.75 }),
        );
        led.position.set(0, 1.56, -0.06);
        this.group.add(led);
        step.itemIds.slice(0, 4).forEach((_, i) => {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.11, 0.12, 0.11),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8 + ((i * 0x221100) & 0x777777), roughness: 0.45 }),
          );
          box.position.set(-0.14 + (i % 2) * 0.22, i < 2 ? 1.05 : 1.32, -0.08);
          this.group.add(box);
        });
      } else {
        const items = step?.itemIds ?? kState.pickedItems;
        const neat = kState.cookingStyle === 'mise-en-place';
        items.slice(0, 5).forEach((_, i) => {
          const bowl = new THREE.Mesh(
            new THREE.CylinderGeometry(0.052, 0.04, 0.045, 12),
            new THREE.MeshStandardMaterial({ color: neat ? 0xf8fafc : 0xe2e8f0, roughness: 0.42 }),
          );
          const x = neat ? -0.18 + i * 0.095 : -0.16 + ((i * 37) % 34) / 100;
          const z = neat ? -0.12 : -0.08 + (i % 2) * 0.11;
          bowl.position.set(x, surfaceY + 0.025, z);
          this.group.add(bowl);
        });
      }
      return;
    }
    if (!hasPerch && stage === 'stove') {
      // Bare room / wilderness fallback: flat ground hearth stone instead of spawning a fake brown table
      const stone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.36, 0.05, 12),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 }),
      );
      stone.position.set(0, 0.025, 0);
      this.group.add(stone);
      surfaceY = 0.05;
    }
    if ((stage === 'prep' || stage === 'stove') && kState.miseEnPlaceReady) {
      for (let i = 0; i < 3; i++) {
        const bowl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.048, 0.036, 0.038, 12),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
        );
        const fill = new THREE.Mesh(
          new THREE.CylinderGeometry(0.038, 0.034, 0.012, 10),
          new THREE.MeshStandardMaterial({ color: [0x22c55e, 0xf59e0b, 0xef4444][i]!, roughness: 0.5 }),
        );
        bowl.position.set(-0.2 + i * 0.12, surfaceY + 0.02, -0.18);
        fill.position.set(-0.2 + i * 0.12, surfaceY + 0.04, -0.18);
        this.group.add(bowl, fill);
      }
    }
    const mess = kState.counterMessLevel ?? 0;
    if ((stage === 'prep' || stage === 'stove') && mess > 0) {
      const crumbMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 });
      const count = Math.min(9, mess * 3);
      for (let i = 0; i < count; i++) {
        const crumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 0.02), crumbMat);
        const ang = i * 2.1;
        const rad = 0.09 + (i % 3) * 0.085;
        crumb.position.set(Math.cos(ang) * rad, surfaceY + 0.008, Math.sin(ang) * rad * 0.65);
        crumb.rotation.y = ang;
        this.group.add(crumb);
      }
    }
    if (stage === 'fridge') {
      if (hasPerch) {
        // Real refrigerator cavity is HOLLOW and its real door swings open in StreetScene / BuiltRoom!
        // Place only a warm interior LED liner + clickable items PHYSICALLY INSIDE the recessed shelves (z < 0).
        const innerW = Math.min(0.56, Math.max(0.4, frontW - 0.18));
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(innerW, 0.04, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xfefce8, emissive: 0xfef3c7, emissiveIntensity: 0.72, roughness: 0.4 }),
        );
        led.position.set(0, 1.69, 0.04);
        this.group.add(led);

        const shelfYs = [0.985, 1.345];
        const shelves = fridgeShelvesOf(game, game.player.id).slice(0, 6);
        shelves.forEach((item, idx) => {
          const row = idx < 3 ? 0 : 1;
          const col = idx % 3;
          const sy = shelfYs[row]!;
          const x = -0.15 + col * 0.15;
          const picked = kState.pickedItems.includes(item.itemId);
          const rawHex = Number.parseInt(item.colorHex.replace('#', ''), 16) || 0x93c5fd;
          const color = picked ? 0xfbbf24 : rawHex;
          const geo = idx % 2 === 0 ? new THREE.CylinderGeometry(0.044, 0.048, 0.14, 12) : new THREE.BoxGeometry(0.092, 0.13, 0.085);
          addHotspot(
            geo,
            color,
            x,
            sy + 0.072,
            0.08,
            {
              kind: 'fridge-pick',
              itemId: item.itemId,
              label: `${picked ? 'Put back' : 'Pick'} ${item.label}`,
            },
            picked ? 0.55 : 0.18,
          );
        });
      } else {
        // Free-standing fallback fridge cabinet (no room fridge perch)
        const innerW = 0.62;
        const backZ = -0.14;
        const shelfZ = -0.02;
        const shell = new THREE.Mesh(
          new THREE.BoxGeometry(innerW + 0.12, 1.72, 0.44),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }),
        );
        shell.position.set(0, 0.86, backZ - 0.22);
        this.group.add(shell);
        const shelfMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.85, roughness: 0.25 });
        const shelfYs = [0.58, 1.04];
        for (const sy of shelfYs) {
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(innerW - 0.04, 0.02, 0.22), shelfMat);
          shelf.position.set(0, sy, shelfZ);
          this.group.add(shelf);
        }
        const shelves = fridgeShelvesOf(game, game.player.id).slice(0, 6);
        shelves.forEach((item, idx) => {
          const row = idx < 3 ? 0 : 1;
          const col = idx % 3;
          const sy = shelfYs[row]!;
          const x = -0.17 + col * 0.17;
          const picked = kState.pickedItems.includes(item.itemId);
          const rawHex = Number.parseInt(item.colorHex.replace('#', ''), 16) || 0x93c5fd;
          const color = picked ? 0xfbbf24 : rawHex;
          const geo = idx % 2 === 0 ? new THREE.CylinderGeometry(0.048, 0.052, 0.14, 12) : new THREE.BoxGeometry(0.1, 0.14, 0.09);
          addHotspot(
            geo,
            color,
            x,
            sy + 0.08,
            shelfZ,
            {
              kind: 'fridge-pick',
              itemId: item.itemId,
              label: `${picked ? 'Put back' : 'Pick'} ${item.label}`,
            },
            picked ? 0.55 : 0.18,
          );
        });
      }
    } else if (stage === 'prep') {
      const prepMethod = kState.prepMethod ?? 'cutting-board';
      if (prepMethod === 'mixing-bowl') {
        // Cream ceramic mixing bowl + angled wooden whisk + tossed colorful ingredients
        addHotspot(new THREE.CylinderGeometry(0.18, 0.11, 0.13, 18), 0xfef3c7, -0.04, surfaceY + 0.068, 0, {
          kind: 'kitchen-mix',
          label: 'Click bowl to whisk & toss',
        });
        const inner = new THREE.Mesh(
          new THREE.CylinderGeometry(0.145, 0.095, 0.04, 16),
          new THREE.MeshStandardMaterial({ color: kState.mixed ? 0xfbbf24 : 0x86efac, roughness: 0.48 }),
        );
        inner.position.set(-0.04, surfaceY + 0.115, 0);
        const whisk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.016, 0.24, 8),
          new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 }),
        );
        whisk.position.set(-0.1, surfaceY + 0.19, 0.04);
        whisk.rotation.z = 0.45;
        this.group.add(inner, whisk);
      } else if (prepMethod === 'sink-rinse') {
        // Perforated blue/silver colander + fresh produce + water droplet beads
        addHotspot(new THREE.CylinderGeometry(0.17, 0.12, 0.1, 16), 0x38bdf8, -0.04, surfaceY + 0.055, 0, {
          kind: 'kitchen-rinse',
          label: 'Click colander to rinse',
        });
        const prodColors = [0x22c55e, 0xef4444, 0xf59e0b];
        for (let i = 0; i < 3; i++) {
          const v = new THREE.Mesh(
            new THREE.SphereGeometry(0.036, 10, 8),
            new THREE.MeshStandardMaterial({ color: prodColors[i], roughness: kState.rinsed ? 0.2 : 0.55 }),
          );
          v.position.set(-0.09 + i * 0.05, surfaceY + 0.11, i === 1 ? -0.03 : 0.03);
          this.group.add(v);
        }
        if (kState.rinsed) {
          for (let i = 0; i < 3; i++) {
            const drop = new THREE.Mesh(
              new THREE.SphereGeometry(0.016, 8, 6),
              new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.4 }),
            );
            drop.position.set(-0.11 + i * 0.07, surfaceY + 0.145, 0.02);
            this.group.add(drop);
          }
        }
      } else if (prepMethod === 'cold-plate') {
        // White serving platter with arranged fresh cold slices
        addHotspot(new THREE.CylinderGeometry(0.19, 0.16, 0.022, 20), 0xf8fafc, -0.04, surfaceY + 0.015, 0, {
          kind: 'kitchen-plate',
          label: 'Assemble & plate cold meal',
        });
        const coldCols = [0xef4444, 0xfde047, 0x22c55e, 0xf59e0b];
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2;
          const sl = new THREE.Mesh(
            new THREE.BoxGeometry(0.068, 0.018, 0.052),
            new THREE.MeshStandardMaterial({ color: coldCols[i], roughness: 0.45 }),
          );
          sl.position.set(-0.04 + Math.cos(ang) * 0.07, surfaceY + 0.034, Math.sin(ang) * 0.06);
          this.group.add(sl);
        }
      } else {
        // Wooden cutting board + ingredient slices
        addHotspot(new THREE.BoxGeometry(0.42, 0.03, 0.28), 0xc59259, -0.04, surfaceY + 0.02, 0, {
          kind: 'kitchen-chop',
          label: 'Click board to chop',
        });
        const sliceColors = [0xef4444, 0x22c55e, 0xf59e0b];
        const count = Math.min(5, Math.max(2, kState.chopsDone + 1));
        for (let i = 0; i < count; i++) {
          const piece = new THREE.Mesh(
            new THREE.CylinderGeometry(0.032, 0.032, 0.018, 10),
            new THREE.MeshStandardMaterial({ color: sliceColors[i % sliceColors.length], roughness: 0.45 }),
          );
          piece.position.set(-0.14 + i * 0.058, surfaceY + 0.045, i % 2 === 0 ? -0.03 : 0.04);
          this.group.add(piece);
        }
      }
      const shakers: [string, number, string][] = [
        ['salt', 0xf8fafc, 'Salt'],
        ['pepper', 0x334155, 'Pepper'],
        ['herbs', 0x22c55e, 'Herbs'],
        ['garlic', 0xfde68a, 'Garlic'],
      ];
      shakers.forEach(([seasoningId, hex, label], i) => {
        const sx = 0.24;
        const sz = -0.1 + i * 0.072;
        const active = kState.seasoningIds.includes(seasoningId);
        addHotspot(
          new THREE.CylinderGeometry(0.022, 0.026, 0.078, 10),
          active ? 0xfbbf24 : hex,
          sx,
          surfaceY + 0.045,
          sz,
          {
            kind: 'kitchen-season',
            seasoningId,
            label: active ? `${label} added` : `Season: ${label}`,
          },
          active ? 0.5 : 0.14,
        );
      });
    } else if (stage === 'stove') {
      const cookMethod = kState.cookMethod ?? 'skillet';
      const scorched = Boolean(kState.panScorched);
      const bx = 0.14;
      const bz = 0.1;
      if (cookMethod === 'oven') {
        // Place roasting tray & warm amber oven glow PHYSICALLY INSIDE the hollow oven cavity (y = 0.16..0.62)
        const glow = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.025, 0.06),
          new THREE.MeshStandardMaterial({ color: 0xfdba74, emissive: 0xea580c, emissiveIntensity: scorched ? 1.2 : 0.85, roughness: 0.35 }),
        );
        glow.position.set(0, 0.57, -0.04);
        this.group.add(glow);
        addHotspot(
          new THREE.BoxGeometry(0.38, 0.036, 0.32),
          scorched ? 0x1c1917 : 0x94a3b8,
          0,
          0.37,
          0.04,
          {
            kind: 'kitchen-oven-door',
            label: kState.ovenDoorOpen === false ? 'Open oven door' : 'Check / close oven door',
          },
          0.22,
        );
        const roast = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.065, 0.18),
          new THREE.MeshStandardMaterial({ color: scorched ? 0x292524 : 0xd97706, roughness: 0.65 }),
        );
        roast.position.set(0, 0.415, 0.04);
        this.group.add(roast);
        addHotspot(new THREE.CylinderGeometry(0.11, 0.095, 0.02, 16), 0xf8fafc, -0.14, surfaceY + 0.016, -0.12, {
          kind: 'kitchen-plate',
          label: 'Plate meal',
        });
      } else if (cookMethod === 'saucepan') {
        const burner = new THREE.Mesh(
          new THREE.TorusGeometry(0.11, 0.014, 8, 20),
          new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.68 }),
        );
        burner.rotation.x = Math.PI / 2;
        burner.position.set(bx, surfaceY + 0.008, bz);
        addHotspot(new THREE.CylinderGeometry(0.125, 0.115, 0.14, 18), scorched ? 0x1f2937 : 0x94a3b8, bx, surfaceY + 0.075, bz, {
          kind: 'kitchen-stir',
          label: 'Stir saucepan',
        });
        const broth = new THREE.Mesh(
          new THREE.CylinderGeometry(0.112, 0.112, 0.018, 16),
          new THREE.MeshStandardMaterial({ color: scorched ? 0x292524 : 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.25, roughness: 0.25 }),
        );
        broth.position.set(bx, surfaceY + 0.138, bz);
        this.group.add(burner, broth);
        addHotspot(new THREE.CylinderGeometry(0.11, 0.095, 0.02, 16), 0xf8fafc, -0.14, surfaceY + 0.016, -0.12, {
          kind: 'kitchen-plate',
          label: 'Plate meal',
        });
      } else if (cookMethod === 'kettle') {
        const burner = new THREE.Mesh(
          new THREE.TorusGeometry(0.1, 0.012, 8, 20),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.65 }),
        );
        burner.rotation.x = Math.PI / 2;
        burner.position.set(bx, surfaceY + 0.008, bz);
        addHotspot(new THREE.CylinderGeometry(0.085, 0.115, 0.17, 16), 0xcbd5e1, bx, surfaceY + 0.09, bz, {
          kind: 'kitchen-stir',
          label: 'Steep / pour kettle',
        });
        const spout = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.024, 0.11, 8),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55 }),
        );
        spout.position.set(bx + 0.1, surfaceY + 0.12, bz);
        spout.rotation.z = -0.65;
        this.group.add(burner, spout);
        addHotspot(new THREE.CylinderGeometry(0.06, 0.052, 0.08, 12), 0xf8fafc, -0.12, surfaceY + 0.044, -0.1, {
          kind: 'kitchen-plate',
          label: 'Pour & plate',
        });
      } else if (cookMethod === 'microwave') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.28), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42 }));
        body.position.set(0.08, surfaceY + 0.125, -0.04);
        this.group.add(body);
        addHotspot(
          new THREE.BoxGeometry(0.24, 0.16, 0.02),
          scorched ? 0x450a0a : 0xfbbf24,
          0.03,
          surfaceY + 0.125,
          0.105,
          { kind: 'kitchen-stir', label: 'Stir / check microwave' },
          0.55,
        );
        addHotspot(new THREE.CylinderGeometry(0.11, 0.095, 0.02, 16), 0xf8fafc, -0.18, surfaceY + 0.016, -0.08, {
          kind: 'kitchen-plate',
          label: 'Plate meal',
        });
      } else if (cookMethod === 'grill-hearth') {
        const embers = new THREE.Mesh(
          new THREE.BoxGeometry(0.34, 0.04, 0.26),
          new THREE.MeshStandardMaterial({ color: 0xea580c, emissive: 0xdc2626, emissiveIntensity: 0.9, roughness: 0.85 }),
        );
        embers.position.set(bx - 0.02, surfaceY + 0.022, bz - 0.04);
        this.group.add(embers);
        addHotspot(new THREE.BoxGeometry(0.36, 0.022, 0.28), 0x1e293b, bx - 0.02, surfaceY + 0.06, bz - 0.04, {
          kind: 'kitchen-stir',
          label: 'Turn on grill',
        });
        const sear = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.038, 0.12),
          new THREE.MeshStandardMaterial({ color: scorched ? 0x1c1917 : 0x92400e, roughness: 0.72 }),
        );
        sear.position.set(bx - 0.02, surfaceY + 0.09, bz - 0.04);
        this.group.add(sear);
        addHotspot(new THREE.CylinderGeometry(0.11, 0.095, 0.02, 16), 0xf8fafc, -0.16, surfaceY + 0.016, -0.12, {
          kind: 'kitchen-plate',
          label: 'Plate meal',
        });
      } else if (cookMethod === 'cold-plate') {
        addHotspot(new THREE.CylinderGeometry(0.17, 0.14, 0.024, 18), 0xf8fafc, 0, surfaceY + 0.018, 0, {
          kind: 'kitchen-plate',
          label: 'Plate cold meal',
        });
        const fresh = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 8), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 }));
        fresh.scale.set(1.2, 0.55, 1.0);
        fresh.position.set(0, surfaceY + 0.045, 0);
        this.group.add(fresh);
      } else {
        // Right-front burner (+0.14, +0.10) avoids overlapping the stove prop's built-in red pot on the left burner
        const burner = new THREE.Mesh(
          new THREE.TorusGeometry(0.115, 0.014, 8, 20),
          new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: scorched ? 1.1 : 0.72 }),
        );
        burner.rotation.x = Math.PI / 2;
        burner.position.set(bx, surfaceY + 0.008, bz);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.17), new THREE.MeshStandardMaterial({ color: 0x5c3820, roughness: 0.7 }));
        handle.position.set(bx, surfaceY + 0.055, bz + 0.16);
        this.group.add(burner, handle);
        addHotspot(new THREE.CylinderGeometry(0.135, 0.115, 0.065, 18), scorched ? 0x1c1917 : 0x334155, bx, surfaceY + 0.04, bz, {
          kind: 'kitchen-stir',
          label: 'Stir skillet',
        });
        addHotspot(new THREE.CylinderGeometry(0.11, 0.095, 0.02, 16), 0xf8fafc, -0.14, surfaceY + 0.016, -0.12, {
          kind: 'kitchen-plate',
          label: 'Plate meal',
        });
      }
    } else if (stage === 'eat' || stage === 'plate') {
      const eatZ = stage === 'eat' && hasPerch ? 0.44 : 0;
      const eatY = stage === 'eat' && hasPerch ? 0.78 : surfaceY;
      addHotspot(new THREE.CylinderGeometry(0.15, 0.125, 0.024, 18), 0xf8fafc, 0, eatY + 0.02, eatZ, {
        kind: 'kitchen-bite',
        label: 'Take a bite',
      });
      const food = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 }));
      food.scale.set(1.2, 0.55, 1.0);
      food.position.set(0, eatY + 0.045, eatZ);
      const fork = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.01, 0.18),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.6, roughness: 0.25 }),
      );
      fork.position.set(0.19, eatY + 0.016, eatZ);
      this.group.add(food, fork);
    } else if (stage === 'sink') {
      const dw = dishwareStateOf(game.world, kState.placeId);
      const queue = dw.dirtyQueue ?? [];
      const ss = kState.sinkState;
      // Left side: stacked dirty/greasy/burnt dishes
      const grimeHex: Record<string, number> = { dirty: 0xf1f5f9, greasy: 0xd97706, burnt: 0x292524 };
      queue.slice(0, 5).forEach((item, i) => {
        const plate = new THREE.Mesh(
          new THREE.CylinderGeometry(0.105, 0.088, 0.022, 14),
          new THREE.MeshStandardMaterial({ color: grimeHex[item.grime] ?? 0xf1f5f9, roughness: item.grime === 'burnt' ? 0.92 : 0.48 }),
        );
        plate.position.set(-0.26, surfaceY + 0.018 + i * 0.024, -0.02);
        this.group.add(plate);
      });
      // Center basin: soapy water & bubbles when filled + clickable sponge/active dish
      if (ss?.waterFilled) {
        const water = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.016, 0.28),
          new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.72, roughness: 0.22 }),
        );
        water.position.set(0, surfaceY + 0.008, 0);
        this.group.add(water);
        const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 0.25, roughness: 0.35 });
        for (let i = 0; i < 4; i++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.026 + (i % 2) * 0.008, 8, 6), bubbleMat);
          b.position.set(-0.08 + i * 0.055, surfaceY + 0.022, i % 2 === 0 ? -0.05 : 0.05);
          this.group.add(b);
        }
      }
      addHotspot(new THREE.BoxGeometry(0.095, 0.042, 0.068), 0xfacc15, 0.02, surfaceY + 0.032, 0.04, {
        kind: 'kitchen-wash-step',
        label: 'Wash / scrub dishes',
      });
      // Right side: slatted Drying Rack with gleaming upright white plates
      const rack = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.026, 0.26),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.52, metalness: 0.35 }),
      );
      rack.position.set(0.28, surfaceY + 0.015, 0);
      this.group.add(rack);
      if (dw.dryingPlates > 0) {
        const cleanMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xbae6fd, emissiveIntensity: 0.18, roughness: 0.25 });
        const count = Math.min(5, dw.dryingPlates);
        for (let i = 0; i < count; i++) {
          const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.014, 14), cleanMat);
          upright.rotation.z = Math.PI / 2 - 0.18;
          upright.position.set(0.21 + i * 0.036, surfaceY + 0.095, 0);
          upright.userData.livePick = { kind: 'kitchen-dry-rack', label: 'Towel-dry & put away' } satisfies LivePickPayload;
          this.pickables.push(upright);
          this.group.add(upright);
        }
      }
    }
  }

  private buildHomeProps(game: Game, hState: HomeLiveState, surfaceY: number, hasPerch: boolean, frontW: number, frontHalfD: number): void {
    const addHotspot = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, payload: LivePickPayload, emissive = 0.14) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, roughness: 0.48 }));
      mesh.position.set(x, y, z);
      mesh.userData.livePick = payload;
      this.pickables.push(mesh);
      this.group.add(mesh);
    };

    if (hState.domain === 'bed') {
      if (!hasPerch) {
        const mattress = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.22, 1.35),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 }),
        );
        mattress.position.set(0, 0.34, 0);
        const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.28), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }));
        pillow.position.set(0, 0.48, -0.48);
        this.group.add(mattress, pillow);
      }
      if (hState.blanketOn) {
        const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 1.05), new THREE.MeshStandardMaterial({ color: 0x4b6fa8, roughness: 0.88 }));
        blanket.position.set(0, surfaceY + 0.2, 0.24);
        this.group.add(blanket);
      }
    } else if (hState.domain === 'grooming') {
      if (hState.groomingActivity === 'toilet') return;
      if (hState.groomingActivity === 'shower' || hState.groomingActivity === 'bath') {
        // Real shower stall / bathtub: render ONLY clean translucent water droplets & soft steam puffs (zero mirror/vanity/pedestal!)
        const isBath = hState.groomingActivity === 'bath';
        const dropGeo = new THREE.SphereGeometry(0.022, 8, 6);
        const dropMat = new THREE.MeshStandardMaterial({
          color: 0x7dd3fc,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.42,
          transparent: true,
          opacity: 0.8,
        });
        const puffGeo = new THREE.SphereGeometry(0.11, 8, 6);
        const puffMat = new THREE.MeshStandardMaterial({
          color: 0xf0f9ff,
          emissive: 0xe0f2fe,
          emissiveIntensity: 0.2,
          transparent: true,
          opacity: 0.36,
          roughness: 0.95,
        });
        for (let i = 0; i < (isBath ? 4 : 8); i++) {
          const drop = new THREE.Mesh(dropGeo, dropMat);
          const ang = i * 1.9;
          const r = 0.08 + (i % 3) * 0.08;
          drop.position.set(Math.cos(ang) * r, isBath ? 0.62 + (i % 2) * 0.14 : 0.85 + (i % 4) * 0.28, Math.sin(ang) * r);
          this.group.add(drop);
        }
        for (let i = 0; i < 4; i++) {
          const puff = new THREE.Mesh(puffGeo, puffMat);
          puff.position.set(-0.18 + i * 0.12, isBath ? 0.72 + (i % 2) * 0.18 : 1.35 + (i % 2) * 0.22, -0.08 + (i % 2) * 0.16);
          puff.scale.set(1.2, 0.75, 1.1);
          this.group.add(puff);
        }
        return;
      }
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.76, 0.05), new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.7 }));
      frame.position.set(0, surfaceY + 0.42, -0.14);
      const basin = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.09, 0.42), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 }));
      basin.position.set(0, surfaceY, 0.04);
      this.group.add(frame, basin);
      addHotspot(
        new THREE.BoxGeometry(0.58, 0.66, 0.03),
        0xe0f2fe,
        0,
        surfaceY + 0.43,
        -0.11,
        { kind: 'home-groom-step', label: 'Freshen up' },
        0.24,
      );
    } else if (hState.domain === 'wardrobe') {
      const open = hState.doorOpen !== false;
      const wSpan = hasPerch ? Math.min(0.96, Math.max(0.72, frontW - 0.06)) : 0.92;
      const frontZ = hasPerch ? frontHalfD + 0.02 : 0.02;
      if (!hasPerch) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(wSpan, 1.48, 0.42), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.78 }));
        body.position.set(0, 0.74, -0.18);
        this.group.add(body);
      }
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, wSpan - 0.08, 8),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.6 }),
      );
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, 1.24, frontZ);
      this.group.add(rod);
      const doorMat = new THREE.MeshStandardMaterial({ color: 0x8a5d3b, roughness: 0.72 });
      const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(wSpan * 0.48, 1.4, 0.04), doorMat);
      leftDoor.position.set(open ? -wSpan * 0.62 : -wSpan * 0.24, 0.72, open ? frontZ + 0.14 : frontZ + 0.02);
      leftDoor.rotation.y = open ? -1.15 : 0;
      const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(wSpan * 0.48, 1.4, 0.04), doorMat);
      rightDoor.position.set(open ? wSpan * 0.62 : wSpan * 0.24, 0.72, open ? frontZ + 0.14 : frontZ + 0.02);
      rightDoor.rotation.y = open ? 1.15 : 0;
      this.group.add(leftDoor, rightDoor);
      const garments = closetGarmentsOf(game, hState.actorId).slice(0, 5);
      garments.forEach((g, idx) => {
        const hex = Number.parseInt(g.colorHex.replace('#', ''), 16) || 0x3b82f6;
        const x = -((garments.length - 1) * 0.16) / 2 + idx * 0.16;
        addHotspot(new THREE.BoxGeometry(0.12, 0.58, 0.08), hex, x, 0.92, frontZ + 0.02, {
          kind: 'home-wardrobe-pick',
          index: idx,
          label: `Wear: ${g.label}`,
        });
      });
    } else if (hState.domain === 'laundry') {
      const frontZ = hasPerch ? frontHalfD + 0.02 : 0.28;
      if (!hasPerch) {
        const washer = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.56), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 }));
        washer.position.set(-0.22, 0.36, 0);
        this.group.add(washer);
      }
      addHotspot(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 16), 0x38bdf8, hasPerch ? 0 : -0.22, 0.42, frontZ, {
        kind: 'home-laundry-step',
        label: hState.laundryStage === 'fold' ? 'Finish folding' : 'Next laundry step',
      });
      const foldStack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.26), new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.7 }));
      foldStack.position.set(hasPerch ? 0.22 : 0.28, hasPerch ? surfaceY + 0.09 : 0.46, 0);
      this.group.add(foldStack);
    } else if (hState.domain === 'tidy') {
      const clutter = roomClutterOf(game.world, hState.placeId, hState.roomId);
      const count = Math.max(1, Math.round(clutter / 18));
      const clutterColors = [0xf59e0b, 0x94a3b8, 0xf87171, 0x60a5fa];
      for (let i = 0; i < count; i++) {
        const piece = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.06, 0.14),
          new THREE.MeshStandardMaterial({ color: clutterColors[i % clutterColors.length], roughness: 0.7 }),
        );
        piece.position.set(-0.28 + i * 0.18, 0.05, i % 2 === 0 ? -0.1 : 0.12);
        this.group.add(piece);
      }
      addHotspot(new THREE.BoxGeometry(0.36, 0.14, 0.12), 0xe3b93f, 0, 0.08, 0.22, {
        kind: 'home-tidy-sweep',
        label: `Sweep clutter (${clutter}%)`,
      });
    } else if (hState.domain === 'couch') {
      if (!hState.couchProp || hState.couchProp === 'none') return;
      const props: [CouchPropKind, number, string, number][] = [
        ['tv', 0x60a5fa, 'Watch TV', -0.27],
        ['mug', 0xf8fafc, 'Warm Mug', -0.09],
        ['book', 0x4b6fa8, 'Read Book', 0.09],
        ['phone', 0x38bdf8, 'Check Phone', 0.27],
      ];
      const table = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 0.36), new THREE.MeshStandardMaterial({ color: 0x785032, roughness: 0.72 }));
      table.position.set(0, surfaceY - 0.18, 0);
      this.group.add(table);
      props.forEach(([_kind, hex, label, x], idx) => {
        const isActive = hState.couchProp === _kind;
        addHotspot(new THREE.BoxGeometry(0.13, isActive ? 0.14 : 0.09, 0.12), hex, x, surfaceY - 0.1, 0, {
          kind: 'home-couch-prop',
          index: idx,
          label,
        });
      });
    }
  }

  private buildWorkProps(wState: WorkLiveState, surfaceY: number, hasPerch: boolean): void {
    const addHotspot = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, payload: LivePickPayload, emissive = 0.16) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, roughness: 0.45 }));
      mesh.position.set(x, y, z);
      mesh.userData.livePick = payload;
      this.pickables.push(mesh);
      this.group.add(mesh);
    };

    if (wState.domain === 'workstation') {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.72, 0.56), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }));
      chassis.position.set(0, 0.36, 0);
      const ember = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.2, 0.1),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.8 }),
      );
      ember.position.set(-0.18, 0.52, 0.26);
      this.group.add(chassis, ember);
      if (wState.stockStaged) {
        const ingot = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.08, 0.12),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.65, roughness: 0.3 }),
        );
        ingot.position.set(0.24, 0.76, 0.04);
        this.group.add(ingot);
      }
      addHotspot(new THREE.BoxGeometry(0.54, 0.14, 0.34), 0x475569, 0, 0.78, 0, {
        kind: 'work-craft-step',
        label: wState.step === 0 ? 'Stage stock' : wState.step === 1 ? 'Work station' : 'Collect batch',
      });
    } else if (wState.domain === 'cafe-bar') {
      const machine = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.4, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.32 }),
      );
      machine.position.set(-0.2, surfaceY + 0.2, -0.05);
      const till = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.22), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }));
      till.position.set(0.28, surfaceY + 0.09, -0.04);
      this.group.add(machine, till);
      addHotspot(new THREE.CylinderGeometry(0.06, 0.05, 0.11, 14), 0xf8fafc, 0.06, surfaceY + 0.055, 0.08, {
        kind: 'work-cafe-step',
        label: wState.step === 0 ? 'Pour drink' : wState.step === 1 ? 'Serve patron' : 'Ring up till',
      });
    } else if (wState.domain === 'desk') {
      if (!hasPerch) {
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.5), new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.72 }));
        top.position.set(0, surfaceY - 0.02, 0);
        this.group.add(top);
      }
      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.18), new THREE.MeshStandardMaterial({ color: 0x4b6fa8, roughness: 0.7 }));
      stack.position.set(-0.28, surfaceY + 0.04, 0.04);
      this.group.add(stack);
      addHotspot(
        new THREE.BoxGeometry(0.48, 0.32, 0.04),
        wState.deskMode === 'study' ? 0xfde68a : 0x38bdf8,
        0.04,
        surfaceY + 0.22,
        -0.12,
        {
          kind: 'work-desk-step',
          label: wState.deskMode === 'study' ? 'Study notes' : wState.deskMode === 'ledger' ? 'Balance ledger' : 'Work terminal',
        },
        0.35,
      );
    } else if (wState.domain === 'workout') {
      if (wState.workoutMode === 'yoga') {
        addHotspot(new THREE.BoxGeometry(0.75, 0.04, 1.4), 0x5a8f7b, 0, 0.03, 0, {
          kind: 'work-train-step',
          label: 'Yoga flow set',
        });
      } else if (wState.workoutMode === 'sparring') {
        addHotspot(new THREE.CylinderGeometry(0.18, 0.18, 0.95, 16), 0x991b1b, 0, 0.85, 0, {
          kind: 'work-train-step',
          label: 'Sparring bag round',
        });
      } else {
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 1.2, 10),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.65 }),
        );
        bar.rotation.z = Math.PI / 2;
        bar.position.set(0, 0.42, 0);
        this.group.add(bar);
        addHotspot(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16), 0xf59e0b, -0.52, 0.42, 0, {
          kind: 'work-train-step',
          label: 'Lift weights set',
        });
        addHotspot(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16), 0xf59e0b, 0.52, 0.42, 0, {
          kind: 'work-train-step',
          label: 'Lift weights set',
        });
      }
    }
  }

  pick(raycaster: THREE.Raycaster): LivePickResult | null {
    if (!this.pickables.length) return null;
    const hits = raycaster.intersectObjects(this.pickables, false);
    const payload = hits[0]?.object?.userData?.livePick as LivePickPayload | undefined;
    if (!payload) return null;
    return {
      payload,
      label: payload.label,
      run: (game, perform, onPeek) => {
        if (payload.kind === 'board-square' && typeof payload.index === 'number') {
          const board = boardBlockOf(game);
          if (!board) return;
          const idx = payload.index;
          const origin = board.forced ?? this.selectedSquare;
          const move = board.moves.find((m) => m.from === origin && m.to === idx) ?? board.moves.find((m) => m.from === idx && m.to === idx);
          if (move) {
            this.selectedSquare = null;
            this.signature = '';
            perform(move.key);
          } else if (board.moves.some((m) => m.from === idx)) {
            this.selectedSquare = idx;
            this.signature = '';
          }
          return;
        }
        if (payload.kind === 'card-peek') {
          onPeek?.();
          return;
        }
        if (payload.kind === 'fridge-pick' && payload.itemId) {
          toggleFridgePick(game, game.player.id, payload.itemId, kitchenLiveOf(game.world, game.player.id)?.recipeId);
        } else if (payload.kind === 'kitchen-chop') stepKitchenPrep(game, game.player.id, 'chop');
        else if (payload.kind === 'kitchen-mix') stepKitchenPrep(game, game.player.id, 'mix');
        else if (payload.kind === 'kitchen-rinse') stepKitchenPrep(game, game.player.id, 'rinse');
        else if (payload.kind === 'kitchen-season' && payload.seasoningId) {
          stepKitchenPrep(game, game.player.id, 'season', payload.seasoningId);
        } else if (payload.kind === 'kitchen-stir') stepKitchenStove(game, game.player.id, 'stir');
        else if (payload.kind === 'kitchen-oven-door') stepKitchenStove(game, game.player.id, 'toggle-oven-door');
        else if (payload.kind === 'kitchen-plate') plateKitchenMeal(game, game.player.id);
        else if (payload.kind === 'kitchen-bite') takePlatedBite(game, game.player.id);
        else if (payload.kind === 'kitchen-wash-step') {
          const ss = kitchenLiveOf(game.world, game.player.id)?.sinkState;
          const act =
            ss?.step === 'stack'
              ? 'stack'
              : ss?.step === 'water-soap'
                ? 'water-soap'
                : ss?.step === 'soak'
                  ? 'soak'
                  : ss?.step === 'rinse'
                    ? 'rinse'
                    : ss?.step === 'dry'
                      ? 'put-away-dry'
                      : 'scrub';
          stepSinkDishwashLive(game, game.player.id, act);
        } else if (payload.kind === 'kitchen-dry-rack') {
          stepSinkDishwashLive(game, game.player.id, 'put-away-dry');
        } else if (payload.kind === 'home-bed-step') stepBedLive(game, game.player.id);
        else if (payload.kind === 'home-groom-step') stepGroomingLive(game, game.player.id);
        else if (payload.kind === 'home-wardrobe-pick') {
          const entry = closetGarmentsOf(game, game.player.id)[payload.index ?? 0];
          if (entry) wearClosetItem(game, game.player.id, entry.id, entry.slot);
        } else if (payload.kind === 'home-laundry-step') stepLaundryLive(game, game.player.id);
        else if (payload.kind === 'home-tidy-sweep') stepTidyLive(game, game.player.id);
        else if (payload.kind === 'home-couch-prop') {
          const propOrder: readonly CouchPropKind[] = ['tv', 'mug', 'book', 'phone'];
          setCouchProp(game, game.player.id, propOrder[payload.index ?? 0] ?? 'tv');
        } else if (payload.kind === 'work-craft-step') stepWorkstationLive(game, game.player.id);
        else if (payload.kind === 'work-cafe-step') stepCafeBarLive(game, game.player.id);
        else if (payload.kind === 'work-desk-step') stepDeskLive(game, game.player.id);
        else if (payload.kind === 'work-train-step') stepWorkoutLive(game, game.player.id);
      },
    };
  }

  dispose(scene: THREE.Scene): void {
    if (this.group.parent) scene.remove(this.group);
    disposeGroup(this.group);
    if (this.stepStoolGroup.parent) scene.remove(this.stepStoolGroup);
    disposeGroup(this.stepStoolGroup);
    if (this.carriedPlateGroup.parent) scene.remove(this.carriedPlateGroup);
    disposeGroup(this.carriedPlateGroup);
    this.pickables = [];
    this.signature = '';
    this.stoolSig = '';
    this.carriedSig = '';
    this.selectedSquare = null;
  }
}

/** Interactive 2D Side canvas hotspots anchored to the player's station so clicking props directly works in 2D too. */
export function compute2DStationHotspots(
  game: Game | null,
  live: LiveInteractionSession | null,
  anchor: { x: number; y: number } | null,
): StationHotspot2D[] {
  if (!game || !live || !anchor) return [];
  const kState = kitchenLiveOf(game.world, game.player.id);
  if (kState) {
    if (kState.stage === 'prep') {
      const pm = kState.prepMethod ?? 'cutting-board';
      const label =
        pm === 'mixing-bowl' ? 'Whisk bowl' : pm === 'sink-rinse' ? 'Rinse produce' : pm === 'cold-plate' ? 'Assemble plate' : 'Chop ingredients';
      const kind =
        pm === 'mixing-bowl' ? 'kitchen-mix' : pm === 'sink-rinse' ? 'kitchen-rinse' : pm === 'cold-plate' ? 'kitchen-plate' : 'kitchen-chop';
      return [
        {
          id: '2d-chop',
          label,
          x: anchor.x - 42,
          y: anchor.y - 38,
          w: 84,
          h: 44,
          payload: { kind, label },
        },
      ];
    }
    if (kState.stage === 'stove') {
      const cm = kState.cookMethod ?? 'skillet';
      const label =
        cm === 'oven'
          ? 'Check oven'
          : cm === 'saucepan'
            ? 'Stir pot'
            : cm === 'kettle'
              ? 'Steep kettle'
              : cm === 'microwave'
                ? 'Check microwave'
                : cm === 'grill-hearth'
                  ? 'Turn on grill'
                  : cm === 'cold-plate'
                    ? 'Plate cold meal'
                    : 'Stir pan';
      const kind = cm === 'oven' ? 'kitchen-oven-door' : cm === 'cold-plate' ? 'kitchen-plate' : 'kitchen-stir';
      return [
        {
          id: '2d-stir',
          label,
          x: anchor.x - 42,
          y: anchor.y - 44,
          w: 84,
          h: 48,
          payload: { kind, label },
        },
      ];
    }
    if (kState.stage === 'eat') {
      return [
        {
          id: '2d-bite',
          label: 'Take a bite',
          x: anchor.x - 40,
          y: anchor.y - 36,
          w: 80,
          h: 40,
          payload: { kind: 'kitchen-bite', label: 'Take a bite' },
        },
      ];
    }
  }
  const tt = tabletopSessionForActor(game.world, game.player.id);
  if (tt && (tt.gameKind === 'poker' || tt.gameKind === 'solitaire')) {
    return [
      {
        id: '2d-card-peek',
        label: 'Peek cards',
        x: anchor.x - 36,
        y: anchor.y - 42,
        w: 72,
        h: 42,
        payload: { kind: 'card-peek', label: 'Peek cards' },
      },
    ];
  }
  const hState = homeLiveOf(game.world, game.player.id);
  if (hState) {
    if (hState.domain === 'bed') {
      return [
        {
          id: '2d-home-bed',
          label: 'Rest / Wake',
          x: anchor.x - 46,
          y: anchor.y - 36,
          w: 92,
          h: 42,
          payload: { kind: 'home-bed-step', label: 'Rest / Wake' },
        },
      ];
    }
    if (hState.domain === 'grooming') {
      return [
        {
          id: '2d-home-groom',
          label: hState.groomingActivity === 'shower' ? 'Rinse & dry' : 'Freshen up',
          x: anchor.x - 44,
          y: anchor.y - 54,
          w: 88,
          h: 48,
          payload: { kind: 'home-groom-step', label: 'Freshen up' },
        },
      ];
    }
    if (hState.domain === 'wardrobe') {
      return [
        {
          id: '2d-home-wardrobe',
          label: 'Pick outfit',
          x: anchor.x - 46,
          y: anchor.y - 62,
          w: 92,
          h: 58,
          payload: { kind: 'home-wardrobe-pick', index: 0, label: 'Pick outfit' },
        },
      ];
    }
    if (hState.domain === 'laundry') {
      return [
        {
          id: '2d-home-laundry',
          label: 'Laundry step',
          x: anchor.x - 44,
          y: anchor.y - 46,
          w: 88,
          h: 44,
          payload: { kind: 'home-laundry-step', label: 'Laundry step' },
        },
      ];
    }
    if (hState.domain === 'tidy') {
      const clutter = roomClutterOf(game.world, hState.placeId, hState.roomId);
      return [
        {
          id: '2d-home-tidy',
          label: `Sweep (${clutter}%)`,
          x: anchor.x - 44,
          y: anchor.y - 34,
          w: 88,
          h: 40,
          payload: { kind: 'home-tidy-sweep', label: `Sweep (${clutter}%)` },
        },
      ];
    }
    if (hState.domain === 'couch') {
      return [
        {
          id: '2d-home-couch',
          label: 'Switch prop',
          x: anchor.x - 44,
          y: anchor.y - 38,
          w: 88,
          h: 40,
          payload: { kind: 'home-couch-prop', index: 1, label: 'Switch prop' },
        },
      ];
    }
  }
  const wState = workLiveOf(game.world, game.player.id);
  if (wState) {
    if (wState.domain === 'workstation') {
      return [
        {
          id: '2d-work-craft',
          label: wState.step === 0 ? 'Stage stock' : 'Work batch',
          x: anchor.x - 46,
          y: anchor.y - 44,
          w: 92,
          h: 46,
          payload: { kind: 'work-craft-step', label: 'Work batch' },
        },
      ];
    }
    if (wState.domain === 'cafe-bar') {
      return [
        {
          id: '2d-work-cafe',
          label: wState.step === 0 ? 'Pour drink' : 'Ring up till',
          x: anchor.x - 44,
          y: anchor.y - 42,
          w: 88,
          h: 44,
          payload: { kind: 'work-cafe-step', label: 'Serve counter' },
        },
      ];
    }
    if (wState.domain === 'desk') {
      return [
        {
          id: '2d-work-desk',
          label: wState.deskMode === 'study' ? 'Study notes' : 'Work desk',
          x: anchor.x - 44,
          y: anchor.y - 40,
          w: 88,
          h: 42,
          payload: { kind: 'work-desk-step', label: 'Work desk' },
        },
      ];
    }
    if (wState.domain === 'workout') {
      return [
        {
          id: '2d-work-train',
          label: 'Next set',
          x: anchor.x - 42,
          y: anchor.y - 46,
          w: 84,
          h: 46,
          payload: { kind: 'work-train-step', label: 'Next set' },
        },
      ];
    }
  }
  return [];
}

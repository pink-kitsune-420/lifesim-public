// Direct in-world 3D/2.5D raycastable station props & 2D Side canvas hotspots for live stations.
// Zero idle triangles: 3D meshes are constructed ONLY while a live station session is active and disposed cleanly on exit.
// Zero `game.rng` mutation.

import * as THREE from 'three';
import {
  kitchenLiveOf,
  plateKitchenMeal,
  stepKitchenPrep,
  stepKitchenStove,
  tabletopSessionForActor,
  takePlatedBite,
  type CardCensorStyle,
  type LiveInteractionSession,
} from '@lifesim/bundled';
import { SLOTS, type Game, type PanelBlock } from '@lifesim/engine';

export interface LivePickPayload {
  kind: 'board-square' | 'card-peek' | 'kitchen-chop' | 'kitchen-stir' | 'kitchen-plate' | 'kitchen-bite' | 'fridge-pick';
  index?: number;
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
  private pickables: THREE.Object3D[] = [];
  private signature = '';
  private selectedSquare: number | null = null;

  constructor() {
    this.group.name = 'live-station-3d-props';
  }

  get active(): boolean {
    return this.pickables.length > 0;
  }

  clearSelection(): void {
    this.selectedSquare = null;
    this.signature = '';
  }

  sync(
    scene: THREE.Scene,
    game: Game | null,
    live: LiveInteractionSession | null,
    worldPos: { x: number; y: number; z: number; yawRad: number },
    opts?: { censorStyle?: CardCensorStyle; censorActive?: boolean },
  ): void {
    if (!game || !live) {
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
    const fx = Math.sin(worldPos.yawRad) * 0.62;
    const fz = Math.cos(worldPos.yawRad) * 0.62;
    this.group.position.set(live.x || worldPos.x + fx, worldPos.y, live.z || worldPos.z + fz);
    this.group.rotation.y = live.yaw ?? worldPos.yawRad;

    const tt = tabletopSessionForActor(game.world, game.player.id);
    const kState = kitchenLiveOf(game.world, game.player.id);
    const board = tt && (tt.gameKind === 'chess' || tt.gameKind === 'checkers' || tt.gameKind === 'custom-board') ? boardBlockOf(game) : null;
    const censorStyle = opts?.censorStyle ?? 'classic-back';
    const nextSig = board
      ? `b:${tt!.gameId}:${board.cells.map((c) => c.mark).join('')}:${this.selectedSquare ?? -1}:${board.forced ?? -1}`
      : tt
        ? `c:${tt.gameKind}:${tt.moveCount}:${censorStyle}:${opts?.censorActive ? 1 : 0}`
        : kState
          ? `k:${kState.stage}:${kState.chopsDone}:${kState.donenessPct}`
          : `s:${live.stationKind}:${live.stepIndex}`;

    if (nextSig === this.signature) return;
    this.signature = nextSig;
    disposeGroup(this.group);
    this.pickables = [];

    const surfaceY = worldPos.y > 0.2 ? 0.78 : 0.78;
    if (board) {
      this.buildInteractiveBoard(board, surfaceY);
    } else if (tt) {
      this.buildCardTable(surfaceY, censorStyle);
    } else if (kState) {
      this.buildKitchenProps(kState.stage, surfaceY);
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
    const felt = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.022, 0.44), new THREE.MeshStandardMaterial({ color: 0x164a3e, roughness: 0.9 }));
    felt.position.y = surfaceY;
    this.group.add(felt);

    const cardGeo = new THREE.BoxGeometry(0.085, 0.008, 0.12);
    const backMat = new THREE.MeshStandardMaterial({ color: CENSOR_BACK_HEX[censorStyle] ?? 0x244c72, roughness: 0.45 });
    const faceMat = new THREE.MeshStandardMaterial({ color: 0xfffdf5, roughness: 0.4 });

    // Opponent hole-card stack (always face-down/censored in-world!)
    for (let i = 0; i < 2; i++) {
      const card = new THREE.Mesh(cardGeo, backMat);
      card.position.set(-0.04 + i * 0.08, surfaceY + 0.022 + i * 0.003, -0.11);
      card.rotation.y = (i - 0.5) * 0.18;
      this.group.add(card);
    }

    // Local clickable card fan for Hold-to-Peek
    for (let i = 0; i < 2; i++) {
      const card = new THREE.Mesh(cardGeo, i === 0 ? faceMat : backMat);
      card.position.set(-0.03 + i * 0.06, surfaceY + 0.08, 0.16);
      card.rotation.x = -0.75;
      card.rotation.z = (i - 0.5) * -0.22;
      card.userData.livePick = { kind: 'card-peek', label: 'Peek held cards (Space)' } satisfies LivePickPayload;
      this.pickables.push(card);
      this.group.add(card);
    }
  }

  private buildKitchenProps(stage: string, surfaceY: number): void {
    const addHotspot = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, payload: LivePickPayload) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2, roughness: 0.5 }));
      mesh.position.set(x, y, z);
      mesh.userData.livePick = payload;
      this.pickables.push(mesh);
      this.group.add(mesh);
    };
    if (stage === 'fridge') {
      addHotspot(new THREE.BoxGeometry(0.18, 0.22, 0.12), 0x86efac, 0, surfaceY + 0.12, 0, {
        kind: 'fridge-pick',
        label: 'Pick ingredient',
      });
    } else if (stage === 'prep') {
      addHotspot(new THREE.BoxGeometry(0.36, 0.03, 0.24), 0xc08a52, 0, surfaceY + 0.02, 0, {
        kind: 'kitchen-chop',
        label: 'Chop on board',
      });
    } else if (stage === 'stove') {
      addHotspot(new THREE.CylinderGeometry(0.15, 0.13, 0.07, 16), 0x334155, -0.06, surfaceY + 0.04, 0, {
        kind: 'kitchen-stir',
        label: 'Stir skillet',
      });
      addHotspot(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 16), 0xf8fafc, 0.22, surfaceY + 0.02, 0, {
        kind: 'kitchen-plate',
        label: 'Plate meal',
      });
    } else if (stage === 'eat') {
      addHotspot(new THREE.CylinderGeometry(0.14, 0.12, 0.03, 16), 0xfde68a, 0, surfaceY + 0.02, 0, {
        kind: 'kitchen-bite',
        label: 'Take a bite',
      });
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
        if (payload.kind === 'kitchen-chop') stepKitchenPrep(game, game.player.id, 'chop');
        else if (payload.kind === 'kitchen-stir') stepKitchenStove(game, game.player.id, 'stir');
        else if (payload.kind === 'kitchen-plate') plateKitchenMeal(game, game.player.id);
        else if (payload.kind === 'kitchen-bite') takePlatedBite(game, game.player.id);
      },
    };
  }

  dispose(scene: THREE.Scene): void {
    if (this.group.parent) scene.remove(this.group);
    disposeGroup(this.group);
    this.pickables = [];
    this.signature = '';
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
      return [
        {
          id: '2d-chop',
          label: 'Chop ingredients',
          x: anchor.x - 42,
          y: anchor.y - 38,
          w: 84,
          h: 44,
          payload: { kind: 'kitchen-chop', label: 'Chop ingredients' },
        },
      ];
    }
    if (kState.stage === 'stove') {
      return [
        {
          id: '2d-stir',
          label: 'Stir pan',
          x: anchor.x - 42,
          y: anchor.y - 44,
          w: 84,
          h: 48,
          payload: { kind: 'kitchen-stir', label: 'Stir pan' },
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
  return [];
}

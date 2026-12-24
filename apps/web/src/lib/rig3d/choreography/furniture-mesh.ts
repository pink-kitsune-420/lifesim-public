import * as THREE from 'three';
import { FURNITURE_ANCHORS, type FurnitureKind, type FurniturePlacement } from './types';

export interface StageFurnitureProp {
  readonly kind: Exclude<FurnitureKind, 'none'>;
  readonly group: THREE.Group;
  place: (placement: FurniturePlacement) => void;
  dispose: () => void;
}

/**
 * Lightweight procedural Three.js stage prop builder whose geometry matches the
 * exact `FURNITURE_ANCHORS[kind].bounds` dimensions so seated, leaned, and tabletop
 * actors visibly align with solid props instead of empty air.
 */
export function createStageFurnitureProp(kind: Exclude<FurnitureKind, 'none'>): StageFurnitureProp {
  const spec = FURNITURE_ANCHORS[kind];
  const b = spec.bounds;
  const width = b.maxX - b.minX;
  const height = b.maxY - b.minY;
  const depth = b.maxZ - b.minZ;
  const cx = (b.minX + b.maxX) * 0.5;
  const cz = (b.minZ + b.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = `stage-furniture:${kind}`;

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const wood = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.78, metalness: 0.08 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.9, metalness: 0.02 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xd9e1ea, roughness: 0.86, metalness: 0.0 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x3f4e5e, roughness: 0.65, metalness: 0.18 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x454f5e, roughness: 0.92, metalness: 0.04 });

  function addBox(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
  }

  function addLegs(legW: number, legD: number, legH: number, insetX: number, insetZ: number, mat: THREE.Material) {
    const lx = width * 0.5 - insetX;
    const lz = depth * 0.5 - insetZ;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(mat, cx + sx * lx, legH * 0.5, cz + sz * lz, legW, legH, legD);
      }
    }
  }

  switch (kind) {
    case 'bed': {
      // Base frame + legs, mattress top flush with bounds.maxY (0.56 m), headboard & pillows.
      addLegs(0.09, 0.09, 0.18, 0.08, 0.08, wood);
      addBox(wood, cx, 0.25, cz, width, 0.14, depth);
      addBox(accent, cx, b.maxY - 0.12, cz, width - 0.06, 0.24, depth - 0.06);
      // Blanket accent over lower 60% of the bed
      addBox(fabric, cx, b.maxY - 0.11, cz + depth * 0.18, width - 0.04, 0.245, depth * 0.6);
      // Headboard at back (minZ)
      addBox(wood, cx, 0.58, b.minZ + 0.04, width, 1.16, 0.08);
      // Two pillows near headboard
      addBox(accent, cx - width * 0.23, b.maxY + 0.045, b.minZ + 0.3, 0.56, 0.09, 0.36);
      addBox(accent, cx + width * 0.23, b.maxY + 0.045, b.minZ + 0.3, 0.56, 0.09, 0.36);
      break;
    }
    case 'couch': {
      // Base plinth, seat cushion flush with bounds.maxY (0.48 m), backrest & armrests.
      addLegs(0.07, 0.07, 0.08, 0.08, 0.08, wood);
      addBox(wood, cx, 0.15, cz, width, 0.14, depth);
      addBox(fabric, cx, b.maxY - 0.13, cz + 0.06, width - 0.24, 0.26, depth - 0.12);
      // Split seat cushions for visual grounding
      addBox(accent, cx - (width - 0.32) * 0.25, b.maxY - 0.015, cz + 0.08, (width - 0.34) * 0.48, 0.03, depth - 0.22);
      addBox(accent, cx + (width - 0.32) * 0.25, b.maxY - 0.015, cz + 0.08, (width - 0.34) * 0.48, 0.03, depth - 0.22);
      // Backrest & armrests
      addBox(fabric, cx, 0.62, b.minZ + 0.1, width, 0.62, 0.2);
      addBox(fabric, b.minX + 0.08, 0.44, cz, 0.16, 0.52, depth);
      addBox(fabric, b.maxX - 0.08, 0.44, cz, 0.16, 0.52, depth);
      break;
    }
    case 'chair': {
      // Four slender legs, seat top flush with bounds.maxY (0.46 m), backrest to y = 0.88 m.
      const seatThickness = 0.06;
      addLegs(0.05, 0.05, b.maxY - seatThickness, 0.05, 0.05, wood);
      addBox(fabric, cx, b.maxY - seatThickness * 0.5, cz, width, seatThickness, depth);
      addBox(wood, cx, 0.67, b.minZ + 0.03, width, 0.44, 0.06);
      break;
    }
    case 'bench': {
      // Sturdy park/studio bench with top flush at bounds.maxY (0.46 m).
      const topH = 0.07;
      addLegs(0.08, depth - 0.1, b.maxY - topH, 0.14, depth * 0.5, trim);
      addBox(wood, cx, b.maxY - topH * 0.5, cz - depth * 0.17, width, topH, depth * 0.46);
      addBox(wood, cx, b.maxY - topH * 0.5, cz + depth * 0.17, width, topH, depth * 0.46);
      addBox(trim, cx, 0.18, cz, width - 0.28, 0.05, 0.06);
      break;
    }
    case 'table': {
      // Four legs, apron frame, tabletop flush at bounds.maxY (0.76 m).
      const topH = 0.06;
      addLegs(0.07, 0.07, b.maxY - topH, 0.1, 0.08, wood);
      addBox(trim, cx, b.maxY - topH - 0.04, cz, width - 0.2, 0.07, depth - 0.16);
      addBox(wood, cx, b.maxY - topH * 0.5, cz, width, topH, depth);
      break;
    }
    case 'wall': {
      // Matte architectural wall panel matching bounds (z = -0.15..0, y = 0..2.4).
      addBox(wallMat, cx, height * 0.5, cz, width, height, depth);
      addBox(trim, cx, 0.08, b.maxZ + 0.01, width, 0.16, 0.02);
      break;
    }
  }

  return {
    kind,
    group,
    place(placement: FurniturePlacement) {
      group.position.set(placement.position[0], placement.position[1], placement.position[2]);
      group.rotation.set(0, placement.yawRad ?? 0, 0);
      group.updateMatrixWorld(true);
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      wood.dispose();
      fabric.dispose();
      accent.dispose();
      trim.dispose();
      wallMat.dispose();
    },
  };
}

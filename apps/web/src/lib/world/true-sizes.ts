// How large the big buildings of a town really are, in metres. Each kind has its usual size first and smaller ones after
// it, all of them still real: a crowded street gets the largest that its ground has room for.

import type { WorldKitId } from '@lifesim/bundled';

export interface TrueSize {
  w: number;
  d: number;
  storeys: number;
}
export type BigBuilding =
  | 'court'
  | 'barn'
  | 'garage'
  | 'factory'
  | 'warehouse'
  | 'works'
  | 'sanitation'
  | 'theatre'
  | 'mansion'
  | 'guildhall'
  | 'lodge'
  | 'watchtower'
  | 'cavern';

const size = (w: number, d: number, storeys: number): TrueSize => ({ w, d, storeys });

/** Towns with streets, machines and money for public buildings. */
const TOWN: Readonly<Record<BigBuilding, readonly TrueSize[]>> = {
  court: [size(28, 19, 2), size(24, 16, 2), size(20, 14, 2), size(16, 11, 2)],
  barn: [size(22, 13, 2), size(18, 11, 2), size(14, 9, 2)],
  garage: [size(18, 12, 1), size(15, 10, 1), size(12, 8, 1)],
  factory: [size(40, 24, 2), size(32, 20, 2), size(24, 16, 2), size(18, 12, 2)],
  warehouse: [size(34, 21, 2), size(26, 17, 2), size(20, 13, 2), size(16, 11, 1)],
  works: [size(24, 15, 1), size(18, 12, 1), size(14, 9, 1)],
  sanitation: [size(16, 10, 1), size(12, 8, 1), size(9, 6, 1)],
  theatre: [size(36, 28, 3), size(30, 24, 3), size(24, 19, 2), size(19, 15, 2)],
  mansion: [size(32, 26, 2), size(26, 22, 2), size(20, 17, 2), size(16, 14, 2)],
  guildhall: [size(26, 15, 2), size(20, 13, 2), size(15, 10, 2)],
  lodge: [size(16, 16, 1), size(12, 12, 1)],
  watchtower: [size(8, 8, 4), size(7.5, 7.5, 3)],
  cavern: [size(12, 9, 1), size(9.5, 7.5, 1)],
};

/** Villages and small walled towns: everything raised by hand, with timber no longer than a tree. */
const VILLAGE: Partial<Record<BigBuilding, readonly TrueSize[]>> = {
  court: [size(17, 11, 2), size(14, 9.5, 2), size(11.5, 8, 2)],
  barn: [size(18, 9.5, 2), size(14, 8.5, 2), size(10.5, 7.5, 2)],
  garage: [size(11, 8, 1), size(9, 7, 1)],
  factory: [size(18, 11, 2), size(14, 9, 2), size(11, 8, 2)],
  warehouse: [size(20, 10, 1), size(15, 9, 1), size(11, 8, 1)],
  works: [size(14, 9, 1), size(11, 7.5, 1)],
  sanitation: [size(9.5, 7, 1), size(8, 6, 1)],
};

/** Camps of the first people: nothing longer than a longhouse. */
const CAMP: Partial<Record<BigBuilding, readonly TrueSize[]>> = {
  ...VILLAGE,
  court: [size(12, 9, 1), size(9.5, 7.5, 1)],
  barn: [size(11, 7.5, 1), size(9, 6.5, 1)],
  garage: [size(9, 7, 1)],
};

export function trueSizes(kind: BigBuilding, kit: WorldKitId | null | undefined, scale = 1): readonly TrueSize[] {
  const own = kit === 'primitive' ? CAMP : kit === 'medieval' || kit === 'fey' ? VILLAGE : null;
  const list = own?.[kind] ?? TOWN[kind];
  if (Math.abs(scale - 1) < 1e-4) return list;
  const s = Math.max(0.78, Math.min(1.3, scale));
  const roundHalf = (v: number) => Math.round(v * 2) / 2;
  return list.map((sz) => ({
    w: Math.max(6, roundHalf(sz.w * s)),
    d: Math.max(5, roundHalf(sz.d * s)),
    storeys: sz.storeys,
  }));
}

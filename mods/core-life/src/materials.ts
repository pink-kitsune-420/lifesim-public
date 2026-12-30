// Setting-free canonical physical material registry (`materials`).
// Shared by terrain deltas, structural integrity, salvage drops, and future factory processes.
// Pure deterministic helpers — zero `game.rng` mutation.

import type { Game, Id, ModApi } from '@lifesim/engine';

export const MATERIALS_REGISTRY = 'materials';

export type MaterialCategory = 'earth' | 'stone' | 'wood' | 'metal' | 'glass' | 'masonry' | 'fabric' | 'synthetic' | 'organic' | 'composite';

export interface MaterialSalvageYield {
  itemId: Id;
  qty: number;
  fallbackItemId?: Id;
}

export interface MaterialDef {
  id: Id;
  label: string;
  category: MaterialCategory;
  densityKgM3: number;
  hardness: number;
  maxIntegrity: number;
  flammability: number;
  conductivity: number;
  salvageYields: MaterialSalvageYield[];
  strataDepthRange?: [number, number];
  eraTags?: string[];
}

export const CORE_MATERIALS: readonly MaterialDef[] = [
  {
    id: 'topsoil',
    label: 'Topsoil',
    category: 'earth',
    densityKgM3: 1300,
    hardness: 1,
    maxIntegrity: 40,
    flammability: 0,
    conductivity: 0.1,
    salvageYields: [{ itemId: 'terrain.soil', qty: 1, fallbackItemId: 'salvage.rubble' }],
    strataDepthRange: [0, 0.8],
  },
  {
    id: 'clay',
    label: 'Clay',
    category: 'earth',
    densityKgM3: 1700,
    hardness: 2,
    maxIntegrity: 55,
    flammability: 0,
    conductivity: 0.15,
    salvageYields: [{ itemId: 'clay', qty: 1, fallbackItemId: 'salvage.rubble' }],
    strataDepthRange: [0.6, 2.0],
  },
  {
    id: 'sand',
    label: 'Sand',
    category: 'earth',
    densityKgM3: 1600,
    hardness: 1,
    maxIntegrity: 35,
    flammability: 0,
    conductivity: 0.05,
    salvageYields: [{ itemId: 'terrain.sand', qty: 1, fallbackItemId: 'salvage.rubble' }],
    strataDepthRange: [0.2, 1.8],
  },
  {
    id: 'gravel',
    label: 'Gravel',
    category: 'stone',
    densityKgM3: 1850,
    hardness: 2,
    maxIntegrity: 60,
    flammability: 0,
    conductivity: 0.05,
    salvageYields: [{ itemId: 'building-stone', qty: 1, fallbackItemId: 'salvage.stone' }],
    strataDepthRange: [0.8, 2.6],
  },
  {
    id: 'stone',
    label: 'Stone',
    category: 'stone',
    densityKgM3: 2550,
    hardness: 6,
    maxIntegrity: 160,
    flammability: 0,
    conductivity: 0.05,
    salvageYields: [{ itemId: 'building-stone', qty: 2, fallbackItemId: 'salvage.stone' }],
    strataDepthRange: [1.8, 12.0],
  },
  {
    id: 'limestone',
    label: 'Limestone',
    category: 'stone',
    densityKgM3: 2400,
    hardness: 5,
    maxIntegrity: 140,
    flammability: 0,
    conductivity: 0.05,
    salvageYields: [{ itemId: 'limestone', qty: 2, fallbackItemId: 'salvage.stone' }],
    strataDepthRange: [1.5, 6.0],
  },
  {
    id: 'brick',
    label: 'Brick',
    category: 'masonry',
    densityKgM3: 1920,
    hardness: 5,
    maxIntegrity: 130,
    flammability: 0,
    conductivity: 0.05,
    salvageYields: [
      { itemId: 'building-stone', qty: 2, fallbackItemId: 'salvage.stone' },
      { itemId: 'clay', qty: 1, fallbackItemId: 'salvage.rubble' },
    ],
  },
  {
    id: 'concrete',
    label: 'Concrete',
    category: 'masonry',
    densityKgM3: 2400,
    hardness: 7,
    maxIntegrity: 180,
    flammability: 0,
    conductivity: 0.08,
    salvageYields: [
      { itemId: 'building-stone', qty: 2, fallbackItemId: 'salvage.stone' },
      { itemId: 'scrap-metal', qty: 1, fallbackItemId: 'salvage.metal' },
    ],
    eraTags: ['industrial', 'electric', 'digital', 'connected', 'automated', 'starfaring'],
  },
  {
    id: 'asphalt',
    label: 'Asphalt',
    category: 'composite',
    densityKgM3: 2320,
    hardness: 5,
    maxIntegrity: 120,
    flammability: 0.15,
    conductivity: 0.05,
    salvageYields: [{ itemId: 'building-stone', qty: 1, fallbackItemId: 'salvage.rubble' }],
    eraTags: ['electric', 'digital', 'connected', 'automated', 'starfaring'],
  },
  {
    id: 'wood',
    label: 'Timber',
    category: 'wood',
    densityKgM3: 620,
    hardness: 3,
    maxIntegrity: 85,
    flammability: 0.85,
    conductivity: 0.01,
    salvageYields: [
      { itemId: 'planks', qty: 2, fallbackItemId: 'salvage.wood' },
      { itemId: 'nails', qty: 1, fallbackItemId: 'salvage.metal' },
    ],
  },
  {
    id: 'hardwood',
    label: 'Hardwood',
    category: 'wood',
    densityKgM3: 780,
    hardness: 4,
    maxIntegrity: 110,
    flammability: 0.72,
    conductivity: 0.01,
    salvageYields: [
      { itemId: 'planks', qty: 3, fallbackItemId: 'salvage.wood' },
      { itemId: 'nails', qty: 1, fallbackItemId: 'salvage.metal' },
    ],
  },
  {
    id: 'steel',
    label: 'Steel',
    category: 'metal',
    densityKgM3: 7850,
    hardness: 8,
    maxIntegrity: 100,
    flammability: 0,
    conductivity: 0.85,
    salvageYields: [
      { itemId: 'scrap-metal', qty: 2, fallbackItemId: 'salvage.metal' },
      { itemId: 'spare-parts', qty: 1, fallbackItemId: 'salvage.parts' },
    ],
    eraTags: ['steam', 'electric', 'digital', 'connected', 'automated', 'starfaring'],
  },
  {
    id: 'iron',
    label: 'Wrought Iron',
    category: 'metal',
    densityKgM3: 7750,
    hardness: 7,
    maxIntegrity: 110,
    flammability: 0,
    conductivity: 0.82,
    salvageYields: [{ itemId: 'scrap-metal', qty: 2, fallbackItemId: 'salvage.metal' }],
  },
  {
    id: 'copper',
    label: 'Copper',
    category: 'metal',
    densityKgM3: 8960,
    hardness: 5,
    maxIntegrity: 85,
    flammability: 0,
    conductivity: 0.99,
    salvageYields: [
      { itemId: 'scrap-metal', qty: 1, fallbackItemId: 'salvage.metal' },
      { itemId: 'spare-parts', qty: 1, fallbackItemId: 'salvage.parts' },
    ],
  },
  {
    id: 'glass',
    label: 'Glass',
    category: 'glass',
    densityKgM3: 2500,
    hardness: 2,
    maxIntegrity: 30,
    flammability: 0,
    conductivity: 0.0,
    salvageYields: [{ itemId: 'salvage.glass', qty: 2 }],
  },
  {
    id: 'fabric',
    label: 'Fabric',
    category: 'fabric',
    densityKgM3: 320,
    hardness: 1,
    maxIntegrity: 25,
    flammability: 0.9,
    conductivity: 0.0,
    salvageYields: [{ itemId: 'scrap-cloth', qty: 2, fallbackItemId: 'salvage.cloth' }],
  },
  {
    id: 'plastic',
    label: 'Plastic',
    category: 'synthetic',
    densityKgM3: 1150,
    hardness: 2,
    maxIntegrity: 45,
    flammability: 0.65,
    conductivity: 0.0,
    salvageYields: [{ itemId: 'spare-parts', qty: 1, fallbackItemId: 'salvage.parts' }],
    eraTags: ['digital', 'connected', 'automated', 'starfaring'],
  },
  {
    id: 'crystal',
    label: 'Crystal',
    category: 'stone',
    densityKgM3: 2650,
    hardness: 7,
    maxIntegrity: 125,
    flammability: 0,
    conductivity: 0.35,
    salvageYields: [{ itemId: 'raw-crystal', qty: 1, fallbackItemId: 'salvage.stone' }],
    strataDepthRange: [5.0, 12.0],
  },
];

const FALLBACK_SALVAGE_ITEMS = [
  { id: 'salvage.wood', label: 'Salvaged Timber', price: 2, description: 'Usable planks and battens pulled from a structure.' },
  { id: 'salvage.metal', label: 'Salvaged Metal', price: 3, description: 'Bent steel, brackets, and scrap hardware.' },
  { id: 'salvage.stone', label: 'Salvaged Stone', price: 2, description: 'Broken masonry chunks and dressed rubble.' },
  { id: 'salvage.glass', label: 'Broken Glass', price: 1, description: 'Thick shards from a shattered pane.' },
  { id: 'salvage.parts', label: 'Salvaged Parts', price: 4, description: 'Fittings, switches, wires, and small fasteners.' },
  { id: 'salvage.cloth', label: 'Salvaged Cloth', price: 1, description: 'Torn canvas and upholstery scraps.' },
  { id: 'salvage.rubble', label: 'Rubble', price: 1, description: 'Crushed aggregate, dirt, and plaster.' },
] as const;

export function materialsOf(game: Game): MaterialDef[] {
  return [...(game.content.customRegistry<MaterialDef>(MATERIALS_REGISTRY)?.all() ?? [])];
}

export function materialOf(game: Game, id: Id): MaterialDef | undefined {
  return game.content.customRegistry<MaterialDef>(MATERIALS_REGISTRY)?.get(id);
}

/** Deterministic mapping from world object/structure kinds to canonical `materials` IDs. */
export function inferMaterialForKind(kind: string): Id {
  const k = kind.toLowerCase();
  if (k.includes('window') || k.includes('glass') || k.includes('pane')) return 'glass';
  if (k.includes('pipe') || k.includes('stopcock') || k.includes('gas-valve') || k.includes('hydrant') || k.includes('valve')) return 'copper';
  if (
    k.includes('car') ||
    k.includes('lamp') ||
    k.includes('power-pole') ||
    k.includes('telegraph-pole') ||
    k.includes('utility-pole') ||
    k.includes('bin') ||
    k.includes('bus-stop') ||
    k.includes('vehicle') ||
    k.includes('metal')
  ) {
    return 'steel';
  }
  if (k.includes('road') || k.includes('pavement') || k.includes('asphalt')) return 'asphalt';
  if (k.includes('rock') || k.includes('boulder') || k.includes('monument') || k.includes('stone')) return 'stone';
  if (k.includes('building') || k.includes('wall') || k.includes('roof') || k.includes('brick')) return 'brick';
  if (k.includes('cloth') || k.includes('tent') || k.includes('awning') || k.includes('banner')) return 'fabric';
  if (k.includes('tree') || k.includes('bench') || k.includes('fence') || k.includes('crate') || k.includes('wood') || k.includes('furniture')) {
    return 'wood';
  }
  return 'wood';
}

/** Resolve salvage drops for a broken material, preferring loaded mod items and falling back safely. */
export function resolveSalvageDrops(game: Game, materialId: Id, opts?: { ratio?: number; toolBonus?: number }): { itemId: Id; qty: number }[] {
  const def = materialOf(game, materialId);
  if (!def) return [];
  const ratio = Math.max(0.1, opts?.ratio ?? 1);
  const bonus = Math.max(0, opts?.toolBonus ?? 0);
  const out: { itemId: Id; qty: number }[] = [];
  for (const y of def.salvageYields) {
    const resolved = game.content.items.has(y.itemId)
      ? y.itemId
      : y.fallbackItemId && game.content.items.has(y.fallbackItemId)
        ? y.fallbackItemId
        : null;
    if (!resolved) continue;
    const qty = Math.max(1, Math.round(y.qty * ratio + bonus));
    out.push({ itemId: resolved, qty });
  }
  return out;
}

export function registerMaterials(api: ModApi): void {
  const reg = api.defineRegistry<MaterialDef>(MATERIALS_REGISTRY);
  for (const mat of CORE_MATERIALS) reg.add(mat);
  for (const item of FALLBACK_SALVAGE_ITEMS) {
    api.item({ ...item, tags: ['material', 'salvage'] });
  }
}

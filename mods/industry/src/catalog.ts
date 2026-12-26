// Era-themed industrial supply-chain catalog: raw extraction, oil/fuel distillation, lumber/sawmill processing,
// manufacturing, warehousing, and shop stockroom palettes. Pure data + setting-free helpers.
import type { Id, ItemDef, World } from '@lifesim/engine';
import { groundOfDistrict } from '@lifesim/mod-core-life';

export type IndustryEra = 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';
export type FacilityKind = 'mine' | 'oil-refinery' | 'sawmill' | 'factory' | 'warehouse';
export type SupplyMode = 'living' | 'strict' | 'abundant';

export interface ProcessRecipe {
  id: Id;
  facility: FacilityKind;
  label: string;
  description: string;
  inputs: Readonly<Record<Id, number>>;
  outputs: Readonly<Record<Id, number>>;
  minutes: number;
  skill?: Id;
  pay: number;
  eras?: readonly IndustryEra[];
}

export interface FacilityTheme {
  name: string;
  workerRole: string;
  uniformMain: string;
  uniformTrim: string;
}

export const ALL_FACILITY_KINDS: readonly FacilityKind[] = ['mine', 'oil-refinery', 'sawmill', 'factory', 'warehouse'];

export function inferIndustryEra(world: World, district?: Id): IndustryEra {
  const kit = String(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit ?? '').toLowerCase();
  const age = String(world.flags.techAge ?? world.flags.era ?? '').toLowerCase();
  const timeline = String(world.flags.techTimeline ?? '').toLowerCase();
  const magic = String(world.flags.magicLevel ?? '').toLowerCase();
  const tag = `${kit} ${age} ${timeline}`;
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag) || magic === 'common' || magic === 'abundant') return 'arcane';
  if (/\b(station|lunar|martian|otherworld|sci-?fi|space|future|orbit|colony|cyber|starfaring|automated)\b/.test(tag)) return 'scifi';
  if (/\b(medieval|feudal|ancient|primitive|ruined|aldermere|shire|castle)\b/.test(tag)) return 'medieval';
  if (/\b(steam|industrial|victorian|gaslight|brass|ironbridge|electric|188\d|189\d|190\d|191\d)\b/.test(tag)) return 'industrial';
  return 'modern';
}

export const FACILITY_THEMES: Readonly<Record<IndustryEra, Readonly<Record<FacilityKind, FacilityTheme>>>> = {
  medieval: {
    mine: { name: 'Quarry & Bog-Iron Mine', workerRole: 'Quarry Miner', uniformMain: '#57534e', uniformTrim: '#d97706' },
    'oil-refinery': { name: 'Pitch & Tar Works', workerRole: 'Tar Burner', uniformMain: '#44403c', uniformTrim: '#a16207' },
    sawmill: { name: 'Sawpit & Timber Yard', workerRole: 'Sawyer', uniformMain: '#78350f', uniformTrim: '#f59e0b' },
    factory: { name: 'Guild Works & Mill', workerRole: 'Master Smith', uniformMain: '#3f3f46', uniformTrim: '#dc2626' },
    warehouse: { name: 'Guild Granary & Depot', workerRole: 'Storekeeper', uniformMain: '#365314', uniformTrim: '#e5e7eb' },
  },
  industrial: {
    mine: { name: 'Coal & Iron Pit', workerRole: 'Collier', uniformMain: '#334155', uniformTrim: '#fbbf24' },
    'oil-refinery': { name: 'Oil Derrick & Still', workerRole: 'Still Operator', uniformMain: '#1f2937', uniformTrim: '#ea580c' },
    sawmill: { name: 'Steam Sawmill', workerRole: 'Millwright', uniformMain: '#7c2d12', uniformTrim: '#fde047' },
    factory: { name: 'Iron Foundry & Works', workerRole: 'Foundryman', uniformMain: '#374151', uniformTrim: '#f97316' },
    warehouse: { name: 'Brick Freight Warehouse', workerRole: 'Freight Clerk', uniformMain: '#1e3a5f', uniformTrim: '#f8fafc' },
  },
  modern: {
    mine: { name: 'Open-Pit & Ore Mine', workerRole: 'Mine Operator', uniformMain: '#374151', uniformTrim: '#facc15' },
    'oil-refinery': { name: 'Crude Oil Refinery', workerRole: 'Refinery Tech', uniformMain: '#1e293b', uniformTrim: '#f97316' },
    sawmill: { name: 'Automated Lumber Mill', workerRole: 'Sawmill Tech', uniformMain: '#92400e', uniformTrim: '#fde047' },
    factory: { name: 'Manufacturing Plant', workerRole: 'Assembly Tech', uniformMain: '#1d4ed8', uniformTrim: '#e2e8f0' },
    warehouse: { name: 'Logistics Warehouse', workerRole: 'Logistics Lead', uniformMain: '#0f766e', uniformTrim: '#fde047' },
  },
  arcane: {
    mine: { name: 'Crystal Vein Quarry', workerRole: 'Vein Cutter', uniformMain: '#312e81', uniformTrim: '#67e8f9' },
    'oil-refinery': { name: 'Aether Distillery', workerRole: 'Aether Alchemist', uniformMain: '#4c1d95', uniformTrim: '#a5f3fc' },
    sawmill: { name: 'Ley-Saw Timber Yard', workerRole: 'Arcane Sawyer', uniformMain: '#065f46', uniformTrim: '#6ee7b7' },
    factory: { name: 'Artificer Works', workerRole: 'Artificer', uniformMain: '#1e3a8a', uniformTrim: '#c4b5fd' },
    warehouse: { name: 'Guild Vault & Depot', workerRole: 'Vault Warden', uniformMain: '#3730a3', uniformTrim: '#fde68a' },
  },
  scifi: {
    mine: { name: 'Regolith Extraction Rig', workerRole: 'Extractor Tech', uniformMain: '#334155', uniformTrim: '#38bdf8' },
    'oil-refinery': { name: 'Hydrocarbon Synthesizer', workerRole: 'Synth Engineer', uniformMain: '#0f172a', uniformTrim: '#f59e0b' },
    sawmill: { name: 'Composite Timber Fab', workerRole: 'Fab Operator', uniformMain: '#166534', uniformTrim: '#bef264' },
    factory: { name: 'Automated Fab Bay', workerRole: 'Systems Tech', uniformMain: '#1e40af', uniformTrim: '#7dd3fc' },
    warehouse: { name: 'Orbital Cargo Depot', workerRole: 'Quartermaster', uniformMain: '#0f766e', uniformTrim: '#f1f5f9' },
  },
};

export const INDUSTRY_ITEMS: readonly ItemDef[] = [
  // Mining & Minerals
  {
    id: 'raw-ore',
    label: 'Raw iron ore',
    price: 14,
    tags: ['material', 'material:ore', 'industry:raw'],
    description: 'Freshly blasted iron-bearing rock ready for smelting.',
  },
  {
    id: 'coal-seam',
    label: 'Raw coal',
    price: 10,
    tags: ['material', 'fuel', 'industry:raw'],
    description: 'High-heat bituminous fuel extracted from underground seams.',
  },
  {
    id: 'limestone',
    label: 'Quarried limestone',
    price: 9,
    tags: ['material', 'material:stone', 'industry:raw'],
    description: 'Crushed calcium carbonate stone for cement and glass.',
  },
  {
    id: 'raw-crystal',
    label: 'Uncut crystal vein',
    price: 22,
    tags: ['material', 'magic', 'industry:raw'],
    description: 'Raw resonant crystal mined from deep ley-line faults.',
  },
  {
    id: 'iron-ingot',
    label: 'Smelted iron ingot',
    price: 26,
    tags: ['material', 'material:metal', 'industry:processed'],
    description: 'Dense cast iron bar poured straight from the smelter.',
  },
  {
    id: 'steel-plate',
    label: 'Rolled steel plate',
    price: 42,
    tags: ['material', 'material:metal', 'industry:processed'],
    description: 'Tempered structural steel sheet for machinery and frames.',
  },
  {
    id: 'copper-wire',
    label: 'Drawn copper wire',
    price: 30,
    tags: ['material', 'material:metal', 'industry:processed'],
    description: 'Conductive coil drawn for circuits, motors, and wiring.',
  },
  {
    id: 'cement-bag',
    label: 'Bagged cement',
    price: 18,
    tags: ['material', 'material:cement', 'industry:processed'],
    description: 'Kiln-roasted limestone powder ready for mortar and concrete.',
  },
  {
    id: 'refined-crystal',
    label: 'Faceted crystal core',
    price: 48,
    tags: ['material', 'magic', 'industry:processed'],
    description: 'Precision-cut arcane conduit crystal radiating steady light.',
  },
  // Oil & Fuel Processing
  {
    id: 'crude-oil',
    label: 'Barrel of crude oil',
    price: 24,
    tags: ['material', 'fuel', 'industry:raw'],
    description: 'Unrefined petroleum drum bound for fractional distillation.',
  },
  {
    id: 'pine-pitch',
    label: 'Raw pine pitch',
    price: 16,
    tags: ['material', 'fuel', 'industry:raw'],
    description: 'Thick resinous pitch boiled down for waterproofing and lamps.',
  },
  {
    id: 'refined-fuel',
    label: 'Refined fuel drum',
    price: 38,
    tags: ['fuel', 'industry:processed', 'sold:gear'],
    description: 'Clean distilled fuel ready for vehicles, boilers, and generators.',
  },
  {
    id: 'lubricant-oil',
    label: 'Machine lubricant',
    price: 22,
    tags: ['material', 'industry:processed', 'sold:gear'],
    description: 'Heavy refined oil keeping bearings, saws, and gears running smooth.',
  },
  {
    id: 'plastic-pellets',
    label: 'Polymer resin pellets',
    price: 28,
    tags: ['material', 'industry:processed'],
    description: 'Cracked petrochemical feedstock molded into modern casings and goods.',
  },
  {
    id: 'bitumen',
    label: 'Roofing & road bitumen',
    price: 20,
    tags: ['material', 'industry:processed'],
    description: 'Dense asphalt pitch for paving roads and sealing roofs.',
  },
  {
    id: 'distilled-aether',
    label: 'Distilled aether flask',
    price: 52,
    tags: ['fuel', 'magic', 'industry:processed'],
    description: 'Purified volatile aether condensed inside brass-capped glass.',
  },
  // Lumberjack & Sawmill Processing
  {
    id: 'raw-timber',
    label: 'Felled timber log',
    price: 12,
    tags: ['material', 'material:wood', 'industry:raw'],
    description: 'Fresh-cut trunk hauled in from the woods or timber camp.',
  },
  {
    id: 'debarked-log',
    label: 'Debarked sawmill log',
    price: 18,
    tags: ['material', 'material:wood', 'industry:processed'],
    description: 'Stripped clean on the debarker carriage for clean saw cuts.',
  },
  {
    id: 'lumber-plank',
    label: 'Kiln-dried lumber plank',
    price: 16,
    tags: ['material', 'material:wood', 'industry:processed', 'sold:hardware'],
    description: 'Seasoned structural plank ready for carpentry and pallets.',
  },
  {
    id: 'structural-beam',
    label: 'Milled structural beam',
    price: 34,
    tags: ['material', 'material:wood', 'industry:processed'],
    description: 'Heavy square-cut timber beam supporting roofs and frames.',
  },
  {
    id: 'wood-pulp',
    label: 'Pressed wood pulp',
    price: 11,
    tags: ['material', 'industry:processed'],
    description: 'Fibrous pulp pressed from sawmill offcuts for cartons and paper.',
  },
  {
    id: 'charcoal-sack',
    label: 'Kiln charcoal sack',
    price: 15,
    tags: ['fuel', 'industry:processed'],
    description: 'Slow-burned carbon fuel for forges, smelters, and winter hearths.',
  },
  // Manufacturing & Wholesale Goods
  {
    id: 'machine-parts',
    label: 'Machined mechanical parts',
    price: 56,
    tags: ['material', 'industry:goods', 'sold:gear'],
    description: 'Precision gears, bearings, and housings stamped on factory lines.',
  },
  {
    id: 'glass-pane',
    label: 'Tempered glass pane',
    price: 28,
    tags: ['material', 'industry:goods'],
    description: 'Clear kiln-melted window glass packed in wooden frames.',
  },
  {
    id: 'fabric-bolt',
    label: 'Woven fabric bolt',
    price: 22,
    tags: ['material', 'industry:goods'],
    description: 'Mill-loomed textile roll supplying tailors and upholsterers.',
  },
  {
    id: 'electronics-kit',
    label: 'Circuit & electronics kit',
    price: 64,
    tags: ['material', 'industry:goods', 'sold:gear'],
    description: 'Assembled wiring harness, relays, and circuit modules.',
  },
  {
    id: 'packaged-goods',
    label: 'Wholesale boxed goods',
    price: 32,
    tags: ['industry:goods'],
    description: 'Sealed cartons ready for warehouse palletizing and shop shelves.',
  },
  {
    id: 'supply-pallet',
    label: 'Shop restock pallet',
    price: 78,
    tags: ['industry:pallet'],
    description: 'Shrink-wrapped pallet of wholesale stock ready for shop backrooms.',
  },
];

export const PROCESS_RECIPES: readonly ProcessRecipe[] = [
  // Mine / Quarry
  {
    id: 'mine.extract-ore',
    facility: 'mine',
    label: 'Extract ore & coal',
    description: 'Cut and haul raw iron ore and coal out of the main face.',
    inputs: {},
    outputs: { 'raw-ore': 2, 'coal-seam': 1 },
    minutes: 45,
    skill: 'skill.fitness',
    pay: 28,
  },
  {
    id: 'mine.quarry-limestone',
    facility: 'mine',
    label: 'Quarry limestone & crush cement',
    description: 'Blast limestone blocks and roast them into bagged cement.',
    inputs: {},
    outputs: { limestone: 2, 'cement-bag': 1 },
    minutes: 40,
    skill: 'skill.fitness',
    pay: 24,
  },
  {
    id: 'mine.smelt-iron',
    facility: 'mine',
    label: 'Smelt iron ingot',
    description: 'Fire raw iron ore with coal in the blast furnace to pour an ingot.',
    inputs: { 'raw-ore': 1, 'coal-seam': 1 },
    outputs: { 'iron-ingot': 1 },
    minutes: 40,
    skill: 'skill.handiness',
    pay: 34,
  },
  {
    id: 'mine.roll-steel',
    facility: 'mine',
    label: 'Roll steel plate',
    description: 'Forge refined iron ingot with extra coal into structural steel plate.',
    inputs: { 'iron-ingot': 1, 'coal-seam': 1 },
    outputs: { 'steel-plate': 1 },
    minutes: 50,
    skill: 'skill.handiness',
    pay: 44,
  },
  {
    id: 'mine.cut-crystal',
    facility: 'mine',
    label: 'Extract & facet crystal core',
    description: 'Carefully cleave resonant vein crystal into a stabilized core.',
    inputs: {},
    outputs: { 'raw-crystal': 1, 'refined-crystal': 1 },
    minutes: 45,
    skill: 'skill.magic',
    pay: 42,
    eras: ['arcane', 'scifi'],
  },
  // Oil Refinery / Pitch Works / Aether Distillery
  {
    id: 'oil.pump-crude',
    facility: 'oil-refinery',
    label: 'Pump crude oil drum',
    description: 'Cycle the derrick pumpjack and fill a sealed crude barrel.',
    inputs: {},
    outputs: { 'crude-oil': 2 },
    minutes: 40,
    skill: 'skill.handiness',
    pay: 30,
  },
  {
    id: 'oil.distill-fuel',
    facility: 'oil-refinery',
    label: 'Fractional distill fuel & lube',
    description: 'Separate crude oil into refined fuel, lubricant oil, and bitumen.',
    inputs: { 'crude-oil': 1 },
    outputs: { 'refined-fuel': 1, 'lubricant-oil': 1, bitumen: 1 },
    minutes: 50,
    skill: 'skill.handiness',
    pay: 46,
  },
  {
    id: 'oil.crack-polymer',
    facility: 'oil-refinery',
    label: 'Crack polymer resin pellets',
    description: 'Thermally crack petroleum feedstock into industrial plastic pellets.',
    inputs: { 'crude-oil': 1 },
    outputs: { 'plastic-pellets': 2 },
    minutes: 45,
    skill: 'skill.computing',
    pay: 40,
    eras: ['modern', 'scifi'],
  },
  {
    id: 'oil.distill-aether',
    facility: 'oil-refinery',
    label: 'Condense distilled aether',
    description: 'Boil raw crystal essence through brass coils into pure aether.',
    inputs: { 'raw-crystal': 1 },
    outputs: { 'distilled-aether': 1 },
    minutes: 45,
    skill: 'skill.magic',
    pay: 48,
    eras: ['arcane'],
  },
  // Sawmill / Timber Processing
  {
    id: 'saw.haul-timber',
    facility: 'sawmill',
    label: 'Fell & skid raw timber',
    description: 'Bring fresh timber logs onto the mill deck for debarking.',
    inputs: {},
    outputs: { 'raw-timber': 2 },
    minutes: 40,
    skill: 'skill.fitness',
    pay: 24,
  },
  {
    id: 'saw.debark',
    facility: 'sawmill',
    label: 'Debark raw log',
    description: 'Strip rough bark on the carriage so sawblades run clean.',
    inputs: { 'raw-timber': 1 },
    outputs: { 'debarked-log': 1 },
    minutes: 30,
    skill: 'skill.handiness',
    pay: 22,
  },
  {
    id: 'saw.mill-planks',
    facility: 'sawmill',
    label: 'Saw & kiln-dry lumber planks',
    description: 'Rip debarked logs into kiln-dried planks and wood pulp.',
    inputs: { 'debarked-log': 1 },
    outputs: { 'lumber-plank': 2, 'wood-pulp': 1 },
    minutes: 45,
    skill: 'skill.carpentry',
    pay: 34,
  },
  {
    id: 'saw.cut-beam',
    facility: 'sawmill',
    label: 'Mill structural beam',
    description: 'Square a heavy timber trunk into a load-bearing structural beam.',
    inputs: { 'debarked-log': 1 },
    outputs: { 'structural-beam': 1 },
    minutes: 45,
    skill: 'skill.carpentry',
    pay: 36,
  },
  {
    id: 'saw.kiln-charcoal',
    facility: 'sawmill',
    label: 'Burn kiln charcoal',
    description: 'Slow-roast offcuts and timber into clean forge charcoal.',
    inputs: { 'raw-timber': 1 },
    outputs: { 'charcoal-sack': 2 },
    minutes: 40,
    skill: 'skill.handiness',
    pay: 26,
  },
  // Factory / Foundry / Artificer Works
  {
    id: 'fac.machine-parts',
    facility: 'factory',
    label: 'Stamp machine parts',
    description: 'Mill steel plate with lubricant oil into precision mechanical parts.',
    inputs: { 'steel-plate': 1, 'lubricant-oil': 1 },
    outputs: { 'machine-parts': 1 },
    minutes: 50,
    skill: 'skill.handiness',
    pay: 52,
  },
  {
    id: 'fac.glass-pane',
    facility: 'factory',
    label: 'Melt tempered glass pane',
    description: 'Fuse limestone and coal in the furnace into clear window panes.',
    inputs: { limestone: 1, 'coal-seam': 1 },
    outputs: { 'glass-pane': 2 },
    minutes: 45,
    skill: 'skill.handiness',
    pay: 36,
  },
  {
    id: 'fac.electronics',
    facility: 'factory',
    label: 'Assemble electronics kit',
    description: 'Wire copper coils and polymer housings into tested circuit kits.',
    inputs: { 'copper-wire': 1, 'plastic-pellets': 1 },
    outputs: { 'electronics-kit': 1 },
    minutes: 55,
    skill: 'skill.computing',
    pay: 58,
    eras: ['modern', 'scifi'],
  },
  {
    id: 'fac.package-goods',
    facility: 'factory',
    label: 'Package wholesale goods',
    description: 'Pack finished consumer stock into pressed pulp cartons.',
    inputs: { 'wood-pulp': 1 },
    outputs: { 'packaged-goods': 2 },
    minutes: 35,
    skill: 'skill.handiness',
    pay: 28,
  },
  // Warehouse / Logistics Depot
  {
    id: 'wh.pack-pallet',
    facility: 'warehouse',
    label: 'Palletize shop restock load',
    description: 'Stack boxed goods onto lumber planks to build a delivery pallet.',
    inputs: { 'packaged-goods': 1, 'lumber-plank': 1 },
    outputs: { 'supply-pallet': 1 },
    minutes: 30,
    skill: 'skill.fitness',
    pay: 36,
  },
];

export function recipesForFacility(kind: FacilityKind, era: IndustryEra): ProcessRecipe[] {
  return PROCESS_RECIPES.filter((r) => r.facility === kind && (!r.eras || r.eras.includes(era)));
}

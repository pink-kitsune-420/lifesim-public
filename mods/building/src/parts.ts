// What houses are made of: a wall of brick, of logs, of wattle and daub or of whatever was lying about. Any mod can add a part;
// everything else asks how heavy it is, how much it bears, and what the weather and a fire do to it.
import type { Game, Id, ItemDef, World } from '@lifesim/engine';
import type { FrameKind, Placed, ReachOf } from './frame';
import type { HousePlan, Opening, Piece, Slot } from './plan';

export interface PartNeed {
  item?: Id;
  /** Any item with this tag will do. */
  tag?: string;
  n: number;
  label: string;
}

export interface BuildingPart {
  id: Id;
  /** Which part of a house it can be. */
  slot: Slot;
  label: string;
  description: string;
  /** World kits it belongs in (`worldKit`; `modern` for ordinary towns); all of them when left out. */
  kits?: readonly string[];
  /** For one piece: a square of floor or roof, a square's length of wall. */
  needs: readonly PartNeed[];
  /** Hours for one person who knows what they are doing. */
  hours: number;
  /** Kilograms of one piece, and how many it carries on top of itself. */
  weighs: number;
  bears: number;
  /** Squares it reaches between two walls: floors and roofs. */
  spans?: number;
  /** How readily it burns and how much water it takes up, each 0 to 1. */
  burns: number;
  soaks: number;
  /** How much of the weather it keeps out, 0 to 1. */
  keeps: number;
  look: { style: string; c: string; trim?: string };
}

export const kitOf = (world: World): string => String(world.flags.worldKit ?? 'modern');

const need = (tag: string, n: number, label: string): PartNeed => ({ tag: `material:${tag}`, n, label });
const planks = (n: number) => need('wood', n, 'planks');
const beams = (n: number) => need('beam', n, 'beams');
const nails = (n = 1) => need('fastening', n, 'nails');
const bricks = (n: number) => need('brick', n, 'packs of bricks');
const cement = (n: number) => need('mortar', n, 'bags of mortar');
const stone = (n: number) => need('stone', n, 'loads of stone');
const sheets = (n: number) => need('sheet', n, 'metal sheets');
const panels = (n: number) => need('hull', n, 'hull panels');

const NOW = ['modern', 'sci-fi'];
const OLD = ['medieval'];
const LEFT = ['ruined'];
const FAR = ['station', 'otherworld'];

export const PARTS: readonly BuildingPart[] = [
  { id: 'footing.concrete', slot: 'footing', label: 'Concrete slab', description: 'Dug out, filled and poured. It will outlast you.', kits: NOW, needs: [cement(4)], hours: 5, weighs: 4000, bears: 60000, burns: 0, soaks: 0.1, keeps: 1, look: { style: 'slab', c: '#b3b2ad' } },
  { id: 'footing.stone', slot: 'footing', label: 'Stone footing', description: 'Rough stone in a trench, packed tight.', kits: [...NOW, ...OLD, ...LEFT], needs: [stone(4)], hours: 7, weighs: 5000, bears: 45000, burns: 0, soaks: 0.25, keeps: 0.9, look: { style: 'stone', c: '#97938a' } },
  { id: 'footing.posts', slot: 'footing', label: 'Posts in the ground', description: 'Quick, cheap, and dry for as long as the posts are.', kits: [...NOW, ...OLD, ...LEFT], needs: [beams(2)], hours: 3, weighs: 200, bears: 14000, burns: 0.4, soaks: 0.6, keeps: 0.7, look: { style: 'posts', c: '#7d6248' } },
  { id: 'footing.pad', slot: 'footing', label: 'Levelled pad', description: 'Legs that find their own level on any ground.', kits: FAR, needs: [panels(1)], hours: 2, weighs: 400, bears: 50000, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#8f979d' } },
  { id: 'footing.caisson', slot: 'footing', label: 'Deep caisson piles', description: 'Rebar-reinforced piles drilled deep into bedrock for towers, factories and heavy works.', kits: NOW, needs: [cement(6), need('metal', 4, 'steel')], hours: 8, weighs: 9000, bears: 520000, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'caisson', c: '#8d9296', trim: '#52585e' } },

  { id: 'floor.boards', slot: 'floor', label: 'Floorboards', description: 'Boards over beams. The one by the stairs will creak.', kits: [...NOW, ...OLD, ...LEFT], needs: [planks(6), beams(2), nails()], hours: 3, weighs: 260, bears: 2600, spans: 2, burns: 0.8, soaks: 0.6, keeps: 0.8, look: { style: 'boards', c: '#b98d5e' } },
  { id: 'floor.concrete', slot: 'floor', label: 'Concrete floor', description: 'Heavy, silent, and it reaches further.', kits: ['sci-fi', 'modern'], needs: [cement(5), need('metal', 2, 'steel')], hours: 6, weighs: 2600, bears: 6000, spans: 3, burns: 0, soaks: 0.1, keeps: 1, look: { style: 'slab', c: '#bdbbb4' } },
  { id: 'floor.earth', slot: 'floor', label: 'Beaten earth', description: 'Clay, stamped flat. Only good for the ground floor.', kits: OLD, needs: [need('daub', 2, 'loads of clay')], hours: 2, weighs: 900, bears: 60000, spans: 0, burns: 0, soaks: 0.5, keeps: 0.6, look: { style: 'earth', c: '#9b7c57' } },
  { id: 'floor.deck', slot: 'floor', label: 'Deck plates', description: 'They ring a little under your boots.', kits: FAR, needs: [panels(1)], hours: 2, weighs: 180, bears: 5000, spans: 3, burns: 0.05, soaks: 0, keeps: 1, look: { style: 'slab', c: '#9aa3aa' } },

  { id: 'post.wood', slot: 'post', label: 'Timber post', description: 'A squared upright to carry a beam or a porch roof.', kits: [...NOW, ...OLD, ...LEFT], needs: [beams(1)], hours: 1.5, weighs: 55, bears: 12000, burns: 0.7, soaks: 0.5, keeps: 0.5, look: { style: 'boards', c: '#8d6844' } },
  { id: 'post.steel', slot: 'post', label: 'Steel column', description: 'Thin, stiff, and carries more than you will ever stack on it.', kits: NOW, needs: [need('metal', 2, 'steel')], hours: 2, weighs: 90, bears: 36000, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#7d868d' } },
  { id: 'post.core', slot: 'post', label: 'Reinforced core column', description: 'Concrete-encased steel column sized for high-rise cores and crane bays.', kits: NOW, needs: [cement(4), need('metal', 4, 'steel')], hours: 4, weighs: 420, bears: 300000, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#5a636b' } },
  { id: 'post.hull', slot: 'post', label: 'Alloy stanchion', description: 'Light enough for one person, strong enough for a deck.', kits: ['sci-fi', ...FAR], needs: [panels(1)], hours: 1, weighs: 60, bears: 32000, burns: 0, soaks: 0, keeps: 1, look: { style: 'panel', c: '#9aa3aa' } },

  { id: 'beam.wood', slot: 'beam', label: 'Timber beam', description: 'Carries an upper floor or a roof across an open gap.', kits: [...NOW, ...OLD, ...LEFT], needs: [beams(1), nails()], hours: 1.5, weighs: 60, bears: 8000, spans: 2, burns: 0.7, soaks: 0.5, keeps: 0.5, look: { style: 'boards', c: '#9b744b' } },
  { id: 'beam.steel', slot: 'beam', label: 'Steel girder', description: 'Wide openings with nothing in between.', kits: NOW, needs: [need('metal', 2, 'steel')], hours: 2.5, weighs: 110, bears: 24000, spans: 3, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#707980' } },
  { id: 'beam.truss', slot: 'beam', label: 'Steel truss', description: 'Open-web steel truss spanning wide factory halls and turbine bays.', kits: NOW, needs: [need('metal', 4, 'steel')], hours: 3.5, weighs: 210, bears: 48000, spans: 6, burns: 0, soaks: 0, keeps: 1, look: { style: 'truss', c: '#4c565e', trim: '#707980' } },
  { id: 'beam.hull', slot: 'beam', label: 'Alloy beam', description: 'Long clear spans with hardly any weight.', kits: ['sci-fi', ...FAR], needs: [panels(1)], hours: 1, weighs: 70, bears: 22000, spans: 4, burns: 0, soaks: 0, keeps: 1, look: { style: 'panel', c: '#9aa3aa' } },

  { id: 'wall.brick', slot: 'wall', label: 'Brick', description: 'Slow, dear, and there when your grandchildren are old.', kits: NOW, needs: [bricks(5), cement(1)], hours: 8, weighs: 3600, bears: 26000, burns: 0.02, soaks: 0.25, keeps: 1, look: { style: 'brick', c: '#b8684f', trim: '#efe6d8' } },
  { id: 'wall.frame', slot: 'wall', label: 'Timber frame and boards', description: 'A frame of beams with boards outside and wool between.', kits: [...NOW, ...LEFT], needs: [beams(3), planks(6), nails(2)], hours: 5, weighs: 420, bears: 9000, burns: 0.8, soaks: 0.6, keeps: 0.9, look: { style: 'boards', c: '#d9d2c2', trim: '#f7f3ea' } },
  { id: 'wall.logs', slot: 'wall', label: 'Logs', description: 'Whole trunks, notched at the corners, with moss in the gaps.', kits: [...NOW, ...OLD, ...LEFT], needs: [need('log', 6, 'logs')], hours: 6, weighs: 900, bears: 12000, burns: 0.5, soaks: 0.5, keeps: 0.95, look: { style: 'logs', c: '#8d6844', trim: '#6b4d31' } },
  { id: 'wall.wattle', slot: 'wall', label: 'Wattle and daub', description: 'Woven sticks between beams, plastered with clay, straw and worse.', kits: OLD, needs: [beams(2), need('stick', 5, 'bundles of sticks'), need('daub', 3, 'loads of clay')], hours: 5, weighs: 700, bears: 7000, burns: 0.5, soaks: 0.8, keeps: 0.85, look: { style: 'timbered', c: '#e6dcc3', trim: '#5f452e' } },
  { id: 'wall.stone', slot: 'wall', label: 'Stone', description: 'Every one of them lifted by hand. Twice, some of them.', kits: [...NOW, ...OLD, ...LEFT], needs: [stone(7), cement(1)], hours: 12, weighs: 5200, bears: 34000, burns: 0, soaks: 0.2, keeps: 0.95, look: { style: 'stone', c: '#a7a196', trim: '#877f72' } },
  { id: 'wall.battlement', slot: 'wall', label: 'Ashlar castle wall', description: 'Thick dressed stone bearing crenellated parapets and multi-storey keeps.', kits: [...OLD, ...NOW], needs: [stone(8), cement(2)], hours: 14, weighs: 2600, bears: 160000, burns: 0, soaks: 0.15, keeps: 0.98, look: { style: 'battlement', c: '#999388', trim: '#777166' } },
  { id: 'wall.curtain', slot: 'wall', label: 'Glass curtain wall', description: 'Unitized anodized mullions and double glazing built for high-rise towers.', kits: NOW, needs: [need('metal', 3, 'steel'), need('glass', 3, 'panes of glass')], hours: 6, weighs: 900, bears: 65000, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'curtain', c: '#6f9ec2', trim: '#2e3842' } },
  { id: 'wall.industrial', slot: 'wall', label: 'Industrial cladding wall', description: 'Brick dado wall under ribbed steel siding and high clerestory windows.', kits: NOW, needs: [bricks(3), sheets(3), need('metal', 2, 'steel')], hours: 6, weighs: 2800, bears: 80000, burns: 0.05, soaks: 0.1, keeps: 0.95, look: { style: 'industrial', c: '#8b4e3e', trim: '#636d75' } },
  { id: 'wall.salvage', slot: 'wall', label: 'Sheets and pallets', description: 'Corrugated iron, a car door and good intentions.', kits: LEFT, needs: [sheets(3), planks(2), nails()], hours: 3, weighs: 240, bears: 3800, burns: 0.35, soaks: 0.35, keeps: 0.6, look: { style: 'sheet', c: '#8f8a7e', trim: '#a5623c' } },
  { id: 'wall.hull', slot: 'wall', label: 'Hull panels', description: 'Two skins with nothing at all in between.', kits: ['sci-fi', ...FAR], needs: [panels(2)], hours: 2, weighs: 260, bears: 20000, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'panel', c: '#cfd5d8', trim: '#c8743c' } },

  { id: 'inner.studs', slot: 'inner', label: 'Studs and plaster', description: 'Straight, thin, and no secret is safe behind it.', kits: NOW, needs: [planks(5), nails()], hours: 2, weighs: 220, bears: 5000, burns: 0.5, soaks: 0.7, keeps: 0.3, look: { style: 'plaster', c: '#ece6da' } },
  { id: 'inner.boards', slot: 'inner', label: 'Board wall', description: 'Upright planks, nailed to a rail.', kits: [...OLD, ...LEFT, 'modern'], needs: [planks(5), beams(1)], hours: 2, weighs: 260, bears: 6000, burns: 0.8, soaks: 0.6, keeps: 0.3, look: { style: 'boards', c: '#a98459' } },
  { id: 'inner.brick', slot: 'inner', label: 'Brick', description: 'It carries a floor, and it stops a fire.', kits: NOW, needs: [bricks(4), cement(1)], hours: 6, weighs: 1900, bears: 20000, burns: 0.02, soaks: 0.25, keeps: 0.5, look: { style: 'brick', c: '#b8684f' } },
  { id: 'inner.panel', slot: 'inner', label: 'Bulkhead', description: 'It seals, if it has to.', kits: ['sci-fi', ...FAR], needs: [panels(1)], hours: 1.5, weighs: 120, bears: 16000, burns: 0.02, soaks: 0, keeps: 0.9, look: { style: 'panel', c: '#c3cace' } },

  { id: 'roof.tiles', slot: 'roof', label: 'Clay tiles', description: 'Rafters, battens and four hundred tiles.', kits: [...NOW, ...OLD], needs: [need('tile', 3, 'packs of tiles'), beams(2), planks(2)], hours: 6, weighs: 900, bears: 2400, spans: 4, burns: 0.3, soaks: 0.15, keeps: 1, look: { style: 'tiles', c: '#a9553f' } },
  { id: 'roof.shingles', slot: 'roof', label: 'Wooden shingles', description: 'Split, overlapped and silver in ten years.', kits: [...NOW, ...OLD, ...LEFT], needs: [planks(8), beams(2), nails()], hours: 5, weighs: 380, bears: 2000, spans: 4, burns: 0.9, soaks: 0.4, keeps: 0.95, look: { style: 'shingles', c: '#8a7259' } },
  { id: 'roof.thatch', slot: 'roof', label: 'Thatch', description: 'Warm in winter, cool in summer, and never, ever near a spark.', kits: OLD, needs: [need('straw', 5, 'bales of straw'), beams(2), need('stick', 2, 'bundles of sticks')], hours: 5, weighs: 420, bears: 1700, spans: 3, burns: 1, soaks: 0.35, keeps: 0.95, look: { style: 'thatch', c: '#c2a35c' } },
  { id: 'roof.sheet', slot: 'roof', label: 'Corrugated iron', description: 'When it rains, nobody hears a word.', kits: [...LEFT, 'modern'], needs: [sheets(3), beams(1), nails()], hours: 3, weighs: 160, bears: 1500, spans: 4, burns: 0.05, soaks: 0, keeps: 0.85, look: { style: 'sheet', c: '#8c9298' } },
  { id: 'roof.truss', slot: 'roof', label: 'Sawtooth truss roof', description: 'Wide-span steel trusses with angled northlight glazing strips.', kits: NOW, needs: [need('metal', 4, 'steel'), sheets(2), need('glass', 1, 'pane of glass')], hours: 5, weighs: 520, bears: 6000, spans: 6, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'truss', c: '#5c666e', trim: '#9ab6c9' } },
  { id: 'roof.battlement', slot: 'roof', label: 'Parapet deck', description: 'Flagstone roof deck ringed with crenellated stone merlons.', kits: [...OLD, ...NOW], needs: [stone(4), cement(2)], hours: 7, weighs: 900, bears: 8000, spans: 4, burns: 0, soaks: 0.15, keeps: 0.95, look: { style: 'battlement', c: '#9e988d', trim: '#777166' } },
  { id: 'roof.hull', slot: 'roof', label: 'Hull roof', description: 'Rated for micrometeorites. Rain is not a problem.', kits: ['sci-fi', ...FAR], needs: [panels(2)], hours: 2, weighs: 260, bears: 4000, spans: 5, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'panel', c: '#b9c1c6', trim: '#c8743c' } },

  { id: 'gutter.metal', slot: 'gutter', label: 'Gutters and downpipes', description: 'So that the rain goes down the pipe and not down the wall.', kits: [...NOW, ...LEFT, ...FAR], needs: [need('metal', 3, 'metal')], hours: 3, weighs: 30, bears: 60, burns: 0, soaks: 0, keeps: 1, look: { style: 'gutter', c: '#5d666d' } },
  { id: 'gutter.wood', slot: 'gutter', label: 'Wooden gutters', description: 'A hollowed trunk along the eaves and a barrel at the end.', kits: OLD, needs: [planks(4)], hours: 3, weighs: 50, bears: 60, burns: 0.5, soaks: 0.5, keeps: 0.8, look: { style: 'gutter', c: '#6b4d31' } },
  { id: 'stairs.wood', slot: 'stairs', label: 'Wooden stairs', description: 'Thirteen steps. Everybody counts them.', kits: [...NOW, ...OLD, ...LEFT], needs: [planks(8), beams(2), nails()], hours: 8, weighs: 200, bears: 800, burns: 0.8, soaks: 0.4, keeps: 1, look: { style: 'boards', c: '#a97c50' } },
  { id: 'stairs.metal', slot: 'stairs', label: 'Ladderway', description: 'Steep, and quick once you trust it.', kits: ['sci-fi', ...FAR], needs: [panels(1)], hours: 2, weighs: 120, bears: 1200, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#8f979d' } },
  { id: 'ladder.wood', slot: 'ladder', label: 'Wooden ladder', description: 'Two rails and ten rungs. Fast to set up, careful on the way down.', kits: [...NOW, ...OLD, ...LEFT], needs: [planks(4), nails()], hours: 1.5, weighs: 25, bears: 400, burns: 0.8, soaks: 0.4, keeps: 0, look: { style: 'boards', c: '#b98d5e' } },
  { id: 'ladder.metal', slot: 'ladder', label: 'Metal ladder', description: 'Bolted tight, never warps in the rain.', kits: [...NOW, ...LEFT, ...FAR], needs: [need('metal', 2, 'metal')], hours: 1, weighs: 30, bears: 800, burns: 0, soaks: 0, keeps: 0, look: { style: 'slab', c: '#8f979d' } },
  { id: 'chimney.brick', slot: 'chimney', label: 'Brick chimney', description: 'A proper fire, and somewhere for the smoke to go.', kits: NOW, needs: [bricks(6), cement(1)], hours: 10, weighs: 2200, bears: 4000, burns: 0, soaks: 0.2, keeps: 1, look: { style: 'brick', c: '#a45c46' } },
  { id: 'chimney.stone', slot: 'chimney', label: 'Stone chimney', description: 'A hearth at the bottom and a jackdaw at the top.', kits: [...OLD, ...LEFT], needs: [stone(6), cement(1)], hours: 12, weighs: 3000, bears: 4000, burns: 0, soaks: 0.2, keeps: 1, look: { style: 'stone', c: '#8f8a80' } },
  { id: 'chimney.flue', slot: 'chimney', label: 'Metal stovepipe flue', description: 'Insulated steel pipe straight up through the roof for a woodstove.', kits: [...NOW, ...LEFT], needs: [need('metal', 4, 'pipe')], hours: 4, weighs: 45, bears: 400, burns: 0, soaks: 0, keeps: 1, look: { style: 'metal', c: '#464d54' } },
  { id: 'wiring.copper', slot: 'wiring', label: 'Wiring', description: 'Sockets, switches and a box of fuses.', kits: [...NOW, ...LEFT, ...FAR], needs: [need('parts', 3, 'electrical parts')], hours: 8, weighs: 20, bears: 0, burns: 0.3, soaks: 0, keeps: 1, look: { style: 'none', c: '#d6b25a' } },
  { id: 'wiring.industrial', slot: 'wiring', label: '3-phase switchgear & conduit', description: 'Heavy steel conduit, breaker racks and grounded industrial feeds.', kits: [...NOW, ...FAR], needs: [need('parts', 5, 'electrical parts'), need('metal', 3, 'conduit')], hours: 14, weighs: 65, bears: 0, burns: 0.15, soaks: 0, keeps: 1, look: { style: 'none', c: '#c9a64c' } },
  { id: 'plumbing.copper', slot: 'plumbing', label: 'Pipes and drains', description: 'In at one end, out at the other.', kits: [...NOW, ...LEFT, ...FAR], needs: [need('metal', 5, 'pipe'), need('parts', 1, 'fittings')], hours: 10, weighs: 60, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#b87a4b' } },
  { id: 'plumbing.lead', slot: 'plumbing', label: 'Lead & cast-iron pipes', description: 'Wiped lead supply joints with heavy cast-iron drains and traps.', kits: [...OLD, ...NOW, ...LEFT], needs: [need('metal', 6, 'pipe')], hours: 12, weighs: 95, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#6e7378' } },
  { id: 'plumbing.pex', slot: 'plumbing', label: 'PEX manifold plumbing', description: 'Colour-coded flexible lines crimped straight to a central manifold.', kits: [...NOW, ...FAR], needs: [need('metal', 3, 'pipe'), need('parts', 3, 'fittings')], hours: 7, weighs: 32, bears: 0, burns: 0.1, soaks: 0, keeps: 1, look: { style: 'none', c: '#3b82b8' } },
  { id: 'plumbing.mains', slot: 'plumbing', label: 'Pressurized utility mains', description: 'Flanged steel headers, pump manifolds and backflow preventers.', kits: [...NOW, ...FAR], needs: [need('metal', 8, 'steel pipe'), need('parts', 4, 'valves')], hours: 16, weighs: 180, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#486d8a' } },
]; // prettier-ignore

/** What an opening takes besides the wall it is in. When `perUnit` is true, a wide window is priced per 1.5 m half. */
export function openingNeeds(opening: Opening | undefined, kit: string, perUnit = false): readonly PartNeed[] {
  if (!opening) return [];
  if (opening === 'door') return FAR.includes(kit) ? [panels(1)] : [planks(4), nails()];
  // Nobody in a village has glass to spare: shutters do.
  const glazed = NOW.includes(kit) || FAR.includes(kit);
  const n = opening === 'wide' && !perUnit ? 2 : 1;
  return [glazed ? need('glass', n, n > 1 ? 'panes of glass' : 'pane of glass') : planks(2 * n)];
}

const material = (id: Id, label: string, price: number, tag: string, weightKg: number, description: string, size: ItemDef['size'] = 'bulky', more: string[] = []): ItemDef => ({
  id,
  label,
  price,
  weightKg,
  size,
  tags: ['material', `material:${tag}`, 'building-material', ...more],
  description,
}); // prettier-ignore
/** Turns up when somebody goes through what others left behind. */
const LEFTOVER = ['scavenge:parts'];
export const MATERIALS: readonly ItemDef[] = [
  material('bricks', 'Pack of bricks', 16, 'brick', 45, 'Twenty of them, strapped together.'),
  material('mortar', 'Bag of mortar', 7, 'mortar', 25, 'Add water. Not that much.', 'bulky', LEFTOVER),
  material('building-stone', 'Load of stone', 9, 'stone', 60, 'Picked up from fields, mostly by the last person who tried to plough them.'),
  material('beam', 'Beam', 12, 'beam', 22, 'Three metres, squared, and as straight as trees ever are.'),
  material('roof-tiles', 'Pack of roof tiles', 18, 'tile', 40, 'They only break if you look at them.'),
  material('metal-sheet', 'Metal sheet', 8, 'sheet', 9, 'Corrugated, with edges that bite.', 'bulky', LEFTOVER),
  material('glass-pane', 'Pane of glass', 24, 'glass', 12, 'Carry it like a full bowl of soup.', 'large', LEFTOVER),
  material('clay', 'Load of clay', 2, 'daub', 30, 'Clay and chopped straw. There is a third thing in it, and you don’t ask.'),
  material('straw-bale', 'Bale of straw', 3, 'straw', 12, 'Long, dry and golden.'),
  material('hull-panel', 'Hull panel', 45, 'hull', 18, 'Light enough to carry, and nothing gets through it.'),
];
/** What the land gives anybody with the right tool, in an hour. */
export const GATHERED: readonly { tag: string; item: Id; n: number; label: string; tool: string; lacks: string }[] = [
  { tag: 'material:stone', item: 'building-stone', n: 3, label: 'Gather stone', tool: 'tool:digging', lacks: 'You need a spade to get them out of the ground.' },
  { tag: 'material:daub', item: 'clay', n: 4, label: 'Dig clay', tool: 'tool:digging', lacks: 'You need a spade.' },
  { tag: 'material:straw', item: 'straw-bale', n: 3, label: 'Cut straw', tool: 'tool:cutting', lacks: 'You need something with a blade.' },
  { tag: 'material:stick', item: 'sticks', n: 6, label: 'Gather sticks', tool: '', lacks: '' },
]; // prettier-ignore
/** What the merchant sends for a kind of material, when more than one thing would do. */
export const SOLD: Record<string, Id> = {
  'material:wood': 'planks',
  'material:beam': 'beam',
  'material:fastening': 'nails',
  'material:brick': 'bricks',
  'material:mortar': 'mortar',
  'material:stone': 'building-stone',
  'material:sheet': 'metal-sheet',
  'material:hull': 'hull-panel',
  'material:metal': 'scrap-metal',
  'material:parts': 'spare-parts',
  'material:log': 'log',
  'material:stick': 'sticks',
  'material:daub': 'clay',
  'material:straw': 'straw-bale',
  'material:tile': 'roof-tiles',
  'material:glass': 'glass-pane',
};

export const partsFor = (game: Game, slot?: Slot): BuildingPart[] => {
  const kit = kitOf(game.world);
  return (game.content.customRegistry<BuildingPart>('building-parts')?.all() ?? []).filter(
    (p) => (!slot || p.slot === slot) && (!p.kits || p.kits.includes(kit)),
  );
};
export type PartBook = (id: Id | undefined) => BuildingPart | undefined;
export const partBook =
  (game: Game): PartBook =>
  (id) =>
    id ? game.content.customRegistry<BuildingPart>('building-parts')?.get(id) : undefined;

/** The part a piece of a plan is made of. */
export const partOf = (plan: HousePlan, piece: Pick<Piece, 'kind'>, book: PartBook): BuildingPart | undefined => book(plan.parts[piece.kind]);
export const spansOf = (plan: HousePlan, book: PartBook) => ({ floor: book(plan.parts.floor)?.spans ?? 2, roof: book(plan.parts.roof)?.spans ?? 3 });

/** Everything one piece takes. */
export function needsOf(plan: HousePlan, piece: Piece, book: PartBook, kit: string): PartNeed[] {
  const out: PartNeed[] = [];
  for (const n of [...(partOf(plan, piece, book)?.needs ?? []), ...openingNeeds(piece.opening, kit)]) {
    const same = out.find((o) => o.tag === n.tag && o.item === n.item);
    if (same) Object.assign(same, { n: same.n + n.n });
    else out.push({ ...n });
  }
  return out;
}

/** How big a single 1.5 m frame piece is relative to the legacy 3 m part definition. */
export function pieceScale(kind: FrameKind, partId?: Id, book?: PartBook): number {
  if (kind === 'footing' || kind === 'floor' || kind === 'roof') return 0.25;
  if (kind === 'wall') return 0.5;
  if (kind === 'low') return 0.25;
  if (kind === 'post') {
    const slot = book?.(partId)?.slot;
    return slot === 'wall' || slot === 'inner' ? 0.25 : 1;
  }
  return 1;
}

/** How far each frame piece reaches between supports, in 1.5 m squares. */
export const reachOf =
  (book: PartBook): ReachOf =>
  (p) => {
    const part = book(p.part);
    if (p.kind === 'beam') return part?.spans ?? 2;
    if (p.kind === 'floor') return (part?.spans ?? 2) * 2;
    if (p.kind === 'roof') return (part?.spans ?? 3) * 2;
    return 2;
  };

/** Everything one 1.5 m placed piece takes in materials. */
export function placedNeeds(p: Placed, book: PartBook, kit: string): PartNeed[] {
  const scale = pieceScale(p.kind, p.part, book);
  const raw = (book(p.part)?.needs ?? []).map((n) => ({ ...n, n: Math.max(1, Math.round(n.n * scale)) }));
  const out: PartNeed[] = [];
  for (const n of [...raw, ...openingNeeds(p.opening, kit, true)]) {
    const same = out.find((o) => o.tag === n.tag && o.item === n.item);
    if (same) Object.assign(same, { n: same.n + n.n });
    else out.push({ ...n });
  }
  return out;
}

/** Materials for a house-wide optional fitting (gutter, chimney, wiring, plumbing). */
export const fittingNeeds = (partId: Id, book: PartBook): PartNeed[] => (book(partId)?.needs ?? []).map((n) => ({ ...n }));

/** Unscaled base hours for one 1.5 m placed piece. */
export const placedHours = (p: Placed, book: PartBook): number =>
  (book(p.part)?.hours ?? 1) * pieceScale(p.kind, p.part, book) + (p.opening ? (p.opening === 'wide' ? 0.75 : 1.5) : 0);

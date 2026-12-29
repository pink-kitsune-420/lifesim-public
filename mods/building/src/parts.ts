// What houses are made of: a wall of brick, of logs, of wattle and daub or of whatever was lying about. Any mod can add a part;
// everything else asks how heavy it is, how much it bears, and what the weather and a fire do to it.
import type { Game, Id, ItemDef, World } from '@lifesim/engine';
import { timelineTagsOf, trackAgeOf, type TechTrack } from '@lifesim/mod-core-life';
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
  /** Optional technology-age window on the relevant domain track (building, power, or water). */
  from?: Id;
  until?: Id;
  /** Optional alternate-history timeline tags required (matches `timelineTagsOf`). */
  timelines?: readonly string[];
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
const OLD = ['medieval', 'fey'];
const LEFT = ['ruined'];
const FAR = ['station', 'otherworld', 'lunar', 'martian'];
/** Towns of steam and early electricity, and the green city: what a carpenter and a smith make is the same there. */
const WORKS = ['industrial', 'steampunk'];
const GREEN = ['solarpunk'];
const EARLY = ['primitive'];

export const PARTS: readonly BuildingPart[] = [
  { id: 'footing.concrete', slot: 'footing', label: 'Concrete slab', description: 'Dug out, filled and poured. It will outlast you.', kits: NOW, needs: [cement(4)], hours: 5, weighs: 4000, bears: 60000, burns: 0, soaks: 0.1, keeps: 1, look: { style: 'slab', c: '#b3b2ad' } },
  { id: 'footing.stone', slot: 'footing', label: 'Stone footing', description: 'Rough stone in a trench, packed tight.', kits: [...NOW, ...OLD, ...LEFT], needs: [stone(4)], hours: 7, weighs: 5000, bears: 45000, burns: 0, soaks: 0.25, keeps: 0.9, look: { style: 'stone', c: '#97938a' } },
  { id: 'footing.posts', slot: 'footing', label: 'Posts in the ground', description: 'Quick, cheap, and dry for as long as the posts are.', kits: [...NOW, ...OLD, ...LEFT], needs: [beams(2)], hours: 3, weighs: 200, bears: 14000, burns: 0.4, soaks: 0.6, keeps: 0.7, look: { style: 'posts', c: '#7d6248' } },
  { id: 'footing.pad', slot: 'footing', label: 'Levelled pad', description: 'Legs that find their own level on any ground.', kits: FAR, needs: [panels(1)], hours: 2, weighs: 400, bears: 50000, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#8f979d' } },
  { id: 'footing.caisson', slot: 'footing', label: 'Deep caisson piles', description: 'Rebar-reinforced piles drilled deep into bedrock for towers, factories and heavy works.', kits: NOW, needs: [cement(6), need('metal', 4, 'steel')], hours: 8, weighs: 9000, bears: 520000, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'caisson', c: '#8d9296', trim: '#52585e' } },

  { id: 'floor.boards', slot: 'floor', label: 'Floorboards', description: 'Boards over beams. The one by the stairs will creak.', kits: [...NOW, ...OLD, ...LEFT, ...WORKS, ...GREEN], needs: [planks(6), beams(2), nails()], hours: 3, weighs: 260, bears: 2600, spans: 2, burns: 0.8, soaks: 0.6, keeps: 0.8, look: { style: 'boards', c: '#b98d5e' } },
  { id: 'floor.concrete', slot: 'floor', label: 'Concrete floor', description: 'Heavy, silent, and it reaches further.', kits: ['sci-fi', 'modern'], needs: [cement(5), need('metal', 2, 'steel')], hours: 6, weighs: 2600, bears: 6000, spans: 3, burns: 0, soaks: 0.1, keeps: 1, look: { style: 'slab', c: '#bdbbb4' } },
  { id: 'floor.earth', slot: 'floor', label: 'Beaten earth', description: 'Clay, stamped flat. Only good for the ground floor.', kits: [...OLD, ...EARLY], needs: [need('daub', 2, 'loads of clay')], hours: 2, weighs: 900, bears: 60000, spans: 0, burns: 0, soaks: 0.5, keeps: 0.6, look: { style: 'earth', c: '#9b7c57' } },
  { id: 'floor.deck', slot: 'floor', label: 'Deck plates', description: 'They ring a little under your boots.', kits: FAR, needs: [panels(1)], hours: 2, weighs: 180, bears: 5000, spans: 3, burns: 0.05, soaks: 0, keeps: 1, look: { style: 'slab', c: '#9aa3aa' } },

  { id: 'post.wood', slot: 'post', label: 'Timber post', description: 'A squared upright to carry a beam or a porch roof.', kits: [...NOW, ...OLD, ...LEFT, ...EARLY], needs: [beams(1)], hours: 1.5, weighs: 55, bears: 12000, burns: 0.7, soaks: 0.5, keeps: 0.5, look: { style: 'boards', c: '#8d6844' } },
  { id: 'post.steel', slot: 'post', label: 'Steel column', description: 'Thin, stiff, and carries more than you will ever stack on it.', kits: NOW, needs: [need('metal', 2, 'steel')], hours: 2, weighs: 90, bears: 36000, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#7d868d' } },
  { id: 'post.core', slot: 'post', label: 'Reinforced core column', description: 'Concrete-encased steel column sized for high-rise cores and crane bays.', kits: NOW, needs: [cement(4), need('metal', 4, 'steel')], hours: 4, weighs: 420, bears: 300000, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#5a636b' } },
  { id: 'post.hull', slot: 'post', label: 'Alloy stanchion', description: 'Light enough for one person, strong enough for a deck.', kits: ['sci-fi', ...FAR], needs: [panels(1)], hours: 1, weighs: 60, bears: 32000, burns: 0, soaks: 0, keeps: 1, look: { style: 'panel', c: '#9aa3aa' } },

  { id: 'beam.wood', slot: 'beam', label: 'Timber beam', description: 'Carries an upper floor or a roof across an open gap.', kits: [...NOW, ...OLD, ...LEFT, ...EARLY], needs: [beams(1), nails()], hours: 1.5, weighs: 60, bears: 8000, spans: 2, burns: 0.7, soaks: 0.5, keeps: 0.5, look: { style: 'boards', c: '#9b744b' } },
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
  { id: 'inner.boards', slot: 'inner', label: 'Board wall', description: 'Upright planks, nailed to a rail.', kits: [...OLD, ...LEFT, 'modern', ...WORKS, ...EARLY], needs: [planks(5), beams(1)], hours: 2, weighs: 260, bears: 6000, burns: 0.8, soaks: 0.6, keeps: 0.3, look: { style: 'boards', c: '#a98459' } },
  { id: 'inner.brick', slot: 'inner', label: 'Brick', description: 'It carries a floor, and it stops a fire.', kits: NOW, needs: [bricks(4), cement(1)], hours: 6, weighs: 1900, bears: 20000, burns: 0.02, soaks: 0.25, keeps: 0.5, look: { style: 'brick', c: '#b8684f' } },
  { id: 'inner.panel', slot: 'inner', label: 'Bulkhead', description: 'It seals, if it has to.', kits: ['sci-fi', ...FAR], needs: [panels(1)], hours: 1.5, weighs: 120, bears: 16000, burns: 0.02, soaks: 0, keeps: 0.9, look: { style: 'panel', c: '#c3cace' } },

  { id: 'roof.tiles', slot: 'roof', label: 'Clay tiles', description: 'Rafters, battens and four hundred tiles.', kits: [...NOW, ...OLD], needs: [need('tile', 3, 'packs of tiles'), beams(2), planks(2)], hours: 6, weighs: 900, bears: 2400, spans: 4, burns: 0.3, soaks: 0.15, keeps: 1, look: { style: 'tiles', c: '#a9553f' } },
  { id: 'roof.shingles', slot: 'roof', label: 'Wooden shingles', description: 'Split, overlapped and silver in ten years.', kits: [...NOW, ...OLD, ...LEFT], needs: [planks(8), beams(2), nails()], hours: 5, weighs: 380, bears: 2000, spans: 4, burns: 0.9, soaks: 0.4, keeps: 0.95, look: { style: 'shingles', c: '#8a7259' } },
  { id: 'roof.thatch', slot: 'roof', label: 'Thatch', description: 'Warm in winter, cool in summer, and never, ever near a spark.', kits: OLD, needs: [need('straw', 5, 'bales of straw'), beams(2), need('stick', 2, 'bundles of sticks')], hours: 5, weighs: 420, bears: 1700, spans: 3, burns: 1, soaks: 0.35, keeps: 0.95, look: { style: 'thatch', c: '#c2a35c' } },
  { id: 'roof.sheet', slot: 'roof', label: 'Corrugated iron', description: 'When it rains, nobody hears a word.', kits: [...LEFT, 'modern'], needs: [sheets(3), beams(1), nails()], hours: 3, weighs: 160, bears: 1500, spans: 4, burns: 0.05, soaks: 0, keeps: 0.85, look: { style: 'sheet', c: '#8c9298' } },
  { id: 'roof.truss', slot: 'roof', label: 'Sawtooth truss roof', description: 'Wide-span steel trusses with angled northlight glazing strips.', kits: NOW, needs: [need('metal', 4, 'steel'), sheets(2), need('glass', 1, 'pane of glass')], hours: 5, weighs: 520, bears: 6000, spans: 6, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'truss', c: '#5c666e', trim: '#9ab6c9' } },
  { id: 'roof.battlement', slot: 'roof', label: 'Parapet deck', description: 'Flagstone roof deck ringed with crenellated stone merlons.', kits: [...OLD, ...NOW], needs: [stone(4), cement(2)], hours: 7, weighs: 900, bears: 8000, spans: 4, burns: 0, soaks: 0.15, keeps: 0.95, look: { style: 'battlement', c: '#9e988d', trim: '#777166' } },
  { id: 'roof.hull', slot: 'roof', label: 'Hull roof', description: 'Rated for micrometeorites. Rain is not a problem.', kits: ['sci-fi', ...FAR], needs: [panels(2)], hours: 2, weighs: 260, bears: 4000, spans: 5, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'panel', c: '#b9c1c6', trim: '#c8743c' } },

  { id: 'gutter.metal', slot: 'gutter', label: 'Gutters and downpipes', description: 'So that the rain goes down the pipe and not down the wall.', kits: [...NOW, ...LEFT, ...FAR, ...WORKS, ...GREEN], needs: [need('metal', 3, 'metal')], hours: 3, weighs: 30, bears: 60, burns: 0, soaks: 0, keeps: 1, look: { style: 'gutter', c: '#5d666d' } },
  { id: 'gutter.wood', slot: 'gutter', label: 'Wooden gutters', description: 'A hollowed trunk along the eaves and a barrel at the end.', kits: [...OLD, 'arcane'], needs: [planks(4)], hours: 3, weighs: 50, bears: 60, burns: 0.5, soaks: 0.5, keeps: 0.8, look: { style: 'gutter', c: '#6b4d31' } },
  { id: 'stairs.wood', slot: 'stairs', label: 'Wooden stairs', description: 'Thirteen steps. Everybody counts them.', kits: [...NOW, ...OLD, ...LEFT, ...WORKS, ...GREEN, 'arcane'], needs: [planks(8), beams(2), nails()], hours: 8, weighs: 200, bears: 800, burns: 0.8, soaks: 0.4, keeps: 1, look: { style: 'boards', c: '#a97c50' } },
  { id: 'stairs.metal', slot: 'stairs', label: 'Ladderway', description: 'Steep, and quick once you trust it.', kits: ['sci-fi', ...FAR], needs: [panels(1)], hours: 2, weighs: 120, bears: 1200, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#8f979d' } },
  { id: 'ladder.wood', slot: 'ladder', label: 'Wooden ladder', description: 'Two rails and ten rungs. Fast to set up, careful on the way down.', kits: [...NOW, ...OLD, ...LEFT, ...WORKS, ...GREEN, ...EARLY, 'arcane'], needs: [planks(4), nails()], hours: 1.5, weighs: 25, bears: 400, burns: 0.8, soaks: 0.4, keeps: 0, look: { style: 'boards', c: '#b98d5e' } },
  { id: 'ladder.metal', slot: 'ladder', label: 'Metal ladder', description: 'Bolted tight, never warps in the rain.', kits: [...NOW, ...LEFT, ...FAR], needs: [need('metal', 2, 'metal')], hours: 1, weighs: 30, bears: 800, burns: 0, soaks: 0, keeps: 0, look: { style: 'slab', c: '#8f979d' } },
  { id: 'chimney.brick', slot: 'chimney', label: 'Brick chimney', description: 'A proper fire, and somewhere for the smoke to go.', kits: NOW, needs: [bricks(6), cement(1)], hours: 10, weighs: 2200, bears: 4000, burns: 0, soaks: 0.2, keeps: 1, look: { style: 'brick', c: '#a45c46' } },
  { id: 'chimney.stone', slot: 'chimney', label: 'Stone chimney', description: 'A hearth at the bottom and a jackdaw at the top.', kits: [...OLD, ...LEFT, 'arcane'], needs: [stone(6), cement(1)], hours: 12, weighs: 3000, bears: 4000, burns: 0, soaks: 0.2, keeps: 1, look: { style: 'stone', c: '#8f8a80' } },
  { id: 'chimney.flue', slot: 'chimney', label: 'Metal stovepipe flue', description: 'Insulated steel pipe straight up through the roof for a woodstove.', kits: [...NOW, ...LEFT, ...GREEN], needs: [need('metal', 4, 'pipe')], hours: 4, weighs: 45, bears: 400, burns: 0, soaks: 0, keeps: 1, look: { style: 'metal', c: '#464d54' } },
  { id: 'wiring.copper', slot: 'wiring', label: 'Wiring', description: 'Sockets, switches and a box of fuses.', kits: [...NOW, ...LEFT, ...FAR], needs: [need('parts', 3, 'electrical parts')], hours: 8, weighs: 20, bears: 0, burns: 0.3, soaks: 0, keeps: 1, look: { style: 'none', c: '#d6b25a' } },
  { id: 'wiring.industrial', slot: 'wiring', label: '3-phase switchgear & conduit', description: 'Heavy steel conduit, breaker racks and grounded industrial feeds.', kits: [...NOW, ...FAR], needs: [need('parts', 5, 'electrical parts'), need('metal', 3, 'conduit')], hours: 14, weighs: 65, bears: 0, burns: 0.15, soaks: 0, keeps: 1, look: { style: 'none', c: '#c9a64c' } },
  { id: 'plumbing.copper', slot: 'plumbing', label: 'Pipes and drains', description: 'In at one end, out at the other.', kits: [...NOW, ...LEFT, ...FAR], needs: [need('metal', 5, 'pipe'), need('parts', 1, 'fittings')], hours: 10, weighs: 60, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#b87a4b' } },
  { id: 'plumbing.lead', slot: 'plumbing', label: 'Lead & cast-iron pipes', description: 'Wiped lead supply joints with heavy cast-iron drains and traps.', kits: [...OLD, ...NOW, ...LEFT, ...WORKS], needs: [need('metal', 6, 'pipe')], hours: 12, weighs: 95, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#6e7378' } },
  { id: 'plumbing.pex', slot: 'plumbing', label: 'PEX manifold plumbing', description: 'Colour-coded flexible lines crimped straight to a central manifold.', kits: [...NOW, ...FAR], needs: [need('metal', 3, 'pipe'), need('parts', 3, 'fittings')], hours: 7, weighs: 32, bears: 0, burns: 0.1, soaks: 0, keeps: 1, look: { style: 'none', c: '#3b82b8' } },
  { id: 'plumbing.mains', slot: 'plumbing', label: 'Pressurized utility mains', description: 'Flanged steel headers, pump manifolds and backflow preventers.', kits: [...NOW, ...FAR], needs: [need('metal', 8, 'steel pipe'), need('parts', 4, 'valves')], hours: 16, weighs: 180, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#486d8a' } },

  // Historical era parts (Primitive/Neolithic through 4th Industrial).
  { id: 'footing.rammed-earth', slot: 'footing', label: 'Rammed earth base', description: 'Packed clay and gravel stamped hard inside timber boards.', from: 'primitive', until: 'ancient', needs: [need('daub', 3, 'loads of clay')], hours: 4, weighs: 3200, bears: 28000, burns: 0, soaks: 0.45, keeps: 0.8, look: { style: 'earth', c: '#9f7f56' } },
  { id: 'wall.adobe', slot: 'wall', label: 'Mudbrick / adobe', description: 'Sun-dried clay and straw bricks laid thick to hold the day’s warmth.', from: 'primitive', until: 'medieval', needs: [need('daub', 4, 'loads of clay'), need('straw', 2, 'bales of straw')], hours: 5, weighs: 2200, bears: 14000, burns: 0, soaks: 0.7, keeps: 0.88, look: { style: 'adobe', c: '#c69a6b', trim: '#8f6742' } },
  { id: 'roof.hide', slot: 'roof', label: 'Lashed hide & bark', description: 'Cured hides stretched over lashed saplings and tied down against wind.', from: 'primitive', until: 'primitive', needs: [need('stick', 4, 'bundles of sticks'), need('straw', 2, 'bales of straw')], hours: 3, weighs: 140, bears: 900, spans: 2, burns: 0.85, soaks: 0.3, keeps: 0.82, look: { style: 'thatch', c: '#7c5c43' } },
  { id: 'chimney.firepit', slot: 'chimney', label: 'Stone firepit hearth', description: 'A ring of river stones around a sunken hearth, vented under the ridge.', from: 'primitive', until: 'ancient', needs: [stone(2)], hours: 2.5, weighs: 600, bears: 0, burns: 0, soaks: 0.1, keeps: 0.7, look: { style: 'stone', c: '#7b7770' } },

  { id: 'footing.roman-concrete', slot: 'footing', label: 'Pozzolana concrete footing', description: 'Volcanic ash, lime and rubble poured into trench forms that harden like stone.', from: 'ancient', until: 'medieval', needs: [stone(3), cement(2)], hours: 6, weighs: 4600, bears: 80000, burns: 0, soaks: 0.08, keeps: 1, look: { style: 'stone', c: '#a29c8e' } },
  { id: 'wall.roman-concrete', slot: 'wall', label: 'Roman pozzolana arch wall', description: 'Brick-faced lime-pozzolana concrete strong enough for wide vaults and arches.', from: 'ancient', until: 'medieval', needs: [stone(4), bricks(2), cement(2)], hours: 9, weighs: 4100, bears: 52000, burns: 0, soaks: 0.12, keeps: 0.98, look: { style: 'stone', c: '#b89f82', trim: '#8c694f' } },
  { id: 'floor.hypocaust', slot: 'floor', label: 'Hypocaust raised floor', description: 'Tiled floor resting on short brick pillars so warm smoke drifts beneath your feet.', from: 'ancient', until: 'medieval', needs: [bricks(4), cement(2)], hours: 6, weighs: 2200, bears: 5200, spans: 2, burns: 0, soaks: 0.15, keeps: 1, look: { style: 'brick', c: '#ba775a' } },
  { id: 'plumbing.aqueduct', slot: 'plumbing', label: 'Aqueduct & lead channel', description: 'Gravity-fed stone troughs and soldered lead conduits running down from the hill.', from: 'ancient', until: 'renaissance', needs: [stone(3), need('metal', 3, 'lead pipe')], hours: 11, weighs: 160, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#7d838a' } },

  { id: 'floor.vault', slot: 'floor', label: 'Ashlar stone vault', description: 'Ribbed stone arches bearing heavy halls and towers without a single timber.', from: 'medieval', until: 'renaissance', needs: [stone(6), cement(2)], hours: 9, weighs: 3800, bears: 14000, spans: 3, burns: 0, soaks: 0.15, keeps: 1, look: { style: 'stone', c: '#9e978b' } },
  { id: 'wall.half-timber', slot: 'wall', label: 'Half-timbered jettied frame', description: 'Squared oak framing cantilevered over the lane with lime-plastered bays.', from: 'medieval', until: 'steam', needs: [beams(3), need('daub', 3, 'loads of clay'), cement(1)], hours: 7, weighs: 1100, bears: 18000, burns: 0.45, soaks: 0.4, keeps: 0.94, look: { style: 'timbered', c: '#efe7d6', trim: '#4b3726' } },
  { id: 'inner.limewash', slot: 'inner', label: 'Limewash plaster wall', description: 'Bright mineral-lime plaster over lath — cool, breathable and easy to scrub.', from: 'medieval', until: 'steam', needs: [planks(4), cement(1)], hours: 3, weighs: 340, bears: 5500, burns: 0.2, soaks: 0.45, keeps: 0.4, look: { style: 'plaster', c: '#f2ece0' } },
  { id: 'roof.slate', slot: 'roof', label: 'Dressed slate roof', description: 'Overlapping blue-grey slates nailed to battens that shed rain for a century.', from: 'renaissance', until: 'electric', needs: [stone(4), beams(2), nails()], hours: 6, weighs: 820, bears: 2800, spans: 4, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'slate', c: '#4c5763', trim: '#2e363f' } },

  { id: 'post.cast-iron', slot: 'post', label: 'Cast-iron column', description: 'Fluted foundry-cast iron column supporting multi-storey mill floors.', from: 'steam', until: 'electric', needs: [need('metal', 3, 'cast iron')], hours: 2.5, weighs: 220, bears: 64000, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#3f454c' } },
  { id: 'beam.wrought-iron', slot: 'beam', label: 'Wrought-iron beam', description: 'Riveted iron girder spanning looms, boilers and brick mill arches.', from: 'steam', until: 'electric', needs: [need('metal', 3, 'iron')], hours: 3, weighs: 180, bears: 28000, spans: 4, burns: 0, soaks: 0, keeps: 1, look: { style: 'slab', c: '#4b5158' } },
  { id: 'wall.mill-brick', slot: 'wall', label: 'Heavy brick mill wall', description: 'Thick Flemish-bond soot-darkened brick pierced by arched foundry windows.', from: 'steam', until: 'electric', needs: [bricks(7), cement(2)], hours: 9, weighs: 4400, bears: 72000, burns: 0, soaks: 0.2, keeps: 1, look: { style: 'brick', c: '#8c4738', trim: '#3e3a36' } },
  { id: 'chimney.boiler', slot: 'chimney', label: 'Riveted boiler stack', description: 'Tall brick-and-iron smokestack pulling coal smoke well above the mill roofs.', from: 'steam', until: 'electric', needs: [bricks(5), need('metal', 4, 'iron sheet')], hours: 9, weighs: 2600, bears: 4000, burns: 0, soaks: 0.1, keeps: 1, look: { style: 'metal', c: '#3d3c3a' } },

  { id: 'wall.reinforced-concrete', slot: 'wall', label: 'Reinforced concrete wall', description: 'Steel-rebar concrete poured into timber shuttering for towers and bridges.', from: 'electric', until: 'connected', needs: [cement(6), need('metal', 3, 'steel')], hours: 8, weighs: 4800, bears: 140000, burns: 0, soaks: 0.08, keeps: 1, look: { style: 'slab', c: '#9da1a4', trim: '#63696e' } },
  { id: 'wiring.knob-tube', slot: 'wiring', label: 'Knob-and-tube wiring', description: 'Cloth-insulated copper strung on porcelain knobs and early glass fuse blocks.', from: 'electric', until: 'digital', needs: [need('parts', 2, 'porcelain fittings')], hours: 9, weighs: 18, bears: 0, burns: 0.45, soaks: 0, keeps: 1, look: { style: 'none', c: '#d8c593' } },

  { id: 'wall.prefab', slot: 'wall', label: 'Prefabricated concrete panel', description: 'Factory-cast wall slabs craned straight onto the frame and bolted tight.', from: 'digital', until: 'connected', needs: [cement(4), need('metal', 2, 'steel')], hours: 4, weighs: 2800, bears: 75000, burns: 0, soaks: 0.08, keeps: 1, look: { style: 'panel', c: '#c9c7bf', trim: '#8b8a84' } },
  { id: 'inner.drywall', slot: 'inner', label: 'Plywood & drywall framing', description: 'Gypsum board screwed over light stud frames — quick, flat and repaintable.', from: 'digital', until: 'connected', needs: [planks(4), nails()], hours: 1.5, weighs: 180, bears: 4200, burns: 0.35, soaks: 0.75, keeps: 0.3, look: { style: 'plaster', c: '#f0eee9' } },
  { id: 'plumbing.pvc', slot: 'plumbing', label: 'Copper & PVC plumbing', description: 'Solvent-welded PVC drains paired with neat copper supply lines.', from: 'digital', needs: [need('metal', 3, 'copper pipe'), need('parts', 2, 'PVC fittings')], hours: 7, weighs: 36, bears: 0, burns: 0.15, soaks: 0, keeps: 1, look: { style: 'none', c: '#8aa0b2' } },

  { id: 'wall.sip', slot: 'wall', label: 'Smart SIP modular panel', description: 'Structural insulated panels pre-wired for sensors and sealed airtight.', from: 'connected', needs: [planks(3), need('parts', 2, 'smart fittings')], hours: 2.5, weighs: 280, bears: 28000, burns: 0.15, soaks: 0.05, keeps: 1, look: { style: 'panel', c: '#dde3e6', trim: '#4e6778' } },
  { id: 'roof.solar', slot: 'roof', label: 'Integrated solar roof', description: 'Dark photovoltaic glass shingles feeding clean power directly into the house.', from: 'connected', needs: [need('glass', 3, 'solar panes'), need('parts', 2, 'inverters')], hours: 4, weighs: 360, bears: 3200, spans: 4, burns: 0.05, soaks: 0, keeps: 1, look: { style: 'solar', c: '#233349', trim: '#89a3bd' } },

  // Alternate-history timeline parts.
  { id: 'wall.brass-riveted', slot: 'wall', label: 'Brass-riveted iron frame', description: 'Burnished brass plates riveted over dark boiler iron with pressure gauges.', from: 'steam', timelines: ['steampunk'], needs: [sheets(3), need('metal', 3, 'brass')], hours: 7, weighs: 1800, bears: 86000, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'brass', c: '#b8893e', trim: '#3f352b' } },
  { id: 'post.brass-clockwork', slot: 'post', label: 'Clockwork brass stanchion', description: 'Geared brass column engineered to carry galleries and overhead drive shafts.', from: 'steam', timelines: ['steampunk'], needs: [need('metal', 3, 'brass'), need('parts', 1, 'gears')], hours: 3, weighs: 190, bears: 58000, burns: 0, soaks: 0, keeps: 1, look: { style: 'brass', c: '#c89b4b', trim: '#4b3b24' } },
  { id: 'beam.brass-truss', slot: 'beam', label: 'Brass-riveted truss', description: 'Open latticework beam of copper-brass alloy spanning airship sheds and halls.', from: 'steam', timelines: ['steampunk'], needs: [need('metal', 3, 'brass')], hours: 3, weighs: 160, bears: 38000, spans: 5, burns: 0, soaks: 0, keeps: 1, look: { style: 'brass', c: '#b58436', trim: '#443627' } },
  { id: 'roof.copper-dome', slot: 'roof', label: 'Seamed copper roof', description: 'Standing-seam copper sheathing that weathers from bright bronze to verdigris.', from: 'steam', timelines: ['steampunk'], needs: [sheets(3), need('metal', 2, 'copper')], hours: 5, weighs: 420, bears: 4600, spans: 5, burns: 0, soaks: 0, keeps: 1, look: { style: 'brass', c: '#5d9b84', trim: '#b8893e' } },
  { id: 'wiring.pneumatic', slot: 'wiring', label: 'Pneumatic & gas conduit', description: 'Polished brass air tubes and valve switches running gauges, bells and lamps.', from: 'steam', timelines: ['steampunk'], needs: [need('metal', 4, 'brass pipe'), need('parts', 2, 'valves')], hours: 10, weighs: 48, bears: 0, burns: 0.1, soaks: 0, keeps: 1, look: { style: 'none', c: '#c79a46' } },

  { id: 'wall.mass-timber', slot: 'wall', label: 'Cross-laminated mass timber', description: 'Carbon-storing laminated spruce walls milled tight and wrapped in rainscreens.', from: 'connected', timelines: ['solarpunk'], needs: [beams(3), planks(4)], hours: 4, weighs: 640, bears: 46000, burns: 0.2, soaks: 0.15, keeps: 1, look: { style: 'boards', c: '#c79e69', trim: '#597852' } },
  { id: 'post.glulam', slot: 'post', label: 'Glulam timber column', description: 'Engineered laminated wood post rivaling steel at a fraction of its footprint.', from: 'connected', timelines: ['solarpunk'], needs: [beams(2)], hours: 2, weighs: 80, bears: 42000, burns: 0.25, soaks: 0.15, keeps: 1, look: { style: 'boards', c: '#b88e58' } },
  { id: 'beam.glulam', slot: 'beam', label: 'Glulam arch beam', description: 'Curved laminated timber spanning greenhouses, ateliers and solar pavilions.', from: 'connected', timelines: ['solarpunk'], needs: [beams(2)], hours: 2, weighs: 85, bears: 30000, spans: 5, burns: 0.25, soaks: 0.15, keeps: 1, look: { style: 'boards', c: '#b38a55' } },
  { id: 'roof.living', slot: 'roof', label: 'Living sedum roof', description: 'Waterproof membrane, drainage mat and deep meadow soil alive with pollinators.', from: 'connected', timelines: ['solarpunk'], needs: [beams(2), need('daub', 3, 'loads of soil'), need('straw', 2, 'mats of turf')], hours: 5, weighs: 920, bears: 3800, spans: 4, burns: 0.05, soaks: 0.1, keeps: 1, look: { style: 'living', c: '#5b8a4b', trim: '#826444' } },
  { id: 'wiring.microgrid', slot: 'wiring', label: 'DC solar microgrid bus', description: 'Low-voltage local bus linking rooftop solar, storage cells and mesh sensors.', from: 'connected', timelines: ['solarpunk'], needs: [need('parts', 3, 'microgrid parts')], hours: 6, weighs: 18, bears: 0, burns: 0.05, soaks: 0, keeps: 1, look: { style: 'none', c: '#4ea876' } },

  { id: 'wall.rune-stone', slot: 'wall', label: 'Rune-bonded ashlar stone', description: 'Mortarless dressed blocks inlaid with silvered wards that hum softly at dusk.', from: 'medieval', timelines: ['arcane'], needs: [stone(6), need('parts', 1, 'rune chalk')], hours: 10, weighs: 3600, bears: 190000, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'rune', c: '#868394', trim: '#7fd1e6' } },
  { id: 'post.crystal-pillar', slot: 'post', label: 'Resonance crystal pillar', description: 'Fluted stone column holding a warm lantern crystal that steadies upper vaults.', from: 'medieval', timelines: ['arcane'], needs: [stone(3), need('glass', 1, 'focus crystal')], hours: 4, weighs: 320, bears: 92000, burns: 0, soaks: 0, keeps: 1, look: { style: 'rune', c: '#7c7b8f', trim: '#6ad9f2' } },
  { id: 'roof.slate-spire', slot: 'roof', label: 'Gilded slate spire roof', description: 'Steep blue slate inlaid with brass lightning runes and weather vanes.', from: 'medieval', timelines: ['arcane'], needs: [stone(4), beams(2), need('metal', 1, 'brass')], hours: 7, weighs: 820, bears: 4200, spans: 4, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'slate', c: '#3f4663', trim: '#d1a854' } },
  { id: 'wiring.crystal-conduit', slot: 'wiring', label: 'Crystal conduit lines', description: 'Inlaid brass-and-quartz channels distributing steady arcane light and heat.', from: 'medieval', timelines: ['arcane'], needs: [need('glass', 2, 'quartz'), need('metal', 2, 'brass')], hours: 9, weighs: 28, bears: 0, burns: 0.05, soaks: 0, keeps: 1, look: { style: 'none', c: '#6bd8f0' } },
  { id: 'plumbing.alchemy-cistern', slot: 'plumbing', label: 'Ward-purified cistern pipes', description: 'Brass mains fed by a rune-filtered rooftop cistern that never freezes.', from: 'medieval', timelines: ['arcane'], needs: [need('metal', 4, 'brass pipe'), need('glass', 1, 'filter crystal')], hours: 10, weighs: 52, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#5ab6cc' } },

  // Space-age off-world base & launchpad parts.
  { id: 'footing.launch-pad', slot: 'footing', label: 'Blast-trench launch pad', description: 'Reinforced refractory concrete slab built to withstand rocket ignition and exhaust plumes.', from: 'digital', needs: [cement(6), need('metal', 5, 'steel')], hours: 9, weighs: 11000, bears: 600000, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'launchpad', c: '#7d838a', trim: '#d99a32' } },
  { id: 'wall.pressure-hull', slot: 'wall', label: 'Pressure habitat wall', description: 'Double-skinned airtight alloy bulkhead rated for vacuum and thermal extremes.', from: 'digital', needs: [need('metal', 4, 'alloy'), need('glass', 1, 'viewport')], hours: 6, weighs: 1200, bears: 90000, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'dome', c: '#d8e0e6', trim: '#4b6c88' } },
  { id: 'roof.pressure-dome', slot: 'roof', label: 'Geodesic pressure dome', description: 'Triangulated glazed canopy holding breathable air beneath lunar or Martian skies.', from: 'digital', needs: [need('metal', 3, 'struts'), need('glass', 3, 'glazed panels')], hours: 6, weighs: 480, bears: 8000, spans: 6, burns: 0.02, soaks: 0, keeps: 1, look: { style: 'dome', c: '#9ec4dc', trim: '#dce4eb' } },
  { id: 'wiring.life-support', slot: 'wiring', label: 'Life-support & O₂ loop', description: 'Scrubber racks, thermal exchangers, and redundant pressure-alarm wiring.', from: 'digital', needs: [need('parts', 5, 'life-support modules'), need('metal', 3, 'ducts')], hours: 12, weighs: 80, bears: 0, burns: 0.1, soaks: 0, keeps: 1, look: { style: 'none', c: '#5ec8e5' } },
  { id: 'plumbing.water-recycler', slot: 'plumbing', label: 'Closed-loop water recycler', description: 'Stainless recovery lines, membrane filters, and condensers for off-world habitats.', from: 'digital', needs: [need('metal', 4, 'stainless pipe'), need('parts', 4, 'filter cartridges')], hours: 12, weighs: 90, bears: 0, burns: 0, soaks: 0, keeps: 1, look: { style: 'none', c: '#48a4c8' } },

  // Arcane Realm Portal parts.
  { id: 'footing.ley-ring', slot: 'footing', label: 'Ley-inscribed stone ring', description: 'Concentric dressed granite inlaid with quartz foci to anchor a gateway between worlds.', from: 'medieval', needs: [stone(5), need('glass', 2, 'focus crystal')], hours: 8, weighs: 6000, bears: 180000, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'rune', c: '#7a788d', trim: '#6ad9f2' } },
  { id: 'wall.portal-arch', slot: 'wall', label: 'Runed portal arch', description: 'Brass-bound obsidian masonry humming with resonant crystal bands for inter-realm crossings.', from: 'medieval', needs: [stone(6), need('metal', 2, 'brass'), need('glass', 2, 'resonance crystal')], hours: 10, weighs: 3600, bears: 140000, burns: 0, soaks: 0.05, keeps: 1, look: { style: 'portal', c: '#5c5875', trim: '#78e6ff' } },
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
  const tags = timelineTagsOf(game.world, game);
  const ages = game.content.customRegistry<{ id: Id; order: number }>('tech-ages')?.all() ?? [];
  const ord = (id: Id | undefined, fallback: number) => (id ? (ages.find((a) => a.id === id)?.order ?? fallback) : fallback);
  const trackFor = (s: Slot): TechTrack => (s === 'wiring' ? 'power' : s === 'plumbing' || s === 'gutter' ? 'water' : 'building');
  return (game.content.customRegistry<BuildingPart>('building-parts')?.all() ?? []).filter((p) => {
    if (slot && p.slot !== slot) return false;
    if (p.timelines) {
      if (!p.timelines.some((t) => tags.includes(t))) return false;
    } else if (p.kits && !p.kits.includes(kit)) {
      return false;
    }
    if (p.from || p.until) {
      const now = trackAgeOf(game.world, trackFor(p.slot), game).order;
      if (ord(p.from, -Infinity) > now || now > ord(p.until, Infinity)) return false;
    }
    return true;
  });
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

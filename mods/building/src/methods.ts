// How a piece is put up, step by step: with a digging stick, a chisel, a nail gun or a machine that does it by itself. Which ways
// are open depends on what people in a world know, and a world can allow others besides. What the pieces are is in `frame.ts`.
import type { Game, Id } from '@lifesim/engine';
import { ageNamed, timelineTagsOf, trackAgeOf } from '@lifesim/mod-core-life';
import type { FrameKind } from './frame';

export type BuildMotion = 'digging' | 'laying' | 'hammering' | 'sawing' | 'chiselling' | 'raising' | 'daubing' | 'drilling' | 'guiding';
export interface BuildStep {
  /** What you are doing, as it follows "You are". */
  says: string;
  motion: BuildMotion;
  /** How much of the work it is; the steps of a method are weighed against each other. */
  share: number;
  /** An item with this tag, where bare hands won't do. */
  tool?: string;
  /** People it takes. Alone, somebody needs longer, props and ropes. */
  hands?: number;
}
export interface BuildMethod {
  id: Id;
  label: string;
  about: string;
  kinds: readonly FrameKind[];
  /** What a piece can be made of for it: the start of a part's id. Any part, when left out. */
  of?: readonly string[];
  /** The first age that has it, and the last that still does it as a matter of course. */
  from: Id;
  until?: Id;
  /** Optional alternate-history timeline tags required unless listed in `world.flags.buildingMethods`. */
  timelines?: readonly string[];
  /** Time it takes, against the hours of the part itself. */
  pace: number;
  /** Who does it, where that isn't a person: somebody only has to be there and mind it. */
  by?: 'machine' | 'bot';
  /** Single construction machine required on site (or visual hint for bots). */
  machine?: Id;
  /** Multiple construction machines required on site together. */
  machines?: readonly Id[];
  steps: readonly BuildStep[];
}

/** Machine IDs required on site for a build method. */
export const methodNeedsMachines = (m: BuildMethod): readonly Id[] => m.machines ?? (m.machine ? [m.machine] : []);

const step = (says: string, motion: BuildMotion, share = 1, tool?: string, hands?: number): BuildStep => ({ says, motion, share, ...(tool ? { tool: `tool:${tool}` } : {}), ...(hands ? { hands } : {}) }); // prettier-ignore

export const METHODS: readonly BuildMethod[] = [
  // In the ground.
  { id: 'ground.stick', label: 'Digging stick', about: 'Loosen the earth with a pointed stick, scoop it out by hand, and ram stones in.', kinds: ['footing'], from: 'primitive', until: 'primitive', pace: 1.7,
    steps: [step('loosening the earth with a stick', 'digging', 3), step('carrying stones', 'laying', 2), step('stamping it all firm', 'raising', 1)] },
  { id: 'ground.trench', label: 'Trench and rubble', about: 'A trench down to firm ground, filled with rammed stone.', kinds: ['footing'], from: 'ancient', until: 'steam', pace: 1.2,
    steps: [step('digging the trench', 'digging', 3, 'digging'), step('laying rubble in it', 'laying', 2), step('ramming it down', 'raising', 1)] },
  { id: 'ground.steam-shovel', label: 'Steam shovel', about: 'A coal-fired scoop digs the trench while the ground shakes.', kinds: ['footing'], from: 'steam', until: 'electric', pace: 0.72, by: 'machine', machine: 'steam-shovel',
    steps: [step('guiding the steam scoop', 'guiding', 2), step('clearing the trench', 'digging', 1), step('setting the bed', 'laying', 1)] },
  { id: 'ground.poured', label: 'Poured by hand', about: 'Boards to hold it, cement mixed on the spot, and a long plank to level it.', kinds: ['footing'], from: 'electric', until: 'connected', pace: 1,
    steps: [step('digging it out', 'digging', 2, 'digging'), step('nailing up the boards', 'hammering', 1, 'hammer'), step('mixing and pouring', 'laying', 2), step('drawing it level', 'laying', 1)] },
  { id: 'ground.digger', label: 'Mini digger', about: 'A rubber-tracked digger cuts the trench cleanly in half the time.', kinds: ['footing'], from: 'digital', until: 'connected', pace: 0.72, by: 'machine', machine: 'digger',
    steps: [step('digging out with the mini digger', 'guiding', 2), step('laying the steel and forms', 'laying', 1), step('levelling it off', 'laying', 1)] },
  { id: 'ground.pumped', label: 'Digger and concrete lorry', about: 'A small digger, steel mesh, and concrete poured straight from the mixer lorry.', kinds: ['footing'], from: 'digital', until: 'connected', pace: 0.5, by: 'machine', machines: ['digger', 'concrete-lorry'],
    steps: [step('digging it out with the machine', 'guiding', 2), step('laying the mesh', 'laying', 1), step('guiding the chute', 'guiding', 1), step('smoothing it off', 'laying', 1)] },
  { id: 'ground.caisson', label: 'Deep caisson piles', about: 'Drilled shafts, rebar cages, and pumped structural concrete for towers and heavy works.', kinds: ['footing'], of: ['footing.caisson'], from: 'electric', pace: 0.65, by: 'machine', machines: ['digger', 'concrete-lorry'],
    steps: [step('drilling deep pile shafts', 'guiding', 2), step('lowering rebar cages', 'raising', 1), step('pumping structural concrete', 'guiding', 2), step('curing pile caps', 'laying', 1)] },

  // Frames, walls and floors of wood.
  { id: 'wood.lashed', label: 'Poles and cord', about: 'Forked poles set in the ground, and everything else tied to them.', kinds: ['post', 'beam', 'wall', 'low', 'floor', 'roof', 'stairs', 'ladder'], from: 'primitive', until: 'primitive', pace: 1.4,
    steps: [step('trimming poles', 'sawing', 2, 'cutting'), step('setting them up', 'raising', 1), step('binding the joints', 'laying', 2)] },
  { id: 'wood.pegged', label: 'Mortise and tenon', about: 'Joints cut on the ground, the frame raised by many hands, and oak pegs driven in. No nails.', kinds: ['post', 'beam', 'wall', 'low', 'floor', 'roof', 'stairs', 'ladder'], from: 'ancient', until: 'steam', pace: 1.3,
    steps: [step('sawing it to length', 'sawing', 2, 'saw'), step('chiselling out the joint', 'chiselling', 3, 'cutting'), step('raising it into place', 'raising', 1, undefined, 3), step('driving in the pegs', 'hammering', 1, 'hammer')] },
  { id: 'wood.nailed', label: 'Nailed frame', about: 'Thin sawn timber and cheap factory nails: two people can do what took a village.', kinds: ['post', 'beam', 'wall', 'low', 'floor', 'roof', 'stairs', 'ladder'], from: 'steam', until: 'digital', pace: 1,
    steps: [step('measuring and sawing', 'sawing', 2, 'saw'), step('nailing the frame together', 'hammering', 3, 'hammer'), step('standing it up and bracing it', 'raising', 1, undefined, 2)] },
  { id: 'wood.cordless', label: 'Cordless tools', about: 'A laser line on the wall, a saw that stops itself, and screws by the boxful.', kinds: ['post', 'beam', 'wall', 'low', 'floor', 'roof', 'stairs', 'ladder'], from: 'digital', until: 'connected', pace: 0.65,
    steps: [step('cutting it with the power saw', 'sawing', 1, 'saw'), step('screwing it together', 'drilling', 2, 'drill'), step('standing it up and checking the level', 'raising', 1)] },

  { id: 'wall.woven', label: 'Woven and daubed', about: 'Split sticks woven between the posts, then clay thrown on from both sides at once.', kinds: ['wall', 'low'], of: ['wall.wattle'], from: 'primitive', until: 'medieval', pace: 1,
    steps: [step('weaving sticks between the posts', 'laying', 3), step('treading straw into the clay', 'digging', 1), step('daubing it on', 'daubing', 3)] },
  { id: 'wall.courses', label: 'Laid in courses', about: 'A line, a level, and one on top of two, all the way up.', kinds: ['wall', 'low', 'post'], of: ['wall.brick', 'wall.stone', 'inner.brick'], from: 'ancient', pace: 1,
    steps: [step('mixing mortar', 'digging', 1), step('laying the courses to a line', 'laying', 5), step('pointing the joints', 'daubing', 1)] },
  { id: 'wall.notched', label: 'Notched logs', about: 'Each trunk is hollowed underneath to sit on the last, and they lock at the corners.', kinds: ['wall', 'low'], of: ['wall.logs'], from: 'ancient', pace: 1,
    steps: [step('cutting the notches', 'chiselling', 3, 'cutting'), step('rolling the log up', 'raising', 1, undefined, 2), step('stuffing the gaps with moss', 'daubing', 1)] },
  { id: 'steel.riveted', label: 'Riveted steel', about: 'Red-hot rivets, thrown, caught in a bucket and hammered flat.', kinds: ['post', 'beam'], from: 'electric', until: 'electric', pace: 1.1,
    steps: [step('hoisting it with the crane', 'guiding', 1, undefined, 2), step('hammering in hot rivets', 'hammering', 3, 'hammer', 2)] },
  { id: 'steel.bolted', label: 'High-strength bolted steel', about: 'Craned into position, gusseted, and torqued with high-strength structural bolts.', kinds: ['post', 'beam', 'roof'], of: ['post.steel', 'post.core', 'beam.steel', 'beam.truss', 'roof.truss'], from: 'digital', until: 'connected', pace: 0.55, by: 'machine', machine: 'crane',
    steps: [step('hoisting the steel member with the crane', 'guiding', 1), step('aligning gusset plates', 'laying', 1), step('torquing high-strength bolts', 'drilling', 2, 'drill')] },
  { id: 'wall.curtain-hung', label: 'Unitized curtain wall', about: 'Pre-glazed mullion panels swung up by tower crane and anchored to slab edges.', kinds: ['wall'], of: ['wall.curtain'], from: 'electric', pace: 0.45, by: 'machine', machine: 'tower-crane',
    steps: [step('hoisting glazed mullions', 'guiding', 2), step('bolting slab anchors', 'drilling', 1, 'drill'), step('sealing weather gaskets', 'daubing', 1)] },
  { id: 'wall.ashlar', label: 'Ashlar castle masonry', about: 'Dressed blocks laid tight in lime mortar and crowned with merlons.', kinds: ['wall', 'low', 'roof'], of: ['wall.battlement', 'roof.battlement'], from: 'ancient', pace: 1.1,
    steps: [step('dressing ashlar blocks', 'chiselling', 2, 'cutting'), step('mixing lime mortar', 'digging', 1), step('setting courses and merlons', 'laying', 3), step('pointing the battlements', 'daubing', 1)] },
  { id: 'wall.cladding', label: 'Industrial bay cladding', about: 'Brick dado courses beneath steel wall girts, ribbed sheets, and clerestory glass.', kinds: ['wall'], of: ['wall.industrial'], from: 'steam', pace: 0.85,
    steps: [step('laying brick dado courses', 'laying', 2), step('bolting steel wall girts', 'drilling', 1, 'drill'), step('fastening ribbed cladding and clerestory glazing', 'hammering', 2, 'hammer')] },

  // Hoisted with cranes.
  { id: 'lift.hand-crane', label: 'Treadwheel crane', about: 'A timber A-frame and wooden hoist wheel let one person lift heavy stone and beams.', kinds: ['post', 'beam', 'wall', 'floor', 'roof'], of: ['wall.stone', 'wall.logs', 'wall.brick', 'beam.', 'post.', 'floor.', 'roof.'], from: 'ancient', until: 'renaissance', pace: 0.72, by: 'machine', machine: 'hand-crane',
    steps: [step('slinging the load', 'laying', 1), step('turning the treadwheel hoist', 'guiding', 2), step('guiding it into place', 'raising', 1)] },
  { id: 'lift.steam-crane', label: 'Steam crane', about: 'A puffing iron jib swings heavy walls and rafters straight up to the top.', kinds: ['post', 'beam', 'wall', 'floor', 'roof'], from: 'steam', until: 'electric', pace: 0.52, by: 'machine', machine: 'steam-crane',
    steps: [step('hooking on', 'laying', 1), step('swinging the steam jib', 'guiding', 2), step('fixing it into place', 'hammering', 1, 'hammer')] },
  { id: 'lift.crane', label: 'Mobile crane', about: 'A telescoping boom lifts heavy pieces onto the frame with pinpoint control.', kinds: ['post', 'beam', 'wall', 'floor', 'roof'], from: 'digital', until: 'connected', pace: 0.45, by: 'machine', machine: 'crane',
    steps: [step('slinging on the crane hook', 'laying', 1), step('guiding it into place', 'guiding', 2), step('fixing it fast', 'drilling', 1, 'drill')] },
  { id: 'panel.lifted', label: 'Ready-made panels', about: 'The wall comes from a factory with its windows in, and a crane sets it down on the bolts.', kinds: ['wall', 'floor', 'roof'], of: ['wall.frame', 'wall.hull', 'floor.', 'roof.'], from: 'digital', until: 'connected', pace: 0.3, by: 'machine', machine: 'crane',
    steps: [step('guiding it in under the crane', 'guiding', 2, undefined, 2), step('bolting it down', 'drilling', 1, 'drill')] },

  // Historical era & alternate-history techniques (scoped strictly via `of`).
  { id: 'ground.rammed-earth', label: 'Rammed earth footing', about: 'Clay and gravel packed in thin lifts inside timber boards.', kinds: ['footing'], of: ['footing.rammed-earth'], from: 'primitive', until: 'ancient', pace: 1.15,
    steps: [step('setting earth forms', 'laying', 1), step('shovelling damp clay', 'digging', 2), step('ramming layers solid', 'raising', 3)] },
  { id: 'wall.adobe', label: 'Sun-dried mudbrick', about: 'Laying thick adobe bricks with wet clay slip and hand-smoothing.', kinds: ['wall', 'low'], of: ['wall.adobe'], from: 'primitive', until: 'medieval', pace: 1.05,
    steps: [step('mixing clay and chopped straw', 'digging', 2), step('laying mudbrick courses', 'laying', 4), step('smoothing the plaster coat', 'daubing', 2)] },
  { id: 'roof.hide-thatch', label: 'Lashed hide & thatch', about: 'Binding saplings into rafters and tying cured hides or bundles of reed overhead.', kinds: ['roof'], of: ['roof.hide', 'roof.thatch'], from: 'primitive', until: 'medieval', pace: 1.0,
    steps: [step('lashing ridge poles and rafters', 'raising', 2), step('stretching hides and reed bundles', 'laying', 3), step('pegging and tying down the eaves', 'hammering', 1)] },
  { id: 'wall.pozzolana', label: 'Pozzolana lime concrete', about: 'Setting brick formwork and pouring volcanic lime-ash concrete into arches and vaults.', kinds: ['wall', 'footing'], of: ['wall.roman-concrete', 'footing.roman-concrete'], from: 'ancient', until: 'medieval', pace: 1.05,
    steps: [step('building brick facing forms', 'laying', 2), step('slaking lime and pozzolana ash', 'digging', 2), step('ramming concrete rubble cores', 'raising', 3)] },
  { id: 'floor.hypocaust', label: 'Hypocaust tile floor', about: 'Standing brick pilae stacks under suspended terracotta tiles for underfloor heat.', kinds: ['floor'], of: ['floor.hypocaust'], from: 'ancient', until: 'medieval', pace: 1.1,
    steps: [step('setting brick pilae pillars', 'laying', 3), step('laying bridging tiles', 'laying', 2), step('sealing mortar joints', 'daubing', 1)] },
  { id: 'wall.half-timbered', label: 'Jettied half-timbering', about: 'Pegged oak framing with brick or plaster nogging set flush inside the bays.', kinds: ['wall'], of: ['wall.half-timber'], from: 'medieval', until: 'steam', pace: 1.05,
    steps: [step('cutting mortise joints and jetties', 'chiselling', 3, 'cutting'), step('raising the oak bents', 'raising', 2, undefined, 2), step('filling bays with lime plaster', 'daubing', 2)] },
  { id: 'floor.stone-vault', label: 'Ashlar stone vaulting', about: 'Dressed voussoirs wedged over timber centering to lock a masonry vault.', kinds: ['floor'], of: ['floor.vault'], from: 'medieval', until: 'renaissance', pace: 1.25,
    steps: [step('setting timber arch centering', 'raising', 2), step('dressing and laying voussoirs', 'chiselling', 3, 'cutting'), step('locking the keystone and pointing', 'laying', 2)] },
  { id: 'roof.slated', label: 'Dressed slate roofing', about: 'Splitting and overlapping blue-grey slates hung from oak battens with copper nails.', kinds: ['roof'], of: ['roof.slate'], from: 'renaissance', until: 'electric', pace: 0.95,
    steps: [step('nailing roof battens', 'hammering', 1, 'hammer'), step('hoisting dressed slates', 'raising', 1), step('laying overlapping slate courses', 'laying', 3)] },
  { id: 'iron.cast-wrought', label: 'Cast & wrought ironwork', about: 'Bolting fluted cast-iron columns beneath riveted wrought-iron mill girders.', kinds: ['post', 'beam'], of: ['post.cast-iron', 'beam.wrought-iron'], from: 'steam', until: 'electric', pace: 0.95,
    steps: [step('plumbing cast-iron columns', 'raising', 2, undefined, 2), step('hoisting wrought-iron girders', 'guiding', 1), step('driving hot iron rivets', 'hammering', 3, 'hammer', 2)] },
  { id: 'wall.mill-masonry', label: 'Heavy brick mill bond', about: 'Thick Flemish-bond brickwork tied with iron wall plates and stone lintels.', kinds: ['wall'], of: ['wall.mill-brick'], from: 'steam', until: 'electric', pace: 1.0,
    steps: [step('laying Flemish-bond brick courses', 'laying', 4), step('setting iron tie plates and arches', 'hammering', 1, 'hammer'), step('pointing lime-sand mortar', 'daubing', 1)] },
  { id: 'concrete.reinforced', label: 'Reinforced concrete pour', about: 'Tying steel rebar mats inside shuttering and pouring vibrating concrete lifts.', kinds: ['wall', 'floor'], of: ['wall.reinforced-concrete', 'floor.concrete'], from: 'electric', until: 'connected', pace: 0.85,
    steps: [step('tying steel rebar cages', 'laying', 2), step('bracing panel shuttering', 'hammering', 1, 'hammer'), step('pouring and consolidating concrete', 'daubing', 3)] },
  { id: 'panel.prefab-concrete', label: 'Prefab panel crane lift', about: 'Swinging factory-cast concrete wall panels straight off the flatbed onto anchor bolts.', kinds: ['wall'], of: ['wall.prefab'], from: 'digital', until: 'connected', pace: 0.35, by: 'machine', machine: 'crane',
    steps: [step('slinging the precast panel', 'laying', 1), step('craning it onto the anchor pins', 'guiding', 2), step('welding plates and caulking joints', 'drilling', 1, 'drill')] },
  { id: 'inner.drywall-hang', label: 'Drywall hanging & taping', about: 'Screwing gypsum boards over light studs, then taping and feathering joint mud.', kinds: ['wall'], of: ['inner.drywall'], from: 'digital', until: 'connected', pace: 0.75,
    steps: [step('snapping chalk lines and cutting boards', 'sawing', 1, 'saw'), step('screwing sheets to the studs', 'drilling', 2, 'drill'), step('taping and mudding seams', 'daubing', 1)] },
  { id: 'panel.sip-smart', label: 'Smart SIP assembly', about: 'Airtight pre-insulated panels with sensor chases swung into place and locked fast.', kinds: ['wall', 'roof'], of: ['wall.sip', 'roof.solar'], from: 'connected', pace: 0.3, by: 'machine', machine: 'crane',
    steps: [step('lifting the insulated module', 'guiding', 2), step('locking spline connectors and seals', 'drilling', 1, 'drill'), step('plugging in solar and sensor leads', 'laying', 1)] },

  { id: 'steampunk.brass-rivet', label: 'Steam-hoisted brass riveting', about: 'Hoisting brass-clad iron plates by steam jib and riveting pressure seams tight.', kinds: ['wall', 'post', 'beam', 'roof'], of: ['wall.brass-riveted', 'post.brass-clockwork', 'beam.brass-truss', 'roof.copper-dome'], from: 'steam', timelines: ['steampunk'], pace: 0.55, by: 'machine', machine: 'steam-crane',
    steps: [step('swinging brass frames with the steam jib', 'guiding', 2), step('driving hot brass rivets', 'hammering', 2, 'hammer'), step('seaming copper joints and gauges', 'daubing', 1)] },
  { id: 'steampunk.clockwork-frame', label: 'Clockwork brass assembly', about: 'Bolting geared brass trusses and iron cladding by hand with wrenches and rivets.', kinds: ['wall', 'post', 'beam', 'roof'], of: ['wall.brass-riveted', 'post.brass-clockwork', 'beam.brass-truss', 'roof.copper-dome'], from: 'steam', timelines: ['steampunk'], pace: 0.85,
    steps: [step('aligning brass gear brackets', 'laying', 2), step('riveting iron and brass plates', 'hammering', 3, 'hammer'), step('sealing copper standing seams', 'daubing', 1)] },
  { id: 'solarpunk.mass-timber', label: 'Mass-timber & living roof', about: 'Craning laminated spruce panels and rolling out deep sedum meadow mats.', kinds: ['wall', 'post', 'beam', 'roof'], of: ['wall.mass-timber', 'post.glulam', 'beam.glulam', 'roof.living'], from: 'connected', timelines: ['solarpunk'], pace: 0.48,
    steps: [step('positioning glulam bays and panels', 'raising', 2), step('fastening concealed timber pegs', 'drilling', 2, 'drill'), step('laying waterproof membrane and living turf', 'laying', 2)] },
  { id: 'arcane.rune-bond', label: 'Rune-bonded masonry', about: 'Setting mortarless dressed blocks and keying silvered ward chalk into the joints.', kinds: ['wall', 'post', 'roof'], of: ['wall.rune-stone', 'post.crystal-pillar', 'roof.slate-spire'], from: 'medieval', timelines: ['arcane'], pace: 0.72,
    steps: [step('dressing and fitting ashlar seams', 'chiselling', 2, 'cutting'), step('inlaying resonance crystals and wards', 'laying', 2), step('sealing silvered rune mortar', 'daubing', 1)] },

  // Space-age launchpad & pressurized habitat assembly (scoped strictly via `of`).
  { id: 'ground.launch-pad', label: 'Blast-trench pad pour', about: 'Excavating flame trenches, tying rebar mats, and pouring refractory pad concrete.', kinds: ['footing'], of: ['footing.launch-pad'], from: 'digital', pace: 0.7,
    steps: [step('grading the blast trench', 'digging', 2, 'digging'), step('tying heavy steel tie-down mats', 'laying', 2), step('pouring refractory concrete slab', 'daubing', 2)] },
  { id: 'hull.pressure-dome', label: 'Pressure-seal dome assembly', about: 'Locking airtight alloy hull panels, sealing gaskets, and glazing geodesic dome bays.', kinds: ['wall', 'roof'], of: ['wall.pressure-hull', 'roof.pressure-dome'], from: 'digital', pace: 0.65,
    steps: [step('bolting airtight hull segments', 'drilling', 2, 'drill'), step('installing dual vacuum gaskets', 'daubing', 1), step('locking dome struts and glazing', 'raising', 2)] },
  { id: 'arcane.portal-rite', label: 'Ley-ring portal masonry', about: 'Setting dressed stone rings, binding brass conduits, and tuning crystal resonance arches.', kinds: ['footing', 'wall'], of: ['footing.ley-ring', 'wall.portal-arch'], from: 'medieval', pace: 0.85,
    steps: [step('dressing and fitting ley-ring stones', 'chiselling', 2, 'cutting'), step('inlaying brass bands and quartz foci', 'laying', 2), step('sealing silvered rune mortar', 'daubing', 1)] },

  // Nobody lifts a finger.
  { id: 'bots.crew', label: 'Builder bots', about: 'Androids and crawlers that work through the night, and never put a screw down where they can’t find it.', kinds: ['footing', 'floor', 'post', 'wall', 'low', 'beam', 'stairs', 'ladder', 'roof'], from: 'automated', pace: 0.12, by: 'bot', machine: 'builder-bot',
    steps: [step('showing the bots where it goes', 'guiding', 1), step('watching them work', 'guiding', 2)] },
  { id: 'field.formed', label: 'Matter forming', about: 'The outline lights up, hums, and is a wall.', kinds: ['footing', 'floor', 'post', 'wall', 'low', 'beam', 'stairs', 'ladder', 'roof'], from: 'starfaring', pace: 0.03, by: 'bot', machine: 'builder-bot',
    steps: [step('holding the projector steady', 'guiding', 1)] },
]; // prettier-ignore

/**
 * The ways a piece can be put up in a world, the quickest first. The flag `buildingMethods` lets a world have others besides, by
 * their ids: a colony that has lost its machines, or a village somebody left a fabricator in.
 */
export function methodsFor(game: Game, p: { kind: FrameKind; part: Id }): BuildMethod[] {
  const tags = timelineTagsOf(game.world, game);
  const order = (id: Id | undefined, otherwise: number) => (id ? (ageNamed(game, id)?.order ?? otherwise) : otherwise);
  const extra = game.world.flags.buildingMethods;
  const also: readonly unknown[] = Array.isArray(extra) ? extra : [];
  const all = (game.content.customRegistry<BuildMethod>('building-methods')?.all() ?? METHODS).filter((m) => m.kinds.includes(p.kind));
  const suits = (m: BuildMethod) => !m.of || m.of.some((o) => p.part.startsWith(o));
  const here = all.filter((m) => {
    if (!suits(m)) return false;
    if (also.includes(m.id)) return true;
    if (m.timelines && !m.timelines.some((t) => tags.includes(t))) return false;
    const now = trackAgeOf(game.world, m.by === 'bot' ? 'automation' : 'building', game).order;
    return order(m.from, Infinity) <= now && now <= order(m.until, Infinity);
  });
  // Brick is laid and logs are notched, whatever else is done with a wall by hand.
  const own = here.filter((m) => m.of && !m.by);
  return (own.length ? here.filter((m) => m.of || m.by || also.includes(m.id)) : here).sort((a, b) => a.pace - b.pace);
}
/** Hours for a piece that takes one person `hours`, done this way by so many people who know what they are about. */
export function hoursBy(m: BuildMethod, hours: number, people = 1): number {
  const all = m.steps.reduce((n, s) => n + s.share, 0);
  // Too few for a lift is slow going; more than are needed get in each other's way.
  const spent = m.steps.reduce(
    (n, s) => n + (s.share / all) * (people < (s.hands ?? 1) ? 1.6 : m.by === 'bot' ? 1 : 1 / (1 + (Math.min(people, 6) - 1) * 0.7)),
    0,
  );
  return hours * m.pace * spent;
}

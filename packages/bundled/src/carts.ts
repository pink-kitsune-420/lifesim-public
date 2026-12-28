// What goes by on the roads before engines: put together from a few choices, so that two carts are seldom the same.
// Every view builds the same cart from this, and the traffic knows from it how much room one needs.

export type CartLoad = 'hay' | 'barrels' | 'sacks' | 'logs' | 'crates' | 'churns';
export interface CartBuild {
  wheels: 2 | 4;
  /** What pulls it, and whether there are two of them. */
  team: 'horse' | 'cow';
  pair?: true;
  /** The colour of the canvas over it, if it has one. */
  cover?: string;
  load: CartLoad | null;
  wood: string;
}

const LOADS: readonly (CartLoad | null)[] = ['hay', 'barrels', 'sacks', 'logs', 'crates', 'churns', 'sacks', null];
const WOODS = ['#8a6239', '#74502f', '#94714a', '#6a4a30'];
const CANVAS = ['#e6dcc3', '#d8c9a6', '#cfc7b8'];

/** The cart that goes with a number. */
export function roadCartOf(look: number): CartBuild {
  const at = Math.abs(Math.floor(look));
  const kind = at % 10;
  const rest = Math.floor(at / 10);
  const four = kind === 4 || kind === 5 || kind === 6 || kind === 9;
  return {
    wheels: four ? 4 : 2,
    team: kind >= 7 ? 'cow' : 'horse',
    ...(kind === 6 || kind === 9 ? { pair: true as const } : {}),
    ...(kind === 5 || kind === 6 ? { cover: CANVAS[rest % CANVAS.length]! } : {}),
    load: LOADS[Math.floor(rest / 3) % LOADS.length]!,
    wood: WOODS[Math.floor(rest / 24) % WOODS.length]!,
  };
}
/** How long it is with what pulls it, in metres. */
export const cartLength = (build: CartBuild): number => (build.wheels === 4 ? 5.8 : 4.9);
/** How fast it goes, against how fast one may on that road. Oxen don't hurry. */
export const cartPace = (build: CartBuild): number => (build.team === 'cow' ? 0.36 : 0.75);

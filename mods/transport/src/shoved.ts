import type { Game, ModApi, World } from '@lifesim/engine';

// Cars of other people, parked along the street, that somebody has pushed out of their place. Their owners put them
// back within the day.

export interface ShovedCar {
  x: number;
  z: number;
  yaw: number;
  /** When. */
  at: number;
}
const BACK_AFTER = 720;
const MOST = 40;
const NONE: Readonly<Record<string, ShovedCar>> = {};

/** By where they were parked. Some may already be back: `isAway` says. */
export const shovedCars = (world: World): Readonly<Record<string, ShovedCar>> =>
  (world.flags.shovedCars as unknown as Record<string, ShovedCar> | undefined) ?? NONE;
export const isAway = (world: World, car: ShovedCar): boolean => world.time - car.at < BACK_AFTER;

export function shoveCar(game: Game, id: string, spot: { x: number; z: number; yaw: number }): void {
  game.emit('transport.shoved', { id, car: { ...spot, at: game.world.time } });
}

export function registerShoved(api: ModApi): void {
  api.event<{ id: string; car: ShovedCar }>({
    id: 'transport.shoved',
    noise: true,
    reduce(world, d) {
      const away = Object.entries(shovedCars(world)).filter(([id, c]) => id !== d.id && isAway(world, c));
      world.flags.shovedCars = Object.fromEntries([...away.slice(1 - MOST), [d.id, { ...d.car }]]) as never;
    },
  });
}

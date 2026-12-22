// Power is accounted for in Wh of stored energy and W at the load. Shared
// wiring has a finite delivery rate and a conversion loss. A local cell
// does not silently draw on the central supply when empty.
export type Feed = 'passive' | 'bus' | 'cell';
export type PowerStore = { wh: number; capacity: number; watts: number };
export const store = (capacity: number, watts: number): PowerStore => ({ wh: capacity, capacity, watts });
export function demandWh(source: PowerStore, requested: number, minutes: number, efficiency = 1): number {
  if (![source.wh, source.watts, requested, minutes, efficiency].every(Number.isFinite)) return 0;
  if (!(requested > 0 && minutes > 0 && efficiency > 0 && efficiency <= 1)) return 0;
  const drawn = Math.max(0, Math.min(source.wh, (source.watts * minutes) / 60, requested / efficiency));
  source.wh -= drawn;
  return drawn * efficiency;
}

export function rechargeWh(source: PowerStore, available: number): number {
  if (![source.wh, source.capacity, available].every(Number.isFinite)) return 0;
  const accepted = Math.max(0, Math.min(available, source.capacity - source.wh));
  source.wh += accepted;
  return accepted;
}

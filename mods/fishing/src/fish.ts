import type { Id, ItemDef } from '@lifesim/engine';

export type WaterKind = 'sea' | 'lake' | 'river';
export type Hour = 'dawn' | 'day' | 'dusk' | 'night';

/** Something that can be caught. Settings and packs add their own to the `fish` registry. */
export interface FishKind {
  id: Id;
  label: string;
  in: readonly WaterKind[];
  /** The least water it is found in, in metres. */
  deep: number;
  /** How readily it bites through the day; 1 is usual, 0 never. */
  hours: Record<Hour, number>;
  /** Kilograms: a small one and a very good one. */
  kg: readonly [number, number];
  /** How often it is what takes the bait: 1 is common. */
  common: number;
  /** How hard it fights, 0 to 1. */
  fight: number;
  price: number;
  /** Pieces for the pan from a usual one. */
  fillets: number;
  look: { body: string; belly: string; fin: string; shape: 'slim' | 'deep' | 'flat' | 'eel' };
}

const hours = (dawn: number, day: number, dusk: number, night: number) => ({ dawn, day, dusk, night });
export const FISH: readonly FishKind[] = [
  { id: 'mackerel', label: 'Mackerel', in: ['sea'], deep: 1.2, hours: hours(1.4, 1, 1.3, 0.2), kg: [0.25, 1.1], common: 1.3, fight: 0.3, price: 4, fillets: 1, look: { body: '#4f8290', belly: '#e8eef0', fin: '#3c6470', shape: 'slim' } },
  { id: 'herring', label: 'Herring', in: ['sea'], deep: 0.9, hours: hours(1.2, 0.8, 1.2, 0.9), kg: [0.12, 0.4], common: 1.2, fight: 0.12, price: 2, fillets: 1, look: { body: '#7f9fb4', belly: '#dfe9ee', fin: '#93adbd', shape: 'slim' } },
  { id: 'sea-bass', label: 'Sea bass', in: ['sea'], deep: 0.9, hours: hours(1.5, 0.3, 1.5, 0.9), kg: [0.7, 5.5], common: 0.5, fight: 0.6, price: 12, fillets: 2, look: { body: '#8d9aa3', belly: '#eef1ef', fin: '#76838c', shape: 'slim' } },
  { id: 'plaice', label: 'Plaice', in: ['sea'], deep: 3, hours: hours(0.9, 1.1, 0.9, 0.4), kg: [0.3, 2], common: 0.7, fight: 0.25, price: 7, fillets: 2, look: { body: '#8a7048', belly: '#efe8da', fin: '#c9793a', shape: 'flat' } },
  { id: 'pollack', label: 'Pollack', in: ['sea'], deep: 5, hours: hours(1.2, 0.8, 1.3, 0.4), kg: [0.8, 6], common: 0.7, fight: 0.55, price: 7, fillets: 2, look: { body: '#7c7645', belly: '#dcd6b2', fin: '#635d35', shape: 'slim' } },
  { id: 'cod', label: 'Cod', in: ['sea'], deep: 9, hours: hours(1.1, 0.8, 1.1, 1), kg: [1.5, 14], common: 0.7, fight: 0.5, price: 11, fillets: 3, look: { body: '#9a8f66', belly: '#ece6d2', fin: '#7d7350', shape: 'deep' } },
  { id: 'conger', label: 'Conger eel', in: ['sea'], deep: 5, hours: hours(0.4, 0.05, 0.7, 1.5), kg: [3, 24], common: 0.3, fight: 0.85, price: 10, fillets: 4, look: { body: '#4a4b55', belly: '#b9b8b4', fin: '#363740', shape: 'eel' } },
  { id: 'tuna', label: 'Bluefin tuna', in: ['sea'], deep: 18, hours: hours(1.2, 1, 1, 0.1), kg: [40, 210], common: 0.1, fight: 1, price: 95, fillets: 16, look: { body: '#2f4a72', belly: '#dfe6ea', fin: '#e0b53e', shape: 'deep' } },
  { id: 'roach', label: 'Roach', in: ['lake', 'river'], deep: 0.6, hours: hours(1.1, 1.1, 1.1, 0.3), kg: [0.08, 0.9], common: 1.4, fight: 0.12, price: 2, fillets: 1, look: { body: '#9fb0b4', belly: '#eef0ea', fin: '#d0553a', shape: 'deep' } },
  { id: 'perch', label: 'Perch', in: ['lake', 'river'], deep: 0.8, hours: hours(1.2, 1, 1.2, 0.1), kg: [0.15, 1.6], common: 1, fight: 0.3, price: 4, fillets: 1, look: { body: '#7f8b4a', belly: '#d9cf9c', fin: '#c9693a', shape: 'deep' } },
  { id: 'tench', label: 'Tench', in: ['lake'], deep: 1.2, hours: hours(1.6, 0.5, 1.2, 0.6), kg: [0.7, 3.8], common: 0.6, fight: 0.5, price: 5, fillets: 2, look: { body: '#5f6a34', belly: '#bfa75a', fin: '#4a5328', shape: 'deep' } },
  { id: 'carp', label: 'Carp', in: ['lake'], deep: 1.5, hours: hours(1.2, 0.5, 1.3, 1.2), kg: [2, 16], common: 0.5, fight: 0.75, price: 9, fillets: 4, look: { body: '#a57a45', belly: '#e0c48f', fin: '#8b5f34', shape: 'deep' } },
  { id: 'pike', label: 'Pike', in: ['lake', 'river'], deep: 1.2, hours: hours(1.4, 0.7, 1.2, 0.1), kg: [1.5, 14], common: 0.35, fight: 0.8, price: 10, fillets: 3, look: { body: '#6d7a45', belly: '#e2dcae', fin: '#a07a3c', shape: 'slim' } },
  { id: 'eel', label: 'Eel', in: ['lake', 'river'], deep: 0.8, hours: hours(0.4, 0.05, 0.8, 1.5), kg: [0.3, 2.2], common: 0.6, fight: 0.45, price: 8, fillets: 2, look: { body: '#4f4d38', belly: '#c9b98a', fin: '#3d3b2b', shape: 'eel' } },
  { id: 'trout', label: 'Brown trout', in: ['river', 'lake'], deep: 0.5, hours: hours(1.5, 0.6, 1.6, 0.4), kg: [0.25, 3.2], common: 0.9, fight: 0.5, price: 9, fillets: 2, look: { body: '#9a7a45', belly: '#eadfae', fin: '#b98b4a', shape: 'slim' } },
  { id: 'grayling', label: 'Grayling', in: ['river'], deep: 0.6, hours: hours(1.1, 1.1, 1, 0.1), kg: [0.25, 1.5], common: 0.7, fight: 0.4, price: 6, fillets: 1, look: { body: '#8f98a2', belly: '#e9e8e2', fin: '#7c5f8a', shape: 'slim' } },
  { id: 'salmon', label: 'Salmon', in: ['river'], deep: 1.2, hours: hours(1.4, 0.5, 1.4, 0.3), kg: [2.5, 15], common: 0.18, fight: 0.9, price: 26, fillets: 5, look: { body: '#7f97a8', belly: '#e9d9d2', fin: '#6d7f8d', shape: 'slim' } },
]; // prettier-ignore

export const fishItem = (fish: Id): Id => `fish.${fish}`;
export const itemOfFish = (f: FishKind): ItemDef => ({
  id: fishItem(f.id),
  label: f.label,
  price: f.price,
  tags: ['fish', 'material'],
  weightKg: Math.round(Math.min(20, (f.kg[0] * 2 + f.kg[1]) / 3) * 10) / 10,
  description: 'Fresh out of the water. Clean it for the pan, or sell it whole.',
});

export const ROD = 'fishing-rod';
export const BAIT = 'worms';
export const FILLET = 'fish-fillet';
export const TACKLE: readonly ItemDef[] = [
  { id: ROD, label: 'Fishing rod', price: 18, tags: ['fishing-rod', 'sold:groceries', 'sold:gear'], weightKg: 0.7, description: 'Rod, line, a float and two hooks. The fish are extra.' },
  { id: BAIT, label: 'Tin of worms', price: 2, tags: ['bait', 'sold:groceries'], size: 'tiny', weightKg: 0.1, description: 'Anything that swims would rather have one of these. Dig a bed and you fill a tin.' },
  { id: FILLET, label: 'Fish fillet', price: 3, tags: ['ingredient', 'food'], weightKg: 0.2, description: 'Cleaned and ready for the pan.' },
]; // prettier-ignore

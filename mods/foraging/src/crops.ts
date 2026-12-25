// Wild plants that do well in a bed. Their seed isn't for sale: it is saved from where they grow.
import type { CropKind } from '@lifesim/mod-farming';
import type { PlantLook } from '@lifesim/mod-core-life';
import { WILD_PLANTS } from './plants';

const flower = (id: string): { form: 'flower'; leaf: string; ripe: string; tall: number; flower: PlantLook } => {
  const look = WILD_PLANTS.find((p) => p.id === id)!.look;
  return { form: 'flower', leaf: '#5d8f48', ripe: look.petals[0]!, tall: look.h, flower: look };
};
const meadow = flower('daisy');
export const WILD_CROPS: readonly CropKind[] = [
  { id: 'wildflowers', label: 'Wildflowers', days: 7, thirst: 14, yields: [{ item: 'wildflowers', qty: 6 }], again: 4, keeps: 8, seedPrice: 1, wild: true, look: { ...meadow, tall: 0.4, flower: { form: 'daisy', w: 0.13, h: 0.36, petals: ['#fbf9f0', '#d9432f', '#5f82de', '#f3cd36', '#d58fb4'], eye: '#f0c23c', n: 7 } } },
  { id: 'dandelions', label: 'Dandelions', days: 5, thirst: 10, yields: [{ item: 'dandelion-leaves', qty: 6 }], again: 2, keeps: 8, seedPrice: 0.5, wild: true, look: flower('dandelion') },
  { id: 'lavender', label: 'Lavender', days: 11, thirst: 9, yields: [{ item: 'lavender', qty: 6 }], again: 5, keeps: 12, seedPrice: 2, wild: true, look: flower('lavender') },
  { id: 'chamomile', label: 'Chamomile', days: 8, thirst: 16, yields: [{ item: 'chamomile', qty: 6 }], again: 4, keeps: 6, seedPrice: 1.5, wild: true, look: flower('chamomile') },
  { id: 'mint', label: 'Mint', days: 6, thirst: 28, yields: [{ item: 'mint', qty: 6 }], again: 3, keeps: 10, seedPrice: 1, wild: true, look: flower('mint') },
  { id: 'yarrow', label: 'Yarrow', days: 9, thirst: 12, yields: [{ item: 'yarrow', qty: 5 }], again: 5, keeps: 9, seedPrice: 2, wild: true, look: flower('yarrow') },
  { id: 'comfrey', label: 'Comfrey', days: 8, thirst: 24, yields: [{ item: 'comfrey', qty: 6 }], again: 4, keeps: 9, seedPrice: 2, wild: true, look: flower('comfrey') },
  { id: 'wild-garlic', label: 'Wild garlic', days: 9, thirst: 26, yields: [{ item: 'wild-garlic', qty: 6 }], again: 5, keeps: 5, seedPrice: 1.5, wild: true, look: flower('wild-garlic') },
]; // prettier-ignore

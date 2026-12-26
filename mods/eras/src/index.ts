export { stoneHearth } from './stone-hearth';
export { ironbridge } from './ironbridge';
export { newFoundry } from './new-foundry';
export { oakridge } from './oakridge';
export { brassworks } from './brassworks';
export { highspire } from './highspire';
export { sunreach } from './sunreach';
export { glimmerfell } from './glimmerfell';

import { brassworks } from './brassworks';
import { glimmerfell } from './glimmerfell';
import { highspire } from './highspire';
import { ironbridge } from './ironbridge';
import { newFoundry } from './new-foundry';
import { oakridge } from './oakridge';
import { stoneHearth } from './stone-hearth';
import { sunreach } from './sunreach';

export const ERA_PACKS = [stoneHearth, ironbridge, newFoundry, oakridge, brassworks, highspire, sunreach, glimmerfell] as const;

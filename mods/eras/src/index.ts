export { stoneHearth } from './stone-hearth';
export { ironbridge } from './ironbridge';
export { newFoundry } from './new-foundry';
export { oakridge } from './oakridge';
export { brassworks } from './brassworks';

import { brassworks } from './brassworks';
import { ironbridge } from './ironbridge';
import { newFoundry } from './new-foundry';
import { oakridge } from './oakridge';
import { stoneHearth } from './stone-hearth';

export const ERA_PACKS = [stoneHearth, ironbridge, newFoundry, oakridge, brassworks] as const;

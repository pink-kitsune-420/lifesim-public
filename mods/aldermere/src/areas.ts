// Who Aldermere belongs to, and who it belongs to in turn. Needs the governments mod.
import type { AreaDef } from '@lifesim/mod-governments';

export const AREAS: AreaDef[] = [
  {
    id: 'aldermere.manor',
    name: 'Aldermere',
    level: 'manor',
    about: 'The castle, the market and Withybrook with its fields. A tenth of what you earn goes up the hill.',
    within: 'aldermere.vale',
    districts: ['withybrook', 'market-ward', 'castle-hill'],
    government: 'aldermere.table',
    chosen: 'named',
    laws: { tax: 'fair', order: 'fair', works: 'some' },
  },
  {
    id: 'aldermere.vale',
    name: 'The Vale of Alder',
    level: 'shire',
    about: 'Six manors along one river. Their stewards meet at midsummer and agree about the weather.',
    within: 'aldermere.wyre',
    ruler: 'a sheriff who is said to be on the way',
  },
  {
    id: 'aldermere.wyre',
    name: 'Wyre',
    level: 'realm',
    about: 'Everything as far as the sea, on the maps that were drawn here.',
    ruler: 'Queen Maren, long may she stay where she is',
  },
];

import {
  atHand,
  designCost,
  designsLeft,
  externalFurnitureById,
  furnitureBookOf,
  furnitureDefOf,
  furnitureLabel,
  ownedDesigns,
  resolveItemAsset,
  sandboxRulesOf,
  worldKitOf,
  type FurnitureDesign,
  type FurnitureDef,
  type WorldKitId,
} from '@lifesim/bundled';
import { money, type Game } from '@lifesim/engine';

import { shapeOfThing } from './arranged-room';
import { drawDesign } from './furniture-parts';
import { designPicture } from './furniture-picture';
import { buildProp } from './prop-parts';
import type { Addable } from './room-arrange.svelte';

/** What can be put in a room, for the list beside it. */
export interface AddGroup {
  id: 'hand' | 'made' | 'library' | 'shop';
  title: string;
  items: (Addable & { note: string; picture: string })[];
}

/** `library`: designs somebody keeps that may not be in this life. */
export function addablesFor(game: Game, place: string, library: readonly FurnitureDesign[]): AddGroup[] {
  const me = game.player.id;
  const book = furnitureBookOf(game.content);
  const kit = worldKitOf(game.world)?.id as WorldKitId | undefined;
  const own = ownedDesigns(game.world);
  const free = sandboxRulesOf(game).freeShopping;
  const price = (n: number) => (n && !free ? money(n) : 'Free');
  const made = (design: FurnitureDesign, note: string) => {
    const { w, d, h } = drawDesign(design, book, kit);
    return { id: design.id, label: design.name, w, d, h, design, note, picture: designPicture(design, book, kit) };
  };
  const bought = (def: FurnitureDef, note: string): AddGroup['items'] => {
    const as = shapeOfThing(def);
    if (!as) return [];
    const h = (buildProp(as.shape, as.w, as.d) ?? []).reduce((m, p) => Math.max(m, p.y + p.h), 0);
    const item = game.content.items.get(def.id);
    return [
      {
        id: def.id,
        label: furnitureLabel(game, def.id, def.name),
        ...as,
        h,
        ...(as.shape === 'rug' || as.shape === 'mat' ? { flat: true } : {}),
        ...(as.shape === 'picture' ? { hangs: true } : {}),
        note,
        picture: item ? resolveItemAsset(item).url : '',
      },
    ];
  };
  const all = game.content.customRegistry<FurnitureDef>('furniture')?.all() ?? [];
  const groups: AddGroup[] = [
    {
      id: 'hand',
      title: 'Yours, ready to set up',
      items: [
        ...Object.values(own).flatMap(({ design }) =>
          designsLeft(game, design.id) ? [made(design, `${designsLeft(game, design.id)} packed up`)] : [],
        ),
        ...all.flatMap((def) => {
          const n = atHand(game, me, place, def.id);
          return n ? bought(def, `${n} at hand`) : [];
        }),
      ],
    },
    {
      id: 'made',
      title: 'Have another one made',
      items: Object.values(own).flatMap(({ design }) => (designsLeft(game, design.id) ? [] : [made(design, price(designCost(game, design)))])),
    },
    {
      id: 'library',
      title: 'From My Library',
      items: library.flatMap((design) => (Object.hasOwn(own, design.id) ? [] : [made(design, price(designCost(game, design)))])),
    },
    {
      id: 'shop',
      title: 'From the furniture shop',
      items: all.flatMap((def) => bought(def, price(externalFurnitureById(def.id)?.price ?? game.content.items.get(def.id)?.price ?? 0))),
    },
  ];
  return groups.filter((g) => g.items.length && g.items.every((i) => i.design || furnitureDefOf(game, i.id)));
}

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

import { hearthFor, plainShape, shapeOfThing } from './arranged-room';
import { drawDesign } from './furniture-parts';
import { designPicture } from './furniture-picture';
import { buildProp } from './prop-parts';
import type { Addable } from './room-arrange.svelte';
import type { RoomSupply } from './room-template-use';

/** What can be put in a room, for the list beside it. */
export interface AddGroup {
  id: 'hand' | 'made' | 'library' | 'shop';
  title: string;
  items: (Addable & { note: string; picture: string })[];
}

const tallOf = (shape: string, w: number, d: number): number =>
  (buildProp(plainShape(shape), w, d) ?? []).reduce((m, p) => Math.max(m, p.y + p.h), 0) || 1;

/** What there is here to fill a saved room with. */
export function supplyFor(game: Game, place: string): RoomSupply {
  const book = furnitureBookOf(game.content);
  const kit = worldKitOf(game.world)?.id as WorldKitId | undefined;
  const price = (id: string) => externalFurnitureById(id)?.price ?? game.content.items.get(id)?.price ?? 0;
  const byShape = new Map<string, { id: string; label: string; w: number; d: number; h: number; hand: number; price: number }[]>();
  for (const def of game.content.customRegistry<FurnitureDef>('furniture')?.all() ?? []) {
    const as = !def.design && furnitureDefOf(game, def.id) ? shapeOfThing(def) : null;
    if (!as) continue;
    const shape = plainShape(as.shape);
    const hand = atHand(game, game.player.id, place, def.id);
    const it = {
      id: def.id,
      label: furnitureLabel(game, def.id, def.name),
      w: as.w,
      d: as.d,
      h: tallOf(as.shape, as.w, as.d),
      hand,
      price: price(def.id),
    };
    byShape.set(shape, [...(byShape.get(shape) ?? []), it]);
  }
  for (const list of byShape.values()) list.sort((a, b) => Number(b.hand > 0) - Number(a.hand > 0) || a.price - b.price);
  return {
    thing(id) {
      const def = furnitureDefOf<FurnitureDef>(game, id);
      if (!def) return undefined;
      const label = furnitureLabel(game, id, def.name);
      if (def.design) {
        const { w, d, h } = drawDesign(def.design, book, kit);
        return { label, shape: 'design', w, d, h };
      }
      const as = shapeOfThing(def);
      return as ? { label, ...as, h: tallOf(as.shape, as.w, as.d) } : undefined;
    },
    like: (shape) => byShape.get(plainShape(shape)) ?? [],
    tall: tallOf,
    strange: (shape) => hearthFor(shape, kit),
    free: sandboxRulesOf(game).freeShopping,
  };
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

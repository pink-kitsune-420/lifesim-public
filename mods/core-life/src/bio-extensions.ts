// Source-neutral runtime extension registries for optional packs & add-ons.
// Zero adult-specific definitions ship in Base Edition; any entry marked `adultOnly: true`
// strictly requires an active 18+ EditionAddon AND actorAge >= ADULT_AGE (18).
import { ADULT_AGE, type Game, type Id } from '@lifesim/engine';
import { adultHooksGateAllowed } from './mind-body-identity';

export interface ExternalAugmentExtension {
  id: Id;
  label: string;
  category: 'cyber' | 'genetic' | 'arcane' | 'general';
  eraTags?: readonly string[];
  price: number;
  reversible?: boolean;
  description: string;
  adultOnly?: boolean;
  apply?: (game: Game, who: Id) => { ok: boolean; message: string };
  revert?: (game: Game, who: Id) => { ok: boolean; message: string };
}

export interface ExternalSpellExtension {
  id: Id;
  label: string;
  school: string;
  cost: number;
  description: string;
  adultOnly?: boolean;
  cast?: (game: Game, casterId: Id, targetId?: Id) => { ok: boolean; message: string };
}

export interface CivicLawExtension {
  id: Id;
  label: string;
  about: string;
  usual: string;
  choices: readonly { id: string; label: string; says: string }[];
  adultOnly?: boolean;
}

export interface ExternalFurnitureSpec {
  id: Id;
  def: {
    id: string;
    slot: string;
    name: string;
    sleep?: number;
    tv?: number;
    decor?: number;
    mealBonus?: number;
    skillBonus?: Record<string, number>;
    size?: string;
    look?: { shape: string; w: number; d: number };
  };
  label: string;
  price: number;
  description: string;
  eraTags?: readonly string[];
  roomPropId?: string;
  adultOnly?: boolean;
}

const EXTERNAL_AUGMENTS = new Map<Id, ExternalAugmentExtension>();
const EXTERNAL_SPELLS = new Map<Id, ExternalSpellExtension>();
const CIVIC_LAW_EXTENSIONS = new Map<Id, CivicLawExtension>();
const EXTERNAL_FURNITURE = new Map<Id, ExternalFurnitureSpec>();

function canUse(ext: { adultOnly?: boolean }, actorAge?: number): boolean {
  if (!ext.adultOnly) return true;
  if (actorAge !== undefined && actorAge < ADULT_AGE) return false;
  return adultHooksGateAllowed(actorAge ?? ADULT_AGE);
}

export function registerExternalAugment(ext: ExternalAugmentExtension): void {
  if (!ext?.id) return;
  EXTERNAL_AUGMENTS.set(ext.id, ext);
}

export function unregisterExternalAugment(id: Id): boolean {
  return EXTERNAL_AUGMENTS.delete(id);
}

export function externalAugmentsOf(actorAge?: number): ExternalAugmentExtension[] {
  return [...EXTERNAL_AUGMENTS.values()].filter((e) => canUse(e, actorAge));
}

export function registerExternalSpell(ext: ExternalSpellExtension): void {
  if (!ext?.id) return;
  EXTERNAL_SPELLS.set(ext.id, ext);
}

export function unregisterExternalSpell(id: Id): boolean {
  return EXTERNAL_SPELLS.delete(id);
}

export function externalSpellsOf(actorAge?: number): ExternalSpellExtension[] {
  return [...EXTERNAL_SPELLS.values()].filter((e) => canUse(e, actorAge));
}

export function registerCivicLawExtension(ext: CivicLawExtension): void {
  if (!ext?.id) return;
  CIVIC_LAW_EXTENSIONS.set(ext.id, ext);
}

export function unregisterCivicLawExtension(id: Id): boolean {
  return CIVIC_LAW_EXTENSIONS.delete(id);
}

export function civicLawExtensionsOf(actorAge?: number): CivicLawExtension[] {
  return [...CIVIC_LAW_EXTENSIONS.values()].filter((e) => canUse(e, actorAge));
}

export function registerExternalFurniture(spec: ExternalFurnitureSpec): void {
  if (!spec?.id || !spec.def?.id) return;
  EXTERNAL_FURNITURE.set(spec.id, spec);
}

export function unregisterExternalFurniture(id: Id): boolean {
  return EXTERNAL_FURNITURE.delete(id);
}

export function externalFurnitureOf(actorAge?: number): ExternalFurnitureSpec[] {
  return [...EXTERNAL_FURNITURE.values()].filter((e) => canUse(e, actorAge));
}

export function externalFurnitureById(id: Id | undefined, actorAge?: number): ExternalFurnitureSpec | null {
  if (!id) return null;
  const spec = EXTERNAL_FURNITURE.get(id);
  if (!spec || !canUse(spec, actorAge)) return null;
  return spec;
}

export interface ExternalInteractableContext {
  game: Game;
  placeId: Id;
  roomId?: string | null;
  roomKind?: string | null;
  actorId: Id;
  placeTags: readonly string[];
  furnitureIds: readonly string[];
}

export interface ExternalInteractableExtension {
  id: Id;
  label: string;
  say?: string;
  verb?: string;
  roleTags?: readonly string[];
  roomKinds?: readonly string[];
  furnitureId?: string;
  adultOnly?: boolean;
  isAvailable?: (ctx: ExternalInteractableContext) => boolean;
  onUse: (ctx: ExternalInteractableContext) => { ok?: boolean; message?: string } | string | void;
}

const EXTERNAL_INTERACTABLES = new Map<Id, ExternalInteractableExtension>();

export function registerExternalInteractable(ext: ExternalInteractableExtension): void {
  if (!ext?.id || typeof ext.onUse !== 'function') return;
  EXTERNAL_INTERACTABLES.set(ext.id, ext);
}

export function unregisterExternalInteractable(id: Id): boolean {
  return EXTERNAL_INTERACTABLES.delete(id);
}

export function externalInteractablesOf(ctx?: {
  game?: Game;
  placeId?: Id;
  roomId?: string | null;
  roomKind?: string | null;
  actorId?: Id;
  placeTags?: readonly string[];
  furnitureIds?: readonly string[];
  actorAge?: number;
}): ExternalInteractableExtension[] {
  const age = ctx?.actorAge ?? (ctx?.game && ctx?.actorId ? ctx.game.world.characters[ctx.actorId]?.age : undefined);
  return [...EXTERNAL_INTERACTABLES.values()].filter((e) => {
    if (!canUse(e, age)) return false;
    if (!ctx?.game || !ctx.placeId || !ctx.actorId) return true;
    if (e.roleTags?.length) {
      const tags = (ctx.placeTags ?? []).map((t) => t.toLowerCase());
      if (!e.roleTags.some((rt) => tags.includes(rt.toLowerCase()))) return false;
    }
    if (e.roomKinds?.length && ctx.roomKind && !e.roomKinds.includes(ctx.roomKind)) return false;
    if (e.furnitureId && !(ctx.furnitureIds ?? []).includes(e.furnitureId)) return false;
    if (e.isAvailable) {
      try {
        return e.isAvailable({
          game: ctx.game,
          placeId: ctx.placeId,
          roomId: ctx.roomId,
          roomKind: ctx.roomKind,
          actorId: ctx.actorId,
          placeTags: ctx.placeTags ?? [],
          furnitureIds: ctx.furnitureIds ?? [],
        });
      } catch {
        return false;
      }
    }
    return true;
  });
}

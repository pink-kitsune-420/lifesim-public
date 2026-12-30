// Live sandbox roleplay rules: freeze needs, free shopping, and solo NPC summoning.
// Pure engine-layer helpers: zero RNG draws, default-off (leaves standard saves & replays unchanged).
import type { Game, Id, ModApi } from '@lifesim/engine';

export const SANDBOX_RULES_FLAG = 'sandboxRules';

export interface SandboxRulesState {
  freezeNeeds?: boolean;
  freeShopping?: boolean;
  freeEdit?: boolean;
}

const NEED_IDS = ['need.food', 'need.energy', 'need.hygiene', 'need.fun', 'need.social'] as const;

export function sandboxRulesOf(game: Game | null | undefined): { freezeNeeds: boolean; freeShopping: boolean; freeEdit: boolean } {
  const raw = game?.world.flags[SANDBOX_RULES_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { freezeNeeds: false, freeShopping: false, freeEdit: false };
  }
  const obj = raw as SandboxRulesState;
  return {
    freezeNeeds: obj.freezeNeeds === true,
    freeShopping: obj.freeShopping === true,
    freeEdit: obj.freeEdit === true,
  };
}

export function setSandboxRules(game: Game, patch: Partial<SandboxRulesState>): void {
  game.emit('sandbox.rules.set', {
    ...(patch.freezeNeeds !== undefined ? { freezeNeeds: !!patch.freezeNeeds } : {}),
    ...(patch.freeShopping !== undefined ? { freeShopping: !!patch.freeShopping } : {}),
    ...(patch.freeEdit !== undefined ? { freeEdit: !!patch.freeEdit } : {}),
  });
}

/** Move a non-player NPC to the player's current location (solo roleplay helper, zero RNG draws). */
export function bringNpcHere(game: Game, npcId: Id): boolean {
  const c = game.world.characters[npcId];
  if (!c || c.isPlayer || npcId === game.player.id) return false;
  const dest = game.player.location;
  if (c.location !== dest) {
    game.emit('move', { who: npcId, to: dest });
  }
  if (!game.rel(game.player.id, npcId).flags.knowsName) {
    game.setRelFlag(game.player.id, npcId, 'knowsName', true);
  }
  return true;
}

export function registerSandboxRules(api: ModApi): void {
  api.event<SandboxRulesState>({
    id: 'sandbox.rules.set',
    reduce(world, d) {
      const prev = world.flags[SANDBOX_RULES_FLAG];
      const cur = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...(prev as SandboxRulesState) } : {};
      if (d.freezeNeeds !== undefined) {
        if (d.freezeNeeds) cur.freezeNeeds = true;
        else delete cur.freezeNeeds;
      }
      if (d.freeShopping !== undefined) {
        if (d.freeShopping) cur.freeShopping = true;
        else delete cur.freeShopping;
      }
      if (d.freeEdit !== undefined) {
        if (d.freeEdit) cur.freeEdit = true;
        else delete cur.freeEdit;
      }
      if (cur.freezeNeeds || cur.freeShopping || cur.freeEdit) {
        world.flags[SANDBOX_RULES_FLAG] = cur;
      } else {
        delete world.flags[SANDBOX_RULES_FLAG];
      }
    },
  });

  api.modifier({
    id: 'core-life.sandbox-freeze-needs',
    resolve(game: Game) {
      if (!sandboxRulesOf(game).freezeNeeds) return undefined;
      return [
        {
          label: 'Needs paused (Sandbox)',
          tone: 'good',
          drains: Object.fromEntries(NEED_IDS.map((id) => [id, 0])),
        },
      ];
    },
  });
}

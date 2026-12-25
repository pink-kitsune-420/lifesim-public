// How far fights go is the player's to decide. Everything that can really hurt someone asks here first.
import type { Game, ModApi } from '@lifesim/engine';

/** `training`: only sport. `real`: sharp steel, wounds and being knocked out. `deadly`: people can die of it, and so can you. */
export type Violence = 'training' | 'real' | 'deadly';

export function registerViolence(api: ModApi): void {
  api.worldOption({
    id: 'combat.violence',
    anytime: true,
    label: 'How far fights go',
    type: 'select',
    default: 'real',
    description: 'Training only: bruises in the yard and nobody attacks you. Real: wounds, blood and being knocked out. Deadly: people can die.',
    options: [
      { value: 'training', label: 'Training only' },
      { value: 'real', label: 'Real, nobody dies' },
      { value: 'deadly', label: 'Deadly' },
    ],
  });
  api.worldOption({
    id: 'combat.anyone',
    anytime: true,
    label: 'Fights with anyone',
    type: 'boolean',
    default: true,
    description:
      'You can pick a fight with anyone, though never by accident, and people with a real grudge may come to blows. Off: only sparring, and those who live by it. Needs fights that go further than training.',
  });
  api.worldOption({
    id: 'combat.limbs',
    anytime: true,
    label: 'Losing limbs',
    type: 'boolean',
    default: false,
    description: 'The worst cuts from a sharp blade can cost someone a hand or a foot, for good.',
  });
  api.worldOption({
    id: 'combat.blood',
    anytime: true,
    label: 'Show blood',
    type: 'boolean',
    default: true,
    description: 'Blood when a blade lands, and where it falls: floors, walls and clothes. Turning it off changes nothing about the fight itself.',
  });
}

const option = <T extends string | boolean>(game: Game, id: string, or: T): T => (game.content.worldOptions.get(id) ? game.option<T>(id) : or);
export const violenceOf = (game: Game): Violence => option<Violence>(game, 'combat.violence', 'real');
export const deadly = (game: Game): boolean => violenceOf(game) === 'deadly';
export const limbsCanGo = (game: Game): boolean => violenceOf(game) !== 'training' && option(game, 'combat.limbs', false);
export const bloodShown = (game: Game): boolean => violenceOf(game) !== 'training' && option(game, 'combat.blood', true);
/** Whether ordinary people can come to blows, with you or with each other. */
export const anyoneCanFight = (game: Game): boolean => violenceOf(game) !== 'training' && option(game, 'combat.anyone', true);

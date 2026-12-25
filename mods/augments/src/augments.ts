// What can be changed about a body, as data: parts that are built and parts that are grown. A setting adds its own with
// `api.registry<AugmentDef>('augments')`.
import type { Id } from '@lifesim/engine';

export type LimbSlot = 'leftForearm' | 'rightForearm' | 'leftLowerLeg' | 'rightLowerLeg';
/** What a built part is finished in, as the characters are drawn. */
export type Finish = 'bionic-matte' | 'bionic-chrome' | 'synth-skin';
export const FINISHES: Record<Finish, string> = { 'bionic-matte': 'matt black', 'bionic-chrome': 'chrome', 'synth-skin': 'pale shell' };

export interface AugmentDef {
  id: Id;
  /** In the middle of a sentence: "a built left arm". */
  label: string;
  about: string;
  /** Machined, or grown from your own cells. */
  how: 'built' | 'grown';
  /** Only one thing fits in the same part of the body. */
  part: string;
  price: number;
  /** Hours until it feels like yours. */
  settles: number;
  /** What it changes in how they are drawn. */
  look: Readonly<Record<string, string>>;
  /** The look setting that holds its finish, when it comes in several. */
  finish?: string;
  /** Takes the place of this limb, whether it is there or not. */
  limb?: LimbSlot;
  /** Added to a stat every hour. */
  hourly?: Readonly<Record<string, number>>;
  /** Air under water, down to this many metres; true for as deep as it goes. */
  breath?: number | true;
  says: string;
}

const limb = (id: string, label: string, limb: LimbSlot, slot: string, says: string): AugmentDef => ({
  id,
  label,
  about: 'As strong as the one you were born with, and it never gets cold. It works just as well where there is nothing left to replace.',
  how: 'built',
  part: limb,
  price: 90,
  settles: 48,
  look: { [slot]: 'bionic-matte' },
  finish: slot,
  limb,
  says,
});
/** Ears and a tail on somebody whose face and skin stay their own, set the way Studio sets animal features. */
const ears = (id: string, label: string, animal: string, tailStyle: string, says: string): AugmentDef => ({
  id,
  label,
  about: 'Grown from your own cells, with somebody else’s ideas. The rest of you stays as it is.',
  how: 'grown',
  part: 'ears and tail',
  price: 70,
  settles: 36,
  look: { speciesModel: animal, headMorph: animal, tailStyle, legStance: 'plantigrade', surfaceMedium: 'skin', coatColor: 'match-skin' },
  says,
});

export const AUGMENTS: AugmentDef[] = [
  limb(
    'left-arm',
    'a built left arm',
    'leftForearm',
    'leftArmSlot',
    'You touch each finger to the thumb. Five small clicks, and all of them are you.',
  ),
  limb(
    'right-arm',
    'a built right arm',
    'rightForearm',
    'rightArmSlot',
    'You pick up a cup, then an egg, then a pin. The egg is fine. Everybody is very proud of the egg.',
  ),
  limb(
    'left-leg',
    'a built left leg',
    'leftLowerLeg',
    'leftLegSlot',
    'You stand up. You wait for it to feel strange, and it takes its time, and then you have walked to the door.',
  ),
  limb(
    'right-leg',
    'a built right leg',
    'rightLowerLeg',
    'rightLegSlot',
    'One step, and another, up and down the corridor, until you forget which leg you were watching.',
  ),
  ears(
    'cat-ears',
    'a cat’s ears and tail',
    'cat',
    'cat-tabby',
    'The world gets louder, and more interesting. Your tail finds out about the door before you do.',
  ),
  ears(
    'fox-ears',
    'a fox’s ears and tail',
    'fox',
    'fox-brush',
    'There is a great deal more of you behind than there used to be. It’s very soft. You check several times.',
  ),
  ears(
    'wolf-ears',
    'a wolf’s ears and tail',
    'wolf',
    'wolf-plume',
    'You hear the kettle in the next room, and the one after that. Your tail has opinions about both.',
  ),
  ears('dog-ears', 'a dog’s ears and tail', 'dog', 'dog-feather', 'You decide to be dignified about it. Your tail does not.'),
  {
    id: 'gills',
    label: 'gills',
    about: 'Three fine lines at each side of the neck. Closed on land, and as good as lungs under water.',
    how: 'grown',
    part: 'breath',
    price: 85,
    settles: 48,
    look: { gills: 'neck' },
    breath: true,
    says: 'You put your face in a basin, and wait, and nothing bad happens. You stay there a while, just because.',
  },
  {
    id: 'sealed-lungs',
    label: 'sealed lungs',
    about: 'They carry an hour of air and never catch a cold. Good down to twelve metres.',
    how: 'built',
    part: 'breath',
    price: 75,
    settles: 36,
    look: { lungType: 'bionic' },
    breath: 12,
    says: 'You breathe out, and out, and out. There’s still some left. You could say a very long sentence.',
  },
  {
    id: 'wings',
    label: 'a pair of wings',
    about: 'A year’s growing, done in an afternoon. They carry you, and then they make you very hungry.',
    how: 'grown',
    part: 'back',
    price: 240,
    settles: 96,
    look: { wingPairs: '1' },
    says: 'They’re heavy, and then you open them, and they aren’t. Everything in the room that was made of paper is on the floor.',
  },
  {
    id: 'bright-eyes',
    label: 'ringed eyes',
    about: 'A ring of light round each pupil. They see what yours did, with the time in one corner.',
    how: 'built',
    part: 'eyes',
    price: 55,
    settles: 24,
    look: { eyePattern: 'glowing-cyber-ring' },
    says: 'It’s dark, and then it isn’t, and it’s four minutes past, and the doctor has freckles.',
  },
  {
    id: 'second-heart',
    label: 'a second heart',
    about: 'A small cell beside the first, that helps when the day is long. You tire more slowly.',
    how: 'built',
    part: 'chest',
    price: 130,
    settles: 72,
    look: { pumpType: 'cyber' },
    hourly: { 'need.energy': 1.2 },
    says: 'You lie still and listen. One, and very quietly after it, the other. They seem to be getting on.',
  },
];

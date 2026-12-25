// What people look like in a world, in three parts that mix freely: the art style (how things are drawn), a body type
// (their proportions) and a face type. The last two are plain data that any mod or pack can add. They change nobody's own
// height, build or sliders: everything here is multiplied or added on top, and nothing of it is saved on a character.
import type { ModApi } from '@lifesim/engine';

/** Everything is a multiple of the person's own, so 1 leaves it alone, except where noted. */
export interface BodyTypeShape {
  head?: number;
  legs?: number;
  torso?: number;
  upperArms?: number;
  forearms?: number;
  /** How thick the neck and arms are. */
  neck?: number;
  arms?: number;
  neckLength?: number;
  hands?: number;
  feet?: number;
  calves?: number;
  thighs?: number;
  shoulders?: number;
  waist?: number;
  hips?: number;
  /** How much muscles show. */
  definition?: number;
  /** Added, in percent: how far the shoulders slope, and how wide the rib cage is. */
  shoulderSlope?: number;
  ribs?: number;
}

export interface BodyTypeDef {
  id: string;
  label: string;
  description: string;
  shape: BodyTypeShape;
}

/** From -1 (least) to 1 (most). Each number given takes the place of that of the face it starts from. */
export interface FaceTypeShape {
  eyesSize?: number;
  eyesWidth?: number;
  eyesHeight?: number;
  eyesTilt?: number;
  noseWidth?: number;
  noseBridge?: number;
  noseLength?: number;
  chinWidth?: number;
  chinHeight?: number;
  jawWidth?: number;
  cheekbones?: number;
  browsHeight?: number;
  browsAngle?: number;
  lipsWidth?: number;
  lipsFull?: number;
}

export type FaceTypeBase = 'modern-anime' | 'soft-moe' | 'sharp-cool' | 'classic-90s' | 'manhwa' | 'realistic';

export interface FaceTypeDef {
  id: string;
  label: string;
  description: string;
  /** The built-in face it starts from. Left out, it starts from whatever the art style gives people. */
  like?: FaceTypeBase;
  shape?: FaceTypeShape;
}

/** How far a body type may go, whatever a mod asks for: bodies past this can't be posed or dressed. */
export const BODY_TYPE_LIMITS: Readonly<Record<keyof BodyTypeShape, readonly [least: number, most: number]>> = {
  head: [0.7, 1.9],
  legs: [0.5, 1.3],
  torso: [0.6, 1.2],
  upperArms: [0.55, 1.2],
  forearms: [0.55, 1.2],
  neck: [0.45, 1.5],
  arms: [0.6, 1.4],
  neckLength: [0.6, 1.25],
  hands: [0.7, 1.35],
  feet: [0.7, 1.35],
  calves: [0.7, 1.4],
  thighs: [0.7, 1.4],
  shoulders: [0.7, 1.35],
  waist: [0.7, 1.4],
  hips: [0.7, 1.4],
  definition: [0, 2],
  shoulderSlope: [-60, 60],
  ribs: [-60, 60],
};
export const FACE_TYPE_BASES: readonly FaceTypeBase[] = ['modern-anime', 'soft-moe', 'sharp-cool', 'classic-90s', 'manhwa', 'realistic'];
export const FACE_TYPE_PARTS: readonly (keyof FaceTypeShape)[] = [
  'eyesSize',
  'eyesWidth',
  'eyesHeight',
  'eyesTilt',
  'noseWidth',
  'noseBridge',
  'noseLength',
  'chinWidth',
  'chinHeight',
  'jawWidth',
  'cheekbones',
  'browsHeight',
  'browsAngle',
  'lipsWidth',
  'lipsFull',
];

/** The choice that leaves a part to the art style, whatever the game pack starts with. */
export const MATCH_ART_STYLE = 'match-style';

export const BODY_TYPES: readonly BodyTypeDef[] = [
  { id: 'natural', label: 'Natural', description: 'Everyone keeps ordinary human proportions, about seven and a half heads tall.', shape: {} },
  {
    id: 'anime',
    label: 'Anime',
    description: 'A bigger head on a slim neck, narrow shoulders and slender arms.',
    shape: {
      head: 1.23,
      legs: 1.06,
      torso: 0.975,
      neck: 0.59,
      neckLength: 1.035,
      hands: 0.9,
      feet: 0.865,
      arms: 0.83,
      calves: 0.96,
      definition: 0.575,
      shoulders: 0.865,
    },
  },
  {
    id: 'storybook',
    label: 'Storybook',
    description: 'About five heads tall, with short legs, a round head and sturdy hands and feet.',
    shape: {
      head: 1.42,
      legs: 0.8,
      torso: 0.86,
      upperArms: 0.84,
      forearms: 0.84,
      neck: 0.78,
      neckLength: 0.85,
      hands: 1.02,
      feet: 1.05,
      arms: 0.95,
      calves: 1,
      definition: 0.3,
      shoulders: 0.92,
    },
  },
  {
    id: 'long-legged',
    label: 'Long-legged anime',
    description: 'About eight heads tall: long legs, a short body, a small head and a slender neck.',
    shape: {
      head: 1.02,
      legs: 1.17,
      torso: 0.95,
      upperArms: 1.03,
      forearms: 1.05,
      neck: 0.66,
      neckLength: 1.08,
      hands: 0.94,
      feet: 0.94,
      arms: 0.84,
      calves: 0.93,
      definition: 0.6,
      shoulders: 0.92,
    },
  },
  {
    id: 'heroic',
    label: 'Heroic comic',
    description: 'About eight heads tall and built like a champion, with broad shoulders and strong arms and legs.',
    shape: {
      head: 0.96,
      legs: 1.06,
      torso: 1.05,
      neck: 1.06,
      arms: 1.17,
      calves: 1.08,
      thighs: 1.08,
      hands: 1.06,
      feet: 1.03,
      shoulders: 1.17,
      waist: 0.95,
      ribs: 25,
      definition: 1.6,
    },
  },
];

export const FACE_TYPES: readonly FaceTypeDef[] = [
  { id: 'natural', label: 'Natural', description: 'Lifelike proportions in any art style.', like: 'realistic' },
  { id: 'modern-anime', label: 'Modern anime', description: 'Full cheeks, a small chin and big clear eyes.', like: 'modern-anime' },
  { id: 'soft', label: 'Soft and rounded', description: 'Tall, gentle eyes and a small, soft mouth.', like: 'soft-moe' },
  { id: 'sharp', label: 'Sharp and cool', description: 'Narrow, slanted eyes and high cheekbones.', like: 'sharp-cool' },
  { id: 'classic', label: 'Classic nineties', description: 'Very tall eyes over a slender chin.', like: 'classic-90s' },
  { id: 'manhwa', label: 'Manhwa', description: 'A refined, grown-up face with a longer nose.', like: 'manhwa' },
  {
    id: 'storybook',
    label: 'Storybook',
    description: 'Round cheeks, a wide friendly mouth, a button nose and a broad chin.',
    like: 'manhwa',
    shape: {
      eyesSize: 0.12,
      eyesHeight: 0.3,
      eyesTilt: -0.1,
      noseWidth: 0.2,
      noseBridge: -0.5,
      noseLength: -0.6,
      chinWidth: -0.35,
      chinHeight: -0.55,
      jawWidth: -0.25,
      cheekbones: -0.2,
      browsHeight: 0.3,
      browsAngle: -0.15,
      lipsWidth: 0.1,
    },
  },
  {
    id: 'heroic',
    label: 'Heroic',
    description: 'A square jaw, a strong chin and brow, and steady eyes.',
    like: 'manhwa',
    shape: {
      eyesSize: -0.05,
      eyesHeight: -0.12,
      eyesTilt: 0.12,
      noseBridge: 0.4,
      noseLength: 0.15,
      chinWidth: 0.3,
      chinHeight: 0.35,
      jawWidth: -0.08,
      cheekbones: 0.5,
      browsHeight: -0.2,
      browsAngle: 0.25,
      lipsWidth: 0,
    },
  },
];

export function registerFigureTypes(api: ModApi): void {
  const bodies = api.defineRegistry<BodyTypeDef>('body-types');
  for (const t of BODY_TYPES) bodies.add(t);
  const faces = api.defineRegistry<FaceTypeDef>('face-types');
  for (const t of FACE_TYPES) faces.add(t);
}

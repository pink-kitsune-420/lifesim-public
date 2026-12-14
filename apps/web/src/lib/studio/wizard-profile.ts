import { exportCharacterCard, type PlayerSpec, type Pronouns } from '@lifesim/engine';
import {
  defaultIdentityAnatomyForPronouns,
  GENDER_IDENTITY_OPTIONS,
  BODY_FRAME_OPTIONS,
  CHEST_TRAIT_OPTIONS,
  ENDOCRINE_BASELINE_OPTIONS,
  VOICE_PITCH_OPTIONS,
  FACIAL_HAIR_OPTIONS,
  type CycleMode,
  type DiabetesMode,
} from '@lifesim/bundled';
import { scalar } from './registry';
import type { Fields } from '../body-shape';

export const displayFor = (p: Pronouns) => (p === 'he' ? 'he/him' : p === 'she' ? 'she/her' : 'they/them');
function choice<T extends string>(value: unknown, options: readonly { id: T }[], fallback: T): T {
  return options.find(({ id }) => id === value)?.id ?? fallback;
}
function supported<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.find((id) => id === value) ?? fallback;
}
function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Initialize once from a local start request. A card import has no
 * authority to populate these fields. Existing explicit settings win
 * independently, including false, zero, and fields of an absent mod. */
export function initialProfile(player: PlayerSpec) {
  const initial = defaultIdentityAnatomyForPronouns(player.pronouns || 'they');
  const raw = player.identityAnatomy ?? {};
  const custom: Fields = {};
  if (raw.customAnatomy && typeof raw.customAnatomy === 'object' && !Array.isArray(raw.customAnatomy)) {
    for (const [key, value] of Object.entries(raw.customAnatomy)) {
      if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype' || !scalar(value)) continue;
      custom[key] = value;
    }
  }
  const display = text(raw.pronounDisplay, 28);
  return {
    genderIdentity: choice(raw.genderIdentity, GENDER_IDENTITY_OPTIONS, initial.genderIdentity),
    customGenderLabel: text(raw.customGenderLabel, 36),
    pronounDisplay: display || initial.pronounDisplay,
    explicitDisplay: !!display,
    bodyFrame: choice(raw.bodyFrame, BODY_FRAME_OPTIONS, initial.bodyFrame),
    chestTrait: choice(raw.chestTrait, CHEST_TRAIT_OPTIONS, initial.chestTrait),
    reproductiveAnatomy: choice(raw.reproductiveAnatomy, ENDOCRINE_BASELINE_OPTIONS, initial.reproductiveAnatomy),
    menstruates: typeof raw.menstruates === 'boolean' ? raw.menstruates : initial.menstruates,
    voicePitch: choice(raw.voicePitch, VOICE_PITCH_OPTIONS, initial.voicePitch),
    facialHair: choice(raw.facialHair, FACIAL_HAIR_OPTIONS, initial.facialHair),
    startingCycleMode: supported<CycleMode>(raw.startingCycleMode, ['off', 'natural', 'estrogen-hrt', 'testosterone-hrt'], 'off'),
    startingDiabetesMode: supported<DiabetesMode>(raw.startingDiabetesMode, ['none', 'type1', 'type2'], 'none'),
    customAnatomy: custom,
  };
}

/** Keep the underlying player and local game data intact when making a
 * portable download. Notes and portraits need a separate decision. */
export function wizardCard(player: PlayerSpec, meta: { setting?: string; scenario?: string }, writing = false, portrait = false) {
  const card = exportCharacterCard(player, meta);
  if (!writing) {
    delete card.player.bio;
    delete card.player.voiceNote;
    delete card.player.appearanceNote;
    delete card.player.quirks;
  }
  if (!portrait) delete card.player.portrait;
  return card;
}

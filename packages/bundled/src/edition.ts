// Generic external Edition & Add-On Registry for LifeSim Base Edition.
// Base Edition ships with zero registered adult extensions; external add-on bundles can register via
// registerEditionAddon() or window.__LIFESIM_MOD_API__, gated by an explicit local opt-in + hard ADULT_AGE = 18 safety floor.
import { ADULT_AGE } from '@lifesim/engine';
import { setAdultHooksGate } from '@lifesim/mod-core-life';

export interface EditionAnatomyOption {
  id: string;
  label: string;
  hint?: string;
}

export interface EditionWearMode {
  id: string;
  label: string;
  dressState: string;
}

export interface EditionAddon {
  healthStudy?: { adultOnly: true; title: string; profiles: readonly import('@lifesim/mod-core-life').SubstanceDef[] };
  id: string;
  label: string;
  description: string;
  ageGate?: number;
  anatomyFieldLabel?: string;
  anatomyOptions?: readonly EditionAnatomyOption[];
  extraWearModes?: readonly EditionWearMode[];
  promptPolicy?: 'standard' | 'relaxed';
  homepageUrl?: string;
  /** Extra prompt tokens merged into image/video requests while this add-on's relaxed policy is active (adults only). */
  promptPresets?: { recommendedPromptTags?: string; negativeSafetyGuard?: string; videoStyleNote?: string };
  /** Maps the add-on's own art-direction choices to built-in art style preset ids (unknown ids are ignored). */
  artStyleAliases?: Readonly<Record<string, string>>;
}

export const ADDONS_ENABLED_KEY = 'lifesim.addons.enabled.v1';
export const MOD_API_VERSION = 1;

export function isModApiCompatible(minVersion: number, maxVersion = MOD_API_VERSION): boolean {
  return MOD_API_VERSION >= minVersion && MOD_API_VERSION <= maxVersion;
}

const EDITION_ADDONS = new Map<string, EditionAddon>();
const EDITION_LISTENERS = new Set<() => void>();
const MEMORY_ENABLED = new Set<string>();

function emitEditionChange() {
  for (const fn of EDITION_LISTENERS) {
    try {
      fn();
    } catch {
      // Never break edition subscribers.
    }
  }
}

function readEnabledSet(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set(MEMORY_ENABLED);
  try {
    const raw = localStorage.getItem(ADDONS_ENABLED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function writeEnabledSet(next: Set<string>): void {
  MEMORY_ENABLED.clear();
  for (const id of next) MEMORY_ENABLED.add(id);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(ADDONS_ENABLED_KEY, JSON.stringify([...next]));
    } catch {
      // Ignore storage quota / private sandbox errors.
    }
  }
  emitEditionChange();
}

export function registerEditionAddon(addon: EditionAddon): void {
  if (!addon?.id) return;
  EDITION_ADDONS.set(addon.id, addon);
  emitEditionChange();
}

export function unregisterEditionAddon(id: string): boolean {
  const removed = EDITION_ADDONS.delete(id);
  if (removed) emitEditionChange();
  return removed;
}

export function editionAddonsOf(): EditionAddon[] {
  return [...EDITION_ADDONS.values()];
}

export function isEditionAddonEnabled(id: string): boolean {
  return EDITION_ADDONS.has(id) && readEnabledSet().has(id);
}

export function setEditionAddonEnabled(id: string, enabled: boolean): void {
  const next = readEnabledSet();
  if (enabled && EDITION_ADDONS.has(id)) next.add(id);
  else next.delete(id);
  writeEnabledSet(next);
}

function ageSatisfies(actorAge: number | undefined, gate: number): boolean {
  const age = actorAge === undefined ? ADULT_AGE : actorAge;
  return Number.isFinite(age) && age >= ADULT_AGE && age >= gate;
}

/** First enabled registered EditionAddon whose age gate passes for this actor (strictly enforces ADULT_AGE = 18). */
export function activeEditionAddon(actorAge?: number): EditionAddon | null {
  const enabled = readEnabledSet();
  for (const addon of EDITION_ADDONS.values()) {
    if (!enabled.has(addon.id)) continue;
    if (ageSatisfies(actorAge, addon.ageGate ?? 0)) return addon;
  }
  return null;
}

/** True only when an enabled registered EditionAddon carries an 18+ age gate AND actorAge >= 18. */
export function isAdultHooksAllowed(actorAge?: number): boolean {
  const enabled = readEnabledSet();
  if (actorAge !== undefined && actorAge < ADULT_AGE) return false;
  for (const addon of EDITION_ADDONS.values()) {
    if (!enabled.has(addon.id)) continue;
    if ((addon.ageGate ?? 0) >= ADULT_AGE && ageSatisfies(actorAge, addon.ageGate ?? ADULT_AGE)) {
      return true;
    }
  }
  return false;
}

/** True only when an enabled registered EditionAddon requests relaxed prompt filtering AND passes age checks. */
export function activeRelaxedPromptPolicy(actorAge?: number): boolean {
  const addon = activeEditionAddon(actorAge);
  return !!addon && addon.promptPolicy === 'relaxed' && (actorAge === undefined || actorAge >= ADULT_AGE);
}

export function onEditionChange(fn: () => void): () => void {
  EDITION_LISTENERS.add(fn);
  return () => EDITION_LISTENERS.delete(fn);
}

export interface EditionControlContext {
  game: unknown;
  mutate: (fn: (game: unknown) => void) => void;
}

export interface EditionControlCardItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  meterPct?: number;
  meterTone?: 'accent' | 'good' | 'warn';
  actionLabel?: string;
  onAction?: (ctx: EditionControlContext) => string | void;
}

export interface EditionControlChipItem {
  id: string;
  label: string;
  active: boolean;
}

export interface EditionControlField {
  key: string;
  label: string;
  hint?: string;
  kind: 'toggle' | 'select' | 'text' | 'action' | 'meter' | 'chips' | 'cards' | 'json-import' | 'json-export';
  options?: readonly { value: string; label: string }[];
  meterPct?: number;
  meterText?: string;
  meterTone?: 'accent' | 'good' | 'warn';
  chips?: readonly EditionControlChipItem[];
  onToggleChip?: (ctx: EditionControlContext, chipId: string, nextActive: boolean) => string | void;
  cards?: readonly EditionControlCardItem[];
  exportFilename?: string;
  getExportJson?: (ctx: EditionControlContext) => string;
  getValue?: (ctx: EditionControlContext) => unknown;
  setValue?: (ctx: EditionControlContext, value: unknown) => string | void;
  onAction?: (ctx: EditionControlContext) => string | void;
}

export interface EditionControlPreset {
  id: string;
  label: string;
  hint?: string;
  apply: (ctx: EditionControlContext) => string | void;
}

export interface EditionControlSection {
  id: string;
  addonId: string;
  title: string;
  subtitle?: string;
  order?: number;
  adultOnly?: boolean;
  badge?: (ctx: EditionControlContext) => string | null;
  presets?: readonly EditionControlPreset[];
  fields: (ctx: EditionControlContext) => readonly EditionControlField[];
}

const EDITION_CONTROL_SECTIONS = new Map<string, EditionControlSection>();
const EDITION_CONTROL_LISTENERS = new Set<() => void>();

function emitControlsChange() {
  for (const fn of EDITION_CONTROL_LISTENERS) {
    try {
      fn();
    } catch {
      // Never break edition control subscribers.
    }
  }
}

export function registerEditionControlSection(section: EditionControlSection): void {
  if (!section?.id || !section.addonId) return;
  EDITION_CONTROL_SECTIONS.set(section.id, section);
  emitControlsChange();
}

export function unregisterEditionControlSection(id: string): boolean {
  const removed = EDITION_CONTROL_SECTIONS.delete(id);
  if (removed) emitControlsChange();
  return removed;
}

export function editionControlSectionsOf(actorAge?: number): EditionControlSection[] {
  return [...EDITION_CONTROL_SECTIONS.values()]
    .filter((s) => isEditionAddonEnabled(s.addonId) && (!s.adultOnly || isAdultHooksAllowed(actorAge)))
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id));
}

export function onEditionControlsChange(fn: () => void): () => void {
  EDITION_CONTROL_LISTENERS.add(fn);
  return () => EDITION_CONTROL_LISTENERS.delete(fn);
}

setAdultHooksGate((age) => isAdultHooksAllowed(age));

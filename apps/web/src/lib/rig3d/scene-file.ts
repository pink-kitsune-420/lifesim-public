import { BUILTIN_POSES } from '@lifesim/bundled';
import { FURNITURE_PRESETS, type SceneAnimationTrack } from './scene-interaction';
import { readClip, exportClip, type Timeline } from '../studio/timeline';
import type { Registry } from '../studio/registry';

export const maxSteps = 128;
export const validDuration = (v: unknown): v is number => typeof v === 'number' && v >= 0.2 && v <= 60;
function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function safeData(value: unknown, depth = 0): boolean {
  if (depth > 6) return false;
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= 1e6;
  if (typeof value === 'string') return value.length <= 4096;
  if (Array.isArray(value)) return value.length <= 32 && value.every((x) => safeData(x, depth + 1));
  return object(value) && Object.entries(value).every(([k, x]) => !['__proto__', 'constructor', 'prototype'].includes(k) && safeData(x, depth + 1));
}
export function readSceneTrack(value: unknown): SceneAnimationTrack {
  const invalid = (): never => {
    throw Error('Invalid pose sequence. Check the poses, IDs and step durations.');
  };
  if (
    !object(value) ||
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.loop !== 'boolean' ||
    !Array.isArray(value.keyframes) ||
    value.keyframes.length > maxSteps
  )
    return invalid();
  const ids = new Set<string>();
  const keyframes = value.keyframes.map((step) => {
    if (
      !object(step) ||
      !safeData(step) ||
      typeof step.id !== 'string' ||
      !step.id ||
      ids.has(step.id) ||
      typeof step.label !== 'string' ||
      !validDuration(step.durationSec)
    )
      return invalid();
    ids.add(step.id);
    for (const k of ['expression', 'poseId', 'furnitureId', 'speechLine', 'cameraPreset'])
      if (step[k] !== undefined && typeof step[k] !== 'string') return invalid();
    if (step.poseId !== undefined && !Object.hasOwn(BUILTIN_POSES, String(step.poseId))) return invalid();
    if (step.furnitureId !== undefined && !Object.hasOwn(FURNITURE_PRESETS, String(step.furnitureId))) return invalid();
    if (step.makeup !== undefined && !object(step.makeup)) return invalid();
    if (step.animation !== undefined) {
      if (!object(step.animation)) return invalid();
      for (const k of ['bodyParts', 'eyes', 'face', 'breathing', 'physiology', 'oral']) {
        if (step.animation[k] !== undefined && !object(step.animation[k])) return invalid();
      }
      const oral = step.animation.oral;
      if (object(oral) && ((oral.prop !== undefined && !object(oral.prop)) || (oral.speechText !== undefined && typeof oral.speechText !== 'string')))
        return invalid();
    }
    return { ...step, id: step.id, label: step.label, durationSec: step.durationSec };
  });
  return { id: value.id, title: value.title, loop: value.loop, keyframes };
}

export function readSequence(text: string, registry: Registry) {
  if (text.length > 512000) throw Error('Sequence JSON is too long.');
  const data: unknown = JSON.parse(text);
  if (object(data) && data.format === 'lifesim.sequence') {
    if (data.version !== 1 || typeof data.follow !== 'boolean') throw Error('Unsupported sequence file.');
    return { sequence: readSceneTrack(data.sequence), line: readClip(data.appearance, registry), follow: data.follow };
  }
  return { sequence: readSceneTrack(data) };
}
export function writeSequence(sequence: SceneAnimationTrack, registry: Registry, line?: Timeline, follow = false) {
  const data = line ? { format: 'lifesim.sequence', version: 1, sequence, appearance: exportClip(line, registry), follow } : sequence;
  const text = JSON.stringify(data, null, 2);
  readSequence(text, registry);
  return text;
}

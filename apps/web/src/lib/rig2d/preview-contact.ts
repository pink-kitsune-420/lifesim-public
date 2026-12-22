import type { Rig3DInstance, Rig3DOrificeInput, Rig3DOrificeAction } from '../rig3d';
export const previewActions: Rig3DOrificeAction[] = [
  'rest',
  'breathe',
  'dilate-hold',
  'clench-pulse',
  'stroke-slow',
  'stroke-fast',
  'deep-insert',
  'wave-ripple',
];
export const previewShapes = ['cylinder', 'oval', 'dilator', 'anatomical-probe'] as const;
export function previewModels(rig: Rig3DInstance) {
  return [
    { value: '', label: 'No object' },
    { value: 'finger', label: 'Finger' },
    ...previewShapes.map((value) => ({ value, label: value })),
    ...(rig.getObjectProfiles?.() ?? [])
      .filter((p) => !p.adultOnly || rig.adultContactsAllowed)
      .map((p) => ({ value: 'profile/' + p.id, label: (p.category ?? 'Model') + ' · ' + p.label })),
  ];
}
export function previewInput(
  action: Rig3DOrificeAction,
  openPct: number,
  model: string,
  insertionDepthMm: number,
  diameterMm: number,
): Rig3DOrificeInput {
  const finger = model === 'finger';
  const objectProfileId = model.startsWith('profile/') ? model.slice(8) : undefined;
  const kind = previewShapes.find((k) => k === model) ?? (objectProfileId ? 'cylinder' : 'none');
  return {
    enabled: true,
    action,
    openPct,
    actionIntensity: 1,
    actionSpeed: 1,
    contacts: finger ? [{ id: 'preview-pad', kind: 'finger', depthMm: insertionDepthMm, radiusMm: diameterMm / 2 }] : [],
    prop: {
      kind,
      objectProfileId,
      diameterMm,
      lengthMm: 180,
      insertionDepthMm,
      aspectRatio: kind === 'oval' ? 0.65 : 1,
      pitchDeg: 0,
      yawDeg: 0,
      taperTip: true,
      flareBase: false,
      animateMotion: true,
      handHeld: 'none',
    },
  };
}

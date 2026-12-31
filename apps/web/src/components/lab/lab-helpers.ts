/** Pure types and utility helpers extracted from AnimationLab.svelte (Phase 5). */

export type LabTab = 'puppet' | 'character' | 'poses' | 'interactions' | 'scene' | 'debug';

export const LAB_PRIMARY_TABS: ReadonlyArray<{ id: LabTab; label: string; devOnly?: boolean }> = [
  { id: 'character', label: 'Character' },
  { id: 'poses', label: 'Poses & Motion' },
  { id: 'puppet', label: '2D Puppet Animator' },
  { id: 'interactions', label: 'Interactions' },
  { id: 'scene', label: 'Scene & Pair' },
  { id: 'debug', label: 'Debug', devOnly: true },
];

export interface LabDrawerState {
  body: boolean;
  hands: boolean;
  face: boolean;
  sequence: boolean;
  cutaway: boolean;
  tissue: boolean;
  objects: boolean;
  pair: boolean;
}

export function createLabDrawerDefaults(open: boolean): LabDrawerState {
  return {
    body: open,
    hands: open,
    face: open,
    sequence: open,
    cutaway: open,
    tissue: open,
    objects: open,
    pair: open,
  };
}

export function downloadLabJson(text: string, kind: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `lifesim-${kind}-${new Date().toISOString().replaceAll(':', '-')}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

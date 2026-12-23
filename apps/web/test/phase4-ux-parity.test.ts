import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FRAMINGS } from '../src/lib/studio/framing';

describe('Phase 4 Animation Lab UX & camera helpers', () => {
  it('disambiguates Face Profile and includes Side Body and Feet / Shoes presets (F-27)', () => {
    const byId = new Map(FRAMINGS.map((f) => [f.id, f.label]));
    expect(byId.get('profile')).toBe('Face Profile');
    expect(byId.get('side-body')).toBe('Side Body');
    expect(byId.get('feet')).toBe('Feet / Shoes');
  });

  it('defaults AnatomyExtensionsPanel filter mode to Guided (Phase 4 UX)', () => {
    const src = readFileSync(resolve(__dirname, '../src/components/AnatomyExtensionsPanel.svelte'), 'utf8');
    expect(src).toContain("let mode = $state<'All' | 'Guided' | 'Favorites' | 'Recent' | 'Changed'>('Guided');");
  });

  it('only renders landmark dots on active hover or Labels: All (F-10)', () => {
    const src = readFileSync(resolve(__dirname, '../src/components/stage/StageLandmarkOverlay.svelte'), 'utf8');
    expect(src).toContain("{#if isHot || anatomyLabelMode === 'all'}");
    expect(src).not.toContain("|| anatomyLabelMode === 'all' || pointerHover");
  });

  it('explains explicit 18+ adult age requirement on invalid snapshot age (F-30)', () => {
    const src = readFileSync(resolve(__dirname, '../src/components/AnimationLab.svelte'), 'utf8');
    expect(src).toContain('Could not load this JSON: 18+ adult age required (must be between 18 and 85).');
  });
});

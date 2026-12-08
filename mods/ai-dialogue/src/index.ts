import type { ModDefinition } from '@lifesim/engine';

export { voiceTableBeat } from './table-voice';
export * from './card';
export * from './talk';
export * from './check';
export * from './approach';
export * from './player-voice';
import { registerTalk } from './talk';
import { registerApproach } from './approach';

export const aiDialogue: ModDefinition = {
  id: 'ai-dialogue',
  name: 'Conversations',
  version: '0.1.0',
  description: 'Talk with people in your own words. With the Local AI mod connected, a language model voices them; otherwise they use written lines.',
  requires: { ai: '^0.1.0', social: '^0.2.0', 'core-life': '^0.3.0' },
  optional: { weather: '^0.2.0' },
  setup(api) {
    registerTalk(api);
    registerApproach(api);
  },
};

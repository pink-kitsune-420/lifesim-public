// The mods that ship with the game. A future loader adds user mods from disk next to these.
import type { ModDefinition } from '@lifesim/engine';
import { coreLife } from '@lifesim/mod-core-life';
import { activities } from '@lifesim/mod-activities';
import { social } from '@lifesim/mod-social';
import { weather } from '@lifesim/mod-weather';
import { work } from '@lifesim/mod-work';
import { transport } from '@lifesim/mod-transport';
import { city } from '@lifesim/mod-city';
import { ai } from '@lifesim/mod-ai';
import { aiDialogue } from '@lifesim/mod-ai-dialogue';
import { drama } from '@lifesim/mod-drama';
import { story } from '@lifesim/mod-story';
import { diary } from '@lifesim/mod-diary';
import { narrator } from '@lifesim/mod-narrator';
import { health } from '@lifesim/mod-health';
import { style } from '@lifesim/mod-style';
import { home } from '@lifesim/mod-home';
import { bank } from '@lifesim/mod-bank';
import { learning } from '@lifesim/mod-learning';
import { aspirations } from '@lifesim/mod-aspirations';
import { phone } from '@lifesim/mod-phone';
import { portraits } from '@lifesim/mod-portraits';
import { scenes } from '@lifesim/mod-scenes';
import { town } from '@lifesim/mod-town';

export const BUNDLED_MODS: ModDefinition[] = [
  activities,
  coreLife,
  story,
  diary,
  phone,
  social,
  work,
  home,
  bank,
  learning,
  aspirations,
  weather,
  transport,
  city,
  town,
  drama,
  health,
  style,
  ai,
  aiDialogue,
  narrator,
  portraits,
  scenes,
];
export const DEFAULT_MODS = [
  'activities',
  'city',
  'weather',
  'transport',
  'story',
  'diary',
  'drama',
  'health',
  'style',
  'bank',
  'learning',
  'aspirations',
  'phone',
  'ai',
  'ai-dialogue',
];
export { checkModel, providerFor, setProvider, type ModelCheck } from '@lifesim/mod-ai';
export { activeStory, storylets } from '@lifesim/mod-story';
export { voiceTableBeat } from '@lifesim/mod-ai-dialogue';
export {
  recordTableSpeech,
  boardFromPack,
  boardResumeLabel,
  renderBoard,
  matchOf,
  matchView,
  setMatchSeats,
  acceptSeatMove,
} from '@lifesim/mod-activities';
export { extensionMod, readExtension, type Extension } from '@lifesim/mod-activities';
export * from './worlds';
export * from './packs';
export * from './sim';
export * from './zip';
export * from './check-pack';
export * from './art';
export { indoorPainting, painting } from '@lifesim/mod-scenes';
export { moment as sceneMoment } from '@lifesim/mod-scenes';

export { needRemedies } from '@lifesim/mod-core-life';

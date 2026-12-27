// AI continuity: one compact, factual block about the life as it stands (who, where, when, how they are, the story's
// direction and what just happened), shared by every text model request so replies agree with the world and with
// each other. Built only from engine state; it never changes the world. Callers pass it as `CompleteRequest.context`.

import { fmtDateTime, type Game, type Id } from '@lifesim/engine';
import { currentRoomOf, currentSpotOf, postureLabel } from './rooms';
import { worldRulesOf } from './world-rules';
import { resolveDialogueContext } from './mind-body-identity';
import { environmentOf } from './environment';
import { chronicHealthReport } from './health-conditions';
import { microNeedsEnabled, microNeedsReport } from './micro-needs';
import { storyDirectorConfigOf, STORY_GENRE_PRESETS } from './story-director';
import { townMoodNotes } from './town-life';
import { resolveWorldProfile } from './world-profile';
import { recentImmersionNotes } from './npc-immersion';

export type AiContinuityPurpose = 'dialogue' | 'narration' | 'story' | 'world' | 'creation' | 'shopping' | 'web' | 'art';

export interface AiContinuityOptions {
  purpose: AiContinuityPurpose;
  /** People the request is about, besides the player (named with pronouns and how they relate). */
  about?: readonly Id[];
  /** How many recent story lines to include (default 4; 0 for none). */
  recent?: number;
  /** Hard cap on the block's length in characters (default 1400). */
  maxChars?: number;
}

export interface AiContinuityContext {
  /** The block as sent, headed "Continuity". Empty when there is no game state worth sending. */
  text: string;
  /** The same facts, structured, for tests and tools. */
  facts: {
    when: string;
    place: string;
    player: string;
    surroundings: string[];
    feeling: string[];
    story: string[];
    people: string[];
    recent: string[];
  };
}

const PRONOUN_WORDS: Record<string, string> = { he: 'he/him', she: 'she/her', they: 'they/them' };

function personLine(game: Game, id: Id): string | null {
  const c = game.world.characters[id];
  if (!c) return null;
  const pron = PRONOUN_WORDS[c.pronouns as string] ?? String(c.pronouns ?? '');
  const note =
    typeof c.flags.appearanceNote === 'string' && c.flags.appearanceNote.trim() ? `; looks: ${c.flags.appearanceNote.trim().slice(0, 90)}` : '';
  const worn = (c.flags.worn ?? (c.flags.wardrobe as { worn?: Record<string, string> } | undefined)?.worn ?? {}) as Record<string, string>;
  const garments = game.content.customRegistry<{ id: string; wear: string }>('garments');
  const outfit = Object.values(worn)
    .map((id) => garments?.get(id)?.wear)
    .filter(Boolean)
    .slice(0, 4);
  const health = Object.keys((c.flags.chronicConditions ?? {}) as object).slice(0, 4);
  const low = microNeedsReport(game, id)
    .filter((r) => r.status !== 'fine')
    .map((r) => r.def.lowLabel);
  const appearance = c.flags.visualLook as Record<string, unknown> | undefined;
  const look = [appearance?.hairColor, appearance?.hairStyle, appearance?.glasses].filter((v) => typeof v === 'string' && v !== 'none').join(' ');
  const mood = game.content.derived.get('mood') ? game.derived(id, 'mood') : undefined;
  const care = game.hasCondition(id, 'doctor-care-plan') ? 'following a care plan' : '';
  const diet = health.includes('celiac') ? 'gluten-free meals' : '';
  const details = [
    look || (c.descriptor && c.descriptor !== 'you' ? c.descriptor : ''),
    care,
    diet,
    mood !== undefined ? 'mood ' + Math.round(mood) : '',
    outfit.length ? 'wearing ' + outfit.join(', ') : '',
    ...health,
    ...low,
  ]
    .filter(Boolean)
    .join('; ');
  return `${c.name} (${[pron, c.age ? `${c.age}` : ''].filter(Boolean).join(', ')}${note})${details ? ' · ' + details : ''}`;
}

/** Recent things that happened where the player is (narration and scene lines), newest last. */
function recentLines(game: Game, n: number): string[] {
  if (n <= 0) return [];
  const out: string[] = [];
  for (let i = game.log.length - 1; i >= 0 && out.length < n; i--) {
    const e = game.log[i]!;
    if (e.type !== 'narrate' || !game.mine(e)) continue;
    const d = e.data as { text?: unknown; kind?: unknown; at?: unknown };
    if (typeof d.text !== 'string' || !d.text.trim() || d.at !== game.player.location) continue;
    out.push(d.text.trim().replace(/\s+/g, ' ').slice(0, 160));
  }
  return out.reverse();
}

/** The shared continuity block for a text model request (see the file comment). Pure. */
export function buildAiContinuityContext(game: Game, opts: AiContinuityOptions): AiContinuityContext {
  const me = game.player;
  const place = game.world.places[me.location];
  const env = environmentOf(game, me.id);
  const when = fmtDateTime(game.world.time);
  const room = currentRoomOf(game);
  const spot = currentSpotOf(game);
  const rules = worldRulesOf(game);
  const placeName = place ? `${place.name}${place.tags.includes('home') ? ' (home)' : ''}` : 'somewhere in town';

  const placeLabel = [placeName, room?.name, spot && `${spot.name} (${postureLabel(spot.posture).toLowerCase()})`].filter(Boolean).join(' / ');

  const surroundings = [
    `${env.weatherLabel}`,
    `feels ${env.temperature}`,
    env.noise === 'quiet' ? 'quiet' : env.noise === 'loud' ? 'busy and loud' : 'some background bustle',
    env.light,
  ];
  if (env.crowd) surroundings.push(`${env.crowd} other${env.crowd === 1 ? '' : 's'} here`);
  for (const note of townMoodNotes(game, place?.district).slice(0, 3)) surroundings.push(note);
  const hhState = game.world.flags.households as
    | {
        byHome?: Record<
          string,
          {
            members?: { npcId: string; role: string }[];
            heirId?: string;
            engagement?: { marriedDay?: number; ceremonyKind?: string; partnerId?: string };
          }
        >;
      }
    | undefined;
  const myHh = me.homeId ? hhState?.byHome?.[me.homeId] : undefined;
  if (myHh) {
    if (myHh.engagement?.marriedDay !== undefined && myHh.engagement.partnerId) {
      const pn = game.world.characters[myHh.engagement.partnerId]?.name;
      if (pn) surroundings.push(`celebrated ${myHh.engagement.ceremonyKind ?? 'ceremony'} with ${pn}`);
    }
    if (myHh.heirId) {
      const hn = game.world.characters[myHh.heirId]?.name;
      if (hn) surroundings.push(`designated adult heir: ${hn}`);
    }
  }
  const factList = game.world.flags.facts as { text?: string; juicy?: number }[] | undefined;
  const topRumor = Array.isArray(factList) ? factList.filter((f) => (f?.juicy ?? 0) >= 3 && typeof f.text === 'string').at(-1) : undefined;
  if (topRumor?.text) surroundings.push(`rumor: ${topRumor.text.slice(0, 80)}`);
  for (const note of recentImmersionNotes(game, me.id).slice(0, 3)) surroundings.push(note);
  const wp = resolveWorldProfile(game, place?.district);

  const feeling: string[] = [];
  if (game.content.derived.get('mood')) {
    const mood = game.derived(me.id, 'mood');
    feeling.push(`mood ${mood >= 75 ? 'good' : mood >= 50 ? 'okay' : mood >= 30 ? 'low' : 'very low'}`);
  }
  for (const [cid, until] of Object.entries(me.conditions)) {
    if (until <= game.world.time) continue;
    const def = game.content.conditions.get(cid);
    if (def && def.tone !== 'neutral') feeling.push(def.label.toLowerCase());
  }
  for (const r of chronicHealthReport(game, me.id)) if (r.active && r.status === 'flaring') feeling.push(`${r.def.label} flaring`);
  if (microNeedsEnabled(game)) for (const m of microNeedsReport(game, me.id)) if (m.status !== 'fine') feeling.push(m.def.lowLabel.toLowerCase());

  const story: string[] = [];
  const dir = storyDirectorConfigOf(game);
  const boundary = dir.boundaries;
  if (boundary.avoidRomance) story.push('keep relationships platonic');
  if (boundary.avoidJobLoss) story.push('avoid job loss');
  if (boundary.avoidSevereConflict) story.push('avoid severe conflict');
  if (boundary.cozyStakesOnly) story.push('keep stakes cozy');
  const genre = STORY_GENRE_PRESETS.find((g) => g.id === dir.genre);
  if (genre) story.push(`tone: ${genre.label}`);
  if (dir.directorPrompt.trim()) story.push(`direction: ${dir.directorPrompt.trim().slice(0, 200)}`);
  for (const t of dir.pinnedThreads.slice(0, 5)) if (t.trim()) story.push(`ongoing thread: ${t.trim().slice(0, 120)}`);

  const people: string[] = [];
  for (const id of opts.about ?? []) {
    if (id === me.id) continue;
    const line = personLine(game, id);
    if (line) people.push(line);
  }

  if (opts.purpose === 'dialogue')
    for (const id of new Set(opts.about ?? [])) {
      if (id === me.id || !game.world.characters[id]) continue;
      for (const [speaker, listener] of [
        [me.id, id],
        [id, me.id],
      ] as const) {
        const cue = resolveDialogueContext(game, speaker, listener);
        for (const text of [cue.toneRule, ...(cue.sceneNotes ?? [])]) if (text) story.push(game.char(speaker).name + ': ' + text.slice(0, 100));
      }
    }
  const recent = recentLines(game, opts.purpose === 'creation' || opts.purpose === 'web' ? 0 : (opts.recent ?? 4));
  if (opts.purpose === 'dialogue') {
    type Transcript = { with?: string; lines?: { by: string; text: string }[] };
    const talk = game.world.flags.talk as Transcript | undefined;
    const past = (game.world.flags['talk.past'] ?? []) as unknown as Transcript[];
    const partner = opts.about?.[0] ?? talk?.with;
    if (partner) {
      const previous = Array.isArray(past) ? past.filter((t) => t.with === partner).slice(-2) : [];
      const earlier = [
        ...previous.flatMap((t) => t.lines?.slice(-1) ?? []),
        ...(talk?.with === partner ? (talk.lines?.slice(0, -12).slice(-2) ?? []) : []),
      ];
      for (const line of earlier)
        if (typeof line.text === 'string') recent.push((game.world.characters[line.by]?.name ?? 'Someone') + ' said ' + line.text.slice(0, 90));
    }
  }
  const player = personLine(game, me.id) ?? me.name;
  const facts = { when, place: placeLabel, player, surroundings, feeling, story, people, recent };

  const lines = [
    'Continuity (facts of this life right now; stay consistent with them and never contradict them):',
    `- When: ${when}. Where: ${placeLabel}.`,
    ...story.filter((s) => s.startsWith('keep ') || s.startsWith('avoid ')).map((s) => '- Boundary: ' + s + '.'),
    `- The player: ${player}.`,
    ...(people.length ? people.map((p) => '- Also involved: ' + p + '.') : []),
    `- Setting: ${rules.worldName} (${wp.label}, ${wp.eraFamily}), ${rules.era}; ${rules.tone}.`,
    `- Surroundings: ${surroundings.join(', ')}.`,
    ...(feeling.length ? [`- The player feels: ${feeling.slice(0, 6).join(', ')}.`] : []),
    ...story.filter((s) => !s.startsWith('keep ') && !s.startsWith('avoid ')).map((s) => `- Story ${s}.`),
    ...(recent.length ? ['- Just happened:', ...recent.map((r) => `  - ${r}`)] : []),
  ];
  const max = Math.max(200, opts.maxChars ?? 1400);
  let text = '';
  for (const l of lines) {
    if (text.length + l.length + 1 > max) continue;
    text += (text ? '\n' : '') + l;
  }
  return { text, facts };
}

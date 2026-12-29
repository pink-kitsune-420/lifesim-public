import { dayOf, fmtClock, partOfDay, WEEKDAYS, weekdayOf, type Game, type Id } from '@lifesim/engine';
import { providerFor, type ChatMessage, type JsonSchema } from '@lifesim/mod-ai';
import { chronicHealthOf, listDialoguePresets, storyDirectorConfigOf, type DialoguePromptPreset, weatherOver } from '@lifesim/mod-core-life';
import { AXES, knows } from '@lifesim/mod-social';
import { continuityFor } from './card';
import { checkLine, lineContext } from './check';
import type { Intent, Suggestion } from './talk';

export type PlayerVoiceStyleId = 'auto' | 'warm' | 'shy' | 'witty' | 'outgoing' | 'direct' | 'thoughtful';
export type ConcreteVoiceStyleId = Exclude<PlayerVoiceStyleId, 'auto'>;

export interface PlayerVoiceStyleOption {
  id: PlayerVoiceStyleId;
  label: string;
  description: string;
}

export const PLAYER_VOICE_STYLES: readonly PlayerVoiceStyleOption[] = [
  { id: 'auto', label: 'Auto (from traits & mood)', description: 'Adapts naturally from your traits, quirks, neurodivergence & current mood.' },
  { id: 'warm', label: 'Warm & casual', description: 'Easygoing, approachable, and genuinely welcoming.' },
  { id: 'shy', label: 'Soft-spoken & shy', description: 'Gentle, slightly hesitant, thoughtful around new people.' },
  { id: 'witty', label: 'Dry & witty', description: 'Lightly teasing, observant, quick with an understated aside.' },
  { id: 'outgoing', label: 'Upbeat & lively', description: 'Enthusiastic, bright, quick to connect and share energy.' },
  { id: 'direct', label: 'Direct & brisk', description: 'Plainspoken, concise, no-nonsense, clear.' },
  { id: 'thoughtful', label: 'Calm & thoughtful', description: 'Grounded, unhurried, reflective and attentive.' },
] as const;

const STYLE_LABELS: Record<ConcreteVoiceStyleId, string> = {
  warm: 'Warm & casual',
  shy: 'Soft-spoken & shy',
  witty: 'Dry & witty',
  outgoing: 'Upbeat & lively',
  direct: 'Direct & brisk',
  thoughtful: 'Calm & thoughtful',
};

const STYLE_CUES: Record<ConcreteVoiceStyleId, string> = {
  warm: 'warm, casual, friendly, conversational',
  shy: 'soft-spoken, gentle, slightly hesitant or modest with natural pauses',
  witty: 'dryly witty, playful, observant, lightly teasing without being mean',
  outgoing: 'upbeat, expressive, enthusiastic, welcoming',
  direct: 'direct, concise, plainspoken, honest without filler',
  thoughtful: 'calm, reflective, unhurried, observant',
};

export interface PlayerVoiceProfile {
  speakerName: string;
  selectedStyle: PlayerVoiceStyleId;
  styleId: ConcreteVoiceStyleId;
  label: string;
  customNote: string;
  promptHint: string;
}

function isConcreteStyle(v: unknown): v is ConcreteVoiceStyleId {
  return typeof v === 'string' && v in STYLE_LABELS;
}

/** Resolve the player character's speaking voice from explicit settings, traits, quirks, health & mood. */
export function playerVoiceProfileOf(game: Game, playerId: Id = game.world.playerId): PlayerVoiceProfile {
  const c = game.char(playerId);
  const speakerName = c.name.split(/\s+/)[0] || 'You';
  const rawStyle = c.flags.voiceStyle;
  const selectedStyle: PlayerVoiceStyleId = rawStyle === 'auto' || isConcreteStyle(rawStyle) ? rawStyle : 'auto';
  const customNote = typeof c.flags.voiceNote === 'string' ? c.flags.voiceNote.trim().slice(0, 160) : '';
  const traits = c.traits ?? [];
  const quirks = Array.isArray(c.flags.quirks) ? (c.flags.quirks as string[]) : [];
  const mood = game.derived(playerId, 'mood');
  const energy = game.stat(playerId, 'need.energy');
  const autism = chronicHealthOf(game, playerId).autism;

  let styleId: ConcreteVoiceStyleId;
  if (selectedStyle !== 'auto') {
    styleId = selectedStyle;
  } else if (traits.includes('shy')) {
    styleId = 'shy';
  } else if (traits.includes('grumpy')) {
    styleId = 'direct';
  } else if (quirks.some((q) => /witty|sarcas|dry|joke|humor|pun/i.test(q))) {
    styleId = 'witty';
  } else if (traits.includes('outgoing') || traits.includes('flirty')) {
    styleId = 'outgoing';
  } else if (traits.includes('friendly')) {
    styleId = 'warm';
  } else if (autism && !traits.includes('friendly') && !traits.includes('outgoing')) {
    styleId = 'direct';
  } else if (mood < 35 || energy < 25) {
    styleId = 'thoughtful';
  } else {
    styleId = 'warm';
  }

  const label = STYLE_LABELS[styleId];
  const hints: string[] = [STYLE_CUES[styleId]];
  if (traits.length) hints.push(`traits: ${traits.join(', ')}`);
  if (quirks.length) hints.push(`quirks: ${quirks.slice(0, 3).join(', ')}`);
  if (mood < 35) hints.push('feeling a bit low right now');
  else if (mood >= 72) hints.push('in a good mood right now');
  if (energy < 25) hints.push('tired');
  if (customNote) hints.push(`personal note: ${customNote}`);

  return {
    speakerName,
    selectedStyle,
    styleId,
    label,
    customNote,
    promptHint: hints.join('; '),
  };
}

/** Persist the player's speaking voice preference on character flags. */
export function setPlayerVoiceProfile(game: Game, patch: { voiceStyle?: string; voiceNote?: string }, playerId: Id = game.world.playerId): void {
  if (patch.voiceStyle !== undefined) {
    const clean = patch.voiceStyle.trim();
    if (!clean || clean === 'auto' || !isConcreteStyle(clean)) game.setFlag(playerId, 'voiceStyle', null);
    else game.setFlag(playerId, 'voiceStyle', clean);
  }
  if (patch.voiceNote !== undefined) {
    const clean = patch.voiceNote.trim().slice(0, 160);
    game.setFlag(playerId, 'voiceNote', clean || null);
  }
}

/**
 * Three natural, first-person introduction suggestions tailored to the player's speaking voice
 * when a stranger introduces themselves (or before names are exchanged).
 */
export function introSuggestionsForVoice(game: Game, npcId: Id, playerId: Id = game.world.playerId, npcIntroducedSelf = false): Suggestion[] {
  const profile = playerVoiceProfileOf(game, playerId);
  const me = profile.speakerName;
  const npcKnown = npcIntroducedSelf || knows(game, playerId, npcId);
  const npcFirst = npcKnown ? game.char(npcId).name.split(/\s+/)[0] : '';
  const hiNpc = npcFirst ? ` ${npcFirst}` : '';
  const niceNpc = npcFirst ? `, ${npcFirst}` : '';

  if (!npcKnown) {
    switch (profile.styleId) {
      case 'shy':
        return [
          { text: `Oh, hi — I'm ${me}. Nice to meet you.`, intent: 'chat' },
          { text: `Hi there. I'm ${me}... just getting my bearings.`, intent: 'chat' },
          { text: `Um, hey! Have you been around here long?`, intent: 'ask' },
        ];
      case 'witty':
        return [
          { text: `Hi, I'm ${me} — trying to look like I know where I'm going.`, intent: 'joke' },
          { text: `Nice to meet you. I'm ${me}. What's your name?`, intent: 'ask' },
          { text: `Hey! I'm ${me}, officially new enough to ask bad questions.`, intent: 'chat' },
        ];
      case 'outgoing':
        return [
          { text: `Hey there! I'm ${me} — so good to meet you!`, intent: 'chat' },
          { text: `Hi! I'm ${me}, just settling into town. What's your name?`, intent: 'ask' },
          { text: `Always nice to see a friendly face — I'm ${me}!`, intent: 'chat' },
        ];
      case 'direct':
        return [
          { text: `Hi. I'm ${me}. Just moved to town.`, intent: 'chat' },
          { text: `Hey, I'm ${me}. Catch your name?`, intent: 'ask' },
          { text: `Hello. I'm ${me}. Good spot here, isn't it?`, intent: 'ask' },
        ];
      case 'thoughtful':
        return [
          { text: `Hello — I'm ${me}. Still taking the neighborhood in.`, intent: 'chat' },
          { text: `Hi, I'm ${me}. Have you been coming here a while?`, intent: 'ask' },
          { text: `Nice to meet you. I'm ${me}.`, intent: 'chat' },
        ];
      case 'warm':
      default:
        return [
          { text: `Hey there! I'm ${me}, nice to meet you.`, intent: 'chat' },
          { text: `Hi, I'm ${me} — still getting to know the area. You?`, intent: 'ask' },
          { text: `Good to meet you! I'm ${me}.`, intent: 'chat' },
        ];
    }
  }

  switch (profile.styleId) {
    case 'shy':
      return [
        { text: `Oh, hi${hiNpc} — I'm ${me}. Yes, just moved here.`, intent: 'chat' },
        { text: `Nice to meet you${niceNpc}. I'm ${me}... sorry, still finding my feet.`, intent: 'chat' },
        { text: `Yeah, pretty new. I'm ${me}. Do you know the area well?`, intent: 'ask' },
      ];
    case 'witty':
      return [
        { text: `Guilty as charged${niceNpc} — I'm ${me}. That obvious, huh?`, intent: 'joke' },
        { text: `Hey${hiNpc}! I'm ${me}. Still unpacking half my boxes.`, intent: 'chat' },
        { text: `I'm ${me}, nice to meet you${niceNpc}. Any local survival tips?`, intent: 'ask' },
      ];
    case 'outgoing':
      return [
        { text: `Hey${hiNpc}! I'm ${me} — yeah, just got here! Lovely to meet you!`, intent: 'chat' },
        { text: `Yes! I'm ${me}! Honestly loving the vibe here already${niceNpc}.`, intent: 'chat' },
        { text: `I'm ${me}! Have you been around here long${niceNpc}?`, intent: 'ask' },
      ];
    case 'direct':
      return [
        { text: `Hey${hiNpc}. I'm ${me} — yes, just moved in.`, intent: 'chat' },
        { text: `Good to meet you${niceNpc}. I'm ${me}. Busy day?`, intent: 'ask' },
        { text: `I'm ${me}. Still learning the neighborhood. How long have you known this spot?`, intent: 'ask' },
      ];
    case 'thoughtful':
      return [
        { text: `Hello${hiNpc}. I'm ${me} — yeah, I only arrived recently.`, intent: 'chat' },
        { text: `Nice to meet you${niceNpc}. I'm ${me}. Still taking the place in.`, intent: 'chat' },
        { text: `I'm ${me}. What's this neighborhood like once you've lived here a bit?`, intent: 'ask' },
      ];
    case 'warm':
    default:
      return [
        { text: `Hey${hiNpc}! I'm ${me} — yeah, just moved in.`, intent: 'chat' },
        { text: `Nice to meet you${niceNpc}, I'm ${me}. Loving it here so far.`, intent: 'chat' },
        { text: `Yeah, brand new! I'm ${me}. How long have you been around here?`, intent: 'ask' },
      ];
  }
}

function lastNpcLineOf(game: Game, playerId: Id): string {
  const talk = game.world.flags.talk as { lines?: { by: Id; text: string }[] } | undefined;
  const lines = talk?.lines ?? [];
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i]!.by !== playerId) return lines[i]!.text;
  }
  return '';
}

function guessIntentLocal(text: string): Intent {
  const t = text.toLowerCase();
  if (/\b(sorry|apologi[sz]e|my bad|forgive)\b/.test(t)) return 'apologize';
  if (/\b(are you ok|rough|tired|worn out|listening|pressure)\b/.test(t)) return 'comfort';
  if (/\b(haha|funny|joke|secretly|receipts|alarm)\b/.test(t)) return 'joke';
  if (/\?/.test(t)) return 'ask';
  return 'chat';
}

const VOICED_POOL: Record<ConcreteVoiceStyleId, Record<'ask' | 'chat' | 'joke' | 'apologize' | 'comfort', string[]>> = {
  warm: {
    ask: [
      'How has your day been treating you?',
      'What do you usually enjoy doing around here?',
      'Got anything nice planned for the rest of the day?',
    ],
    chat: [
      'Honestly, it is really nice having someone to chat with.',
      'I needed a little breather today.',
      'This spot always puts me in a better mood.',
    ],
    joke: [
      'If my week moves any slower it will start going backwards.',
      'My houseplants are officially judging my schedule.',
      'I tried to look productive today and mostly succeeded.',
    ],
    apologize: [
      'Hey — I think I owe you an apology about earlier.',
      'I could have handled that better. Sorry about that.',
      'Can we reset and start fresh?',
    ],
    comfort: [
      'You seem a bit worn out — everything alright?',
      'Rough day? I am here if you want to vent.',
      'Take a breath, there is no rush at all.',
    ],
  },
  shy: {
    ask: ['Sorry if this is random, but how is your day going?', 'Do you come around here often?', 'What do you usually get up to on quiet days?'],
    chat: [
      'It is actually really nice just talking quietly for a minute.',
      'Sorry, I get a bit in my head sometimes — glad you came over.',
      'I like the pace in here today.',
    ],
    joke: [
      'I swear my plants are the only things listening to me all week.',
      'My alarm and I are currently not speaking.',
      'I aimed for productive and landed somewhere near awake.',
    ],
    apologize: [
      'Um... I think I owe you an apology. Sorry about before.',
      'I feel bad about how that went earlier. Sorry.',
      'Hope we can start over?',
    ],
    comfort: [
      'Hey... are you doing okay today?',
      'You look like a lot is on your mind. Want company?',
      'No pressure to talk, just glad you are here.',
    ],
  },
  witty: {
    ask: [
      'Surviving the day, or letting the day win?',
      'What is the weirdest thing on your schedule this week?',
      'Wait — what actually keeps you busy around here?',
    ],
    chat: [
      'Not bad company for a random hour in the day.',
      'Honestly, better than staring at my to-do list.',
      'Funny how places here always have their own rhythm.',
    ],
    joke: [
      'I tried to be a morning person today. It lasted four minutes.',
      'My budgeting strategy is mostly avoiding receipts.',
      'At least the weather keeps the small talk interesting.',
    ],
    apologize: [
      'Alright, hand up — I messed that up earlier. Sorry.',
      'I definitely owe you an apology for last time.',
      'Truce? I can promise better phrasing this round.',
    ],
    comfort: [
      'Alright, honesty check — rough one today?',
      'Hey, you look like today threw a brick at you. You ok?',
      'If you want to complain about it, I am all ears.',
    ],
  },
  outgoing: {
    ask: ['So tell me — what is the best part of your week so far?', 'How is your day going today?', 'Got any fun plans coming up?'],
    chat: [
      'Seriously so glad we bumped into each other!',
      'This place has such good energy today.',
      'I always love getting a chance to chat like this!',
    ],
    joke: [
      'Okay, is this week secretly two weeks long or is it just me?',
      'My coffee consumption has entered historic territory today.',
      'I cooked yesterday and the smoke alarm gave me a standing ovation!',
    ],
    apologize: [
      'Hey, wait — I really want to say sorry about earlier.',
      'That was completely on me last time. I am sorry!',
      'Can we hit reset? I really value talking with you.',
    ],
    comfort: [
      'Hey, you seem a little quiet — is everything okay?',
      'Talk to me! What has got you down today?',
      'Sending you good energy — want to sit and decompress?',
    ],
  },
  direct: {
    ask: ['How is your day going?', 'What keeps you busy around here?', 'Any plans later today?'],
    chat: ['Good to catch up for a minute.', 'Quiet stretch right now, which is nice.', 'Glad I stopped by here today.'],
    joke: [
      'This week already feels three days longer than advertised.',
      'Coffee is doing ninety percent of the heavy lifting today.',
      'Turns out my plants prefer neglect over enthusiasm.',
    ],
    apologize: ['I handled that badly before. Sorry.', 'I owe you a straightforward apology.', 'Let us start over, if you are up for it.'],
    comfort: ['You seem tired. Rough day?', 'Do you want to talk through whatever is going on?', 'Take your time. No need to rush.'],
  },
  thoughtful: {
    ask: [
      'How have things been feeling for you lately?',
      'Where do you usually go when you want to unwind?',
      'What has been on your mind this week?',
    ],
    chat: [
      'It feels good to slow down for a proper conversation.',
      'There is something grounding about this corner today.',
      'Glad we had a quiet moment to talk.',
    ],
    joke: [
      'I gave up on mornings years ago and never looked back.',
      'My plants and I share the same hydration problems.',
      'Somewhere along the way, Tuesday turned into three days.',
    ],
    apologize: [
      'I have been thinking about what happened — I am really sorry.',
      'I wish I had listened better earlier. Sorry.',
      'Could we start fresh from here?',
    ],
    comfort: [
      'You do not have to carry all that alone. Are you okay?',
      'Sounds heavy. Want to sit with it for a bit?',
      'Take all the time you need. I am listening.',
    ],
  },
};

/**
 * Generate 3 suggestions that directly react to the NPC's last spoken line in the player's own
 * speaking voice, optionally keeping a scene-specific hook (like Mara's sketch) in slot 3.
 */
export function reactiveSuggestionsFor(game: Game, npcId: Id, playerId: Id = game.world.playerId, opts?: { sceneHook?: string }): Suggestion[] {
  const talk = game.world.flags.talk as { lines?: { by: Id; text: string }[] } | undefined;
  const lines = talk?.lines ?? [];
  const turnSalt = lines.length;
  const saidSet = new Set(lines.filter((l) => l.by === playerId).map((l) => l.text));
  const lastNpcLine = lastNpcLineOf(game, playerId);
  const low = lastNpcLine.toLowerCase();

  const profile = playerVoiceProfileOf(game, playerId);
  const me = profile.speakerName;
  const npcKnown = knows(game, playerId, npcId);
  const npcFirst = npcKnown ? game.char(npcId).name.split(/\s+/)[0] || '' : '';
  const hiNpc = npcFirst ? ` ${npcFirst}` : '';
  const commaNpc = npcFirst ? `, ${npcFirst}` : '';
  const mood = game.derived(playerId, 'mood');
  const energy = game.stat(playerId, 'need.energy');
  const pool = VOICED_POOL[profile.styleId];

  const candidates: Suggestion[] = [];
  const push = (text: string, intent?: Intent) => {
    if (!text || saidSet.has(text) || candidates.some((c) => c.text === text)) return;
    candidates.push({ text, intent: intent ?? guessIntentLocal(text) });
  };

  // 1. Direct answer when an NPC asks if they know you / introduces themself / challenges a stranger
  if (/do i know you|have we met|who are you|you're new|never seen you|can i help you|"yes\?"/i.test(lastNpcLine) || (!npcKnown && turnSalt <= 1)) {
    const npcGaveName = /i'm [A-Z]|my name is [A-Z]/i.test(lastNpcLine) || npcKnown;
    if (/do i know you|have we met|who are you/i.test(low)) {
      switch (profile.styleId) {
        case 'shy':
          push(`Oh — no, we haven't met yet. I'm ${me}, just moved nearby.`, 'chat');
          push(`Not yet, sorry! I'm ${me}... still new around here.`, 'chat');
          break;
        case 'witty':
          push(`Only if you recognize the confused new neighbor — I'm ${me}.`, 'joke');
          push(`Not yet${commaNpc}, I'm ${me}. Still working up to regular status.`, 'chat');
          break;
        case 'outgoing':
          push(`Not yet! I'm ${me} — just moved in and had to check this place out!`, 'chat');
          push(`No, fresh face in town! I'm ${me}, lovely to meet you!`, 'chat');
          break;
        case 'direct':
          push(`No, we haven't met. I'm ${me}, just moved here.`, 'chat');
          push(`Not yet${commaNpc}. I'm ${me}.`, 'chat');
          break;
        case 'thoughtful':
          push(`No, I don't think we've met yet — I'm ${me}. Just arrived recently.`, 'chat');
          push(`Not yet${commaNpc}. I'm ${me} — still getting to know the neighborhood.`, 'chat');
          break;
        case 'warm':
        default:
          push(`Not yet${commaNpc} — I'm ${me}! Just moved into the area.`, 'chat');
          push(`No, we haven't met yet — I'm ${me}. Love the vibe in here.`, 'chat');
          break;
      }
    } else {
      for (const s of introSuggestionsForVoice(game, npcId, playerId, npcGaveName)) push(s.text, s.intent);
    }
  }

  // 2. React to unsettled promise / hurt / tension
  if (
    /waited for you|didn't come|never came|money you owe|pay me back|lent you|counted on you|promised/i.test(low) ||
    game.axis(npcId, playerId, AXES.tension) > 0
  ) {
    for (const t of pool.apologize) push(t, 'apologize');
  }

  // 3. React to NPC check-in questions ("How are you?", "How's your day?", "What's up?")
  if (/how (?:are you|is your day|'s your day|'s things|are things|have you been)|getting on|what's up/i.test(low)) {
    const moodReply =
      mood >= 65
        ? `Pretty good honestly — feeling in good spirits today! How about you${commaNpc}?`
        : energy < 28
          ? `A little worn out today, honestly, though happy for the company. How are you holding up?`
          : `Doing alright so far, just taking the day as it comes. How's yours going${commaNpc}?`;
    if (profile.styleId === 'shy') push(`Doing okay, thanks for asking... ${energy < 28 ? 'a bit tired today.' : 'how about you?'}`, 'ask');
    else if (profile.styleId === 'direct') push(mood >= 65 ? `Going well so far. How about you?` : `Hanging in there. Busy day?`, 'ask');
    else if (profile.styleId === 'witty') push(`Still standing, which counts as a win today. You doing alright?`, 'joke');
    else push(moodReply, 'chat');
  }

  // 4. React to NPC looking tired / stressed / upset
  if (/tired|long day|rough|exhausted|sigh|hard day|not my best/i.test(low) || game.derived(npcId, 'mood') < 45) {
    push(pool.comfort[turnSalt % pool.comfort.length]!, 'comfort');
  }

  // 5. React to work / shift / busy cues
  if (/busy|shift|counter|both hands|cups|on the clock/i.test(low)) {
    if (profile.styleId === 'shy') push(`Sorry, I didn't mean to interrupt while you're working!`, 'chat');
    else if (profile.styleId === 'direct') push(`Looks like a busy shift — I won't keep you long.`, 'chat');
    else push(`Looks lively here today — holding up okay with the rush?`, 'ask');
  }

  // 6. React to topics inside the last NPC line (coffee, rain, art, music, books)
  if (/paint|sketch|draw|chair|canvas/i.test(low)) push(`Notice you've got paint on your hands — working on something?`, 'ask');
  if (/coffee|espresso|latte|pastry|tea|kettle/i.test(low)) push(`Smells incredible in here — what's your favorite on the menu?`, 'ask');
  if (/rain|weather|sunny|cloudy|cold|storm/i.test(low)) push(`This weather definitely sets a mood today.`, 'chat');
  if (/book|read|library|study/i.test(low)) push(`Reading anything good at the moment?`, 'ask');

  // 7. Fill remaining direct slots from the character's ongoing voice pool
  for (const s of voicedSuggestionsFor(game, npcId, playerId)) push(s.text, s.intent);

  // If a scene-specific hook exists (e.g. Mara's sketch prompt), put 2 direct reactive answers + the hook as slot 3!
  const hook = opts?.sceneHook?.trim();
  if (hook && !saidSet.has(hook)) {
    const reactiveTwo = candidates.filter((c) => c.text !== hook).slice(0, 2);
    return [...reactiveTwo, { text: hook, intent: guessIntentLocal(hook) }];
  }

  // Guarantee a warm intro fallback if a greeting still needed one
  if (candidates.length < 3 && hiNpc) {
    push(`Hey${hiNpc} — good running into you here.`, 'chat');
  }
  return candidates.slice(0, 3);
}

/** Generate 3 voice-consistent suggestions for ongoing conversation turns. */
export function voicedSuggestionsFor(game: Game, npcId: Id, playerId: Id = game.world.playerId): Suggestion[] {
  const talk = game.world.flags.talk as { lines?: { by: Id }[] } | undefined;
  const turnSalt = talk?.lines?.length ?? 0;
  const profile = playerVoiceProfileOf(game, playerId);
  const pool = VOICED_POOL[profile.styleId];

  const intents: ('ask' | 'chat' | 'joke' | 'apologize' | 'comfort')[] = ['ask', 'chat', 'joke'];
  if (game.axis(npcId, playerId, AXES.tension) > 0) intents[2] = 'apologize';
  else if (game.derived(npcId, 'mood') < 45) intents[2] = 'comfort';

  return intents.map((intent, idx) => {
    const choices = pool[intent];
    return {
      intent,
      text: choices[(turnSalt + idx) % choices.length]!,
    };
  });
}

function capFirst(s: string): string {
  const t = s.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

function cleanOuterQuotes(s: string): string {
  let t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    t = t.slice(1, -1).trim();
  }
  return t.replace(/\s+/g, ' ');
}

function ensurePunctuation(s: string): string {
  const t = s.trim();
  if (!t) return t;
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

function lowercaseLead(core: string): string {
  if (!core) return core;
  if (/^I(?:\b|')/.test(core)) return core;
  return core.charAt(0).toLowerCase() + core.slice(1);
}

function expandShortSeed(core: string, profile: PlayerVoiceProfile, npcFirst: string, lastNpcLine: string, variant: number): string | null {
  const cleaned = core
    .toLowerCase()
    .replace(/[.!?…]+$/g, '')
    .trim();
  const me = profile.speakerName;
  const toNpc = npcFirst ? `, ${npcFirst}` : '';
  const hiNpc = npcFirst ? ` ${npcFirst}` : '';
  const v = Math.abs(variant) % 3;
  const askedStranger = /do i know you|have we met|who are you|you're new/i.test(lastNpcLine) || !npcFirst;
  const askedHow = /how (?:are you|is your day|'s your day|'s things|are things)|getting on/i.test(lastNpcLine);

  if (/^(?:hello|hi|hey|yo|hiya|good morning|morning|afternoon|evening)(?:\s+there)?$/.test(cleaned)) {
    if (askedStranger) {
      const sets: Record<ConcreteVoiceStyleId, [string, string, string]> = {
        warm: [
          `Hey there! Not yet — I'm ${me}, just moved into the neighborhood.`,
          `Hi! No, we haven't met yet — I'm ${me}. Love the vibe in here.`,
          `Hello! First time stopping in — I'm ${me}, nice to meet you.`,
        ],
        shy: [
          `Oh, hi... no, we haven't met yet. I'm ${me}, just moved nearby.`,
          `Hello — sorry, I'm a new face! I'm ${me}.`,
          `Hi there. No, first time here — I'm ${me}, nice to meet you.`,
        ],
        witty: [
          `Hey! Only if you know every confused new arrival — I'm ${me}.`,
          `Hello! Afraid I'm brand new to the regular list — I'm ${me}.`,
          `Hi there! No, haven't had the pleasure yet — I'm ${me}.`,
        ],
        outgoing: [
          `Hey! Not yet — I'm ${me}, just moved into town and had to stop by!`,
          `Hi there! Brand new around here — I'm ${me}, so good to meet you!`,
          `Hello! Fresh face here — I'm ${me}! How's your day going?`,
        ],
        direct: [
          `Hello. No, we haven't met — I'm ${me}, just moved here.`,
          `Hi. I'm ${me}. New to the neighborhood.`,
          `Hey there. Just arrived in town — I'm ${me}.`,
        ],
        thoughtful: [
          `Hello — no, I don't think we've met yet. I'm ${me}, just moved in.`,
          `Hi there. I'm ${me} — still taking the neighborhood in.`,
          `Hello! Just arrived recently, so I'm still a new face. I'm ${me}.`,
        ],
      };
      return sets[profile.styleId][v];
    }
    const sets: Record<ConcreteVoiceStyleId, [string, string, string]> = {
      warm: [
        `Hey${hiNpc}! Great seeing you — how's your day going?`,
        `Hi${hiNpc}! I'm ${me} — glad I stopped by today.`,
        `Hello${toNpc}! Good timing running into you.`,
      ],
      shy: [
        `Oh, hi${hiNpc}... how are you holding up today?`,
        `Hey${toNpc}. Nice to see a friendly face here.`,
        `Hello... sorry if I caught you mid-thought!`,
      ],
      witty: [
        `Hey${hiNpc} — surviving the day so far, or letting it win?`,
        `Hello${toNpc}! Fancy bumping into someone interesting today.`,
        `Hi there — officially taking a five-minute break from my to-do list.`,
      ],
      outgoing: [
        `Hey${hiNpc}! So good to see you — how has your day been?!`,
        `Hi${toNpc}! Honestly made my day bumping into you here!`,
        `Hello!! What's been the highlight of your week so far?`,
      ],
      direct: [`Hello${hiNpc}. How's your day going?`, `Hi${toNpc}. Got a minute to catch up?`, `Hey. Busy day?`],
      thoughtful: [
        `Hello${hiNpc} — glad we got a quiet moment to talk.`,
        `Hi${toNpc}. How have things been feeling for you lately?`,
        `Hey there. Nice pace in here today, isn't it?`,
      ],
    };
    return sets[profile.styleId][v];
  }

  if (/^(?:no|nope|not yet|not really)$/.test(cleaned) && askedStranger) {
    const noSets: Record<ConcreteVoiceStyleId, [string, string, string]> = {
      warm: [
        `Not yet! I'm ${me} — just moved into the neighborhood.`,
        `No, haven't met yet — I'm ${me}. Nice place here!`,
        `Nope, fresh in town — I'm ${me}, nice to meet you!`,
      ],
      shy: [`Oh, no, sorry — I'm ${me}. Still new around here.`, `Not yet... I'm ${me}, just settling in.`, `No, first time here. I'm ${me}.`],
      witty: [
        `Nope, blank slate — I'm ${me}, still unpacking half my life.`,
        `Not yet! Give it a week and I'll probably live at this counter. I'm ${me}.`,
        `No, brand new neighbor — I'm ${me}.`,
      ],
      outgoing: [
        `Not yet! I'm ${me} — brand new here and excited to meet people!`,
        `No! I'm ${me}, just moved in nearby!`,
        `Nope, fresh off the moving van — I'm ${me}!`,
      ],
      direct: [`No. I'm ${me}, new to the area.`, `Not yet. I'm ${me}.`, `No, just moved here. I'm ${me}.`],
      thoughtful: [
        `No, not yet — I'm ${me}, just moved to town recently.`,
        `Not yet — I'm ${me}. Still getting my bearings here.`,
        `No, first visit. I'm ${me}.`,
      ],
    };
    return noSets[profile.styleId][v];
  }

  if (/^(?:yes|yeah|yep|sure)$/.test(cleaned)) {
    const yesSets: [string, string, string] =
      profile.styleId === 'shy'
        ? [`Yeah, of course... I'd like that.`, `Mm-hm, definitely.`, `Yes, sounds good to me.`]
        : profile.styleId === 'direct'
          ? [`Yeah, sounds good.`, `Sure thing.`, `Yes, I'm in.`]
          : [`Yeah, definitely! Sounds good to me.`, `For sure${toNpc} — let's do it.`, `Yes! I'm really glad you asked.`];
    return yesSets[v];
  }

  if (/^(?:thanks|thank you|ty)$/.test(cleaned)) {
    return v === 0 ? `Thank you so much${toNpc} — really appreciate it.` : v === 1 ? `Thanks${toNpc}, that honestly helps a lot.` : `Aw, thank you!`;
  }

  if (/^(?:sorry|my bad|apologies)$/.test(cleaned)) {
    return v === 0
      ? `Hey — I'm really sorry about that.`
      : v === 1
        ? `My mistake${toNpc}, I could have handled that better.`
        : `Sorry about earlier — can we start fresh?`;
  }

  if (/^(?:good|great|fine|okay|ok|alright|not bad|tired|exhausted)$/.test(cleaned) && (askedHow || cleaned === 'tired' || cleaned === 'exhausted')) {
    if (cleaned === 'tired' || cleaned === 'exhausted') {
      return v === 0
        ? `A bit tired today, honestly — glad to take a breather.`
        : v === 1
          ? `Running on fumes a little today, how are you holding up?`
          : `Pretty worn out, to be honest, but hanging in there.`;
    }
    return v === 0
      ? `Doing pretty well today, thanks! How about you${toNpc}?`
      : v === 1
        ? `Honestly feeling pretty good — glad to be out and about.`
        : `Not bad at all! How's your day going${toNpc}?`;
  }

  if (/^(?:cool|nice|nice place|love it|looks good)$/.test(cleaned)) {
    return v === 0 ? `Really love the vibe in here — such a nice spot.` : v === 1 ? `Honestly, it's really cozy in here.` : `Great atmosphere today.`;
  }

  if (/^(?:bye|goodbye|see ya|see you|later|gotta go)$/.test(cleaned)) {
    return v === 0
      ? `Catch you later${toNpc} — take care!`
      : v === 1
        ? `I should get moving, great talking with you${toNpc}!`
        : `See you around${toNpc}!`;
  }

  return null;
}

/**
 * Expand common user shorthand ("tell her i'm alex", "introduce myself", "ask how her day is")
 * or short seeds ("hello", "no") into expressive dialogue in the character's speaking voice.
 */
export function stylizeLineLocally(
  draft: string,
  profile: PlayerVoiceProfile,
  opts?: { npcName?: string; lastNpcLine?: string; variant?: number },
): string {
  const npcFirst = opts?.npcName?.split(/\s+/)[0] || '';
  const lastNpcLine = opts?.lastNpcLine ?? '';
  let core = cleanOuterQuotes(draft)
    // Strip prior style wrappers if user clicks Voice repeatedly
    .replace(
      /^(?:oh,\s*hi\s*[—-]\s*|um,\s*|oh[!,]?\s*[—-]?\s*|curious\s*[—-]\s*|not to brag,\s*but\s*|oh,\s*quick question\s*[—-]\s*|hey\s+[^—-]{1,24}\s*[—-]\s*|hey[!.,\s—-]*|look,\s*|honestly,\s*|you know,\s*|i think\s+)/i,
      '',
    )
    .replace(/\s*[—,-]\s*(?:if that makes sense|honestly|just saying|anyway)\.?$/i, '')
    .trim();
  if (npcFirst) {
    core = core.replace(new RegExp(`,\\s*${npcFirst}!$`, 'i'), '');
  }

  const me = profile.speakerName;
  const variant = Math.abs(opts?.variant ?? 0) % 3;

  const shortExpanded = expandShortSeed(core, profile, npcFirst, lastNpcLine, variant);
  if (shortExpanded) return shortExpanded;

  // Shorthand conversions ("tell them/her/him ...", "say hi", "ask ...", "introduce myself")
  if (/^(?:introduce\s+myself|say\s+who\s+i\s+am|tell\s+(?:them|her|him)\s+my\s+name)\b/i.test(core)) {
    core = npcFirst ? `I'm ${me}, nice to meet you, ${npcFirst}` : `I'm ${me}, nice to meet you`;
  } else if (/^say\s+(?:hi|hello|hey)\b/i.test(core)) {
    core = npcFirst ? `Hi ${npcFirst}, good to see you` : 'Hi there, good to see you';
  } else if (/^say\s+(?:thanks|thank\s+you)\b/i.test(core)) {
    core = core.replace(/^say\s+(?:thanks|thank\s+you)\b/i, 'Thank you so much').trim();
  } else if (/^(?:tell\s+(?:them|her|him)|say)\s+(?:that\s+)?/i.test(core)) {
    core = core.replace(/^(?:tell\s+(?:them|her|him)|say)\s+(?:that\s+)?/i, '').trim();
  } else if (/^ask\s+(?:(?:them|her|him)\s+)?(?:how|what|if|about)\b/i.test(core)) {
    const rest = core
      .replace(/^ask\s+(?:them|her|him)\s+/i, '')
      .replace(/^ask\s+/i, '')
      .replace(/\b(?:their|her|his)\b/gi, 'your')
      .replace(/\b(?:they are|she is|he is)\b/gi, "you're")
      .replace(/\b(?:they|she|he)\b/gi, 'you')
      .replace(/^(how|what)\s+(.+?)\s+(is|are|was|were)\??$/i, '$1 $3 $2')
      .trim();
    if (/^about\s+/i.test(rest)) core = `Could you tell me about ${rest.replace(/^about\s+/i, '')}?`;
    else if (/^(?:if|whether)\s+/i.test(rest)) core = `${capFirst(rest.replace(/^(?:if|whether)\s+/i, ''))}?`;
    else core = `${capFirst(rest)}${rest.endsWith('?') ? '' : '?'}`;
  }

  // Normalize standalone lowercase 'i' -> 'I', "i'm" -> "I'm", and proper case for the speaker's own name
  core = core.replace(/\bi(?=(?:'[a-z]+|\b))/g, 'I');
  if (me.length >= 2) {
    const escaped = me.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    core = core.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), me);
  }
  core = capFirst(core);
  if (!core) return draft.trim();

  const lowerLead = lowercaseLead(core);
  const withoutTrailingPeriod = core.replace(/\.+$/, '');
  const hasQuestion = core.endsWith('?');

  switch (profile.styleId) {
    case 'shy': {
      if (variant === 0) return ensurePunctuation(`Um, ${lowerLead}`);
      if (variant === 1) return ensurePunctuation(`Oh — ${lowerLead}`);
      return hasQuestion ? `${withoutTrailingPeriod}` : `${withoutTrailingPeriod}, if that makes sense.`;
    }
    case 'witty': {
      if (variant === 0) return hasQuestion ? `Curious — ${lowerLead}` : ensurePunctuation(`${withoutTrailingPeriod}, just saying`);
      if (variant === 1) return ensurePunctuation(`Not to brag, but ${lowerLead}`);
      return ensurePunctuation(`Honestly, ${lowerLead}`);
    }
    case 'outgoing': {
      if (variant === 0) return hasQuestion ? `Hey — ${lowerLead}` : `${withoutTrailingPeriod}!`;
      if (variant === 1) return hasQuestion ? `Oh, quick question — ${lowerLead}` : `Oh! ${withoutTrailingPeriod}!`;
      return npcFirst ? `${withoutTrailingPeriod}, ${npcFirst}!` : `${withoutTrailingPeriod}!`;
    }
    case 'direct': {
      return ensurePunctuation(core);
    }
    case 'thoughtful': {
      if (variant === 0) return ensurePunctuation(`Honestly, ${lowerLead}`);
      if (variant === 1) return ensurePunctuation(`I think ${lowerLead}`);
      return ensurePunctuation(`You know, ${lowerLead}`);
    }
    case 'warm':
    default: {
      if (variant === 0)
        return npcFirst && !core.toLowerCase().includes(npcFirst.toLowerCase())
          ? ensurePunctuation(`Hey ${npcFirst} — ${lowerLead}`)
          : ensurePunctuation(core);
      if (variant === 1) return ensurePunctuation(`Honestly, ${lowerLead}`);
      return ensurePunctuation(core);
    }
  }
}

const REWRITE_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    say: { type: 'string', minLength: 1, maxLength: 165 },
  },
  required: ['say'],
  additionalProperties: false,
};

export interface PlayerGroundContext {
  clock: string;
  weekday: string;
  part: ReturnType<typeof partOfDay>;
  weatherLabel: string;
  placeName: string;
  moodWord: string;
  todayMemories: string[];
  playerBio: string;
  npcKnown: boolean;
  npcFirst: string | undefined;
  npcLabel: string;
  recentLines: string[];
  groundSummary: string;
}

/** Collect strictly grounded world & self context for player dialogue drafting and validation. */
export function buildPlayerGroundContext(game: Game, npcId: Id, playerId: Id = game.world.playerId): PlayerGroundContext {
  const me = game.char(playerId);
  const clock = fmtClock(game.world.time);
  const weekday = WEEKDAYS[weekdayOf(game.world.time)] ?? 'Monday';
  const part = partOfDay(game.world.time);
  const weatherLabel = ((weatherOver(game.world) as { label?: string } | undefined)?.label ?? '').trim();
  const placeName = game.place(game.player.location).name;
  const moodDesc = game.content.derived.get('mood')?.describe;
  const moodWord = moodDesc ? moodDesc(game.derived(playerId, 'mood')) : 'steady';
  const today = dayOf(game.world.time);
  const todayMemories = game
    .memoriesOf(playerId)
    .filter((m) => dayOf(m.t) === today)
    .slice(-2)
    .map((m) => m.text);
  const playerBio = (me.bio ?? '').trim().slice(0, 120);
  const npcKnown = knows(game, playerId, npcId);
  const npcFirst = npcKnown ? game.char(npcId).name.split(/\s+/)[0] : undefined;
  const npcLabel = npcFirst ?? 'this stranger (you do NOT know their name yet)';
  const talk = game.world.flags.talk as { lines?: { by: Id; text: string }[] } | undefined;
  const speakerFirst = me.name.split(/\s+/)[0] || 'You';
  const recentLines = (talk?.lines ?? []).slice(-3).map((l) => `${l.by === playerId ? speakerFirst : npcFirst || 'Them'}: ${l.text}`);

  const lines = [
    `Current time: ${weekday} ${clock} (${part})${weatherLabel ? ` · Weather: ${weatherLabel}` : ''}.`,
    `Location: ${placeName}. Speaking as ${speakerFirst} to ${npcLabel}.`,
    `Your mood (${speakerFirst}): ${moodWord}.${playerBio ? ` Bio: ${playerBio}` : ''}`,
    ...(todayMemories.length ? [`Things ${speakerFirst} actually did today: ${todayMemories.join(' ')}`] : []),
  ];

  return {
    clock,
    weekday,
    part,
    weatherLabel,
    placeName,
    moodWord,
    todayMemories,
    playerBio,
    npcKnown,
    npcFirst,
    npcLabel,
    recentLines,
    groundSummary: lines.join('\n'),
  };
}

export interface PlayerDraftValidation {
  ok: boolean;
  text: string;
  issues: string[];
  correctionHint: string;
}

/**
 * Validate an AI-drafted player line against world facts (time, weather, known names/places),
 * speaker role-inversion, intent alignment (e.g. `ask` must ask a question), and complete punctuation.
 */
export function validatePlayerDraft(
  game: Game,
  npcId: Id,
  rawText: string,
  opts: { playerId?: Id; cueText?: string; intent?: Intent; presetId?: string } = {},
): PlayerDraftValidation {
  const playerId = opts.playerId ?? game.world.playerId;
  const me = game.char(playerId);
  const speakerFirst = me.name.split(/\s+/)[0] || 'You';
  const cueText = (opts.cueText ?? '').trim();
  const ground = buildPlayerGroundContext(game, npcId, playerId);

  let text = cleanOuterQuotes(rawText)
    .replace(new RegExp(`^(?:${speakerFirst}|${me.name})\\s*:\\s*`, 'i'), '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) {
    return { ok: false, text: '', issues: ['empty'], correctionHint: 'Reply with 1 short complete sentence in character.' };
  }

  // If a question was just missing its trailing '?' under the limit, restore cleanly
  if (
    text.length <= 178 &&
    !/[.!?…]$/.test(text) &&
    /^(?:would you|want to|free to|how|what|why|when|where|who|could|can i|can we|do you|did you|are you|have you|any chance)\b/i.test(text)
  ) {
    text = `${text}?`;
  }

  const issues: string[] = [];
  const hints: string[] = [];

  if (text.length > 180 || !/[.!?…]$/.test(text)) {
    issues.push('truncated');
    hints.push('Write 1-2 short COMPLETE sentences under 25 words ending with punctuation.');
  }

  // Run engine scene/name/meta check from the player's own perspective toward npcId
  const checked = checkLine(text, lineContext(game, playerId, npcId, cueText || null));
  const checkIssues = checked.issues.map((i) => (i.word ? `${i.kind}:${i.word}` : i.kind));
  const hardLineIssues = checkIssues.filter((k) => /^(?:meta|wrong-speaker|unknown-person|invented-place|invented-name)/.test(k));
  if (!checked.text || hardLineIssues.length) {
    issues.push(...(hardLineIssues.length ? hardLineIssues : ['empty']));
    hints.push('Speak strictly as ' + speakerFirst + ' using only known names and real scene details.');
  } else {
    text = checked.text;
  }

  const low = text.toLowerCase();
  const cueLow = cueText.toLowerCase();

  // Weather grounding (unless the user's cue explicitly asked about that weather)
  if (ground.weatherLabel && !cueLow.includes('sun')) {
    if (
      /rain|storm|drizzle|cloud|overcast|fog|snow/i.test(ground.weatherLabel) &&
      /\b(?:sunshine|sunny|blue skies|clear skies|gorgeous sun|bright sun)\b/i.test(low)
    ) {
      issues.push('wrong-weather');
      hints.push(`The weather right now is ${ground.weatherLabel.toLowerCase()}, NOT sunny.`);
    }
  }
  if (/sun|clear/i.test(ground.weatherLabel) && !/rain|storm/.test(cueLow)) {
    if (/\b(?:pouring rain|rainy day|raining outside|storm outside)\b/i.test(low)) {
      issues.push('wrong-weather');
      hints.push(`The weather right now is ${ground.weatherLabel.toLowerCase()}, not rainy.`);
    }
  }

  // Time-of-day grounding (respect user cue if e.g. inviting to "evening walk" while it's morning)
  if (ground.part === 'morning' && !/\b(?:evening|afternoon|later|tonight|night)\b/.test(cueLow)) {
    if (/\b(?:gorgeous evening|lovely evening|good evening|spent (?:most of )?(?:the day|my day|it|today)|all afternoon)\b/i.test(low)) {
      issues.push('wrong-time');
      hints.push(`It is ${ground.clock} in the morning — do NOT say evening or claim you spent all day.`);
    }
  } else if ((ground.part === 'evening' || ground.part === 'night') && !/\bmorning\b/.test(cueLow)) {
    if (/\b(?:good morning|gorgeous morning|lovely morning)\b/i.test(low)) {
      issues.push('wrong-time');
      hints.push(`It is ${ground.part} (${ground.clock}), not morning.`);
    }
  }

  // Role-inversion & ask-intent check
  const wantsQuestion = opts.intent === 'ask' || opts.presetId === 'ask';
  if (wantsQuestion) {
    if (!text.includes('?')) {
      issues.push('not-a-question');
      hints.push(`Your goal is to ASK ${ground.npcLabel} — write a direct question ending with "?".`);
    }
    if (
      /^(?:well,?\s+|oh,?\s+)?(?:it(?:'s| has) been|my day(?:'s| has| is)|i(?:'ve| have) spent|i(?:'ve| have) been)\b/i.test(low) &&
      /\b(?:how about you|what(?:'s| has) made your day|and you)\b/i.test(low)
    ) {
      issues.push('role-inversion');
      hints.push(`Do NOT answer as the other person. Ask ${ground.npcLabel} directly instead.`);
    }
  }

  // Guard against hallucinating the NPC's creative hobby onto the player
  const selfRecord =
    `${ground.playerBio} ${Array.isArray(me.flags.quirks) ? me.flags.quirks.join(' ') : ''} ${ground.todayMemories.join(' ')} ${cueText}`.toLowerCase();
  if (!/\b(?:sketch|paint|draw|art)\b/.test(selfRecord) && /\bi(?:'ve| have| was)?\s+(?:spent|been)\b[^.!?]*\b(?:sketching|painting)\b/i.test(low)) {
    issues.push('invented-activity');
    hints.push(`Do NOT invent that ${speakerFirst} spent time sketching or painting.`);
  }

  return {
    ok: issues.length === 0,
    text,
    issues,
    correctionHint: `Rewrite that in character as ${speakerFirst}: ${hints.join(' ')}`,
  };
}

/**
 * Rewrite or draft one player line via the AI provider with strict grounding validation,
 * 1 corrective retry on hallucination/inversion/truncation, and deterministic local fallback.
 */
async function requestPlayerVoiceAI(
  game: Game,
  npcId: Id,
  profile: PlayerVoiceProfile,
  system: string,
  userMsg: string,
  fallback: () => { text: string; mode: 'ai' | 'local' },
  validationOpts: { cueText?: string; intent?: Intent; presetId?: string },
  signal?: AbortSignal,
): Promise<{ text: string; mode: 'ai' | 'local' }> {
  const provider = providerFor(game.content);
  if (!provider || !provider.settings.enabled) return fallback();

  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), 12000);

  const askOnce = async (msgs: ChatMessage[]) => {
    const res = await provider.complete({
      context: continuityFor(game, 'dialogue'),
      messages: msgs,
      schema: REWRITE_SCHEMA,
      schemaName: 'player_voice',
      maxTokens: 75,
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return typeof (res.json as { say?: unknown } | undefined)?.say === 'string' ? (res.json as { say: string }).say : null;
  };

  try {
    const msgs: ChatMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: userMsg },
    ];
    const firstRaw = await askOnce(msgs);
    if (!firstRaw || ctrl.signal.aborted) return fallback();
    const first = validatePlayerDraft(game, npcId, firstRaw, validationOpts);
    if (first.ok) return { text: first.text, mode: 'ai' };

    // One fast corrective retry while time remains on the shared deadline
    const secondRaw = await askOnce([
      ...msgs,
      { role: 'assistant', content: cleanOuterQuotes(firstRaw) },
      { role: 'user', content: first.correctionHint },
    ]);
    if (!secondRaw || ctrl.signal.aborted) return fallback();
    const second = validatePlayerDraft(game, npcId, secondRaw, validationOpts);
    return second.ok ? { text: second.text, mode: 'ai' } : fallback();
  } catch {
    return fallback();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Rewrite the user's draft or shorthand into natural first-person spoken dialogue in the player
 * character's voice. Uses the active AI provider when available, and seamlessly falls back to the
 * local voice stylizer when offline or when a request times out.
 */
export async function rewriteInPlayerVoice(
  game: Game,
  npcId: Id,
  draft: string,
  opts?: { variant?: number; signal?: AbortSignal },
): Promise<{ text: string; mode: 'ai' | 'local' }> {
  const cleanDraft = draft.trim();
  const profile = playerVoiceProfileOf(game);
  const ground = buildPlayerGroundContext(game, npcId);
  const lastNpcLine = lastNpcLineOf(game, game.world.playerId);
  const fallback = () => ({
    text: stylizeLineLocally(cleanDraft, profile, { npcName: ground.npcFirst, lastNpcLine, variant: opts?.variant }),
    mode: 'local' as const,
  });

  if (!cleanDraft) return { text: '', mode: 'local' };

  const isShortSeed = cleanDraft.split(/\s+/).length <= 3;
  const system = [
    `You are ONLY writing ${profile.speakerName}'s next spoken line TO ${ground.npcLabel}. Never write the other person's reply.`,
    `Voice style: ${profile.promptHint}.`,
    isShortSeed
      ? `The draft is a short seed/cue ("${cleanDraft}"): expand it into ONE brief, expressive spoken line from ${profile.speakerName} reacting to what was just said (never echo a single word).`
      : `Rewrite ${profile.speakerName}'s draft naturally in their own voice while preserving their intent.`,
    `Rules: stay 100% consistent with the time, weather, and facts below; do not invent hobbies, activities, or people; write 1-2 VERY SHORT complete sentences (under 25 words) with closing punctuation; no quotes or stage directions.`,
  ].join('\n');
  const userMsg = [
    ground.groundSummary,
    ...(ground.recentLines.length ? ['Recent conversation:', ...ground.recentLines] : []),
    `Draft to voice as ${profile.speakerName}: "${cleanDraft}"`,
    (opts?.variant ?? 0) > 0 ? `(Variation #${(opts?.variant ?? 0) + 1}: offer a noticeably fresh phrasing with the same intent.)` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return requestPlayerVoiceAI(game, npcId, profile, system, userMsg, fallback, { cueText: cleanDraft }, opts?.signal);
}

// ---- Voiced Quick Replies ("More replies") & Modular Preset Composer ----

const QUICK_REPLIES: Record<ConcreteVoiceStyleId, Record<'ask' | 'joke' | 'comfort' | 'apologize' | 'promise' | 'flirt' | 'leave', string[]>> = {
  warm: {
    ask: ['So what usually keeps you busy around here?', "How's your week been treating you so far?", 'What do you love most about this place?'],
    joke: [
      'Honestly, my plants are doing a better job adulting than I am.',
      'I tried being a morning person today. It was deeply humbling.',
      'Is it just me, or did Tuesday take three whole days?',
    ],
    comfort: [
      "Hey — if you want to talk it through, I'm right here.",
      "You don't have to carry all of that by yourself.",
      'Take your time. No pressure at all.',
    ],
    apologize: [
      "Hey — I handled that badly before, and I'm really sorry.",
      'I owe you a real apology about earlier. Can we start fresh?',
      'Sorry about last time — I want to do right by you.',
    ],
    promise: ["You've got my word — I won't let you down.", "I won't forget. Count on me this time.", "Promise I'll follow through — early, even."],
    flirt: [
      "Honestly, you're easily the best part of stopping by here.",
      'Is it just me, or does talking with you feel way too easy?',
      "I keep finding excuses to come back — pretty sure it's you.",
    ],
    leave: [
      'I should run, but it was really good talking with you!',
      "Anyway, I'll let you get back to it — catch you soon!",
      'Better head out now. Take good care!',
      'Right, off I go. Say hi to everyone for me!',
      "I'll leave you in peace now. See you soon!",
    ],
  },
  shy: {
    ask: [
      'Um — what do you usually like to do on quiet days?',
      'Sorry if this is out of nowhere, how did you end up here?',
      'Do you come to this spot often?',
    ],
    joke: [
      'I tried cooking yesterday and... the smoke alarm had strong opinions.',
      'My alarm clock and I are currently not on speaking terms.',
      'I watered my plants today, so that is my one major victory.',
    ],
    comfort: [
      "Hey... if you ever want quiet company or someone to listen, I'm here.",
      "That sounds heavy. Sorry you're dealing with that.",
      "You don't have to pretend everything's fine around me.",
    ],
    apologize: [
      "Um... I've been replaying what happened, and I'm really sorry.",
      'I feel awful about how that went before. Sorry.',
      'I owe you an apology — hope we can reset?',
    ],
    promise: ["I promise I'll be there. You can hold me to it.", "I won't forget — I've already made a note of it.", 'You have my word on it.'],
    flirt: [
      'Um... I always seem to leave in a better mood after seeing you.',
      'Honestly? Talking with you is kind of the highlight of my day.',
      "You have a really nice laugh... sorry, just thought I'd say it.",
    ],
    leave: [
      'I should probably head out — thanks for talking with me.',
      "Anyway, I'll stop keeping you... see you around!",
      'Take care — glad we bumped into each other.',
      'Um, I should let you go. This was nice.',
      "I'll be off, then. See you, I hope.",
    ],
  },
  witty: {
    ask: [
      "Wait — what's actually keeping you busy these days besides surviving the week?",
      'If you could skip straight to Friday right now, what would you do?',
      'What is the weirdest local tradition around here so far?',
    ],
    joke: [
      "I'm on a strict budget where I look at pastry prices and pretend I'm full.",
      'I declared myself a morning person today, then immediately needed a nap.',
      'At least the weather keeps giving us fresh material for small talk.',
    ],
    comfort: [
      'Alright, drop the brave face for a minute — rough one today?',
      'Sounds genuinely tough. Happy to listen if you need to vent.',
      'Hey, even the sharpest days pass. Take five if you need it.',
    ],
    apologize: [
      'Hands up — I got that completely wrong last time. Sorry.',
      'No excuses, I was out of line before. Truce?',
      "Alright, official apology from me: I messed up, and I'm sorry.",
    ],
    promise: [
      "Cross my heart — I'll be there, and I'll even show up early.",
      'My word is locked in. You can hold it over me if I slip.',
      "Consider it done. Won't forget.",
    ],
    flirt: [
      "Don't look now, but you're seriously raising the average charm of this room.",
      'Is it always this effortless talking to you, or are you practicing?',
      'Funny how all my errands keep routing me straight past wherever you are.',
    ],
    leave: [
      "I'll release you back to your day before I use up all my good material.",
      'Off I go to pretend to be productive. Catch you later!',
      "Better make my exit while I'm ahead — see you around!",
      'My public awaits. Well, my laundry does. Bye!',
      "I'll go before you start charging by the minute.",
    ],
  },
  outgoing: {
    ask: [
      "So tell me — what's been the absolute best part of your week?!",
      'What keeps you busy around town when you have free time?',
      'Got anything exciting coming up soon?',
    ],
    joke: [
      'Wait, is this week secretly a month long or is it just me?!',
      'Coffee is single-handedly carrying my whole personality today!',
      'I tried to organize my place and somehow made it look more chaotic!',
    ],
    comfort: [
      "Hey, come here — you look like you've been carrying a lot. Want to talk?",
      "Aww, that sounds rough. I'm right here if you need a cheerleader or an ear!",
      'Sending all the good energy your way — zero pressure to rush.',
    ],
    apologize: [
      'Hey, wait — I really want to say how sorry I am about last time!',
      'That was completely unfair of me before. Can we start over?',
      "I hate leaving things weird between us — I'm genuinely sorry!",
    ],
    promise: [
      'I promise! Put it on the calendar — I am 100% there!',
      "You can totally count on me, I won't let you down!",
      "Cross my heart — I'll make it happen!",
    ],
    flirt: [
      'Okay, real talk — talking with you makes my whole day twice as bright!',
      "Not sure what it is about you, but I'm always smiling when you're around!",
      'I swear this place lights up the second you walk in!',
    ],
    leave: [
      'Gotta dash, but seriously loved catching up — talk soon!!',
      "I'll let you get on with your day, see you soon!",
      'Catch you later! Have an awesome rest of your day!',
      "Okay okay, I'm really going now. Bye!",
      'Same again soon, yeah? See you!',
    ],
  },
  direct: {
    ask: ['What keeps you busy most days?', 'How are things going for you this week?', 'Like living around here so far?'],
    joke: [
      'Monday already feels three days longer than it should be.',
      'Coffee is doing ninety percent of the work today.',
      'Turns out my houseplants thrive best on polite neglect.',
    ],
    comfort: [
      "Sounds like a lot to handle. If you want to talk it out, I'm listening.",
      'Rough stretch — take your time.',
      "You don't have to act upbeat for my sake.",
    ],
    apologize: ["I handled that badly earlier. I'm sorry.", 'I was in the wrong last time. Straight apology.', 'Can we clear the air and reset?'],
    promise: ["I'll be there next time. You have my word.", "I won't forget. Count on it.", "Done — I'll follow through cleanly."],
    flirt: [
      "I'll be honest — it's genuinely nice just being around you.",
      'You make it very easy to stick around here.',
      'Always a good surprise running into you.',
    ],
    leave: [
      'I should get moving. Good talking to you.',
      "Alright, I'll let you get back to it. See you.",
      'Time to head out. Take care.',
      "That's me off, then. Bye.",
      'Things to do. See you around.',
    ],
  },
  thoughtful: {
    ask: [
      'What has been keeping your mind busy lately?',
      'How did you first find your way here?',
      'Where do you go around town when you need to slow down?',
    ],
    joke: [
      'I stopped pretending mornings suit me years ago.',
      'My plants and I have a fragile agreement regarding hydration.',
      'Funny how quiet places still manage to lose track of the clock.',
    ],
    comfort: [
      "That sounds like a heavy load to carry alone. I'm here if you want to share.",
      "Take all the breathing room you need. I'm in no hurry.",
      "It's okay not to feel steady all the time.",
    ],
    apologize: [
      "I've been thinking carefully about how I handled that — I'm really sorry.",
      'I missed the mark earlier and owe you a sincere apology.',
      'If you are open to starting fresh, I would appreciate it.',
    ],
    promise: [
      'I mean it — you have my full word on that.',
      "I'll remember, and I'll make sure it happens.",
      'You can count on me to show up properly.',
    ],
    flirt: [
      "There's something quietly magnetic about how easy it feels talking with you.",
      'Honestly, my pace slows down in the best way whenever we talk.',
      "I keep noticing how much warmer this room feels when you're in it.",
    ],
    leave: [
      'I ought to let you have your day back — thank you for the conversation.',
      "I'll head on out now. Glad we had a moment to talk.",
      'Take good care of yourself — until next time.',
      "I'll leave it there for today. It did me good to talk.",
      "I think I'll walk a little now. Be well.",
      "Let's pick this up again another day.",
      "I should go, though I'd rather not. See you soon.",
    ],
  },
};

/**
 * Character-voiced spoken line for every quick reply intent ("More replies" buttons & Leave).
 */
export function voicedQuickReplyFor(game: Game, npcId: Id, intent: Intent, playerId: Id = game.world.playerId): string {
  const talk = game.world.flags.talk as { lines?: { by: Id }[] } | undefined;
  const salt = talk?.lines?.length ?? 0;
  const profile = playerVoiceProfileOf(game, playerId);
  const styleSet = QUICK_REPLIES[profile.styleId];
  const bucket = intent === 'rude' ? styleSet.apologize : intent === 'chat' ? VOICED_POOL[profile.styleId].chat : styleSet[intent];
  return bucket[salt % bucket.length]!;
}

export interface ResolvedDialoguePreset extends DialoguePromptPreset {
  topics: string[];
  linkedActions: { key: string; label: string; minutes?: number }[];
}

function buildDynamicTopics(
  game: Game,
  npcId: Id,
  playerId: Id,
  preset: DialoguePromptPreset,
): {
  topics: string[];
  linkedActions: { key: string; label: string; minutes?: number }[];
} {
  const curPlace = game.place(game.player.location);
  const npc = game.char(npcId);
  const opts = game.options(playerId).filter((o) => o.target === npcId && o.enabled);

  if (preset.dynamicTopics === 'activities') {
    const linked = opts
      .filter(
        (o) =>
          o.actionId.startsWith('talk.activity') ||
          o.actionId === 'talk.home-checkers' ||
          o.actionId === 'talk.chess' ||
          o.actionId.startsWith('talk.poker-') ||
          o.actionId === 'talk.visit' ||
          o.actionId === 'social.hang-out' ||
          o.actionId === 'social.cafe-break' ||
          o.actionId === 'social.promise-meet',
      )
      .slice(0, 3)
      .map((o) => ({ key: o.key, label: o.label, ...(o.minutes ? { minutes: o.minutes } : {}) }));

    const spots = Object.values(game.world.places)
      .filter((p) => p.public && p.id !== curPlace.id)
      .slice(0, 2)
      .map((p) => `Meet at ${p.name}`);

    const actTopics = [...linked.map((a) => a.label.replace(/\s*\(.*\)$/, '')), ...spots, ...preset.topicChips];
    return { topics: [...new Set(actTopics)].slice(0, 4), linkedActions: linked };
  }

  if (preset.dynamicTopics === 'date-spots') {
    const linked = opts
      .filter(
        (o) =>
          o.actionId === 'social.romance' ||
          o.actionId === 'social.promise-meet' ||
          o.actionId === 'social.hang-out' ||
          o.actionId.startsWith('talk.activity'),
      )
      .slice(0, 3)
      .map((o) => ({ key: o.key, label: o.label, ...(o.minutes ? { minutes: o.minutes } : {}) }));

    const romanticSpots = Object.values(game.world.places)
      .filter(
        (p) =>
          p.public &&
          /park|cafe|café|bar|pub|diner|bistro|restaurant|harbour|quay|beach|garden|cinema|gallery|pier/i.test(
            `${p.name} ${p.description} ${(p.tags ?? []).join(' ')}`,
          ),
      )
      .slice(0, 3)
      .map((p) => `Date at ${p.name}`);

    const dateTopics = [...romanticSpots, ...preset.topicChips];
    return { topics: [...new Set(dateTopics)].slice(0, 4), linkedActions: linked };
  }

  if (preset.dynamicTopics === 'self') {
    const quirks = Array.isArray(game.char(playerId).flags.quirks) ? (game.char(playerId).flags.quirks as string[]) : [];
    const customSelf = quirks.slice(0, 2).map((q) => `Being a ${q}`);
    return { topics: [...new Set([...customSelf, ...preset.topicChips])].slice(0, 4), linkedActions: [] };
  }

  if (preset.dynamicTopics === 'scene') {
    const cues: string[] = [];
    if (curPlace.name) cues.push(`${curPlace.name}`);
    const weather = (weatherOver(game.world) as { label?: string } | undefined)?.label;
    if (weather) cues.push(`Today's ${weather.toLowerCase()} weather`);
    if (/paint|sketch/i.test(npc.descriptor)) cues.push('Their painting or sketches');
    return { topics: [...new Set([...cues, ...preset.topicChips])].slice(0, 4), linkedActions: [] };
  }

  return { topics: preset.topicChips.slice(0, 4), linkedActions: [] };
}

/**
 * Resolve all modular dialogue presets eligible for the current NPC & world state, enriching
 * activity/date/scene presets with real world places and unlocked engine action shortcuts.
 */
export function resolveDialoguePresetsFor(game: Game, npcId: Id, playerId: Id = game.world.playerId): ResolvedDialoguePreset[] {
  const dir = storyDirectorConfigOf(game);
  const romanceOk = game.romanceAllowed(playerId, npcId) && !dir.boundaries.avoidRomance;
  const hasTension = game.axis(npcId, playerId, AXES.tension) > 0;
  const known = knows(game, playerId, npcId);

  const out: ResolvedDialoguePreset[] = [];
  for (const preset of listDialoguePresets(game)) {
    if (preset.romantic && !romanceOk) continue;
    if (preset.requiresTension && !hasTension) continue;
    if (preset.requiresKnown && !known) continue;
    const { topics, linkedActions } = buildDynamicTopics(game, npcId, playerId, preset);
    out.push({ ...preset, topics, linkedActions });
  }
  return out;
}

/** Deterministic offline drafter for any modular dialogue preset + optional user topic cue. */
export function draftPresetLocally(
  game: Game,
  npcId: Id,
  preset: DialoguePromptPreset,
  topicCue: string,
  profile: PlayerVoiceProfile,
  variant = 0,
): string {
  const v = Math.abs(variant) % 3;
  const npcKnown = knows(game, game.world.playerId, npcId);
  const npcFirst = npcKnown ? game.char(npcId).name.split(/\s+/)[0] || '' : '';
  const toNpc = npcFirst ? `, ${npcFirst}` : '';
  const me = profile.speakerName;
  const cue = topicCue.trim();
  const cleanCue = cue.replace(/[.!?]+$/, '').trim();
  const placeName = game.place(game.player.location).name;
  const isWarm = profile.styleId === 'warm' || profile.styleId === 'outgoing';
  const isShy = profile.styleId === 'shy';
  const isWitty = profile.styleId === 'witty';
  const isDirect = profile.styleId === 'direct';

  if (preset.id === 'plan-activity') {
    const target = cleanCue || `grab coffee around here`;
    const placeMatch = /^meet\s+at\s+(.+)$/i.exec(target);
    const what = placeMatch ? `meet up at ${placeMatch[1]}` : lowercaseLead(target);
    if (isShy) {
      return [
        `Um${toNpc}... no pressure at all, would you ever want to ${what} sometime?`,
        `Oh — if you have a free afternoon soon, maybe we could ${what}?`,
        `Would you like to ${what} together later, if you're free?`,
      ][v]!;
    }
    if (isWitty) {
      return [
        `Important proposal${toNpc}: what do you say we ${what} sometime soon?`,
        `Schedule audit — do you have room to ${what} with me this week?`,
        `Wait, we should definitely ${what} sometime. Up for it?`,
      ][v]!;
    }
    if (isDirect) {
      return [`Free to ${what} sometime this week${toNpc}?`, `Want to ${what} together soon?`, `Let's ${what} when you've got an opening.`][v]!;
    }
    return [
      `${isWarm ? 'Hey' : 'Say'}${toNpc}, would you be up to ${what} sometime soon?`,
      `I was thinking it'd be really fun to ${what} together — what do you think${toNpc}?`,
      `Any chance you'd want to ${what} sometime this week?`,
    ][v]!;
  }

  if (preset.id === 'plan-date') {
    const target = cleanCue || `do something nice together this week`;
    const spotMatch = /^(?:date\s+at|go\s+to)\s+(.+)$/i.exec(target);
    const plan = spotMatch ? `go on a date at ${spotMatch[1]}` : /date/i.test(target) ? lowercaseLead(target) : `go out for ${lowercaseLead(target)}`;
    if (isShy) {
      return [
        `Um${toNpc}... would you maybe want to ${plan} with me sometime?`,
        `Only if you'd like to — I'd love to take you out and ${plan}.`,
        `No pressure at all, but would you go on a date with me sometime${toNpc}?`,
      ][v]!;
    }
    if (isWitty) {
      return [
        `Putting my pride on the line${toNpc} — let's ${plan} properly this week.`,
        `Call it research on good company: would you ${plan} with me?`,
        `Fair warning, I'm officially asking you out to ${plan}${toNpc}.`,
      ][v]!;
    }
    if (isDirect) {
      return [
        `I'd really like to take you out — want to ${plan}${toNpc}?`,
        `Free sometime this week to ${plan}, just the two of us?`,
        `Would you go on a date with me${toNpc}?`,
      ][v]!;
    }
    return [
      `Hey${toNpc} — I'd love to take you out sometime. Would you want to ${plan}?`,
      `Honestly, I'd really like a real date with you — free to ${plan} soon?`,
      `This might sound forward${toNpc}, but let's ${plan} together soon!`,
    ][v]!;
  }

  if (preset.id === 'flirt') {
    if (!cleanCue) return QUICK_REPLIES[profile.styleId].flirt[(v + (npcFirst ? 1 : 0)) % 3]!;
    const topic = lowercaseLead(cleanCue);
    if (isShy)
      return [
        `Um${toNpc}... just wanted to say I really like ${topic}.`,
        `Sorry, that's probably obvious, I just really notice ${topic}.`,
        `I keep coming back around because of ${topic}, honestly.`,
      ][v]!;
    if (isWitty)
      return [
        `Gotta admit${toNpc}, ${topic} is dangerously charming.`,
        `Wait — did you practice ${topic}, or does it come naturally?`,
        `Honestly, ${topic} makes focusing anywhere else pretty unfair.`,
      ][v]!;
    return [
      `Honestly${toNpc}, ${topic} is one of my favorite things here.`,
      `Gotta tell you, ${topic} completely makes my day.`,
      `Not to be subtle${toNpc}, I'm a big fan of ${topic}.`,
    ][v]!;
  }

  if (preset.id === 'ask') {
    if (!cleanCue) return QUICK_REPLIES[profile.styleId].ask[v]!;
    const about = lowercaseLead(cleanCue);
    if (/how\s+(?:their|her|his)\s+day/i.test(cleanCue) || /their day so far/i.test(cleanCue)) {
      if (isShy)
        return [
          `Sorry if this is out of nowhere — how is your day going so far?`,
          `Um, how has your morning been treating you?`,
          `Rough day, or holding up alright so far?`,
        ][v]!;
      if (isDirect) return [`How is your day going so far${toNpc}?`, `Busy day so far?`, `How's everything going today?`][v]!;
      if (isWitty)
        return [
          `So how's your day going so far${toNpc} — thriving or running on caffeine?`,
          `Busy morning so far, or manageable?`,
          `Wait, how has today been treating you so far?`,
        ][v]!;
      return [`Hey${toNpc}, how's your day going so far?`, `How's today been treating you so far?`, `Quiet morning so far, or keeping busy?`][v]!;
    }
    if (/what\s+keeps\s+them/i.test(cleanCue)) {
      if (isShy)
        return [
          `Um — what usually keeps you busy around here?`,
          `Do you keep pretty busy most days?`,
          `What keeps you occupied when you're not working?`,
        ][v]!;
      return [
        `So what usually keeps you busy around here${toNpc}?`,
        `What keeps you occupied most days?`,
        `Busy schedule lately, or plenty of free time?`,
      ][v]!;
    }
    if (/^(?:what|how|why|where|when|who|do|did|have|are|is|would|could)\b/i.test(cleanCue)) {
      const normalized = cleanCue.replace(/\b(?:their|her|his)\b/gi, 'your').replace(/\b(?:them|her|him)\b/gi, 'you');
      return ensurePunctuation(normalized.endsWith('?') ? normalized : `${capFirst(normalized)}?`);
    }
    if (isShy)
      return [`Sorry if this is random — what do you think about ${about}?`, `Um, how has ${about} been lately?`, `Could I ask you about ${about}?`][
        v
      ]!;
    if (isDirect) return [`What's the story with ${about}?`, `How's ${about} going today?`, `Tell me about ${about}?`][v]!;
    return [
      `Wait, I've been curious about ${about} — what's your take?`,
      `What do you make of ${about}${toNpc}?`,
      `Got any favorite thoughts or tips about ${about}?`,
    ][v]!;
  }

  if (preset.id === 'joke') {
    if (!cleanCue) return QUICK_REPLIES[profile.styleId].joke[v]!;
    const topic = lowercaseLead(cleanCue);
    return [
      `Okay, serious question about ${topic}: is it just me or is everyone winging it?`,
      `Wait — I tried dealing with ${topic} today and it definitely won round one.`,
      `Honestly, ${topic} at ${placeName} deserves its own documentary at this point.`,
    ][v]!;
  }

  if (preset.id === 'share') {
    if (!cleanCue) {
      return [
        `I'm ${me} — honestly still soaking everything in around ${placeName}.`,
        `Lately I've just been trying to balance getting settled with actually enjoying the neighborhood.`,
        `Taking a quiet break today felt overdue, so I'm glad I stopped by.`,
      ][v]!;
    }
    return stylizeLineLocally(cleanCue, profile, { npcName: npcFirst, lastNpcLine: lastNpcLineOf(game, game.world.playerId), variant: v });
  }

  if (preset.id === 'comfort') {
    if (!cleanCue) return QUICK_REPLIES[profile.styleId].comfort[v]!;
    const topic = lowercaseLead(cleanCue);
    return [
      `Hey${toNpc} — ${topic} sounds like a lot. I'm right here if you need to talk.`,
      `Honestly, give yourself credit for handling ${topic}. No rush at all.`,
      `Wishing you a gentler stretch ahead with ${topic}${toNpc}.`,
    ][v]!;
  }

  if (preset.id === 'apologize') {
    if (!cleanCue) return QUICK_REPLIES[profile.styleId].apologize[v]!;
    return [
      `Hey${toNpc} — I'm really sorry about ${lowercaseLead(cleanCue)}. That was on me.`,
      `I owe you a real apology for ${lowercaseLead(cleanCue)}. Can we clear the air?`,
      `Honestly, I handled ${lowercaseLead(cleanCue)} badly — sorry.`,
    ][v]!;
  }

  if (preset.id === 'promise') {
    if (!cleanCue) return QUICK_REPLIES[profile.styleId].promise[v]!;
    return [
      `I promise I'll ${lowercaseLead(cleanCue)} — you've got my word${toNpc}.`,
      `Count on me to ${lowercaseLead(cleanCue)}, I won't let it slip.`,
      `You have my word: I'll ${lowercaseLead(cleanCue)}.`,
    ][v]!;
  }

  // Custom Story Director presets or any extension preset
  if (cleanCue) {
    return stylizeLineLocally(cleanCue, profile, { npcName: npcFirst, lastNpcLine: lastNpcLineOf(game, game.world.playerId), variant: v });
  }
  return voicedQuickReplyFor(game, npcId, preset.intent);
}

/**
 * Draft a voiced reply guided by a chosen modular preset (`Ask`, `Flirt`, `Plan date`, `Plan activity`,
 * custom Story Director preset, etc.) + optional user topic cue, via Live AI or local fallback.
 */
export async function draftPresetReply(
  game: Game,
  npcId: Id,
  presetId: string,
  topicCue = '',
  opts?: { variant?: number; signal?: AbortSignal },
): Promise<{ text: string; mode: 'ai' | 'local' }> {
  const presets = resolveDialoguePresetsFor(game, npcId);
  const resolvedPreset = presets.find((p) => p.id === presetId);
  const preset = resolvedPreset ?? listDialoguePresets(game).find((p) => p.id === presetId);
  const profile = playerVoiceProfileOf(game);
  if (!preset) return rewriteInPlayerVoice(game, npcId, topicCue, opts);

  const fallback = () => ({
    text: draftPresetLocally(game, npcId, preset, topicCue, profile, opts?.variant ?? 0),
    mode: 'local' as const,
  });

  const ground = buildPlayerGroundContext(game, npcId);
  const cueText = topicCue.trim();
  const resolvedTopics = resolvedPreset?.topics ?? preset.topicChips;
  const includePlanTopics = !cueText && (preset.id === 'plan-activity' || preset.id === 'plan-date') && resolvedTopics.length > 0;
  const goalLock =
    preset.id === 'ask' || preset.intent === 'ask'
      ? `IMPORTANT: Write ONE short QUESTION from ${profile.speakerName} TO ${ground.npcLabel} asking them about "${cueText || 'them'}". Do NOT answer the question yourself and do NOT describe ${profile.speakerName}'s own day.`
      : `Conversational goal for ${profile.speakerName}'s NEXT line TO ${ground.npcLabel}: "${preset.label}" (${preset.promptHint}). Speak strictly as ${profile.speakerName}.`;

  const system = [
    `You are ONLY writing ${profile.speakerName}'s next spoken line TO ${ground.npcLabel}. Never answer for ${ground.npcLabel}.`,
    goalLock,
    `Voice style: ${profile.promptHint}.`,
    includePlanTopics ? `Concrete venues/activities in town right now: ${resolvedTopics.join('; ')}.` : '',
    `Rules: stay 100% consistent with the clock time, weather, and facts below; NEVER invent unstated hobbies, activities, or weather that contradicts the world; write 1-2 VERY SHORT complete sentences (under 25 words) ending with proper punctuation; no quotation marks or stage directions.`,
  ]
    .filter(Boolean)
    .join('\n');

  const userMsg = [
    ground.groundSummary,
    ...(ground.recentLines.length ? ['Recent conversation:', ...ground.recentLines] : []),
    cueText
      ? `Task for ${profile.speakerName}: use preset "${preset.label}" on topic cue "${cueText}".${preset.intent === 'ask' ? ' (Must be a question from you to them!)' : ''}`
      : `Task for ${profile.speakerName}: write a fresh line fitting "${preset.label}" right now.`,
    (opts?.variant ?? 0) > 0 ? `(Variation #${(opts?.variant ?? 0) + 1}: offer a noticeably fresh phrasing.)` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return requestPlayerVoiceAI(game, npcId, profile, system, userMsg, fallback, { cueText, intent: preset.intent, presetId: preset.id }, opts?.signal);
}

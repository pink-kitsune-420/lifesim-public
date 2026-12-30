import {
  fmtClock,
  skillLevel,
  SLOTS,
  type ActionCtx,
  type Game,
  type World,
  type ModApi,
  type ModDefinition,
  type Panel,
  type PanelBlock,
} from '@lifesim/engine';
import { isTabletopAssistAllowed, rematchGreeting, learnResidentName, rememberEncounter } from '@lifesim/mod-core-life';
import { registerEquipment, atHome, boardItem, needsEquipment } from './game-equipment';
import { closeSolitaire, registerSolitaire, solitaireResume, startSolitaire } from './solitaire';
export { startSolitaire, closeSolitaire };
import { pokerResume, registerPoker } from './poker-table';
export { atHome, needsEquipment, hasEquipment, gameOfItem, boardItem, deckItem, pokerSetItem } from './game-equipment';
export { startPoker } from './poker-table';
export { pokerNames } from './poker';
export { pokerVisit } from './poker-conversation';
import { chatKey, conversationHistory, lastExchange, newExchange, type TableExchange } from './table-chat';
import { tablePrompts } from './table-replies';
import { boardMoment, type BoardMoment } from './board-moments';
import { playsBoldly, speechKey, tableTalk } from './table-talk';
import type { Move, Position } from './checkers';
import { checkersRules, type BoardRules, type BoardResult } from './board-rules';
import { chessRules, chessClaims, PROMOTIONS, type ChessSet } from './chess';
export { chessRules, type ChessSet } from './chess';
import { cardSkill, rewardPlay } from './play-rewards';
import { registerExtensions } from './extensions';
export { extensionMod, readExtension, type Extension } from './extensions';
export * from './board-rules';

export type Match = {
  id: string;
  embedded?: boolean;
  local?: boolean;
  room?: string;
  lastGuest?: { id: string; expected: number; move: Move };
  pieceSet?: string;
  definition: string;
  title?: string;
  highlight?: BoardMoment;
  pendingMoment?: BoardMoment;
  remark?: string;
  remarkCue?: string;
  chat?: TableExchange[];
  spoken?: { key: string; text: string; ply: number; exchangeId?: number };
  version: number | string;
  player: string;
  resident: string | null;
  playerTurns?: number;
  practiceTurns?: number;
  assistedTurns?: number;
  assistedJump?: boolean;
  capturedThisTurn?: boolean;
  skillGain?: number;
  hint?: Move;
  asked?: boolean;
  position: Position;
  moves: Move[];
  outcome: BoardResult | null;
};
const MATCH = 'activities.match';
export const matchOf = (g: Game) => g.world.flags[MATCH] as Match | undefined;
/** Lightweight title-screen summary. Also accepts saves written before board titles were stored. */
export function boardResumeLabel(world: World): string | null {
  const cards = pokerResume(world) ?? solitaireResume(world);
  if (cards) return cards;
  const m = world.flags?.[MATCH] as Match | null | undefined;
  if (!m || m.outcome || typeof m.definition !== 'string') return null;
  const name = boardGames.find(({ rules }) => rules.id === m.definition)?.game ?? (typeof m.title === 'string' ? m.title : 'board game');
  if (m.room) return 'Resume private ' + name + ' table';
  if (m.local) return 'Resume same-device ' + name;
  if (m.embedded) return 'Resume ' + name + ' puzzle';
  if (!m.resident) return 'Resume solo ' + name;
  const person = world.characters[m.resident];
  const known = world.relations[m.player]?.[m.resident]?.flags.knowsName;
  return 'Resume ' + name + (person ? ' with ' + (known ? person.name : person.descriptor) : '');
}
export function recordTableSpeech(g: Game, key: string, text: string): boolean {
  const m = matchOf(g);
  if (!m || !m.resident || m.local || m.room || m.embedded) return false;
  const exchange = lastExchange(m);
  if (exchange && chatKey(m, exchange) === key) {
    if (exchange.reply) return false;
    g.setFlag(undefined, MATCH, { ...m, chat: [...m.chat!.slice(0, -1), { ...exchange, reply: text }] });
    return true;
  }
  if (speechKey(m) !== key || m.spoken?.key === key || (exchange && !exchange.reply)) return false;
  const id = (exchange?.id ?? 0) + 1;
  const said = m.asked && !m.outcome ? 'What were you thinking with that move?' : '';
  const line = { id, ply: m.moves.length, said, written: text, fact: '', reply: text };
  g.setFlag(undefined, MATCH, {
    ...m,
    spoken: { key, text, ply: m.moves.length, exchangeId: id },
    chat: [...conversationHistory(m).slice(-11), line],
  });
  return true;
}
const rulesFor = (g: Game, m: Match) => {
  const rules = g.content.customRegistry<BoardRules>('board-rules')?.get(m.definition);
  return rules?.version === m.version ? rules : undefined;
};
export function startBoard(g: Game, resident: string | null, rules: BoardRules, embedded = false, local = false) {
  if (matchOf(g)) return;
  const match: Match = {
    id: 'match-' + g.log.length,
    definition: rules.id,
    title: rules.title,
    ...(local ? { local: true } : {}),
    ...(embedded ? { embedded: true } : {}),
    version: rules.version,
    player: g.player.id,
    resident,
    position: rules.initial(),
    moves: [],
    outcome: null,
  };
  const skill = boardSkill(match);
  if (skill && resident && !local) {
    const game = rules.id === chessRules.id ? 'chess' : 'checkers';
    const reply = rematchGreeting(g, resident, game);
    if (reply) match.chat = [{ id: 1, ply: 0, said: '', written: reply, fact: '', reply }];
    const stats = g.char(resident).stats;
    const initial: Record<string, number> = {};
    if (stats[skill] === undefined) initial[skill] = g.rng.int(10, 80);
    if (stats['attribute.intelligence'] === undefined) initial['attribute.intelligence'] = g.rng.int(35, 85);
    if (Object.keys(initial).length) g.setStats(resident, initial);
  }
  g.setFlag(undefined, MATCH, match);
}
export function startCheckers(g: Game, resident: string) {
  startBoard(g, resident, checkersRules);
}

const callbacks: Record<BoardResult, string> = {
  red: '“You got me last time. Fancy a checkers rematch?”',
  black: '“Still thinking about our last game? I’ll play you again.”',
  draw: '“Our checkers tie deserves a rematch, don’t you think?”',
  forfeit: '“Time for another game? We packed up early last time.”',
};
export const BOARD_SETUP_MINUTES = 2;
function timingFor(roundMinutes: number) {
  const timeNote = `to start + ${roundMinutes} min/round`;
  return { setupMinutes: BOARD_SETUP_MINUTES, roundMinutes, timeNote, label: `${BOARD_SETUP_MINUTES} min ${timeNote}` };
}
export const boardTiming = { checkers: timingFor(1), chess: timingFor(2) };
const boardGames = [
  { rules: checkersRules, game: 'checkers', timing: boardTiming.checkers },
  { rules: chessRules, game: 'chess', timing: boardTiming.chess },
];
// The opening side pays for the round, including the reply and every forced jump.
function roundMinutes(m: Match) {
  return m.embedded ? 0 : (boardGames.find(({ rules }) => rules.id === m.definition)?.timing.roundMinutes ?? 0);
}
function boardMinutes(c: ActionCtx) {
  const m = matchOf(c.game)!;
  return (c.variant?.key.startsWith('move-') || c.variant?.key.startsWith('auto-')) && m.position.turn === 'red' && m.position.continuation === null
    ? roundMinutes(m)
    : 0;
}
function reserveOpponent(c: ActionCtx, minutes: number) {
  const m = matchOf(c.game)!;
  if (!minutes || !m.resident || m.local || m.embedded) return;
  const person = c.game.char(m.resident);
  const appointment = person.flags.appointment as { place: string; until: number } | undefined;
  const until = c.world.time + minutes + 1;
  if (appointment && appointment.until > c.world.time && (appointment.place !== c.place.id || appointment.until >= until)) return;
  c.game.setFlag(person.id, 'appointment', { place: c.place.id, from: c.world.time, until });
}
function boardSkill(m: Match) {
  const entry = !m.embedded && boardGames.find(({ rules }) => rules.id === m.definition);
  return entry ? 'skill.' + entry.game : undefined;
}
// Older saves tracked total turns and the first award, but not subsequent practice intervals.
const turnsInBatch = (m: Match) => m.practiceTurns ?? (m.skillGain === undefined ? (m.playerTurns ?? 0) : 0);
function awardSkill(g: Game, m: Match, playedOut: boolean) {
  const skill = boardSkill(m);
  const turns = turnsInBatch(m);
  const shortGame = playedOut && turns > 0 && m.skillGain === undefined;
  if (!skill || (turns < 3 && !shortGame)) return;
  const share = (m.assistedTurns ?? 0) / turns;
  const gain = Math.round(100 * Math.min(1 - share / 2, Math.max(0, 100 - g.stat(m.player, skill)))) / 100;
  m.skillGain = Math.round(100 * ((m.skillGain ?? 0) + gain)) / 100;
  m.practiceTurns = 0;
  m.assistedTurns = 0;
  if (gain) g.addStats(m.player, { [skill]: gain });
}
function ending(g: Game, m: Match, rules: BoardRules, outcome: BoardResult) {
  if (!m.local && m.resident !== null) return rules.endings[outcome].replaceAll('{name}', g.displayName(m.player, m.resident));
  if (!m.local)
    return {
      red: 'You won against the computer.',
      black: 'The computer won.',
      draw: 'Your practice game ended in a draw.',
      forfeit: 'Practice ended.',
    }[outcome];
  if (rules.id === checkersRules.id)
    return { red: 'Red wins.', black: 'Black wins.', draw: 'Draw.', forfeit: 'The game ended by resignation.' }[outcome];
  return rules.endings[outcome].replaceAll('{name}', 'Seat two');
}
function settle(g: Game, m: Match, rules: BoardRules, outcome: BoardResult) {
  if (matchOf(g)?.outcome || matchOf(g)?.id !== m.id) return;
  const finished = { ...m, outcome };
  awardSkill(g, finished, outcome !== 'forfeit' && m.moves.length > 0);
  g.setFlag(undefined, MATCH, finished);
  if (m.embedded) return;
  const line = ending(g, m, rules, outcome);
  if (m.local || m.resident === null) {
    g.narrate(rules.title + ' · ' + (outcome === 'forfeit' && m.position.reason ? m.position.reason + '.' : line), 'scene');
    return;
  }
  const cafe = m.definition === checkersRules.id;
  const kind = cafe ? 'checkers' : rules.id;
  g.narrate(line, 'scene', undefined, { tag: kind, who: [m.resident] });
  if (boardSkill(m)) {
    const first = m.moves[0];
    const opening = first ? 'you opened with ' + rules.name(first.from) + ' to ' + rules.name(first.to) : null;
    const detail = m.highlight?.detail ?? opening;
    g.setRelFlag(m.resident, m.player, 'activities.opening.' + rules.id, opening);
    g.setRelFlag(m.resident, m.player, 'activities.recall.' + rules.id, detail);
  }
  if (cafe) g.setRelFlag(m.resident, m.player, 'checkersRecall', callbacks[outcome]);
  g.remember(m.resident, [m.player], line, { kind });
  if (outcome !== 'forfeit') g.addStats(m.player, { 'need.fun': 4, 'need.social': 2 });
}
function opponentTurn(m: Match) {
  return !!boardSkill(m) && !m.local && !m.outcome && m.position.turn === 'black';
}
function pickReply(g: Game, m: Match, rules: BoardRules, position: Position) {
  const skill = boardSkill(m);
  return m.resident && skill && rules.opponent
    ? rules.opponent(position, g.stat(m.resident, skill), playsBoldly(g.char(m.resident).traits))
    : rules.reply(position);
}
function leaveTable(g: Game, m: Match) {
  if (m.embedded) g.setFlag(undefined, 'activities.lastResult', { id: m.id, outcome: m.outcome ?? 'forfeit' });
  g.setFlag(undefined, MATCH, null);
}
function assistedMove(g: Game, m: Match, rules: BoardRules) {
  const id = boardSkill(m)!;
  const rank = skillLevel(g.content.stats.get(id), g.stat(m.player, id));
  // Board experience drives the choice; transferable strategy can improve a close decision.
  const strength = Math.min(100, (100 * rank.level) / rank.max + 0.2 * g.stat(m.player, 'skill.strategy'));
  return rules.opponent!(m.position, strength, playsBoldly(g.char(m.player).traits));
}
const pieceCount = (p: Position) => [...p.board].filter((cell) => cell !== '.').length;
function recordBoardPractice(g: Game, m: Match, next: Match, completedTurn: boolean, assisted: boolean) {
  const wasAssisted = assisted || !!m.assistedJump;
  if (completedTurn) rewardPlay(g, { fun: 0.5, intelligence: wasAssisted ? 0.01 : 0.02 });
  const discipline = boardSkill(m);
  if (discipline) {
    const playerSide = m.position.turn === 'red';
    const learner = playerSide ? m.player : !m.local && !m.room ? m.resident : null;
    const captured = !!m.capturedThisTurn || pieceCount(next.position) < pieceCount(m.position);
    const turnEnded = next.position.turn !== m.position.turn || !!next.position.result;
    if (learner && turnEnded) {
      const technique = captured ? 'skill.tactics' : 'skill.positioning';
      g.addStats(learner, { [technique]: wasAssisted ? 0.1 : 0.2, ...(!playerSide ? { [discipline]: 0.15 } : {}) });
    }
    if (turnEnded) {
      delete next.assistedJump;
      delete next.capturedThisTurn;
    } else {
      if (wasAssisted) next.assistedJump = true;
      if (captured) next.capturedThisTurn = true;
    }
    if (completedTurn) {
      next.playerTurns = (m.playerTurns ?? 0) + 1;
      next.practiceTurns = turnsInBatch(m) + 1;
      if (wasAssisted) next.assistedTurns = (m.assistedTurns ?? 0) + 1;
    }
  }
}
function acceptMove(g: Game, m: Match, rules: BoardRules, move: Move, assisted = false) {
  const skill = !m.local && m.resident ? boardSkill(m) : undefined;
  const isChess = rules.id === chessRules.id;
  let position = rules.play(m.position, move);
  let moment = skill ? boardMoment(isChess, m.position, move, position, m.moves) : undefined;
  const completedTurn = m.position.turn === 'red' && (position.turn === 'black' || !!position.result);
  const moves = [...m.moves, move];
  if (!m.moves.length && skill && m.resident && !m.room) rememberEncounter(g, m.resident, isChess ? 'chess' : 'checkers');
  const replying = opponentTurn(m);
  if (replying && m.pendingMoment && m.pendingMoment.rank > (moment?.rank ?? 0)) moment = m.pendingMoment;
  while (!m.local && !position.result && position.turn === 'black' && (!boardSkill(m) || replying)) {
    const reply = pickReply(g, m, rules, position);
    const before = position;
    position = rules.play(position, reply);
    const replyMoment = skill ? boardMoment(isChess, before, reply, position, moves) : undefined;
    if (replyMoment && replyMoment.rank >= (moment?.rank ?? 0)) moment = replyMoment;
    moves.push(reply);
  }
  const next = { ...m, position, moves };
  delete next.pendingMoment;
  if (!position.result && opponentTurn(next) && moment) next.pendingMoment = moment;
  delete next.hint;
  delete next.asked;
  delete next.remark;
  delete next.remarkCue;
  if (moment) {
    next.remarkCue = moment.cue;
    next.remark = moment.detail[0]!.toUpperCase() + moment.detail.slice(1) + '.';
    if (moment.rank >= (next.highlight?.rank ?? 0)) next.highlight = moment;
  }
  recordBoardPractice(g, m, next, completedTurn, assisted);
  if (position.result) settle(g, next, rules, position.result);
  else {
    awardSkill(g, next, false);
    g.setFlag(undefined, MATCH, next);
  }
}
const moveKey = (move: Move) => 'move-' + move.from + '-' + move.to + (move.promotion ? '-' + move.promotion : '');
export function renderBoard(
  rules: BoardRules,
  s: Position,
  moves: { from: number; to: number; key: string }[],
  status: string,
  hint?: { from: number; to: number; text: string; lesson?: string },
): Extract<PanelBlock, { type: 'board' }> {
  return {
    type: 'board',
    columns: rules.columns,
    status,
    forced: s.continuation,
    ...(hint ? { hint } : {}),
    moves,
    cells: [...s.board].map((symbol, i) => {
      const { label, mark, side } = rules.piece(symbol);
      return { label: rules.name(i) + ' · ' + label, mark, side };
    }),
  };
}
function boardPanel(g: Game): Panel | null {
  const m = matchOf(g);
  if (!m) return null;
  const rules = rulesFor(g, m);
  const opts = g.options(m.player, { action: 'activities.checkers' });
  const exit = rules && opts.find((o) => o.variant?.startsWith('forfeit-') || o.variant?.startsWith('leave-'));
  const opponent = opts.find((o) => o.variant?.startsWith('reply-'));
  const auto = opts.find((o) => o.variant?.startsWith('auto-'));
  const seat = opts.find((o) => o.variant?.startsWith('seat-'));
  const introduce = opts.find((o) => o.variant?.startsWith('introduce-'));
  const ask = opts.find((o) => o.variant?.startsWith('ask-'));
  const buttons: PanelBlock = {
    type: 'actions',
    actions: opts
      .filter((o) => o !== opponent && o !== auto && o !== exit && o !== seat && o !== introduce && o !== ask && !o.variant?.startsWith('move-'))
      .map((o) => ({ key: o.key, label: o.label, enabled: o.enabled, minutes: o.minutes })),
  };
  if (!rules)
    return {
      title: 'Game unavailable',
      blocks: [
        {
          type: 'text',
          text: 'This match needs ' + m.definition + ' version ' + m.version + '. Reinstall it to resume, or end this match and return to your day.',
        },
        buttons,
      ],
    };
  const solo = m.resident === null && !m.local;
  const skill = boardSkill(m);
  const chat = skill && m.resident && !m.local && !m.room ? g.options(m.player, { action: 'activities.table-chat' })[0] : undefined;
  const speech = skill ? tableTalk(g, m, rules, skill) : undefined;
  const suggestions = [];
  if (ask) suggestions.push({ label: ask.label, key: ask.key });
  if (chat) {
    for (const message of tablePrompts(g, m)) suggestions.push({ label: message, message });
  }
  const progress = skill ? g.stat(m.player, skill) : 0;
  const detail = m.skillGain ? ' +' + m.skillGain + ' this game.' : progress >= 100 ? ' Mastered.' : '';
  const skin = m.pieceSet ? g.content.customRegistry<ChessSet>('chess-sets')?.get(m.pieceSet) : undefined;
  const playing = opponent
    ? (m.resident ? g.displayName(m.player, m.resident) : 'Computer') + ' is thinking…'
    : m.room
      ? m.position.turn === 'black'
        ? 'Guest’s turn.'
        : 'Host’s turn.'
      : m.local && m.definition === checkersRules.id
        ? m.position.turn === 'red'
          ? 'Red to move.'
          : 'Black to move.'
        : rules.prompt(m.position);
  const status = m.outcome ? ending(g, m, rules, m.outcome) : playing;
  const moves = opts.flatMap((o) => {
    if (!o.enabled || !o.variant?.startsWith('move-')) return [];
    const move = o.data as Move;
    return [{ ...move, key: o.key, ...(move.promotion ? { choice: PROMOTIONS[move.promotion] } : {}) }];
  });
  return {
    title: m.room
      ? rules.title + ' · private room'
      : m.local
        ? rules.title + ' · same-device seats'
        : solo
          ? rules.title + ' · solo practice'
          : rules.title + ' with ' + g.displayName(m.player, m.resident!),
    blocks: [
      {
        ...renderBoard(
          skin ? { ...rules, piece: (s) => ({ ...rules.piece(s), mark: skin.marks[s] ?? rules.piece(s).mark }) } : rules,
          m.position,
          moves,
          status + (m.position.reason ? ' ' + m.position.reason + '.' : ''),
          solo && m.hint && !m.outcome && isTabletopAssistAllowed(g.world, { isPvp: !!(m.local || m.room), kind: 'hint' })
            ? {
                ...m.hint,
                lesson: rules.lesson?.(m.position, m.hint),
                text:
                  'Try ' +
                  rules.name(m.hint.from) +
                  ' to ' +
                  rules.name(m.hint.to) +
                  (m.hint.promotion ? ', promoting to ' + PROMOTIONS[m.hint.promotion] : '') +
                  '.',
              }
            : undefined,
        ),
        timing: roundMinutes(m) ? `${fmtClock(g.world.time)} · ${roundMinutes(m)} min per round` : undefined,
        residentId: m.resident ?? undefined,
        opponentKey: opponent?.key,
        autoplay:
          skill && !m.local && !m.room && !m.outcome && isTabletopAssistAllowed(g.world, { isPvp: !!(m.local || m.room), kind: 'autoplay' })
            ? {
                match: m.id,
                key: auto?.enabled ? auto.key : undefined,
                turns: m.playerTurns ?? 0,
                minutes: roundMinutes(m),
                level: skillLevel(g.content.stats.get(skill), progress).level,
              }
            : undefined,
        control: m.room ? 'guest' : m.local ? 'same-device' : 'computer',
        exit: exit ? { key: exit.key, label: exit.label, enabled: exit.enabled } : undefined,
        history: m.moves.map(
          (x) => (x.from === x.to ? '' : rules.name(x.from) + '–') + rules.name(x.to) + (x.promotion ? '=' + x.promotion.toUpperCase() : ''),
        ),
      },
      ...(chat || speech || (m.chat?.length && !m.local && !m.room)
        ? [
            {
              type: 'boardChat' as const,
              key: chat?.key,
              introduceKey: introduce?.key,
              minutes: 0,
              suggestions,
              speech,
              resident: g.displayName(m.player, m.resident!),
              residentId: m.resident ?? undefined,
              exchanges: conversationHistory(m).map(({ id, said, reply }) => ({ id, said, reply })),
            },
          ]
        : []),
      ...(canShare(m) ? [{ type: 'matchRoom' as const, switchKey: seat?.enabled ? seat.key : undefined }] : []),
      buttons,
      {
        type: 'boardGuide',
        text: rules.help + ' Each full turn you play earns Fun and a little Intelligence.',
        seat: solo && !m.outcome ? 'You play ' + (rules.id === chessRules.id ? 'white' : 'red') + '. The computer plays black.' : undefined,
        progress: skill
          ? rules.title + ' skill · level ' + skillLevel(g.content.stats.get(skill), progress).level + ' · ' + progress + '/100.' + detail
          : undefined,
        progressHint:
          skill && progress < 100 && !m.outcome
            ? 'Practice turns: ' +
              turnsInBatch(m) +
              '/3. Earn 1 point every three turns, or for finishing a shorter game. Autoplay turns earn half credit.'
            : undefined,
      },
    ],
  };
}

function sendTableMessage(g: Game, m: Match, rules: BoardRules, said: string) {
  const exchange = newExchange(g, m, rules, said, boardSkill(m)!);
  if (/\b(what(?:’s|'s| is) your name|what (?:should|can) I call you|may I (?:ask|have) your name)\b/i.test(said)) {
    learnResidentName(g, m.resident!, false);
    exchange.written = exchange.reply = 'I’m ' + g.char(m.resident!).name + '.';
    exchange.fact = '';
  }
  g.setFlag(undefined, MATCH, { ...m, chat: [...(m.chat ?? []).slice(-11), exchange] });
}

function registerBoard(api: ModApi) {
  api.action({
    id: 'activities.table-chat',
    label: 'Talk to your opponent',
    category: 'Games',
    listed: false,
    minutes: 0,
    input: { label: 'Talk to your opponent', maxLength: 200 },
    visible(c) {
      const m = matchOf(c.game);
      return !!(c.actor.isPlayer && m?.resident && boardSkill(m) && !m.outcome && !m.local && !m.room && rulesFor(c.game, m));
    },
    variants(c) {
      return [{ key: matchOf(c.game)!.id, label: 'Talk to your opponent' }];
    },
    available(c) {
      const last = lastExchange(matchOf(c.game)!);
      return last && !last.reply ? 'Waiting for a reply.' : true;
    },
    perform(c) {
      const m = matchOf(c.game)!;
      sendTableMessage(c.game, m, rulesFor(c.game, m)!, c.input!);
    },
  });
  api.action({
    id: 'activities.checkers',
    label: (c) => c.variant!.label!,
    category: 'Games',
    listed: false,
    minutes: boardMinutes,
    start: (c) => reserveOpponent(c, boardMinutes(c)),
    visible: (c) => c.actor.isPlayer === true && !!matchOf(c.game),
    variants(c) {
      const m = matchOf(c.game)!;
      const rules = rulesFor(c.game, m);
      const suffix = '-' + m.id + '-' + m.moves.length;
      if (!rules || m.outcome)
        return [
          {
            key: 'leave' + suffix,
            label:
              !m.local && m.resident !== null && m.definition === checkersRules.id && c.place.tags.includes('cafe')
                ? 'Return to the café'
                : 'Return to your day',
          },
        ];
      const extras: { key: string; label: string; data?: Move }[] = [];
      const solo = m.resident === null && !m.local;
      const exit = {
        key: 'forfeit' + suffix,
        label: solo ? 'End practice' : m.room ? 'Close table' : m.embedded ? 'Leave puzzle' : 'Resign and leave',
      };
      if (canShare(m) && !m.room)
        extras.push(m.local ? { key: 'seat-computer' + suffix, label: 'Computer' } : { key: 'seat-local' + suffix, label: 'Same device' });
      const last = lastExchange(m);
      if (boardSkill(m) && !m.local && !m.room && m.resident && !c.game.rel(m.player, m.resident).flags.knowsName && (!last || last.reply))
        extras.push({ key: 'introduce' + suffix, label: 'Introduce yourself' });
      if (opponentTurn(m)) return [{ key: 'reply' + suffix, label: 'Play opponent’s turn' }, ...extras, exit];
      if (
        boardSkill(m) &&
        rules.opponent &&
        !m.local &&
        !m.room &&
        m.position.turn === 'red' &&
        isTabletopAssistAllowed(c.game.world, { isPvp: !!(m.local || m.room), kind: 'autoplay' })
      )
        extras.push({ key: 'auto' + suffix, label: 'Play my turn automatically' });
      if (
        boardSkill(m) &&
        m.resident &&
        !m.local &&
        !m.room &&
        !m.asked &&
        (!last || last.reply) &&
        !m.chat?.some((x) => x.ply === m.moves.length && x.topic === 'move') &&
        m.moves.length &&
        m.position.continuation === null
      )
        extras.push({ key: 'ask' + suffix, label: 'Why that move?' });
      if (solo && !m.hint && isTabletopAssistAllowed(c.game.world, { isPvp: !!(m.local || m.room), kind: 'hint' }))
        extras.push({ key: 'hint' + suffix, label: 'Show a hint' });
      if (m.definition === chessRules.id) {
        const current = chessClaims(m.position);
        if (current.length) extras.push({ key: 'claim' + suffix, label: 'Claim draw · ' + current.join(' or ') });
        else if (m.position.quiet >= 99 || Object.values(m.position.occurrences ?? {}).some((n) => n >= 2)) {
          for (const move of rules.moves(m.position)) {
            const after = rules.play(m.position, move);
            if (chessClaims(after).length)
              extras.push({
                key: 'claim-' + moveKey(move) + suffix,
                label: 'Claim draw with ' + rules.name(move.from) + '–' + rules.name(move.to) + (move.promotion ? '=' + move.promotion : ''),
                data: move,
              });
          }
        }
        if (m.pieceSet) extras.push({ key: 'set-default' + suffix, label: 'Use classic pieces' });
        for (const set of c.game.content.customRegistry<ChessSet>('chess-sets')?.all() ?? []) {
          if (set.id !== m.pieceSet) extras.push({ key: 'set-' + set.id + suffix, label: 'Use ' + set.title });
        }
      }
      return [
        ...extras,
        ...(m.room && m.position.turn === 'black' ? [] : rules.moves(m.position)).map((x) => ({
          key: moveKey(x) + suffix,
          data: x,
          label: x.from === x.to ? rules.name(x.to) : rules.name(x.from) + ' to ' + rules.name(x.to),
        })),
        exit,
      ];
    },
    perform(c) {
      const m = matchOf(c.game)!;
      const rules = rulesFor(c.game, m);
      const key = c.variant!.key;
      if (key.startsWith('leave-')) {
        leaveTable(c.game, m);
      } else if (rules && key.startsWith('introduce-') && m.resident) {
        learnResidentName(c.game, m.resident, true);
        const said = 'I’m ' + c.actor.name.split(' ')[0] + ', by the way.';
        const reply = 'Nice to meet you. I’m ' + c.game.char(m.resident).name + '.';
        const exchange = { id: (lastExchange(m)?.id ?? 0) + 1, ply: m.moves.length, said, written: reply, reply, fact: '' };
        c.game.setFlag(undefined, MATCH, { ...m, chat: [...(m.chat ?? []).slice(-11), exchange] });
      } else if (rules && key.startsWith('seat-')) {
        changeSeats(
          c.game,
          m,
          key.startsWith('seat-local-'),
          null,
          conversationHistory(m).filter((exchange) => exchange.reply),
        );
      } else if (rules && key.startsWith('auto-')) {
        acceptMove(c.game, m, rules, assistedMove(c.game, m, rules), true);
      } else if (rules && key.startsWith('reply-')) {
        acceptMove(c.game, m, rules, pickReply(c.game, m, rules, m.position));
      } else if (rules && key.startsWith('ask-')) {
        sendTableMessage(c.game, m, rules, c.variant!.label!);
      } else if (rules && key.startsWith('hint-')) {
        c.game.setFlag(undefined, MATCH, { ...m, hint: rules.reply(m.position) });
      } else if (rules && key.startsWith('set-')) {
        const id = key.slice(4, -('-' + m.id + '-' + m.moves.length).length);
        const next = { ...m };
        if (id === 'default') delete next.pieceSet;
        else next.pieceSet = id;
        c.game.setFlag(undefined, MATCH, next);
      } else if (rules && key.startsWith('claim'))
        settle(c.game, { ...m, position: { ...m.position, result: 'draw', reason: 'Draw claimed' } }, rules, 'draw');
      else if (rules && key.startsWith('forfeit-')) {
        const whiteResigned = !m.local || !!m.room || m.position.turn === 'red';
        const resigned =
          m.definition === chessRules.id
            ? {
                ...m,
                position: {
                  ...m.position,
                  result: whiteResigned ? ('black' as const) : ('red' as const),
                  reason: whiteResigned ? 'White resigned. Black wins' : 'Black resigned. White wins',
                },
              }
            : m;
        settle(c.game, resigned, rules, 'forfeit');
        leaveTable(c.game, { ...resigned, outcome: 'forfeit' });
      } else if (rules) {
        acceptMove(c.game, m, rules, c.variant!.data as Move);
      }
    },
  });
  api.gate({
    id: 'activities.at-table',
    check: (c, o) =>
      !c.actor.isPlayer || !matchOf(c.game) || o.actionId === 'activities.checkers' || o.actionId === 'activities.table-chat'
        ? true
        : 'Finish the game or forfeit to return to your day.',
  });
  api.panel({ id: 'activities.board', slot: SLOTS.dialog, open: (g) => !!matchOf(g), render: boardPanel });
}
export const activities: ModDefinition = {
  id: 'activities',
  name: 'Table games',
  optional: { 'core-life': '^0.3.0' },
  version: '1.0.0',
  description: 'Practise a board game solo or share a table with another player.',
  setup(api) {
    // Each player has their own (see seats.ts).
    api.personal('activities.match', 'activities.lastResult', 'activities.extension', 'activities.solitaire', 'activities.poker');
    api.defineRegistry<BoardRules>('board-rules');
    api.registry<BoardRules>('board-rules').add(checkersRules);
    api.registry<BoardRules>('board-rules').add(chessRules);
    api.defineRegistry<ChessSet>('chess-sets');
    api.action({
      id: 'activities.local-chess',
      label: 'Chess · same-device seats · free',
      // Seat selection lives on the board. Existing pins and explicit searches can still start this way.
      searchOnly: true,
      category: 'Games',
      minutes: boardTiming.chess.setupMinutes,
      timeNote: boardTiming.chess.timeNote,
      visible: (c) => !!c.actor.isPlayer && (c.place.tags.includes('cafe') || c.place.tags.includes('library')),
      available: (c) => c.game.isOpen(c.place) || 'This venue is closed.',
      perform: (c) => startBoard(c.game, null, chessRules, false, true),
    });
    for (const { rules, game, timing } of boardGames) {
      api.stat({
        id: 'skill.' + game,
        label: rules.title,
        kind: 'skill',
        skill: { category: 'Board games', scale: game === 'chess' ? 'advanced' : 'specialist', parent: 'skill.strategy' },
        min: 0,
        max: 100,
        initial: 0,
        format: 'level',
      });
      api.action({
        id: 'activities.practice-' + game,
        label: 'Practice ' + game + ' solo · free',
        menuGroup: rules.title,
        category: 'Games',
        minutes: timing.setupMinutes,
        timeNote: timing.timeNote,
        visible: (c) => !!c.actor.isPlayer && (atHome(c.game) || ['cafe', 'library'].some((tag) => c.place.tags.includes(tag))),
        available: (c) => (atHome(c.game) ? needsEquipment(c.game, boardItem) : c.game.isOpen(c.place) || 'This venue is closed.'),
        perform: (c) => startBoard(c.game, null, rules),
      });
    }
    for (const [id, label, category, parent, shared] of [
      ['skill.strategy', 'Board strategy', 'Board games', undefined, true],
      ['skill.tactics', 'Capturing tactics', 'Board games', 'skill.strategy', true],
      ['skill.positioning', 'Piece positioning', 'Board games', 'skill.strategy', true],
      [cardSkill, 'Cards', 'Card games', undefined, true],
      ['skill.solitaire', 'Solitaire', 'Card games', cardSkill, false],
      ['skill.poker', 'Poker', 'Card games', cardSkill, false],
    ] as const)
      api.stat({
        id,
        label,
        kind: 'skill',
        min: 0,
        max: 100,
        initial: 0,
        format: 'level',
        skill: { category, scale: parent ? 'specialist' : 'foundation', parent, shared },
      });
    registerEquipment(api);
    registerSolitaire(api);
    registerBoard(api);
    registerPoker(api);
    registerExtensions(api);
  },
};

export { parseBoard } from './parse-board';

export type SeatMove = { id: string; expected: number; version: number; definition: string; move: Move };
const canShare = (m: Match) => !m.embedded && [checkersRules.id, chessRules.id].includes(m.definition);
export function matchView(g: Game) {
  const m = matchOf(g);
  if (!m || !canShare(m)) return null;
  const rules = rulesFor(g, m);
  if (!rules) return null;
  const result =
    m.outcome === 'draw'
      ? 'Draw'
      : m.outcome === 'forfeit'
        ? 'Resigned'
        : m.outcome === 'red'
          ? 'Host wins'
          : m.outcome === 'black'
            ? 'Guest wins'
            : null;
  return {
    definition: m.definition,
    version: m.version,
    revision: m.moves.length,
    turn: m.position.turn === 'black' ? 'guest' : 'host',
    board: m.position.board,
    moves: !result && m.position.turn === 'black' ? rules.moves(m.position) : [],
    result,
  };
}
export function setMatchSeats(g: Game, room: string | null) {
  const m = matchOf(g);
  if (!m || m.outcome || !canShare(m)) return false;
  changeSeats(g, m, true, room);
  return true;
}
function changeSeats(g: Game, m: Match, local: boolean, room: string | null, conversation?: TableExchange[]) {
  // Older same-device chess saves used the player's id in the resident seat.
  const companion = m.resident && m.resident !== m.player ? m.resident : null;
  const resident = local || (companion && g.world.characters[companion]?.location === g.player.location) ? companion : null;
  const next = { ...m, local, resident };
  delete next.lastGuest;
  delete next.pendingMoment;
  delete next.spoken;
  if (resident && conversation?.length) next.chat = conversation;
  else delete next.chat;
  delete next.asked;
  delete next.hint;
  if (room) next.room = room;
  else delete next.room;
  g.setFlag(undefined, MATCH, next);
}
export function clearActiveTabletopGame(g: Game): void {
  if (matchOf(g)) g.setFlag(undefined, MATCH, null);
  if (g.world.flags['activities.poker']) g.setFlag(undefined, 'activities.poker', null);
  closeSolitaire(g);
}
export function acceptSeatMove(g: Game, room: string, request: SeatMove): boolean {
  const m = matchOf(g);
  if (!m || m.room !== room || m.definition !== request.definition || m.version !== request.version || !canShare(m)) return false;
  const sameMove = (a: Move, b: Move) => a.from === b.from && a.to === b.to && a.promotion === b.promotion;
  if (m.lastGuest?.id === request.id) return m.lastGuest.expected === request.expected && sameMove(m.lastGuest.move, request.move);
  if (m.outcome || m.position.turn !== 'black' || m.moves.length !== request.expected) return false;
  const rules = rulesFor(g, m);
  const move = rules?.moves(m.position).find((x) => sameMove(x, request.move));
  if (!rules || !move) return false;
  acceptMove(g, { ...m, lastGuest: { id: request.id, expected: request.expected, move } }, rules, move);
  return true;
}

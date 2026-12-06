import {
  fmtClock,
  SLOTS,
  type ActionCtx,
  type Game,
  type World,
  type ModApi,
  type ModDefinition,
  type Panel,
  type PanelBlock,
} from '@lifesim/engine';
import { chatKey, lastExchange, newExchange, type TableExchange } from './table-chat';
import { boardMoment, type BoardMoment } from './board-moments';
import { playsBoldly, speechKey, tableTalk } from './table-talk';
import type { Move, Position } from './checkers';
import { checkersRules, type BoardRules, type BoardResult } from './board-rules';
import { chessRules, chessClaims, PROMOTIONS, type ChessSet } from './chess';
export { chessRules, type ChessSet } from './chess';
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
  spoken?: { key: string; text: string; ply: number };
  version: number | string;
  player: string;
  resident: string | null;
  playerTurns?: number;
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
  g.setFlag(undefined, MATCH, { ...m, spoken: { key, text, ply: m.moves.length } });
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
const TABLE_EXCHANGE_MINUTES = 2;
const boardGames = [
  { rules: checkersRules, game: 'checkers', roundMinutes: 1 },
  { rules: chessRules, game: 'chess', roundMinutes: 2 },
];
// The opening side pays for the round, including the reply and every forced jump.
function roundMinutes(m: Match) {
  return m.embedded ? 0 : (boardGames.find(({ rules }) => rules.id === m.definition)?.roundMinutes ?? 0);
}
function boardMinutes(c: ActionCtx) {
  const m = matchOf(c.game)!;
  if (c.variant?.key.startsWith('ask-')) return TABLE_EXCHANGE_MINUTES;
  return c.variant?.key.startsWith('move-') && m.position.turn === 'red' && m.position.continuation === null ? roundMinutes(m) : 0;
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
function awardSkill(g: Game, m: Match, playedOut: boolean) {
  const skill = boardSkill(m);
  if (!skill || m.skillGain !== undefined || (!playedOut && (m.playerTurns ?? 0) < 3)) return;
  const gain = Math.min(1, Math.max(0, 100 - g.stat(m.player, skill)));
  m.skillGain = gain;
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
function acceptMove(g: Game, m: Match, rules: BoardRules, move: Move) {
  const skill = !m.local && m.resident ? boardSkill(m) : undefined;
  const isChess = rules.id === chessRules.id;
  let position = rules.play(m.position, move);
  let moment = skill ? boardMoment(isChess, m.position, move, position, m.moves) : undefined;
  const completedTurn = m.position.turn === 'red' && (position.turn === 'black' || !!position.result);
  const moves = [...m.moves, move];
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
  if (completedTurn && boardSkill(m)) next.playerTurns = (m.playerTurns ?? 0) + 1;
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
  const buttons: PanelBlock = {
    type: 'actions',
    actions: opts
      .filter((o) => o !== opponent && o !== exit && !o.variant?.startsWith('move-'))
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
  const progress = skill ? g.stat(m.player, skill) : 0;
  const detail = m.skillGain
    ? '+' + m.skillGain + ' this game.'
    : progress >= 100
      ? 'Mastered.'
      : m.outcome
        ? ''
        : 'Gain 1 point after three turns or a finished game (' + (m.playerTurns ?? 0) + '/3 turns).';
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
          solo && m.hint && !m.outcome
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
        opponentKey: opponent?.key,
        exit: exit ? { key: exit.key, label: exit.label, enabled: exit.enabled } : undefined,
        history: m.moves.map(
          (x) => (x.from === x.to ? '' : rules.name(x.from) + '–') + rules.name(x.to) + (x.promotion ? '=' + x.promotion.toUpperCase() : ''),
        ),
      },
      ...(chat || (m.chat?.length && !m.local && !m.room)
        ? [
            {
              type: 'boardChat' as const,
              key: chat?.key,
              minutes: TABLE_EXCHANGE_MINUTES,
              resident: g.displayName(m.player, m.resident!),
              exchanges: (m.chat ?? []).map(({ id, said, reply }) => ({ id, said, reply })),
            },
          ]
        : []),
      ...(speech ? [speech] : []),
      buttons,
      ...(canShare(m) ? [{ type: 'matchRoom' as const }] : []),
      {
        type: 'boardGuide',
        text: rules.help,
        seat: solo && !m.outcome ? 'You play ' + (rules.id === chessRules.id ? 'white' : 'red') + '. The computer plays black.' : undefined,
        progress: skill ? rules.title + ' skill · ' + progress + '/100. ' + detail : undefined,
      },
    ],
  };
}

function registerBoard(api: ModApi) {
  api.action({
    id: 'activities.table-chat',
    label: 'Talk to your opponent',
    category: 'Games',
    listed: false,
    minutes: TABLE_EXCHANGE_MINUTES,
    start: (c) => reserveOpponent(c, TABLE_EXCHANGE_MINUTES),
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
      const exchange = newExchange(c.game, m, rulesFor(c.game, m)!, c.input!, boardSkill(m)!);
      c.game.setFlag(undefined, MATCH, { ...m, chat: [...(m.chat ?? []).slice(-11), exchange] });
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
            label: !m.local && m.resident !== null && m.definition === checkersRules.id ? 'Return to the café' : 'Return to your day',
          },
        ];
      const extras: { key: string; label: string; data?: Move }[] = [];
      const solo = m.resident === null && !m.local;
      const exit = {
        key: 'forfeit' + suffix,
        label: solo ? 'End practice' : m.room ? 'Close table' : m.embedded ? 'Leave puzzle' : 'Resign and leave',
      };
      if (opponentTurn(m)) return [{ key: 'reply' + suffix, label: 'Play opponent’s turn' }, exit];
      if (boardSkill(m) && m.resident && !m.local && !m.room && !m.asked && m.moves.length && m.position.continuation === null)
        extras.push({ key: 'ask' + suffix, label: 'Ask about that move' });
      if (solo && !m.hint) extras.push({ key: 'hint' + suffix, label: 'Show a hint' });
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
      } else if (rules && key.startsWith('reply-')) {
        acceptMove(c.game, m, rules, pickReply(c.game, m, rules, m.position));
      } else if (rules && key.startsWith('ask-')) {
        c.game.setFlag(undefined, MATCH, { ...m, asked: true });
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
  version: '1.0.0',
  description: 'Practise a board game solo or share a table with another player.',
  setup(api) {
    api.defineRegistry<BoardRules>('board-rules');
    api.registry<BoardRules>('board-rules').add(checkersRules);
    api.registry<BoardRules>('board-rules').add(chessRules);
    api.defineRegistry<ChessSet>('chess-sets');
    api.action({
      id: 'activities.local-chess',
      label: 'Chess · same-device seats · free',
      category: 'Games',
      minutes: BOARD_SETUP_MINUTES,
      timeNote: 'to start + 2 min/round',
      visible: (c) => !!c.actor.isPlayer && (c.place.tags.includes('cafe') || c.place.tags.includes('library')),
      available: (c) => c.game.isOpen(c.place) || 'This venue is closed.',
      perform: (c) => startBoard(c.game, c.actor.id, chessRules, false, true),
    });
    for (const { rules, game, roundMinutes } of boardGames) {
      api.stat({ id: 'skill.' + game, label: rules.title, kind: 'skill', min: 0, max: 100, initial: 0, format: 'level' });
      api.action({
        id: 'activities.practice-' + game,
        label: 'Practice ' + game + ' solo · free',
        category: 'Games',
        minutes: BOARD_SETUP_MINUTES,
        timeNote: `to start + ${roundMinutes} min/round`,
        visible: (c) => !!c.actor.isPlayer && ['home', 'cafe', 'library'].some((tag) => c.place.tags.includes(tag)),
        available: (c) => c.place.tags.includes('home') || c.game.isOpen(c.place) || 'This venue is closed.',
        perform: (c) => startBoard(c.game, null, rules),
      });
    }
    registerBoard(api);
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
  const next = { ...m, local: true };
  delete next.pendingMoment;
  delete next.spoken;
  delete next.chat;
  delete next.asked;
  delete next.hint;
  if (room) next.room = room;
  else delete next.room;
  g.setFlag(undefined, MATCH, next);
  return true;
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

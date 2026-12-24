import { SLOTS, fmtClock, fmtDuration, type Game, type Id, type Panel, type PanelBlock, type SharedActivity } from '@lifesim/engine';
import { playerVoiceProfileOf } from './player-voice';
import type { Talk } from './talk';

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Who said a line, for the transcript; none for narration that opens with their name (B-009). */
export function speakerLabel(game: Game, viewer: Id, l: { by: Id; text: string }): string {
  if (l.by === viewer) return 'You';
  const name = game.displayName(viewer, l.by);
  return l.text.startsWith(name) ? '' : name;
}

export function renderTalkPanel(game: Game, ctx: { viewer: Id }, talk: Talk | undefined): Panel | null {
  if (!talk || ctx.viewer !== game.world.playerId) return null;
  const npc = talk.with;
  const name = game.displayName(ctx.viewer, npc);
  const opts = game.options(ctx.viewer).filter((o) => o.target === npc && o.actionId.startsWith('talk.'));
  const voice = playerVoiceProfileOf(game, ctx.viewer);
  const btn = (o: (typeof opts)[number]) => ({
    label: o.label,
    key: o.key,
    enabled: o.enabled,
    reason: o.reason,
    minutes: o.minutes,
    timeNote: o.timeNote,
  });
  const spokenBtn = (o: (typeof opts)[number]) => ({
    label: o.label,
    key: o.key,
    enabled: o.enabled,
    reason: o.reason,
  });
  // Who you're with, how they seem, and the time passing as you talk (T-1204).
  const mood = game.content.derived.get('mood');
  const moodText = mood?.describe ? `Seems ${mood.describe(game.derived(npc, 'mood'))}.` : undefined;
  const spent = game.world.time - talk.started;
  const leave = opts.find((o) => o.actionId === 'talk.leave');
  const blocks: PanelBlock[] = [
    {
      type: 'person',
      who: npc,
      exit: leave && btn(leave),
      name: capital(name),
      // Initials only once you know their name.
      ...(name === game.char(npc).name
        ? {
            initials: name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join(''),
          }
        : {}),
      ...(game.avatarOf(npc) ? { pic: game.avatarOf(npc) } : {}),
      ...(moodText ? { mood: moodText } : {}),
      clock: fmtClock(game.world.time),
      note: spent > 0 ? `Talking for ${fmtDuration(spent)}` : 'Just started',
    },
    {
      type: 'lines',
      lines: talk.lines.map((l) => ({
        speaker: speakerLabel(game, ctx.viewer, l),
        text: l.text,
        me: l.by === ctx.viewer,
        note: l.wish ? `would like to: ${l.wish}` : undefined,
        source: l.source === 'template' ? 'Written dialogue' : undefined,
      })),
    },
  ];
  const typed = opts.find((o) => o.actionId === 'talk.type');
  if (typed)
    blocks.push({
      type: 'input',
      key: typed.key,
      label: typed.input!.label,
      placeholder: typed.input!.placeholder,
      maxLength: typed.input!.maxLength,
      submit: 'Say',
      enabled: typed.enabled,
      reason: typed.reason,
      voice: { speakerName: voice.speakerName, styleLabel: voice.label, npcId: npc },
    });
  // Their latest suggestion, while it is still possible.
  const offer = [...talk.lines].reverse().find((l) => l.by === npc)?.offer;
  const offered = offer && game.options(ctx.viewer).find((o) => o.key === offer.key && o.enabled);
  if (offered)
    blocks.push({ type: 'actions', label: `${capital(name)} suggests`, actions: [{ ...btn(offered), label: offer!.label, invited: true }] });
  const suggested = opts.filter((o) => o.actionId === 'talk.say' && o.variant?.startsWith('s'));
  if (suggested.length)
    blocks.push({
      type: 'actions',
      label: `You could say · ${voice.speakerName}'s voice (${voice.label})`,
      actions: suggested.slice(0, 3).map(spokenBtn),
    });
  else if (talk.suggesting) blocks.push({ type: 'text', text: 'Thinking of what you might say…', tone: 'muted' });
  // Topics to bring up, each with a few ways to put it.
  const raised = new Map<string, typeof opts>();
  for (const o of opts) if (o.actionId === 'talk.topic') raised.set(o.category, [...(raised.get(o.category) ?? []), o]);
  if (raised.size)
    blocks.push({ type: 'topics', label: 'Bring up', topics: [...raised].map(([label, list]) => ({ label, actions: list.map(spokenBtn) })) });
  const buttons = [
    ...suggested.slice(3),
    ...opts.filter((o) => o.actionId === 'talk.say' && !o.variant?.startsWith('s')),
    ...opts.filter((o) => o.actionId === 'talk.flirt'),
  ];
  if (buttons.length) blocks.push({ type: 'actions', disclosure: 'More replies', actions: buttons.map(spokenBtn) });
  const sharedChoices: SharedActivity[] = [];
  for (const panel of game.panels(SLOTS.activities, { viewer: ctx.viewer, subject: npc })) {
    for (const block of panel.blocks)
      if (block.type === 'activities') {
        const choices = block.choices
          .map((a) => ({ ...a, companions: a.companions.filter((c) => c.who === npc) }))
          .filter((a) => a.companions.length);
        sharedChoices.push(...choices);
      }
  }
  if (sharedChoices.length)
    blocks.push({
      type: 'activities',
      disclosure: 'Shared activities',
      place: game.place(game.player.location).name,
      companion: name,
      choices: sharedChoices,
    });
  // The suggestions request isn't them thinking: the line is already there.
  const waiting =
    game.pending?.target === npc && game.pending.actionId.startsWith('talk.') && game.pending.actionId !== 'talk.suggest'
      ? `${name} is thinking…`
      : undefined;
  return { title: `Talking with ${name}`, blocks, waiting };
}

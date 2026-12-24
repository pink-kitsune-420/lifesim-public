// UI slots. Mods describe panels as plain data; any front end (the Svelte app, a terminal, a desktop build) renders
// them. A panel reads the world and returns blocks; it must not change anything (no emit in render).

import type { Game } from './game';
import type { Id } from './types';

/** Named places in the UI a mod can fill. Front ends may add more; unknown slots are simply not shown. */
export const SLOTS = {
  /** Me on the pause screen (M14): your job, looks, home, vehicles... (`you` is the old name of the same slot). */
  me: 'you-panel',
  /** @deprecated The same slot as `me` (the You column before M14). */
  you: 'you-panel',
  /** Goals on the pause screen. */
  goals: 'goals',
  /** Money on the pause screen: accounts, rent, bills. */
  money: 'money',
  /** Jobs on the pause screen: your job, and work you could get. */
  jobs: 'jobs',
  /** Settings on the pause screen (`game` is the old name of the same slot). */
  settings: 'game-tab',
  /** @deprecated The same slot as `settings` (the Game tab before M14). */
  game: 'game-tab',
  /** What's new, on the pause screen's first page and counted on its button (rent due, a reply...). */
  notes: 'notes',
  /** The card for one person in the People section (`subject` = that person). */
  person: 'person-card',
  /** One short line under a person's name (`subject` = that person). */
  personLine: 'person-line',
  /** Messages, calls, a feed: on the pause screen with People. */
  phone: 'phone-tab',
  /** The Act panel, under its search box: other ways to act than the tree (the narrator's proposal, T-1302). */
  act: 'act',
  /** A conversation or other modal exchange (see the dialog types, T-203). */
  dialog: 'dialog',
  /** The Journal: the player's days, newest first. */
  journal: 'journal',
  /** A card shown once after a save is loaded: where things stand ("Previously..."). */
  previously: 'previously',
  commitments: 'commitments',
  workspace: 'workspace',
  activities: 'scene-activities',
  sceneActions: 'scene-actions',
  /** Contribute guidance or actions inside a local category. The panel title names the category. */
  actionCategory: 'action-category',
} as const;

/** The pause screen's sections (M14), in order. A setting's look renames them (`LookDef.names`). */
export const PAUSE_SECTIONS = ['me', 'goals', 'people', 'journal', 'money', 'jobs', 'settings'] as const;
export type PauseSection = (typeof PAUSE_SECTIONS)[number];
const SECTION_NAMES: Record<PauseSection, string> = {
  me: 'Me',
  goals: 'Goals',
  people: 'People',
  journal: 'Journal',
  money: 'Money',
  jobs: 'Jobs',
  settings: 'Settings',
};
const SECTION_SUMMARIES: Record<PauseSection, string> = {
  me: 'Needs, skills and belongings',
  goals: 'Choose and track goals',
  people: 'People and messages',
  journal: 'Memories and diary',
  money: 'Balance and bills',
  jobs: 'Work and openings',
  settings: 'Saves, display and mods',
};
const SECTION_ORDERS: Record<PauseSection, number> = {
  me: 10,
  goals: 20,
  people: 30,
  journal: 40,
  money: 50,
  jobs: 60,
  settings: 90,
};

/**
 * A top-level destination in the Life Hub (pause/phone screen). Built-in sections exist automatically; mods may
 * register new sections (filling `slot`) or augment built-in sections with search `keywords` or a `summary`.
 */
export interface HubSectionDef {
  id: string;
  label?: string;
  summary?: string;
  icon?: string;
  order?: number;
  /** For custom mod sections: the UI slot whose panels render inside this hub section. */
  slot?: string;
  /** Search terms in Action Search that offer a direct jump to this section. */
  keywords?: string[];
}

export interface ResolvedHubSection {
  id: string;
  label: string;
  summary: string;
  icon: string;
  order: number;
  builtin: boolean;
  slot?: string;
  keywords: string[];
}

export function resolveHubSections(look: LookDef | undefined, registered: readonly HubSectionDef[] = []): ResolvedHubSection[] {
  const { sections } = pauseLook(look);
  const byId = new Map<string, ResolvedHubSection>();
  for (const s of sections) {
    byId.set(s.id, {
      id: s.id,
      label: s.label,
      summary: SECTION_SUMMARIES[s.id],
      icon: s.id,
      order: SECTION_ORDERS[s.id],
      builtin: true,
      keywords: [],
    });
  }
  for (const def of registered) {
    const existing = byId.get(def.id);
    if (existing) {
      if (def.label && !look?.names?.[def.id as PauseSection]) existing.label = def.label;
      if (def.summary) existing.summary = def.summary;
      if (def.icon) existing.icon = def.icon;
      if (def.order !== undefined) existing.order = def.order;
      if (def.slot) existing.slot = def.slot;
      if (def.keywords?.length) existing.keywords = [...new Set([...existing.keywords, ...def.keywords.map((k) => k.toLowerCase())])];
    } else if (def.label) {
      byId.set(def.id, {
        id: def.id,
        label: def.label,
        summary: def.summary ?? '',
        icon: def.icon ?? 'menu',
        order: def.order ?? 70,
        builtin: false,
        slot: def.slot,
        keywords: [...new Set((def.keywords ?? []).map((k) => k.toLowerCase()))],
      });
    }
  }
  return [...byId.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
}

/**
 * How the pause screen looks and what it calls things (T-1406), from the setting: a smartphone in a modern city, a
 * satchel in a period one. `frame` and `colors` are hints a UI may follow; `names` rename sections.
 */
export interface LookDef {
  id: string;
  /** What it is: "Phone", "Satchel". Also the label of the button that opens it. */
  title: string;
  /** A generic icon word: 'phone', 'bag', 'book', 'menu'. */
  icon: string;
  frame?: 'phone' | 'satchel' | 'plain';
  names?: Partial<Record<PauseSection, string>>;
  colors?: { bg: string; ink: string; muted: string; tile: string; line: string; accent: string };
  /** 'serif' for a period look. */
  font?: 'sans' | 'serif';
}

/** The default look: a plain pause screen. */
export const PLAIN_LOOK: LookDef = { id: 'plain', title: 'Menu', icon: 'menu', frame: 'plain' };

/** The look in use (the last one registered: settings conflict with each other, so there is one) and its sections. */
export function pauseLook(look: LookDef | undefined): { look: LookDef; sections: { id: PauseSection; label: string }[] } {
  const l = look ?? PLAIN_LOOK;
  return { look: l, sections: PAUSE_SECTIONS.map((id) => ({ id, label: l.names?.[id] ?? SECTION_NAMES[id] })) };
}

export type Tone = 'muted' | 'good' | 'warn' | 'bad';

/** One shared activity, with the current engine option for each possible companion. */
export interface SharedActivity {
  id: string;
  /** Where players browse this activity in All actions. Unspecified activities appear under Together. */
  menuCategory?: string;
  menuGroup?: string;
  /** Optional listed action offering solo play at the same venue. */
  soloAction?: string;
  /** Direct board option on an individual companion’s menu. */
  boardShortcut?: { action: string; label: string };
  label: string;
  icon: string;
  illustration?: string;
  price: string;
  timeLabel?: string;
  minutes: number;
  pickerTitle?: string;
  /** Empty when a later choice determines the duration. */
  pickerTime?: string;
  companions: { who: Id; name: string; heading?: string; detail?: string; history?: string; key: string; enabled: boolean; reason?: string }[];
}

export type PanelBlock =
  | {
      type: 'solitaire';
      turn: string;
      stock: number;
      waste?: string;
      banked: number;
      hints: string[];
      foundations: (string | null)[];
      columns: string[][];
      hidden: number[];
      won: boolean;
      moves: { from: string; to: string; key: string }[];
      actions: { cmd: string; label: string; key: string }[];
    }
  | {
      type: 'pokerTable';
      cash: boolean;
      funding: string;
      rounds: { label: string; amount: number }[];
      refund?: string;
      wagers: { amount: number; key: string }[];
      remark?: { who: string; name: string; line: string };
      previous?: string;
      clock: string;
      setup: boolean;
      finished: boolean;
      stage: string;
      pot: number;
      handRank?: string;
      winners?: number[];
      seats: {
        who?: string;
        name: string;
        chips: number;
        committed: number;
        net: number;
        dealer: boolean;
        folded: boolean;
        active: boolean;
        revealed?: string[];
        count: number;
        removeKey?: string;
      }[];
      viewer: number;
      sharedDevice: boolean;
      privacyToken: string;
      hand: { card: string; selected: boolean; key?: string }[];
      community: string[];
      sharedBoard: boolean;
      status: string;
      history: string[];
      actions: { key: string; label: string; command: string; enabled: boolean; reason?: string }[];
      invites: { label: string; key: string }[];
      opponentKey?: string;
      replyKey?: string;
      contacts: { who: string; name: string; key?: string; introduceKey?: string }[];
      suggestions?: { label: string; message: string }[];
      conversation: { id: number; who?: string; name: string; said: string; reply?: string }[];
    }
  | { type: 'matchRoom'; switchKey?: string }
  | { type: 'boardGuide'; text: string; seat?: string; progress?: string; progressHint?: string }
  | {
      type: 'boardChat';
      key?: string;
      introduceKey?: string;
      minutes: number;
      suggestions?: { label: string; key?: string; message?: string }[];
      speech?: Extract<PanelBlock, { type: 'lines' }>;
      resident: string;
      residentId?: string;
      exchanges: { id: number; said: string; reply?: string }[];
    }
  | {
      type: 'frame';
      id: string;
      caption: string;
      image?: string;
      audio?: string;
      video?: string;
      seconds: number;
      advance?: string;
      hotspots: { x: number; y: number; key: string; label: string }[];
    }
  | {
      type: 'board';
      timing?: string;
      residentId?: string;
      columns: number;
      history?: string[];
      opponentKey?: string;
      control?: 'computer' | 'same-device' | 'guest';
      autoplay?: { match: string; key?: string; turns: number; minutes: number; level: number };
      exit?: { key: string; label: string; enabled: boolean };
      cells: { label: string; mark: string; side: number }[];
      status: string;
      forced: number | null;
      hint?: { from: number; to: number; text: string; lesson?: string };
      moves: { from: number; to: number; key: string; choice?: string }[];
    }
  | { type: 'activities'; disclosure?: string; place: string; companion?: string; choices: SharedActivity[] }
  | { type: 'text'; text: string; tone?: Tone; strong?: boolean }
  | { type: 'rows'; rows: { label: string; value: string; tone?: Tone }[] }
  | { type: 'searchable'; label: string; empty: string; groups: { label: string; entries: string[] }[] }
  | { type: 'list'; items: { text: string; note?: string; tone?: Tone }[] }
  | { type: 'meter'; label: string; value: number; min?: number; max: number; tone?: Tone }
  /** Buttons that perform an action option by its key (from `game.options()`). */
  /** `invited`: performing it accepts someone's offer (see `ctx.invited`). */
  | {
      type: 'actions';
      disclosure?: string;
      secondary?: string[];
      /** `minutes`: how long the choice takes, shown next to its label (a label never says it: T-1402). */
      actions: { label: string; key: string; enabled: boolean; reason?: string; invited?: boolean; minutes?: number; timeNote?: string }[];
      label?: string;
    }
  /** Subjects to choose from, each opening onto a few choices of its own (ways to bring it up in a conversation). */
  | {
      type: 'topics';
      label: string;
      topics: { label: string; actions: { label: string; key: string; enabled: boolean; reason?: string }[] }[];
    }
  /**
   * Who you're with (T-1204): their picture (`pic`, else `initials`, which a mod leaves out for someone whose name
   * the viewer doesn't know), a few words on how they seem, and the time (`clock`, already formatted), which UIs show
   * so it can be seen moving.
   */
  | {
      type: 'person';
      who: string;
      name: string;
      pic?: string;
      initials?: string;
      mood?: string;
      note?: string;
      clock?: string;
      exit?: { key: string; label: string; enabled: boolean; minutes?: number; reason?: string };
    }
  /** A transcript: who said what, oldest first. `me` marks the viewer's own lines. */
  | {
      type: 'lines';
      beat?: { key: string; delay: number; event: string; fact: string; ready: boolean };
      lines: { speaker: string; text: string; me?: boolean; tone?: Tone; note?: string; source?: string }[];
    }
  /** A text box whose submit performs the option `key` with the typed line (an action with `input`). */
  | {
      type: 'input';
      key: string;
      label: string;
      placeholder?: string;
      maxLength: number;
      submit: string;
      minutes?: number;
      enabled: boolean;
      reason?: string;
      voice?: {
        speakerName: string;
        styleLabel: string;
        npcId: string;
      };
    };

export interface Panel {
  title?: string;
  /** In actionCategory, opt into a dock shortcut or a contextual link on the scene. */
  shortcutLabel?: string;
  sceneLink?: string;
  /** In SLOTS.workspace, opt into opening by default when the mod is active. */
  defaultOpen?: boolean;
  blocks: PanelBlock[];
  /** Shown while the game waits on an action from this panel (a model call): "Mara is thinking…". */
  waiting?: string;
  /** Scheduled game minute for a commitment panel. */
  dueAt?: number;
  /** A note (SLOTS.notes) that leads somewhere: the pause screen section it opens ('goals', 'money'...). */
  opens?: string;
  /**
   * In the dialog slot: a scene or life event shown as a card over the feed, the place still in view and its choices
   * always on screen (T-1407), rather than a conversation that covers the game.
   */
  card?: boolean;
}

export interface PanelCtx {
  /** Whose point of view: usually the player. */
  viewer: Id;
  /** The character the panel is about (person-card, person-line). */
  subject?: Id;
  /** Optional journal lookup, scoped to this render. */
  query?: string;
}

export interface PanelDef {
  id: string;
  slot: string;
  /** Lower comes first. Default 50. */
  order?: number;
  /** Return null to show nothing right now. Read-only: never emit from here. */
  render(game: Game, ctx: PanelCtx): Panel | null;
  /**
   * Whether it would show anything, without rendering it (B-016): for mods that only ask whether a dialog is open. A
   * render can ask for pictures (a face); this must not. Without it, `game.openPanels` renders to find out.
   */
  open?(game: Game, ctx: PanelCtx): boolean;
}

export interface RenderedPanel extends Panel {
  id: string;
  mod: string;
}

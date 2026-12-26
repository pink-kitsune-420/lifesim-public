// Modular, Deterministic Living World Calendar & Community Events System.
// - Built-in weekly & seasonal town events (Farmers' Market, Quiet Book Evening, Music Night, Seasonal Festival, Player Birthday)
// - Runtime custom JSON/AI-authored events stored in `world.flags.customCalendarEvents`
// - Pure date calculation from `dayOf(game.world.time)` (zero background tick bloat!)
// - Toggleable via `StoryDirectorConfig.calendarEventsEnabled`
// 100% deterministic, event-sourced, replay-safe, and setting-free.

import { dayOf, money, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { pay } from './ledger';
import { mindStateOf } from './mind-body-identity';

export type CalendarEventKind = 'market' | 'community' | 'festival' | 'birthday' | 'cozy' | 'custom';

export interface WorldCalendarEventSpec {
  id: Id;
  title: string;
  kind: CalendarEventKind;
  summary: string;
  /** Recurring weekday (0=Mon .. 6=Sun), OR exact day-of-28-day-season (0..27). */
  weekday?: number;
  seasonDay?: number;
  /** Optional one-off exact world day number. */
  exactDay?: number;
  /** Venue tag or place id hint (e.g. 'park', 'library', 'cafe', 'plaza'). */
  venueTag: string;
  /** Sensory-friendly / calm space indicator (gentle on Autism/Anxiety/Social Battery!). */
  sensoryFriendly?: boolean;
  /** Rewards & effects when attended. */
  durationMinutes: number;
  entryCost?: number;
  funDelta: number;
  socialDelta: number;
  /** Optional linked custom storylet id to trigger when attending. */
  linkedStoryletId?: Id;
  custom?: boolean;
}

export const BUILTIN_CALENDAR_EVENTS: readonly WorldCalendarEventSpec[] = [
  {
    id: 'cal.quiet-book-night',
    title: 'Quiet Book & Craft Evening',
    kind: 'cozy',
    summary: 'Soft lamps, tea, and quiet parallel company at the library — sensory-friendly and gentle on your social battery.',
    weekday: 2, // Wednesday
    venueTag: 'library',
    sensoryFriendly: true,
    durationMinutes: 45,
    funDelta: 14,
    socialDelta: 12,
  },
  {
    id: 'cal.council-debate',
    title: 'Thursday Town Council Debate',
    kind: 'community',
    summary: 'Open civic forum where neighbors weigh in on upkeep, trade, and neighborhood priorities.',
    weekday: 3, // Thursday
    venueTag: 'civic',
    sensoryFriendly: false,
    durationMinutes: 45,
    funDelta: 12,
    socialDelta: 18,
  },
  {
    id: 'cal.street-music-night',
    title: 'Friday Twilight Music & Food Night',
    kind: 'community',
    summary: 'Acoustic sets, string lights, and warm street-food stalls bringing neighbors together to kick off the weekend.',
    weekday: 4, // Friday
    venueTag: 'park',
    sensoryFriendly: false,
    durationMinutes: 60,
    entryCost: 8,
    funDelta: 20,
    socialDelta: 18,
  },
  {
    id: 'cal.farmers-market',
    title: 'Sunday Farmers’ Market',
    kind: 'market',
    summary: 'Fresh sourdough, berries, honey, and neighborly chat under bright morning awnings.',
    weekday: 6, // Sunday
    venueTag: 'park',
    sensoryFriendly: false,
    durationMinutes: 45,
    entryCost: 6,
    funDelta: 16,
    socialDelta: 14,
  },
  {
    id: 'cal.seasonal-festival',
    title: 'Lantern & Harvest Festival',
    kind: 'festival',
    summary: 'Once every four weeks the whole neighborhood celebrates the turning season with paper lanterns, music, and warm cider.',
    seasonDay: 20,
    venueTag: 'park',
    sensoryFriendly: false,
    durationMinutes: 90,
    funDelta: 28,
    socialDelta: 24,
  },
  {
    id: 'cal.player-birthday',
    title: 'Your Birthday',
    kind: 'birthday',
    summary: 'A day to celebrate another trip around the sun — however cozy, quiet, or lively you want it to be.',
    seasonDay: 13,
    venueTag: 'cafe',
    sensoryFriendly: true,
    durationMinutes: 45,
    funDelta: 30,
    socialDelta: 22,
  },
];

export interface CalendarOccurrence {
  event: WorldCalendarEventSpec;
  day: number;
  daysFromNow: number;
  attendedToday: boolean;
  venueName: string;
}

export function customCalendarEventsOf(game: Game): WorldCalendarEventSpec[] {
  const raw = game.world.flags.customCalendarEvents as unknown as WorldCalendarEventSpec[] | undefined;
  return Array.isArray(raw) ? structuredClone(raw) : [];
}

export function allCalendarEventsOf(game: Game): WorldCalendarEventSpec[] {
  const byId = new Map<string, WorldCalendarEventSpec>();
  for (const e of BUILTIN_CALENDAR_EVENTS) byId.set(e.id, e);
  for (const e of customCalendarEventsOf(game)) byId.set(e.id, e);
  return [...byId.values()];
}

export function addCustomCalendarEvent(game: Game, spec: WorldCalendarEventSpec): { ok: boolean; message: string } {
  const clean: WorldCalendarEventSpec = {
    ...spec,
    id: spec.id.trim() || `cal.custom-${Date.now()}`,
    title: spec.title.trim() || 'Community Gathering',
    summary: spec.summary.trim() || 'A special local gathering.',
    durationMinutes: Math.max(15, Math.min(240, Math.round(spec.durationMinutes || 45))),
    funDelta: Math.max(0, Math.min(40, Math.round(spec.funDelta || 15))),
    socialDelta: Math.max(0, Math.min(40, Math.round(spec.socialDelta || 12))),
    custom: true,
  };
  const next = [...customCalendarEventsOf(game).filter((x) => x.id !== clean.id), clean];
  game.emit('calendar.custom-events', { events: next as unknown as Json });
  return { ok: true, message: `Added calendar event “${clean.title}”.` };
}

export function removeCustomCalendarEvent(game: Game, id: Id): void {
  const next = customCalendarEventsOf(game).filter((x) => x.id !== id);
  game.emit('calendar.custom-events', { events: next as unknown as Json });
}

function calendarAttendedMap(game: Game): Record<string, number> {
  return (game.world.flags.calendarAttended as Record<string, number> | undefined) ?? {};
}

function matchesDay(ev: WorldCalendarEventSpec, day: number): boolean {
  if (ev.exactDay !== undefined) return day === ev.exactDay;
  if (ev.seasonDay !== undefined) return day % 28 === ev.seasonDay % 28;
  if (ev.weekday !== undefined) return day % 7 === ev.weekday % 7;
  return false;
}

function venueLabelFor(game: Game, venueTag: string): string {
  const found = Object.values(game.world.places).find((p) => p.public && (p.id === venueTag || p.tags.includes(venueTag) || p.kind === venueTag));
  return found?.name ?? 'Neighborhood Square';
}

function calendarEnabled(game: Game): boolean {
  const cfg = game.world.flags.storyDirector as { calendarEventsEnabled?: boolean } | undefined;
  return cfg?.calendarEventsEnabled ?? true;
}

export function todayCalendarEvents(game: Game): CalendarOccurrence[] {
  if (!calendarEnabled(game)) return [];
  const today = dayOf(game.world.time);
  const attended = calendarAttendedMap(game);
  return allCalendarEventsOf(game)
    .filter((ev) => matchesDay(ev, today))
    .map((ev) => ({
      event: ev,
      day: today,
      daysFromNow: 0,
      attendedToday: attended[ev.id] === today,
      venueName: venueLabelFor(game, ev.venueTag),
    }));
}

export function upcomingCalendarEvents(game: Game, daysAhead = 7): CalendarOccurrence[] {
  if (!calendarEnabled(game)) return [];
  const today = dayOf(game.world.time);
  const attended = calendarAttendedMap(game);
  const all = allCalendarEventsOf(game);
  const out: CalendarOccurrence[] = [];
  for (let offset = 0; offset <= daysAhead; offset++) {
    const d = today + offset;
    for (const ev of all) {
      if (matchesDay(ev, d)) {
        out.push({
          event: ev,
          day: d,
          daysFromNow: offset,
          attendedToday: offset === 0 && attended[ev.id] === today,
          venueName: venueLabelFor(game, ev.venueTag),
        });
      }
    }
  }
  return out;
}

export function attendCalendarEvent(game: Game, eventId: Id): { ok: boolean; message: string; linkedStoryletId?: Id } {
  const today = dayOf(game.world.time);
  const occ = todayCalendarEvents(game).find((o) => o.event.id === eventId);
  const ev = occ?.event ?? allCalendarEventsOf(game).find((e) => e.id === eventId);
  if (!ev) return { ok: false, message: 'Calendar event not found.' };
  if (calendarAttendedMap(game)[ev.id] === today) {
    return { ok: false, message: `You already attended ${ev.title} today.` };
  }
  const cost = ev.entryCost ?? 0;
  if (cost > 0 && game.stat(game.player.id, 'money') < cost) {
    return { ok: false, message: `Need ${money(cost, { compact: true })} for ${ev.title}.` };
  }
  if (cost > 0) {
    pay(game, game.player.id, -cost, { with: ev.title, category: 'fun', note: 'Local event' });
  }

  game.addStats(game.player.id, { 'need.fun': ev.funDelta, 'need.social': ev.socialDelta });
  if (ev.sensoryFriendly) {
    const ms = mindStateOf(game, game.player.id);
    game.emit('mind.wellbeing.update', {
      who: game.player.id,
      state: {
        ...ms,
        sensoryLoad: Math.max(0, ms.sensoryLoad - 16),
        socialBattery: Math.min(100, ms.socialBattery + 14),
        executiveSpoons: Math.min(100, ms.executiveSpoons + 12),
      } as unknown as Json,
    });
  }
  if (ev.kind === 'market') {
    game.give(game.player.id, 'ing.berries', 1);
  }

  game.emit('calendar.attend', { eventId: ev.id, day: today });
  game.remember(game.player.id, [game.player.id], `attended ${ev.title}`, {
    kind: ev.kind,
    salience: ev.kind === 'festival' || ev.kind === 'birthday' ? 7 : 5,
  });
  game.advance(ev.durationMinutes);
  const msg = `You spend ${ev.durationMinutes}m at ${ev.title}${ev.kind === 'market' ? ' and pick up a basket of fresh berries' : ''}${ev.sensoryFriendly ? ' — calm, welcoming, and restorative' : ''}.`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg, ...(ev.linkedStoryletId ? { linkedStoryletId: ev.linkedStoryletId } : {}) };
}

export function registerWorldCalendarSystem(api: ModApi): void {
  api.event<{ events: Json }>({
    id: 'calendar.custom-events',
    reduce(world, d) {
      world.flags.customCalendarEvents = structuredClone(d.events);
    },
    describe: () => null,
  });

  api.event<{ eventId: Id; day: number }>({
    id: 'calendar.attend',
    reduce(world, d) {
      const cur = { ...((world.flags.calendarAttended as Record<string, number> | undefined) ?? {}) };
      cur[d.eventId] = d.day;
      world.flags.calendarAttended = cur;
    },
    describe: () => null,
  });
}

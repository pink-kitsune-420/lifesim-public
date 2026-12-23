import { roomsOfPlace } from '@lifesim/bundled';
import { formatMoney } from '@lifesim/engine';
import { session } from '../session.svelte';
import { ui } from '../ui.svelte';
import type { OutdoorDoor } from './open-world';
import type { WorldPortal } from './world-interfaces';
import type { WorldController } from './world-controller';
import { availableRides, tripOptions, type RideSpec, type TripOption } from './vehicles';

export interface DoorPrompt {
  placeId: string;
  label: string;
  /** What going in costs, or why it isn't possible. */
  detail: string;
  enabled: boolean;
}

/**
 * Doors, streets and vehicles for whichever stage is on screen. Every walkable view shares this, so leaving a
 * building or entering a venue means the same thing in each of them.
 */
export class StreetState {
  outside = $state(false);
  door = $state<DoorPrompt | null>(null);
  rides = $state.raw<{ spec: RideSpec; reason: string | null }[]>([]);
  riding = $state<string | null>(null);
  speedKmh = $state(0);
  busy = $state(false);
  notice = $state<string | null>(null);

  private ctrl: WorldController | null = null;
  private trips: TripOption[] = [];
  private tripsKey = '';
  private doorKey = '';

  /** Call once per frame after the controller has stepped. */
  update(ctrl: WorldController): void {
    this.ctrl = ctrl;
    const game = session.game;
    if (!game) return;
    if (this.outside !== ctrl.isOutside) this.outside = ctrl.isOutside;
    const ride = ctrl.getRide();
    const riding = ride?.spec.label ?? null;
    if (this.riding !== riding) this.riding = riding;
    const kmh = ride ? Math.round(Math.abs(ride.state.speed) * 3.6) : 0;
    if (this.speedKmh !== kmh) this.speedKmh = kmh;
    if (!ctrl.isOutside) {
      this.doorKey = '';
      if (this.door) this.door = null;
      return;
    }
    const tripsKey = `${game.player.location}:${session.version}`;
    if (tripsKey !== this.tripsKey) {
      this.tripsKey = tripsKey;
      this.trips = tripOptions(game);
      this.rides = availableRides(this.trips);
      this.doorKey = '';
    }
    const door = ctrl.getDoorInReach();
    const doorKey = `${door?.placeId ?? ''}:${ride?.spec.mode ?? 'walk'}`;
    if (doorKey !== this.doorKey) {
      this.doorKey = doorKey;
      this.door = door ? this.describe(door, ride?.spec.mode ?? 'walk') : null;
    }
  }

  private describe(door: OutdoorDoor, mode: string): DoorPrompt | null {
    const game = session.game!;
    const base = { placeId: door.placeId, label: door.label };
    if (door.placeId === game.player.location) {
      return roomsOfPlace(game.world.places[door.placeId]).length ? { ...base, detail: 'Go back inside', enabled: true } : null;
    }
    const trip = this.tripTo(door.placeId, mode);
    if (!trip) return { ...base, detail: "You can't go in here.", enabled: false };
    const cost = trip.cost > 0 ? ` · ${formatMoney(trip.cost)}` : '';
    return {
      ...base,
      detail: trip.enabled ? `${trip.minutes} min from where you set off${cost}` : (trip.reason ?? 'Not right now.'),
      enabled: trip.enabled,
    };
  }

  private tripTo(placeId: string, mode: string): TripOption | undefined {
    const all = this.trips.filter((t) => t.to === placeId);
    return all.find((t) => t.mode === mode) ?? all.find((t) => t.mode === 'walk');
  }

  /** A doorway inside a building: another room, or the way out. */
  usePortal(portal: Pick<WorldPortal, 'kind' | 'label' | 'targetRoomId'>): void {
    if (portal.kind === 'door' && portal.targetRoomId) {
      const target = portal.targetRoomId;
      session.mutate(() => this.ctrl?.enterRoomById(target));
      this.notice = `Entered ${portal.label.replace(/^To /, '')}`;
    } else if (portal.kind === 'exit') this.goOutside();
  }

  goOutside(): void {
    // Somewhere that isn't on the map still has its travel menu.
    if (this.ctrl?.stepOutside()) this.notice = 'You step outside.';
    else this.openTravel();
  }

  openTravel(): void {
    ui.open('act', null, { path: ['Go'] });
  }

  /** Go in at the door in reach. The game's own travel action moves the player, so its time, fare and rules all apply. */
  async enter(): Promise<void> {
    const door = this.door;
    const ctrl = this.ctrl;
    if (!door || !ctrl || this.busy || session.timedActivity) return;
    if (!door.enabled) {
      this.notice = door.detail;
      return;
    }
    if (door.placeId === session.game?.player.location) {
      ctrl.goInside();
      return;
    }
    const trip = this.tripTo(door.placeId, ctrl.getRide()?.spec.mode ?? 'walk');
    if (!trip?.enabled) return;
    this.busy = true;
    try {
      const res = await session.perform(trip.key);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }

  ride(spec: RideSpec): void {
    if (this.ctrl?.mount(spec)) this.notice = `${spec.label}: steer with the movement keys.`;
  }

  getOff(): void {
    this.ctrl?.dismount();
  }
}

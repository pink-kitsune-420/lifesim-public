import { providerFor } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { ActivityStation } from './activity-stations';
import { stepShortestAngleYaw, type InteriorZone, type WorldActorState } from './world-controller';

export type CompanionConsentPolicy = 'friendly-only' | 'consenting-adult';

export interface AICompanionConfig {
  id: string;
  name: string;
  pronouns: 'she' | 'he' | 'they';
  personality: string;
  consentPolicy: CompanionConsentPolicy;
}

export interface AICompanionRuntime extends AICompanionConfig {
  roomId: string;
  spotId?: string;
  x: number;
  z: number;
  yawRad: number;
  posture: 'stand' | 'sit' | 'lie' | 'kneel';
  locomotion: 'idle' | 'walk' | 'run';
  seatStationId?: string;
  targetX: number;
  targetZ: number;
  waitSec: number;
  speedMps?: number;
  distanceDeltaM?: number;
  angularVelRadPerSec?: number;
}

const DEFAULT_COMPANIONS: readonly AICompanionConfig[] = [
  {
    id: 'companion:mira',
    name: 'Mira',
    pronouns: 'she',
    personality: 'warm, observant, enjoys chess and cozy kitchen chats',
    consentPolicy: 'friendly-only',
  },
  {
    id: 'companion:kai',
    name: 'Kai',
    pronouns: 'they',
    personality: 'laid-back, witty, loves card games and lounge music',
    consentPolicy: 'friendly-only',
  },
  {
    id: 'companion:rowan',
    name: 'Rowan',
    pronouns: 'he',
    personality: 'curious, upbeat, likes workout routines and neighborhood stories',
    consentPolicy: 'friendly-only',
  },
  {
    id: 'companion:soren',
    name: 'Soren',
    pronouns: 'he',
    personality: 'thoughtful, calm, prefers quiet study desks and tea',
    consentPolicy: 'friendly-only',
  },
];

export class AICompanionManager {
  private companions: AICompanionRuntime[] = [];
  private count = 1;

  getCount(): number {
    return this.count;
  }

  getCompanions(): readonly AICompanionRuntime[] {
    return this.companions.map((c) => ({ ...c }));
  }

  setCount(nextCount: number, zone: InteriorZone, customConfigs?: readonly AICompanionConfig[]): void {
    const n = Math.max(0, Math.min(6, Math.round(Number.isFinite(nextCount) ? nextCount : 0)));
    this.count = n;
    const pool = customConfigs?.length ? customConfigs : DEFAULT_COMPANIONS;
    const next: AICompanionRuntime[] = [];
    for (let i = 0; i < n; i++) {
      const existing = this.companions[i];
      const base = pool[i % pool.length]!;
      const id = i < pool.length ? base.id : `${base.id}-${i + 1}`;
      const name = i < pool.length ? base.name : `${base.name} ${i + 1}`;
      if (existing && existing.id === id) {
        next.push(existing);
      } else {
        const spot = zone.spots[i % Math.max(1, zone.spots.length)];
        const safe = zone.clampPosition((spot?.x ?? 0) + (i % 2 === 0 ? -0.55 : 0.55), spot?.z ?? 0);
        next.push({
          ...base,
          id,
          name,
          roomId: zone.room.id,
          spotId: spot?.spot.id,
          x: safe.x,
          z: safe.z,
          yawRad: Math.PI,
          posture: 'stand',
          locomotion: 'idle',
          targetX: safe.x,
          targetZ: safe.z,
          waitSec: 1.5 + i * 0.8,
        });
      }
    }
    this.companions = next;
  }

  toWorldActors(): WorldActorState[] {
    return this.companions.map((c) => ({
      id: c.id,
      name: c.name,
      kind: 'companion',
      roomId: c.roomId,
      spotId: c.spotId,
      x: c.x,
      y: 0,
      z: c.z,
      yawRad: c.yawRad,
      posture: c.posture,
      locomotion: c.locomotion,
      wearMode: 'clothed',
      pronouns: c.pronouns,
      speedMps: c.speedMps ?? 0,
      forwardSpeedMps: c.speedMps ?? 0,
      strafeSpeedMps: 0,
      distanceDeltaM: c.distanceDeltaM ?? 0,
      angularVelRadPerSec: c.angularVelRadPerSec ?? 0,
    }));
  }

  /** Step autonomous companion wandering, seating at couches/tables, and joining board/card stations. */
  tick(dtSeconds: number, zone: InteriorZone, stations: readonly ActivityStation[]): void {
    const dt = Math.max(0, Math.min(0.1, dtSeconds));
    for (let i = 0; i < this.companions.length; i++) {
      const c = this.companions[i]!;
      c.distanceDeltaM = 0;
      c.angularVelRadPerSec = 0;
      if (c.roomId !== zone.room.id) {
        c.roomId = zone.room.id;
        const entry = zone.clampPosition(0, 0);
        c.x = entry.x;
        c.z = entry.z;
        c.targetX = entry.x;
        c.targetZ = entry.z;
        c.posture = 'stand';
        c.locomotion = 'idle';
        c.speedMps = 0;
        c.waitSec = 1.2;
      }

      const dx = c.targetX - c.x;
      const dz = c.targetZ - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.14) {
        c.posture = 'stand';
        c.locomotion = 'walk';
        const step = Math.min(dist, 1.15 * dt);
        const nx = dx / dist;
        const nz = dz / dist;
        const safe = zone.clampPosition(c.x + nx * step, c.z + nz * step);
        const actualDist = Math.hypot(safe.x - c.x, safe.z - c.z);
        c.x = safe.x;
        c.z = safe.z;
        c.distanceDeltaM = actualDist;
        c.speedMps = dt > 1e-4 ? actualDist / dt : 0;
        const targetYaw = Math.atan2(nx, nz);
        const turned = stepShortestAngleYaw(c.yawRad, targetYaw, 6.5 * dt);
        c.yawRad = turned.yawRad;
        c.angularVelRadPerSec = dt > 1e-4 ? turned.deltaRad / dt : 0;
        continue;
      }

      c.locomotion = 'idle';
      c.speedMps = 0;
      if (c.seatStationId) {
        const st = stations.find((s) => s.id === c.seatStationId);
        c.posture = st?.posture ?? 'sit';
      }

      c.waitSec -= dt;
      if (c.waitSec <= 0) {
        c.waitSec = 4.5 + ((i * 1.7) % 3.5);
        // Pick either an interactive station (couch, chess/poker table) or a room spot
        const tableOrSeat = stations.filter((s) => s.seats >= 1);
        const pickStation = tableOrSeat.length > 0 && (Math.floor(Date.now() / 1000) + i) % 2 === 0;
        if (pickStation) {
          const st = tableOrSeat[i % tableOrSeat.length]!;
          const offset = i % 2 === 0 ? -0.35 : 0.35;
          const safe = zone.clampPosition(st.x + offset, st.z);
          c.targetX = safe.x;
          c.targetZ = safe.z;
          c.seatStationId = st.id;
        } else if (zone.spots.length > 0) {
          const nextIdx = (i + Math.floor(Math.random() * zone.spots.length)) % zone.spots.length;
          const sp = zone.spots[nextIdx]!;
          const safe = zone.clampPosition(sp.x, sp.z);
          c.targetX = safe.x;
          c.targetZ = safe.z;
          c.spotId = sp.spot.id;
          c.seatStationId = undefined;
          c.posture = 'stand';
        }
      }
    }
  }
}

/**
 * Generate a companion response using LifeSim's `mods/ai` provider when locally enabled,
 * falling back seamlessly to a fast zero-LLM offline reply that respects pronouns, room context, and consent.
 */
export async function generateCompanionReply(
  game: Game,
  companion: Pick<AICompanionRuntime, 'id' | 'name' | 'pronouns' | 'personality' | 'roomId' | 'posture' | 'consentPolicy'>,
  playerMessage: string,
  opts?: { allowHostLlm?: boolean },
): Promise<{ text: string; source: 'ai' | 'offline-fallback' }> {
  const cleanMsg = playerMessage.trim();
  const room = game.world.places[game.player.location]?.rooms?.find((r) => r.id === companion.roomId)?.name ?? companion.roomId;

  if (opts?.allowHostLlm !== false) {
    const provider = providerFor(game.content);
    if (provider) {
      try {
        const res = await provider.complete({
          messages: [
            {
              role: 'system',
              content: `You are ${companion.name} (${companion.pronouns}), an in-world LifeSim social companion (${companion.personality}). Current room: ${room}, posture: ${companion.posture}. Consent policy: ${companion.consentPolicy}. Reply naturally in 1-2 short sentences. Output JSON {"say":"..."}.`,
            },
            { role: 'user', content: cleanMsg || 'Hey, how is it going?' },
          ],
          schema: {
            type: 'object',
            properties: { say: { type: 'string' } },
            required: ['say'],
          },
          maxTokens: 120,
        });
        const parsed = res.ok
          ? ((res.json as { say?: string } | undefined) ?? (res.text ? (JSON.parse(res.text) as { say?: string }) : undefined))
          : undefined;
        if (parsed?.say && parsed.say.trim()) {
          return { text: parsed.say.trim(), source: 'ai' };
        }
      } catch {
        // Fall through cleanly to offline fallback
      }
    }
  }

  const lower = cleanMsg.toLowerCase();
  if (lower.includes('chess') || lower.includes('checkers') || lower.includes('poker') || lower.includes('game')) {
    return {
      text: `${companion.name} smiles from the ${room}: "I'm always up for a round at the table—just grab a seat whenever you're ready."`,
      source: 'offline-fallback',
    };
  }
  if (lower.includes('cook') || lower.includes('food') || lower.includes('hungry')) {
    return {
      text: `${companion.name} glances toward the counter: "Something warm sounds great right now. Want to team up on dinner?"`,
      source: 'offline-fallback',
    };
  }
  return {
    text: `${companion.name} (${companion.pronouns}) nods in the ${room}: "Good to hang out here—let me know if you want to chat or play something."`,
    source: 'offline-fallback',
  };
}

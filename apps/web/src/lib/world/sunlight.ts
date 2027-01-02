import * as THREE from 'three';
import { groundAt } from '@lifesim/bundled';
import { minuteOfDay, type World } from '@lifesim/engine';

// Where the light outside comes from. Every view asks here, so a shadow points the same way in all of them.

/** Sunrise and sunset, in minutes of the day: the same as in `sky.ts`. */
export const SUNRISE = 330;
export const SUNSET = 1170;
/** The sun is taken to be no lower than this (radians): shadows get long, but not endless. */
const LOWEST = 0.2;
const HIGHEST = 1.02;
/** How long the light takes to go over from the sun to the moon and back, in minutes. */
const HANDOVER = 35;

export interface Sunlight {
  /** Towards the light, one long. */
  x: number;
  y: number;
  z: number;
  /** 0 to 1: gone while the sun and the moon change places. */
  strength: number;
  /** 0 at midday to 1 with the sun on the horizon. */
  warm: number;
  moon: boolean;
  /** Changes when the light has moved far enough to draw the shadows again. */
  key: string;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Where there is no day the light hangs still. */
const STILL: Sunlight = { x: 0.424, y: 0.707, z: 0.566, strength: 1, warm: 0, moon: false, key: 'still' };

export function sunlightAt(minute: number, day = 1): Sunlight {
  if (!day) return STILL;
  // Two minutes move a shadow by about its own edge.
  const m = (Math.round(minute / 2) * 2) % 1440;
  const sun = m >= SUNRISE && m <= SUNSET;
  // The moon stands where `skyOver` hangs it.
  const night = ((m + 420) % 1440) / 780;
  const t = (m - SUNRISE) / (SUNSET - SUNRISE);
  const way = sun ? Math.PI * (0.5 - t) + 0.4 : Math.PI * (0.5 + night);
  const up = sun ? Math.max(LOWEST, HIGHEST * Math.sin(Math.PI * t)) : 0.3 + 0.4 * Math.sin(Math.PI * clamp01(night));
  const change = Math.min(Math.abs(m - SUNRISE), Math.abs(m - SUNSET));
  return {
    x: Math.sin(way) * Math.cos(up),
    y: Math.sin(up),
    z: Math.cos(way) * Math.cos(up),
    strength: clamp01(change / HANDOVER),
    warm: sun ? clamp01(1 - (up - LOWEST) / 0.5) : 0,
    moon: !sun,
    key: String(m),
  };
}

export const sunlightOver = (world: World): Sunlight => sunlightAt(minuteOfDay(world.time), groundAt(world)?.sky?.day ?? 1);

/** How dark the shadows are: under cloud the light comes from everywhere. */
export const shadowDepth = (clouds = 0): number => 1 - clamp01((clouds - 0.5) / 0.5) * 0.7;

const LOW_SUN = new THREE.Color('#ffb168');
/** A low sun is orange-gold, and it is the strongest light there is at that hour. */
export function colourSun(light: THREE.DirectionalLight, sun: Sunlight): void {
  light.color.lerp(LOW_SUN, sun.warm * 0.84);
  light.intensity *= sun.strength * (1 + sun.warm * 2.55);
}

const [right, over, towards, spot] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/**
 * Points a light at a spot and spreads its shadows `reach` metres round it. The middle moves in whole dots of the shadow
 * map, or every edge would crawl as you walk.
 */
export function aimSun(
  light: THREE.DirectionalLight,
  sun: Pick<Sunlight, 'x' | 'y' | 'z'>,
  at: { x: number; y: number; z: number },
  reach: number,
): void {
  const { camera: c, mapSize } = light.shadow;
  towards.set(sun.x, sun.y, sun.z).normalize();
  right.set(0, 1, 0).cross(towards).normalize();
  over.copy(towards).cross(right);
  const dot = (reach * 2) / mapSize.x;
  spot.set(at.x, at.y, at.z);
  const [u, v] = [spot.dot(right), spot.dot(over)];
  spot.addScaledVector(right, Math.round(u / dot) * dot - u).addScaledVector(over, Math.round(v / dot) * dot - v);
  light.target.position.copy(spot);
  light.position.copy(spot).addScaledVector(towards, 10);
  if (c.right !== reach || c.near !== -60) {
    c.left = c.bottom = -reach;
    c.right = c.top = reach;
    // A tower up the road reaches this far with the sun low.
    c.near = -60;
    c.far = 45;
    c.updateProjectionMatrix();
  }
}

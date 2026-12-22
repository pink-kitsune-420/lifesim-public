// A small live mouth reservoir, independent of surface film and user-applied
// fluids. Volumes and rates are animation tuning values, not a medical model.
export type SalivaKind = 'saliva' | 'synthetic' | 'none';
export type SalivaReading = {
  kind: SalivaKind;
  volumeMl: number;
  capacityMl: number;
  ejectedMl: number;
  phase: 'ready' | 'gather' | 'release' | 'recover';
  reason: string;
};

export function createSaliva(kind: SalivaKind, exaggerated: boolean) {
  const capacityMl = kind === 'none' ? 0 : 1.2;
  let volumeMl = capacityMl * 0.75;
  let ejectedMl = 0;
  let age = -1;
  let swallowing = false;
  let flightTime = 0;
  const release = exaggerated ? 1 / 3 : 0.25;
  const duration = release + (exaggerated ? 0.56 : 0.4);
  const sample = { gather: 0, release: 0 };
  const reason = (busy: string) =>
    !capacityMl
      ? 'No fluid-producing mouth on this body.'
      : busy || (age >= 0 ? 'Finishing the current motion.' : swallowing ? 'Swallowing.' : volumeMl < 0.16 ? 'Waiting for the mouth to refill.' : '');
  const withdraw = (amount: number) => {
    const taken = Number.isFinite(amount) ? Math.max(0, Math.min(volumeMl, amount)) : 0;
    volumeMl -= taken;
    return taken;
  };
  return {
    withdraw,
    get flightTime() {
      return flightTime;
    },
    read(busy: string): SalivaReading {
      return {
        kind,
        volumeMl,
        capacityMl,
        ejectedMl,
        reason: reason(busy),
        phase: age < 0 ? 'ready' : age < release ? 'gather' : age < release + 0.11 ? 'release' : 'recover',
      };
    },
    request(busy: string) {
      if (reason(busy)) return false;
      age = 0;
      return true;
    },
    cancel() {
      age = -1;
    },
    get gesture() {
      if (age < 0) return undefined;
      const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
      sample.gather = smooth(age / release) * (1 - smooth((age - release) / 0.11));
      sample.release = smooth((age - release + 0.065) / 0.065) * (1 - smooth((age - release) / (duration - release)));
      return sample;
    },
    // Advance only on a played frame. Return the volume crossing the lips
    // once, even if the renderer steps past the entire release interval.
    advance(dt: number, hydration: number, chewing: boolean, swallow: boolean, busy: string) {
      if (!capacityMl || !(dt > 0) || !Number.isFinite(dt)) return 0;
      const h = Number.isFinite(hydration) ? Math.max(0, Math.min(100, hydration)) / 100 : 0.78;
      const rate = kind === 'synthetic' ? 0.045 : (0.003 + 0.007 * h) * (chewing ? 4 : 1);
      volumeMl = Math.min(capacityMl, volumeMl + dt * rate);
      if (swallow && !swallowing) withdraw(Math.min(0.28, volumeMl * 0.4));
      swallowing = swallow;
      if (busy || swallow) age = -1;
      if (age < 0) return 0;
      const previous = age;
      age += dt;
      if (age >= duration) age = -1;
      if (previous >= release || previous + dt + 1e-10 < release) return 0;
      if (age >= 0 && age < release) age = release;
      const amount = withdraw(exaggerated ? 0.46 : 0.32);
      // Only the portion of this frame after the lips opened is flight.
      flightTime = Math.max(0, previous + dt - release);
      ejectedMl += amount;
      return amount;
    },
  };
}

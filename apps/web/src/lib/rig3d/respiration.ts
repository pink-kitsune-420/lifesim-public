import type { RespiratoryPlan } from '@lifesim/bundled';
export { respiratoryPlan, abdominalPlan, type RespiratoryPlan, type PumpType, type ExchangeType } from '@lifesim/bundled';
// Rates are relative to a resting Studio character. Reserve follows the
// current supply / demand balance, so it recovers over time after work.
export function createExchangeModel(previous?: { bloodOxygenPct: number; carbonDioxideLoad?: number; coolantHeat?: number }) {
  const bounded = (v: number | undefined, fallback: number, max: number) =>
    v !== undefined && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : fallback;
  let oxygen = bounded(previous?.bloodOxygenPct, 98.5, 100);
  let load = bounded(previous?.carbonDioxideLoad, 1, 2);
  let heat = bounded(previous?.coolantHeat, 0.2, 1);
  return (plan: RespiratoryPlan, dt: number, rate: number, depth: number, effort: number) => {
    dt = bounded(dt, 0, 600);
    rate = bounded(rate, 14, 100);
    depth = bounded(depth, 1, 4);
    effort = bounded(effort, 0, 1);
    const capacity = { biological: 1, augmented: 1.25, bionic: 1.4, radiator: 1.5, branchial: 1.1, foliar: 0.95, diffuse: 0.9, none: 0 }[
      plan.exchange
    ];
    const flow = { biological: 1, cyber: 1.12, fusion: 1.18, nucleus: 1, none: 0 }[plan.pump];
    const demand = 1 + 1.6 * effort;
    const ventilation = plan.exchange === 'diffuse' ? 1.2 + effort : Math.max(0, (rate / 14) * depth);
    const supply = Math.min(ventilation * capacity, flow * (1.25 + 1.5 * effort));
    const deficit = Math.max(0, 1 - supply / demand);
    const change = (v: number, target: number, tau: number) => v + (target - v) * -Math.expm1(-Math.max(0, dt) / tau);
    if (plan.medium === 'coolant') {
      heat = change(heat, 0.2 + 0.32 * effort + 0.45 * deficit, 7);
    } else if (plan.medium !== 'none') {
      oxygen = change(oxygen, 98.5 - 12 * deficit, deficit > 0.1 ? 7 : 4);
      load = change(load, Math.min(2, demand / Math.max(0.1, supply)), 5);
    }
    return { oxygen, load, heat };
  };
}

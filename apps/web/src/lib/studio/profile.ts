// Opt-in, in-memory totals only. No property values, labels, images or game identifiers.
type Stat = { count: number; total: number; max: number; last: number };
const counters: Record<string, Stat> = {};
export const profiling = typeof location !== 'undefined' && new URLSearchParams(location.search).has('studioProfile');
const idle = () => {};
export function measure(name: string) {
  if (!profiling) return idle;
  const start = performance.now();
  return () => {
    const ms = performance.now() - start;
    const stat = (counters[name] ??= { count: 0, total: 0, max: 0, last: 0 });
    stat.count++;
    stat.total += ms;
    stat.max = Math.max(stat.max, ms);
    stat.last = ms;
  };
}
export function timed<T>(name: string, fn: () => T) {
  const end = measure(name);
  try {
    return fn();
  } finally {
    end();
  }
}
export function profileUploads(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  if (!profiling) return;
  // Measure JS submission cost. GPU execution can finish asynchronously.
  for (const k of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texStorage2D']) {
    const host = gl as unknown as Record<string, (...args: unknown[]) => unknown>;
    const original = host[k];
    if (original) host[k] = (...args) => timed('upload calls', () => original.apply(gl, args));
  }
}
export const report = () => JSON.parse(JSON.stringify(counters));
if (profiling)
  Object.assign(globalThis, {
    __studioProfile: {
      report,
      reset: () => {
        for (const k in counters) delete counters[k];
      },
    },
  });

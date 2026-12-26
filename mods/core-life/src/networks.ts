// Things that reach people through a net of lines: electricity now, water and drains the same way. A net is points and
// the lines between them. What gives and what takes is joined up wherever a line still holds; when there isn't enough
// to go round, whoever matters least goes without first. Knows nothing about what it is that flows.

export interface NetPoint {
  id: string;
  /** How much it can put in. */
  gives?: number;
  /** How much it draws. */
  takes?: number;
  /** Who is left without last when it runs short: higher is later. */
  matters?: number;
}
export interface NetLine {
  id: string;
  a: string;
  b: string;
}
export interface Flow {
  /** Every point that draws something: whether it gets it, and if not, whether nothing reaches it or there was too little. */
  fed: Record<string, 'yes' | 'cut' | 'short'>;
  /** What each point that gives puts in. */
  used: Record<string, number>;
}

/** The points each one is joined to, itself included, with whatever is in `broken` (points or lines) taken out. */
export function joinedUp(points: readonly NetPoint[], lines: readonly NetLine[], broken: ReadonlySet<string>): string[][] {
  const head = new Map(points.filter((p) => !broken.has(p.id)).map((p) => [p.id, p.id]));
  const top = (id: string): string => {
    let at = id;
    while (head.get(at) !== at) at = head.get(at)!;
    return at;
  };
  for (const l of lines) if (!broken.has(l.id) && head.has(l.a) && head.has(l.b)) head.set(top(l.a), top(l.b));
  const groups = new Map<string, string[]>();
  for (const id of head.keys()) groups.set(top(id), [...(groups.get(top(id)) ?? []), id]);
  return [...groups.values()];
}

/** Who gets what. Points earlier in the list give first. */
export function flowOf(points: readonly NetPoint[], lines: readonly NetLine[], broken: ReadonlySet<string> = new Set()): Flow {
  const flow: Flow = { fed: {}, used: {} };
  for (const p of points) {
    if (p.takes) flow.fed[p.id] = 'cut';
    if (p.gives !== undefined) flow.used[p.id] = 0;
  }
  const byId = new Map(points.map((p) => [p.id, p]));
  const order = new Map(points.map((p, i) => [p.id, i]));
  for (const group of joinedUp(points, lines, broken)) {
    const all = group.sort((a, b) => order.get(a)! - order.get(b)!).map((id) => byId.get(id)!);
    const givers = all.filter((p) => p.gives);
    let left = givers.reduce((n, p) => n + p.gives!, 0);
    if (left <= 0) continue;
    let drawn = 0;
    const takers = all.filter((p) => p.takes);
    for (const p of [...takers].sort((a, b) => (b.matters ?? 0) - (a.matters ?? 0) || order.get(a.id)! - order.get(b.id)!)) {
      const enough = p.takes! <= left + 1e-9;
      flow.fed[p.id] = enough ? 'yes' : 'short';
      if (!enough) continue;
      left -= p.takes!;
      drawn += p.takes!;
    }
    for (const p of givers) {
      const put = Math.min(p.gives!, drawn);
      flow.used[p.id] = put;
      drawn -= put;
    }
  }
  return flow;
}

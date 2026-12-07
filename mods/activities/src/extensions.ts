import { SLOTS, type Game, type ModApi, type ModDefinition, type Panel } from '@lifesim/engine';
import { runInput, type Extension } from './extension-vm';
export { readExtension, type Extension } from './extension-vm';
type Run = { id: string; version: string; instance: string; participants: string[]; registers: number[]; inputs: number[]; outcome: number | null };
const FLAG = 'activities.extension';
const current = (g: Game) => g.world.flags[FLAG] as Run | undefined;
const definition = (g: Game, r: Run) => {
  const d = g.content.customRegistry<Extension>('code-activities')?.get(r.id);
  return d?.version === r.version ? d : undefined;
};
export function extensionMod(d: Extension): ModDefinition {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    version: d.version,
    author: d.author,
    requires: { activities: '^1.0.0' },
    setup(api) {
      api.registry<Extension>('code-activities').add(d);
      api.action({
        id: d.id + '.start',
        label: d.name,
        category: 'Games',
        minutes: 0,
        visible: (c) => !!c.actor.isPlayer && d.venues.some((t) => c.place.tags.includes(t)),
        available: (c) => !current(c.game) || 'Finish your current activity first.',
        perform: (c) => {
          const run: Run = {
            id: d.id,
            version: d.version,
            instance: 'extension-' + c.game.log.length,
            participants: [c.actor.id, 'local-second-seat'],
            registers: d.registers.map((r) => r.initial),
            inputs: [],
            outcome: null,
          };
          c.game.setFlag(undefined, FLAG, run);
        },
      });
    },
  };
}
export function registerExtensions(api: ModApi) {
  api.defineRegistry<Extension>('code-activities');
  api.action({
    id: 'activities.extension-input',
    category: 'Games',
    label: (c) => c.variant!.label!,
    listed: false,
    minutes: 0,
    visible: (c) => !!c.actor.isPlayer && !!current(c.game),
    variants(c) {
      const r = current(c.game)!,
        d = definition(c.game, r),
        suffix = '-' + r.instance + '-' + r.inputs.length;
      return [
        ...(d && r.outcome === null ? d.inputs.map((label, i) => ({ key: 'input-' + i + suffix, label, data: { input: i } })) : []),
        { key: 'leave' + suffix, label: 'Return to your day' },
      ];
    },
    perform(c) {
      const g = c.game,
        r = current(g)!,
        d = definition(g, r);
      if (c.variant!.key.startsWith('leave') || !d) {
        g.setFlag(undefined, FLAG, null);
        return;
      }
      const input = (c.variant!.data as { input: number }).input;
      try {
        if (r.inputs.length >= 512) throw Error('Session input budget exceeded.');
        const result = runInput(d, r.registers, input);
        const next = { ...r, inputs: [...r.inputs, input], registers: result.state, outcome: result.outcome };
        g.setFlag(undefined, FLAG, next);
        if (result.outcome !== null) {
          const end = d.outcomes[result.outcome]!;
          g.narrate(end.label, 'scene', undefined, { tag: 'custom-activity' });
          g.addStats(r.participants[0]!, {
            'need.fun': end.fun,
            'attribute.intelligence': next.inputs.length >= 3 && g.content.stats.has('attribute.intelligence') ? 0.04 : 0,
          });
        }
      } catch (error) {
        g.setFlag(undefined, FLAG, null);
        g.narrate(d.name + ' stopped. ' + (error as Error).message + ' You return to your day.', 'warn');
      }
    },
  });
  api.gate({
    id: 'activities.in-extension',
    check: (c, o) =>
      !c.actor.isPlayer || !current(c.game) || o.actionId === 'activities.extension-input' || 'Return from your current activity first.',
  });
  api.panel({
    id: 'activities.extension',
    slot: SLOTS.dialog,
    open: (g) => !!current(g),
    render(g): Panel | null {
      const r = current(g);
      if (!r) return null;
      const d = definition(g, r);
      const opts = g.options(g.player.id, { action: 'activities.extension-input' });
      return {
        title: d?.name ?? 'Extension unavailable',
        blocks: [
          {
            type: 'text',
            text: d
              ? r.outcome === null
                ? d.description
                : d.outcomes[r.outcome]!.label
              : 'Install ' + r.id + ' ' + r.version + ' to continue, or return to your day.',
          },
          {
            type: 'rows',
            rows: d ? d.registers.map((reg, i) => ({ label: reg.label, value: reg.values?.[r.registers[i]!] ?? String(r.registers[i]) })) : [],
          },
          { type: 'actions', actions: opts.map((o) => ({ key: o.key, label: o.label, enabled: o.enabled })) },
        ],
      };
    },
  });
}

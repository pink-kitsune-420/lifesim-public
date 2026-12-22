import { SECTIONS, sectionOrder } from './sections';
import { wardrobeFor } from './wardrobe';
import { createTransport } from './transport.svelte';
import { captureKey } from './appearance';
import { getContext, setContext, onDestroy, untrack } from 'svelte';
import { type AnatomyModExtension, type RigPalette } from '@lifesim/bundled';
import { onOuterwearChange, outerwearPathsOf, BODY_PRESET_VALUES } from '@lifesim/bundled';
import { independentLook, frameFor, preserveDefaults, editFields, type Fields, type Look } from '../body-shape';
import { characterRegistry, project, applyPatch, resolvedShape, prefix, type Source } from './character';
import { StudioDocument, difference } from './document';
import { type Value, type Patch, type RendererMode } from './registry';
import { measure } from './profile';

const key = Symbol('Studio');
export function useStudio() {
  return getContext<ReturnType<typeof createStudio>>(key);
}
export function createStudio(
  source: () => Source,
  palette: () => RigPalette,
  extensions: () => AnatomyModExtension[],
  write: (s: Source, ids: string[]) => void,
  live = false,
  alternateHistory?: () => StudioDocument | undefined,
) {
  const start = untrack(source);
  const initial: Source = { look: { ...start.look }, fields: { ...start.fields }, traits: { ...start.traits } };
  const baseline = untrack(() => resolvedShape(initial, palette()));
  const shape = $derived(resolvedShape(source(), palette()));
  let providers = untrack(extensions);
  let paths = $state.raw(outerwearPathsOf());
  let registered = untrack(() => paths);
  onDestroy(
    onOuterwearChange(() => {
      paths = outerwearPathsOf();
    }),
  );
  function open(input: Source) {
    const registry = characterRegistry(providers);
    return new StudioDocument(registry, project(registry, input), { measure }, project(registry, initial));
  }
  let doc = $state.raw(untrack(() => open(initial)));
  // Editor-only state outlives a tab or Wizard step, never a session.
  const view = $state({
    floorStyle: '',
    search: '',
    category: '',
    mode: 'Basic',
    stage: false,
    target: '',
    renderer: '3d' as RendererMode,
  });
  const track = createTransport(
    () => doc,
    (label) => captureKey(label, doc.registry, source(), palette(), providers),
    run,
    safe,
  );
  const groups = $derived.by(() => {
    // Every section is listed, even without registry properties: each has an editor page.
    const counts = new Map<string, number>(SECTIONS.map((x) => [x.label, 0]));
    for (const d of doc.registry.list()) if (d.level !== 'developer') counts.set(d.category, (counts.get(d.category) ?? 0) + 1);
    return [...counts]
      .sort(([a], [b]) => sectionOrder(a) - sectionOrder(b) || (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, count]) => ({ name, count }));
  });
  let tick = $state(0);
  let error = $state('');
  let syncing = false;
  let skipNextPreSync = false;
  let pointer: number | undefined;
  let abortSurface: (() => void) | undefined;
  let rollbackInput: (() => void) | undefined;
  let pause = () => {};
  let finishReactive: (() => void) | undefined;
  function subscribe() {
    doc.subscribe((change) => {
      tick++;
      // A programmatic cancel can occur before the first DOM flush. The
      // range itself has still moved even if the derived value is unchanged.
      if (change.phase === 'cancel' || change.phase === 'commit') track.endScrub(change.phase === 'cancel');
      if (change.phase === 'cancel') {
        rollbackInput?.();
        track.stopped();
      }
      if (change.phase !== 'preview') rollbackInput = undefined;
      if (syncing || !change.ids.length) return;
      const now = source(),
        r = doc.registry;
      const patch: Patch = {};
      for (const id of change.ids) patch[id] = doc.current[id];
      const observed = project(r, now);
      const changed = change.ids.filter((k) => observed[k] !== patch[k]);
      if (changed.length) {
        finishReactive?.();
        finishReactive = measure('reactive propagation');
        skipNextPreSync = true;
        write(applyPatch(now, patch), changed);
      }
    });
  }
  untrack(subscribe);
  function safe(fn: () => void) {
    error = '';
    try {
      fn();
    } catch (e) {
      abortSurface?.();
      if (doc.pending) {
        pointer = undefined;
        doc.cancel();
      }
      error = e instanceof Error ? e.message : 'Invalid edit';
    }
  }
  // Bridge existing guided choices and swatches. A synchronous group of changes is one command.
  $effect.pre(() => {
    const activePaths = paths;
    const next = extensions(),
      s = source();
    const look = { ...s.look },
      fields = { ...s.fields },
      traits = { ...s.traits };
    untrack(() => {
      if (registered !== activePaths || next.length !== providers.length || next.some((v, i) => v !== providers[i])) {
        abortSurface?.();
        pause();
        track.finish();
        doc.cancel();
        registered = activePaths;
        providers = next;
        const registry = characterRegistry(providers);
        doc = doc.rebind(registry, project(registry, source()), project(registry, initial));
        subscribe();
        pointer = undefined;
        tick++;
        return;
      }
      if (skipNextPreSync) {
        skipNextPreSync = false;
        return;
      }
      const values = project(doc.registry, { look, fields, traits });
      const ids = difference(doc.current, values);
      if (!ids.length) return;
      // A legacy guided edit during playback wins only for the fields
      // it actually changed. Restore the other temporary samples first.
      const interrupted = !!track.preview;
      if (interrupted) {
        pause();
        track.finish();
      }
      // Cancellation projected the baseline back to the source. Replay the
      // manual fields even if they also belonged to the temporary frame.
      syncing = !interrupted;
      try {
        safe(() =>
          doc.setMany(
            Object.fromEntries(ids.map((id) => [id, values[id]])),
            ids.length === 1 ? doc.registry.get(ids[0]!)!.label : 'Change appearance',
          ),
        );
        if (syncing && error) {
          // Guided controls may already have written the incoming candidate.
          // Restore all rejected fields together, including implicit values.
          write(applyPatch(s, Object.fromEntries(ids.map((id) => [id, doc.current[id]]))), ids);
        }
      } finally {
        syncing = false;
      }
    });
  });
  $effect(() => {
    tick;
    untrack(() => {
      finishReactive?.();
      finishReactive = undefined;
    });
  });
  function run(fn: (d: StudioDocument) => void) {
    abortSurface?.();
    pause();
    track.finish();
    safe(() => {
      doc.commit();
      pointer = undefined;
      fn(doc);
      tick++;
    });
  }
  function edit(id: string, v: Value) {
    const end = measure('input');
    pause();
    track.finish();
    doc.selection = new Set([id]);
    safe(() => {
      const d = doc.registry.get(id);
      if (!d) throw Error('Control unavailable');
      if (live || id.startsWith(prefix) || d.type === 'number' || d.type === 'boolean' || d.control === 'text') doc.set(id, v);
      else {
        doc.registry.check(id, v, (k) => doc.read(k));
        const { look, fields } = source();
        const next = editFields(providers, fields, { ...fields, [id]: v }, palette(), look);
        apply(next.look, next.values, d.label);
      }
    });
    end();
  }
  function editBatch(patch: Fields, label = 'Apply preset') {
    pause();
    track.finish();
    safe(() => {
      for (const [id, v] of Object.entries(patch)) doc.registry.check(id, v, (k) => doc.read(k));
      const { look, fields } = source();
      const next = editFields(providers, fields, { ...fields, ...patch }, palette(), look);
      // Shape steps supply defaults. An explicit preset choice takes priority.
      apply(next.look, { ...next.values, ...patch }, label);
    });
  }
  function apply(look: Look, fields: Fields, label = 'Apply look', automatic = false) {
    if (automatic && doc.pending) return;
    const s = source();
    const values = project(doc.registry, { ...s, look: { ...s.look, ...look }, fields });
    const ids = difference(doc.current, values);
    if (!ids.length) return;
    doc.setMany(Object.fromEntries(ids.map((id) => [id, values[id]])), label, !automatic);
  }
  function begin(id: string, event: PointerEvent, interrupt?: () => void) {
    if (live || !event.isPrimary || event.button !== 0) return;
    run((d) => {
      d.begin(d.registry.get(id)?.label ?? 'Blend looks');
      if (id === 'timeline') track.beginScrub();
      pointer = event.pointerId;
      abortSurface = interrupt;
      const el = event.currentTarget;
      if (el instanceof HTMLInputElement) {
        const before = el.value;
        rollbackInput = () => {
          el.value = before;
        };
      }
      d.selection = new Set([id]);
    });
  }
  function selectSurface(id: string) {
    if (view.target) doc.selection.delete(view.target);
    view.target = id;
    if (id) {
      doc.selection = new Set([id]);
      view.category = doc.registry.get(id)?.category ?? '';
      view.mode = 'Basic';
      view.search = '';
    }
    tick++;
  }
  function endSurface(id: number, abort: boolean) {
    if (pointer !== id) return;
    abortSurface = undefined;
    pointer = undefined;
    safe(() => (abort ? doc.cancel() : doc.commit()));
  }
  function end(event?: PointerEvent) {
    if (pointer === undefined) return;
    if (abortSurface) {
      if (!event || event.pointerId === pointer) abortSurface();
      return;
    }
    endSurface(event?.pointerId ?? pointer, event?.type === 'pointercancel');
  }
  function keyboard(e: KeyboardEvent) {
    if (e.defaultPrevented || e.altKey) return;
    const alternate = alternateHistory?.();
    if (e.key === 'Escape' && alternate) {
      if (alternate.pending) {
        e.preventDefault();
        e.stopImmediatePropagation();
        alternate.cancel();
      }
      return;
    }
    if (e.key === 'Escape' && doc.pending) {
      e.preventDefault();
      e.stopImmediatePropagation();
      abortSurface?.();
      pointer = undefined;
      pause();
      doc.cancel();
      return;
    }
    if (
      !(e.ctrlKey || e.metaKey) ||
      (e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.matches('textarea,input:not([type=range]):not([type=checkbox]):not([type=radio])')))
    )
      return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault();
    if (alternate) {
      if (k === 'y' || e.shiftKey) alternate.redo();
      else alternate.undo();
      return;
    }
    run((d) => (k === 'y' || e.shiftKey ? d.redo() : d.undo()));
  }
  const blur = () => end();
  $effect(() => {
    if (live) return;
    window.addEventListener('keydown', keyboard, true);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', keyboard, true);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', blur);
    };
  });
  onDestroy(() => {
    track.pause();
    doc.dispose();
  });
  // Guided choices that change several appearance fields submit a single candidate.
  function choose(label: string, look: Look, traits: Record<string, string> = {}, fields?: Fields) {
    run((d) => {
      const s = source();
      const next = project(d.registry, { look: { ...s.look, ...look }, traits: { ...s.traits, ...traits }, fields: fields ?? s.fields });
      const ids = difference(d.current, next);
      d.setMany(Object.fromEntries(ids.map((id) => [id, next[id]])), label);
    });
  }
  function bodyPreset(id: string, profile?: string, extra: Look = {}) {
    const dims = BODY_PRESET_VALUES[id];
    if (!dims) return;
    const bodyFrame = ['curvy', 'petite'].includes(id) ? 'feminine' : ['broad', 'athletic'].includes(id) ? 'masculine' : 'androgynous';
    const base = { bodyPreset: id, ...dims, frameBlendPct: frameFor(bodyFrame) };
    if (profile !== undefined) chestProfile(profile, { ...base, ...extra }, bodyFrame);
    else choose('Apply body preset', { ...base, ...extra }, { bodyFrame });
  }
  function chestProfile(style: string, extra: Look = {}, bodyFrame?: string) {
    const chestStyle = ['developed', 'balanced', 'subtle', 'bound', 'post-top'].includes(style) ? style : 'flat';
    const chestTrait = chestStyle === 'bound' ? 'bound-compressed' : chestStyle === 'post-top' ? 'post-top-surgery' : chestStyle;
    const s = source(),
      pal = palette();
    const preserved = { ...preserveDefaults(providers, s.fields, pal) };
    for (const k of Object.keys(preserved)) {
      if (k === 'chestProportion' || k.endsWith(':chestProportion')) delete preserved[k];
    }
    choose(
      bodyFrame ? 'Randomize appearance' : 'Change chest profile',
      { ...independentLook(s.look, pal), chestStyle, chestContourPct: undefined, ...extra },
      bodyFrame ? { bodyFrame, chestTrait } : { chestTrait },
      preserved,
    );
  }
  const wardrobe = $derived.by(() => {
    doc.registry;
    return wardrobeFor(providers);
  });
  const studio = {
    get paths() {
      return paths;
    },
    get wardrobe() {
      return wardrobe;
    },
    view,
    setRenderer(mode: RendererMode) {
      if (view.renderer !== mode) view.renderer = mode;
    },
    choose,
    bodyPreset,
    chestProfile,
    get groups() {
      return groups;
    },
    track,
    report(message: string) {
      error = message;
    },
    get doc() {
      tick;
      return doc;
    },
    get registry() {
      return doc.registry;
    },
    get error() {
      return error;
    },
    run,
    begin,
    selectSurface,
    ownsGesture(id: number) {
      return pointer === id && !!doc.pending;
    },
    previewSurface(id: string, v: number | undefined) {
      const stop = measure('input');
      safe(() => doc.preview({ [id]: v }));
      stop();
    },
    endSurface,
    edit,
    editBatch,
    apply,
    renderer(id: string) {
      const owner = doc.registry.get(id)?.owner;
      return providers.find((ext) => ext.id === owner)?.fields.find((f) => owner + ':' + f.key === id)?.studio?.render;
    },
    onManual(fn: () => void) {
      pause = fn;
      return () => {
        pause = () => {};
      };
    },
    original(id: string) {
      return doc.original[id] ?? baseline[id] ?? initial.fields[id.split(':')[1]!] ?? doc.registry.get(id)?.default;
    },
    value(id: string) {
      tick;
      return doc.current[id] ?? (id.startsWith(prefix) ? shape[id] : source().fields[id.split(':')[1]!]) ?? doc.registry.get(id)?.default;
    },
    modified(id: string) {
      tick;
      return doc.original[id] !== doc.current[id];
    },
    get extensions() {
      void tick;
      return providers;
    },
  };
  setContext(key, studio);
  return studio;
}

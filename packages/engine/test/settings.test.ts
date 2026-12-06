import { describe, expect, it } from 'vitest';
import { checkSetting, loadMods, resolveSettings, type ModDefinition, type SettingDef, type SettingsStore } from '../src';

const DEFS: SettingDef[] = [
  { id: 'endpoint', label: 'Endpoint', type: 'url', default: 'http://127.0.0.1:8080/v1' },
  { id: 'model', label: 'Model', type: 'string', default: '', maxLength: 80 },
  { id: 'enabled', label: 'Enabled', type: 'boolean', default: true },
  { id: 'timeout', label: 'Timeout (s)', type: 'number', default: 30, min: 1, max: 120, integer: true },
  {
    id: 'size',
    label: 'Model size',
    type: 'select',
    default: '9b',
    options: [
      { value: '4b', label: '4B' },
      { value: '9b', label: '9B' },
    ],
  },
];
const def = (id: string) => DEFS.find((d) => d.id === id)!;

describe('checkSetting', () => {
  it('accepts good values and normalizes them', () => {
    expect(checkSetting(def('endpoint'), ' http://localhost:8080/v1/ ')).toEqual({ ok: true, value: 'http://localhost:8080/v1' });
    expect(checkSetting(def('timeout'), '45')).toEqual({ ok: true, value: 45 });
    expect(checkSetting(def('enabled'), false)).toEqual({ ok: true, value: false });
    expect(checkSetting(def('size'), '4b')).toEqual({ ok: true, value: '4b' });
  });

  it('rejects each kind of bad value with a reason', () => {
    const bad: [string, unknown, RegExp][] = [
      ['endpoint', 'javascript:alert(1)', /http/],
      ['endpoint', 'not a url', /URL/],
      ['endpoint', 42, /text/],
      ['timeout', 'soon', /number/],
      ['timeout', 0, /at least 1/],
      ['timeout', 500, /at most 120/],
      ['timeout', 2.5, /whole/],
      ['enabled', 'yes', /on or off/],
      ['size', '70b', /one of/],
      ['model', 'x'.repeat(81), /80/],
    ];
    for (const [id, value, reason] of bad) {
      const r = checkSetting(def(id), value);
      expect(r.ok, `${id}=${String(value)}`).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(reason);
    }
  });

  it('runs a custom validator after the type check', () => {
    const d: SettingDef = { id: 'n', label: 'N', type: 'string', default: 'a', validate: (v) => (v === 'b' ? 'Not b.' : null) };
    expect(checkSetting(d, 'b')).toEqual({ ok: false, reason: 'Not b.' });
    expect(checkSetting(d, 'c')).toEqual({ ok: true, value: 'c' });
  });
});

describe('resolveSettings', () => {
  it('fills defaults, keeps good values, drops bad ones with a problem, ignores unknown keys', () => {
    const { values, problems } = resolveSettings(DEFS, { timeout: 60, size: '70b', stray: 1 });
    expect(values).toEqual({ endpoint: 'http://127.0.0.1:8080/v1', model: '', enabled: true, timeout: 60, size: '9b' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/Model size/);
  });
});

describe('mod settings in setup', () => {
  const seen: Record<string, unknown>[] = [];
  const mod: ModDefinition = {
    id: 'talker',
    name: 'Talker',
    version: '1.0.0',
    settings: DEFS,
    setup(api) {
      seen.push({ endpoint: api.setting('endpoint'), timeout: api.setting<number>('timeout'), enabled: api.setting('enabled') });
    },
  };

  it('a mod reads its settings in setup, and they survive a reload of the store', () => {
    seen.length = 0;
    const store: SettingsStore = { talker: { endpoint: 'http://localhost:9000/v1', timeout: 12 } };
    const first = loadMods([mod], ['talker'], { settings: store });
    expect(first.content.problems).toEqual([]);
    // "Reload": the store goes through JSON (localStorage) and the mods load again.
    const reloaded = JSON.parse(JSON.stringify(store)) as SettingsStore;
    const second = loadMods([mod], ['talker'], { settings: reloaded });
    expect(seen).toEqual([
      { endpoint: 'http://localhost:9000/v1', timeout: 12, enabled: true },
      { endpoint: 'http://localhost:9000/v1', timeout: 12, enabled: true },
    ]);
    expect(second.content.settings('talker')).toMatchObject({ endpoint: 'http://localhost:9000/v1', timeout: 12 });
    expect(second.content.settingDefs('talker').map((d) => d.id)).toEqual(DEFS.map((d) => d.id));
  });

  it('a bad stored value never reaches setup: the default is used and a warning explains why', () => {
    seen.length = 0;
    const { content } = loadMods([mod], ['talker'], { settings: { talker: { endpoint: 'file:///etc/passwd', timeout: 'x' } } });
    expect(seen[0]).toMatchObject({ endpoint: 'http://127.0.0.1:8080/v1', timeout: 30 });
    expect(content.problems.map((p) => [p.kind, p.severity])).toEqual([
      ['bad-setting', 'warning'],
      ['bad-setting', 'warning'],
    ]);
    expect(content.problems[0]!.message).toMatch(/Talker.*Endpoint/);
  });

  it('reading an undeclared setting fails the mod setup visibly', () => {
    const sloppy: ModDefinition = { id: 'sloppy', name: 'Sloppy', version: '1.0.0', setup: (api) => void api.setting('nope') };
    const { content } = loadMods([sloppy], ['sloppy']);
    expect(content.problems[0]).toMatchObject({ kind: 'setup-failed' });
    expect(content.problems[0]!.message).toMatch(/nope/);
  });

  it('duplicate setting ids are a setup error', () => {
    const dup: ModDefinition = { id: 'dup', name: 'Dup', version: '1.0.0', settings: [DEFS[0]!, DEFS[0]!], setup() {} };
    expect(loadMods([dup], ['dup']).content.problems[0]).toMatchObject({ kind: 'setup-failed' });
  });
});

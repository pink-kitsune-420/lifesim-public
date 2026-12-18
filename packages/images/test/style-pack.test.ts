import { describe, expect, it } from 'vitest';
import { fromSetting, moduleFrom, packSetting, readStylePack, styleLibrary } from '../src/style-pack';
describe('portable style packs', () => {
  it('round trips the shared settings and the studio finish for all ten looks', () => {
    const looks = styleLibrary();
    expect(new Set(looks.map((p) => p.label)).size).toBe(10);
    for (const p of looks) {
      expect(readStylePack(JSON.parse(JSON.stringify(p)))).toEqual(p);
      expect(fromSetting(packSetting(p))).toEqual({ ...p, finish: looks[0]!.finish });
    }
  });
  it('keeps the original grid for old arcade scenes and saves finer finishes', () => {
    const arcade = styleLibrary().find((style) => style.label === 'Pocket Arcade')!;
    expect(arcade.finish.pixelSize).toBe(2);
    const old = JSON.parse(JSON.stringify(arcade));
    delete old.finish.pixelSize;
    expect(readStylePack(old).finish.pixelSize).toBe(4);
    for (const pixelSize of [1, 2, 3, 4]) {
      expect(readStylePack({ ...arcade, finish: { ...arcade.finish, pixelSize } }).finish.pixelSize).toBe(pixelSize);
    }
    for (const pixelSize of [null, 0, 1.5, 5, '2']) {
      expect(() => readStylePack({ ...arcade, finish: { ...arcade.finish, pixelSize } })).toThrow();
    }
  });
  it('copies only the requested group without mutating the library', () => {
    const [base, , cel] = styleLibrary();
    const mixed = structuredClone(base!);
    moduleFrom(mixed, 'Hair', cel!);
    expect(mixed.render.hairSheen).toBe(cel!.render.hairSheen);
    expect(mixed.render.line).toBe(base!.render.line);
    expect(mixed.render.eyeScale).toBe(base!.render.eyeScale);
    expect(mixed.finish).toEqual(base!.finish);
    expect(mixed.ai).toEqual(base!.ai);
    expect(base).toEqual(styleLibrary()[0]);
  });
  it('rejects invalid effects and values, reconstructs only recognized data', () => {
    const p = styleLibrary()[0]!;
    for (const v of [
      null,
      {},
      { ...p, render: { ...p.render, line: 100 } },
      { ...p, finish: { ...p.finish, paper: 'url(script)' } },
      { ...p, finish: { ...p.finish, technique: 'script' } },
      { ...p, ai: { ...p.ai, positive: 'a'.repeat(401) } },
    ])
      expect(() => readStylePack(v)).toThrow();
    expect(readStylePack({ ...p, token: 'secret', ai: { ...p.ai, endpoint: 'private' }, render: { ...p.render, script: 'unknown' } })).toEqual(p);
  });
});

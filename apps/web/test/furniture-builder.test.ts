import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BUILTIN_FURNITURE as book,
  checkDesign,
  designSize,
  designUses,
  furnitureBook,
  packToMod,
  readFurnitureDesign,
  type FurnitureDesign,
} from '@lifesim/bundled';
import {
  addPart,
  copyOf,
  designFromProp,
  designOfRecord,
  duplicatePart,
  edit,
  findPart,
  libraryDraft,
  redo,
  removePart,
  settle,
  snapPart,
  startEdits,
  toggleUse,
  turnPart,
  undo,
  updatePart,
  useKinds,
} from '../src/lib/creator/furniture-edit';
import { designFromReply, draftFromWords } from '../src/lib/creator/furniture-draft';
import { exportFurniture, furnitureFile, furnitureModel, furniturePack } from '../src/lib/creator/furniture-files';
import { importCreatorFile } from '../src/lib/creator/creator-bundle';
import { creatorLibrary } from '../src/lib/creator/creator-library';

beforeAll(() => {
  if (typeof globalThis.FileReader === 'undefined') {
    class NodeFileReader {
      result: ArrayBuffer | string | null = null;
      onloadend: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            this.result = buf;
            this.onloadend?.();
          })
          .catch((err) => this.onerror?.(err));
      }
      readAsDataURL(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            const b64 = Buffer.from(buf).toString('base64');
            this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
            this.onloadend?.();
          })
          .catch((err) => this.onerror?.(err));
      }
    }
    (globalThis as unknown as { FileReader: typeof NodeFileReader }).FileReader = NodeFileReader;
  }
});

const starter = (id: string): FurnitureDesign => copyOf(book.starters().find((s) => s.id === id)!.design);
const whole = (d: FurnitureDesign) => readFurnitureDesign(JSON.parse(JSON.stringify(d)), book);

describe('building furniture', () => {
  it('adds every kind of part to every starting point and stays a proper design', () => {
    for (const s of book.starters())
      for (const p of book.parts()) {
        const made = addPart(s.design, book, p.id)!;
        expect(made.design.parts, `${p.id} on ${s.id}`).toHaveLength(s.design.parts.length + 1);
        expect(whole(made.design), `${p.id} on ${s.id}`).toEqual({ design: made.design, notes: [] });
      }
  });
  it('puts legs under what has none, and a back where one sits', () => {
    const seat = removePart(removePart(removePart(starter('chair'), book, 'p1'), book, 'p3'), book, 'p4');
    const onFloor = updatePart(seat, book, 'p2', { y: 0 });
    const legged = addPart(onFloor, book, 'legs')!.design;
    expect(findPart(legged, 'p2')!.y).toBeCloseTo(0.4);
    const backed = addPart(legged, book, 'backrest')!;
    expect(findPart(backed.design, backed.part)!.y).toBeCloseTo(0.435);
    expect(checkDesign(backed.design, book)).toEqual([]);
  });
  it('turns, copies, clamps and keeps the last part', () => {
    const d = starter('table');
    const turned = turnPart(d, book, 'p3');
    expect(findPart(turned, 'p3')).toMatchObject({ w: 0.85, d: 1.5, turns: 1 });
    expect(turnPart(turnPart(turnPart(turned, book, 'p3'), book, 'p3'), book, 'p3')).toEqual(d);
    expect(duplicatePart(d, book, 'p3')!.part).toBe('p4');
    expect(findPart(updatePart(d, book, 'p3', { w: 99, y: -4, x: NaN }), 'p3')).toMatchObject({ w: 6, y: 0, x: 0 });
    const one = starter('bookcase');
    expect(removePart(one, book, 'p1')).toBe(one);
  });
  it('snaps to edges, middles and tops of other parts', () => {
    const d = starter('table');
    expect(snapPart(d, 'p3', { x: 0.021 }).x).toBe(0);
    expect(snapPart(d, 'p3', { y: 0.72 }).y).toBe(0.71);
    expect(snapPart(d, 'p3', { x: 0.333 }).x).toBe(0.33);
  });
  it('lets one say what it is for, which then follows the parts', () => {
    const table = toggleUse(starter('table'), book, 'sit');
    expect(useKinds(table, book)).toEqual(['surface', 'sit']);
    const lower = updatePart(table, book, 'p3', { y: 0.4 });
    expect(designUses(lower, book).every((u) => Math.abs(u.y - 0.435) < 1e-6)).toBe(true);
    expect(toggleUse(table, book, 'sit').uses).toBeUndefined();
    expect(toggleUse(starter('chair'), book, 'sit').uses).toEqual([]);
    // Ones placed by hand stay.
    const own = { ...table, uses: [{ kind: 'sit' as const, x: 0.3, y: 0.5, z: 0, w: 0.4, d: 0.4 }] };
    expect(updatePart(own, book, 'p3', { y: 0.4 }).uses).toBe(own.uses);
  });
  it('undoes and redoes, with one drag as one step', () => {
    const d = starter('stool');
    let e = startEdits(d);
    for (const x of [0.1, 0.2, 0.3]) e = edit(e, updatePart(e.now, book, 'p2', { x }), 'move:p2');
    expect(e.past).toHaveLength(1);
    e = edit(settle(e), updatePart(e.now, book, 'p2', { x: 0.5 }), 'move:p2');
    expect(findPart(undo(e).now, 'p2')!.x).toBe(0.3);
    expect(undo(undo(e)).now).toBe(d);
    expect(redo(redo(undo(undo(e)))).now).toEqual(e.now);
  });
  it('opens props of the older kind with their colour, size and posture', () => {
    const d = designOfRecord({
      kind: 'prop',
      name: 'Red sofa',
      payload: { baseCatalogId: 'sofa', category: 'furniture', posture: 'sit', scale: 1.5, colorHex: '#aa1122' },
    })!;
    expect(d.name).toBe('Red sofa');
    expect(d.slots.main!.color).toBe('#aa1122');
    expect(designSize(d, book).w).toBeCloseTo(3.15);
    expect(useKinds(d, book)).toEqual(['sit']);
    expect(designFromProp('nothing')).toBeNull();
    expect(designOfRecord({ kind: 'prop', name: 'x', customSlotKey: 'prop:x', payload: { baseCatalogId: 'sofa' } })).toBeNull();
  });
});

describe('furniture from words', () => {
  const draft = (words: string) => draftFromWords(words, book)!.design;
  it('picks, sizes and colours a starting point', () => {
    const bench = draft('low oak bench, 140 cm');
    expect(bench.slots.wood).toMatchObject({ material: 'wood', color: '#b58a58' });
    expect(designSize(bench, book).w).toBeCloseTo(1.4, 2);
    expect(designSize(bench, book).h).toBeLessThan(0.36);
    const table = draft('round marble coffee table 90 cm wide and 45 cm high');
    expect(designSize(table, book)).toMatchObject({ w: expect.closeTo(0.9, 2), h: expect.closeTo(0.45, 2) });
    expect(Object.values(table.slots).map((s) => s.material)).toContain('stone');
    expect(designSize(draft('desk 1.6m x 70cm'), book)).toMatchObject({ w: expect.closeTo(1.6, 2), d: expect.closeTo(0.7, 2) });
  });
  it('tells cloth from frame, and counts', () => {
    const sofa = draft('dark green velvet two-seater sofa with walnut legs');
    expect(sofa.slots.cover).toMatchObject({ material: 'fabric', color: '#2f5140' });
    expect(sofa.slots.wood!.color).toBe('#6b4a32');
    expect(sofa.parts.find((p) => p.kind === 'cushion')!.opts).toMatchObject({ n: 2 });
    expect(draft('chest of six drawers').parts.find((p) => p.kind === 'drawers')!.opts).toMatchObject({ n: 6 });
    expect(draft('a white bookcase with 3 shelves').slots.wood).toMatchObject({ material: 'painted', color: '#f0ece2' });
  });
  it('makes what is asked for, not what it is for', () => {
    expect(draft('table for a lamp').parts.some((p) => p.kind === 'lamp')).toBe(false);
    expect(draftFromWords('something lovely', book)).toBeNull();
    for (const s of book.starters())
      for (const w of s.words)
        expect(
          checkDesign(draft(w), book).filter((i) => i.id !== 'door'),
          w,
        ).toEqual([]);
  });
  it('takes only parts and materials there are from a model', () => {
    const part = { x: 0, y: 0, z: 0, w: 1, h: 0.4, d: 0.5, turns: 0, mirror: false, slot: 'Dark Wood', trim: '', options: [{ name: 'round', value: 1 }, { name: 'nope', value: 3 }] }; // prettier-ignore
    const { design, notes } = designFromReply(
      {
        name: 'Thing',
        slots: [{ id: 'Dark Wood', label: 'Wood', material: 'mithril', color: 'red' }],
        parts: [
          { kind: 'legs', ...part },
          { kind: 'top', ...part, y: 0.4, h: 0.03, w: 900 },
        ],
      },
      book,
    );
    expect(design.slots['dark-wood']).toMatchObject({ material: 'wood', color: '#a9794f' });
    expect(design.parts[0]!.opts).toEqual({ round: true });
    expect(design.parts[1]!.w).toBe(6);
    expect(notes.join()).toContain('mithril');
    expect(() => designFromReply({ name: 'x', slots: [], parts: [] }, book)).toThrow();
  });
});

describe('furniture files', () => {
  it('comes back from its own file as it was, beside another with the same id', async () => {
    const d = { ...starter('desk'), name: 'My desk' };
    const read = async (x: FurnitureDesign) => importCreatorFile('a.json', new Uint8Array(await furnitureFile(x).blob.arrayBuffer()));
    const first = await read(d);
    expect(first.errors).toEqual([]);
    expect(designOfRecord(first.imported[0]!)).toEqual(d);
    expect((await read(d)).imported[0]!.id).toBe(first.imported[0]!.id);
    const other = (await read({ ...d, name: 'Their desk' })).imported[0]!;
    expect(other.id).not.toBe(first.imported[0]!.id);
    expect(designOfRecord(creatorLibrary.get(first.imported[0]!.id)!)!.name).toBe('My desk');
    creatorLibrary.clear();
    expect(libraryDraft(d, book).tags).toEqual(['furniture', 'store', 'surface', 'work']);
  });
  it('makes a pack the game accepts', () => {
    const made = packToMod(JSON.parse(JSON.stringify(furniturePack([starter('bed'), starter('lamp')], 'Night things'))));
    expect(made.ok ? [] : made).toEqual([]);
    // With a part and a material from somebody else's pack, it brings them along.
    const more = furnitureBook(
      [...book.parts(), { ...book.part('block')!, id: 'theirs.crystal' }],
      [...book.materials(), { ...book.material('glass')!, id: 'theirs.ice' }],
    );
    const d = starter('table');
    const odd = {
      ...d,
      parts: [...d.parts, { ...d.parts[2]!, id: 'p9', kind: 'theirs.crystal' }],
      slots: { wood: { ...d.slots.wood!, material: 'theirs.ice' } },
    };
    const pack = JSON.parse(JSON.stringify(furniturePack([odd], 'Ice', more)));
    expect(pack.furnitureParts[0].id).toBe('furniture-ice.crystal');
    const read = packToMod(pack);
    expect(read.ok ? [] : read).toEqual([]);
  });
  it('makes a model with a named object for every part and a material for every slot', async () => {
    const d = starter('drawers');
    const { group, dispose } = furnitureModel(d, book);
    expect(group.children.map((c) => c.name)).toEqual(['Four legs', 'Drawers', 'Top']);
    const names = new Set<string>();
    group.traverse((o) => o instanceof THREE.Mesh && names.add((o.material as THREE.Material).name));
    expect([...names].sort()).toEqual(['Handles', 'Wood']);
    const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
    const want = designSize(d, book);
    expect([size.x, size.y, size.z].map((v) => +v.toFixed(3))).toEqual([want.w, want.h, want.d].map((v) => +v.toFixed(3)));
    dispose();
  });
  it('exports every starting point, and a built-in piece', async () => {
    for (const d of [starter('sofa'), starter('lamp'), designFromProp('armchair')!])
      expect((await exportFurniture(d, 'glb', book)).byteLength).toBeGreaterThan(2000);
  });
});

describe('the modding guide', () => {
  it('has an example pack that loads', () => {
    const guide = readFileSync(new URL('../../../docs/MODDING.md', import.meta.url), 'utf8');
    const example = /### Furniture made of parts[\s\S]*?```json\n([\s\S]*?)```/.exec(guide)![1]!;
    const read = packToMod(JSON.parse(example));
    expect(read.ok ? [] : read).toEqual([]);
  });
});

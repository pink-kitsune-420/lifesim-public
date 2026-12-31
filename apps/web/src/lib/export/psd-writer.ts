/** Photoshop v1. Children are ordered back to front, just like Canvas paint operations. */
export type Raster = { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
export type PsdLayer = { name: string; left: number; top: number; image: Raster } | { name: string; children: PsdLayer[]; closed?: boolean };
class Writer {
  private parts: Uint8Array[] = [];
  length = 0;
  bytes(data: Uint8Array) {
    this.parts.push(data);
    this.length += data.length;
  }
  zero(n: number) {
    this.bytes(new Uint8Array(n));
  }
  u8(n: number) {
    this.bytes(Uint8Array.of(n));
  }
  u16(n: number) {
    this.bytes(Uint8Array.of(n >>> 8, n));
  }
  u32(n: number) {
    this.bytes(Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n));
  }
  text(s: string) {
    this.bytes(new TextEncoder().encode(s));
  }
  section(fn: (w: Writer) => void, even = false) {
    const child = new Writer();
    fn(child);
    if (even && child.length % 2) child.u8(0);
    this.u32(child.length);
    for (const part of child.parts) this.bytes(part);
  }
  finish() {
    const out = new Uint8Array(this.length);
    let pos = 0;
    for (const p of this.parts) {
      out.set(p, pos);
      pos += p.length;
    }
    return out;
  }
}
function planar(image: Raster, channel: number) {
  const n = image.width * image.height;
  if (image.data.length !== 4 * n) throw Error('Expected RGBA pixels');
  const plane = new Uint8Array(n);
  for (let i = 0; i < n; i++) plane[i] = image.data[i * 4 + channel]!;
  return plane;
}
type RecordEntry = { name: string; divider?: number; image?: Raster; left?: number; top?: number };
function writeRecord(w: Writer, entry: RecordEntry) {
  const { name, divider, image, left = 0, top = 0 } = entry;
  const width = image?.width ?? 0,
    height = image?.height ?? 0;
  w.u32(top);
  w.u32(left);
  w.u32(top + height);
  w.u32(left + width);
  w.u16(4);
  for (const c of [-1, 0, 1, 2]) {
    w.u16(c);
    w.u32(2 + width * height);
  }
  w.text('8BIMnorm');
  w.bytes(Uint8Array.of(255, 0, divider ? 24 : 8, 0));
  w.section((extra) => {
    extra.u32(0);
    extra.u32(0);
    const short = name.replace(/[^ -~]/g, '_').slice(0, 255);
    extra.u8(short.length);
    extra.text(short);
    extra.zero((3 - (short.length % 4) + 4) % 4);
    extra.text('8BIMluni');
    extra.section((u) => {
      u.u32(name.length);
      for (let i = 0; i < name.length; i++) u.u16(name.charCodeAt(i));
    });
    if (divider) {
      extra.text('8BIMlsct');
      extra.u32(4);
      extra.u32(divider);
    }
  });
}
export function writePsd(composite: Raster, layers: PsdLayer[]) {
  const w = new Writer(),
    entries: RecordEntry[] = [];
  const visit = (layer: PsdLayer) => {
    if ('children' in layer) {
      entries.push({ name: '</Layer group>', divider: 3 });
      layer.children.forEach(visit);
      entries.push({ name: layer.name, divider: layer.closed ? 2 : 1 });
    } else entries.push(layer);
  };
  layers.forEach(visit);
  if (entries.length > 32767 || [composite.width, composite.height].some((n) => !Number.isInteger(n) || n < 1 || n > 30000))
    throw Error('PSD v1 dimensions or layer count exceeded');
  w.text('8BPS');
  w.u16(1);
  w.zero(6);
  w.u16(4);
  w.u32(composite.height);
  w.u32(composite.width);
  w.u16(8);
  w.u16(3);
  w.u32(0);
  w.u32(0);
  w.section((mask) => {
    mask.section((info) => {
      // A negative count identifies channel four of the composite as merged transparency.
      info.u16(-entries.length);
      for (const e of entries) writeRecord(info, e);
      for (const { image } of entries)
        for (const c of [3, 0, 1, 2]) {
          info.u16(0);
          if (image) info.bytes(planar(image, c));
        }
    }, true);
    mask.u32(0);
  });
  w.u16(0);
  for (let c = 0; c < 4; c++) w.bytes(planar(composite, c));
  return w.finish();
}

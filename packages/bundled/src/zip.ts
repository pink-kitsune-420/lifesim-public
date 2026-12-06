// Just enough zip to read a mod pack: finds the entries through the central directory and inflates them with the
// platform's DecompressionStream (browsers and Node 18+). Stored and deflated entries only; no encryption.

export interface ZipEntry {
  name: string;
  read(): Promise<Uint8Array>;
}

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && u32(bytes, 0) === 0x04034b50;
}

export function zipEntries(bytes: Uint8Array): ZipEntry[] {
  // The end-of-central-directory record is in the last 64 KiB + 22 bytes.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip file (no central directory).');
  const count = u16(bytes, eocd + 10);
  let p = u32(bytes, eocd + 16);
  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (u32(bytes, p) !== 0x02014b50) throw new Error('Broken zip file.');
    const method = u16(bytes, p + 10);
    const size = u32(bytes, p + 20);
    const nameLen = u16(bytes, p + 28);
    const extraLen = u16(bytes, p + 30);
    const commentLen = u16(bytes, p + 32);
    const local = u32(bytes, p + 42);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    out.push({
      name,
      async read() {
        if (u32(bytes, local) !== 0x04034b50) throw new Error(`Broken zip entry ${name}.`);
        const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
        const data = bytes.subarray(start, start + size);
        if (method === 0) return data.slice();
        if (method !== 8) throw new Error(`${name}: unsupported compression (method ${method}).`);
        const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      },
    });
  }
  return out;
}

/**
 * A pack file's JSON: the file itself, or the first `*.json` in a zip (`pack.json` preferred). Throws with a reason
 * the player can read.
 */
export async function readPackBytes(bytes: Uint8Array): Promise<unknown> {
  let text: string;
  if (isZip(bytes)) {
    const entries = zipEntries(bytes).filter((e) => e.name.toLowerCase().endsWith('.json'));
    const entry = entries.find((e) => /(^|\/)pack\.json$/i.test(e.name)) ?? entries[0];
    if (!entry) throw new Error('The zip has no .json pack in it.');
    text = new TextDecoder().decode(await entry.read());
  } else text = new TextDecoder().decode(bytes);
  try {
    return JSON.parse(text) as unknown;
  } catch (err) {
    throw new Error(`The pack isn't valid JSON (${(err as Error).message}).`);
  }
}

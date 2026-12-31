import { it, expect } from 'vitest';
import { writePsd } from '../src/lib/export/psd-writer';
it('round trips raw planes and nested, balanced layer sections', () => {
  const image = { width: 2, height: 1, data: Uint8Array.of(1, 2, 3, 255, 5, 6, 7, 80) };
  const b = Buffer.from(
    writePsd(image, [{ name: 'Body', children: [{ name: 'Arm', closed: true, children: [{ name: 'Hand', left: 0, top: 0, image }] }] }]),
  );
  expect(b.toString('ascii', 0, 4)).toBe('8BPS');
  expect([4, 12, 22, 24].map((i) => b.readUInt16BE(i))).toEqual([1, 4, 8, 3]);
  expect(b.readInt16BE(42)).toBe(-5);
  let pos = 44;
  const dividers: number[] = [];
  for (let i = 0; i < 5; i++) {
    expect(b.readUInt16BE(pos + 16)).toBe(4);
    pos += 54;
    const end = pos + 4 + b.readUInt32BE(pos);
    pos += 12;
    pos += 4 * Math.ceil((1 + b[pos]!) / 4);
    while (pos < end) {
      expect(b.toString('ascii', pos, pos + 4)).toBe('8BIM');
      if (b.toString('ascii', pos + 4, pos + 8) === 'lsct') dividers.push(b.readUInt32BE(pos + 12));
      pos += 12 + b.readUInt32BE(pos + 8);
    }
    expect(pos).toBe(end);
  }
  expect(dividers).toEqual([3, 3, 2, 1]);
  expect([...b.subarray(pos + 16, pos + 32)]).toEqual([0, 0, 255, 80, 0, 0, 1, 5, 0, 0, 2, 6, 0, 0, 3, 7]);
  expect([...b.subarray(38 + b.readUInt32BE(34))]).toEqual([0, 0, 1, 5, 2, 6, 3, 7, 255, 80]);
});

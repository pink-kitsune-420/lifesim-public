import { expect, it, vi } from 'vitest';
import { fieldVisibility } from '../src/lib/studio/field-visibility';

it('shares derived values only within one extension and one evaluation pass', () => {
  const values = { size: 3 };
  const read = vi.fn((v) => v.size * 2);
  const one = fieldVisibility(values);
  expect(one((_v, get) => get!(read) === 6)).toBe(true);
  expect(one((_v, get) => get!(read) > 1)).toBe(true);
  expect(read).toHaveBeenCalledTimes(1);
  values.size = 0;
  const two = fieldVisibility(values);
  expect(two((_v, get) => get!(read) === 0)).toBe(true);
  expect(two((_v, get) => get!(read) === 0)).toBe(true);
  expect(read).toHaveBeenCalledTimes(2);
  expect(fieldVisibility({ size: 8 })((_v, get) => get!(read) === 16)).toBe(true);
  expect(read).toHaveBeenCalledTimes(3);
});

it('supports single-argument fields and isolates provider errors', () => {
  const visible = fieldVisibility({ on: false });
  expect(visible((v) => !!v.on)).toBe(false);
  expect(
    visible(() => {
      throw Error('missing mod');
    }),
  ).toBe(true);
  expect(visible(undefined)).toBe(true);
});

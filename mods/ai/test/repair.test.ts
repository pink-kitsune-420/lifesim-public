import { describe, expect, it } from 'vitest';
import { repairJson } from '../src';

// T-205: replies cut off by the token limit are closed rather than thrown away.
describe('repairJson', () => {
  const parse = (s: string) => JSON.parse(repairJson(s));

  it('leaves valid JSON alone', () => {
    expect(repairJson('{"a":1}')).toBe('{"a":1}');
  });

  it('closes a string, arrays and objects cut off at the end', () => {
    expect(parse('{"say":"Hello the')).toEqual({ say: 'Hello the' });
    expect(parse('{"say":"Hi","suggestions":[{"text":"a","intent":"chat"},{"text":"b')).toEqual({
      say: 'Hi',
      suggestions: [{ text: 'a', intent: 'chat' }, { text: 'b' }],
    });
  });

  it('drops a dangling comma, key or colon', () => {
    expect(parse('{"say":"Hi",')).toEqual({ say: 'Hi' });
    expect(parse('{"say":"Hi","tone"')).toEqual({ say: 'Hi' });
    expect(parse('{"say":"Hi","tone":')).toEqual({ say: 'Hi' });
    expect(parse('{"a":[1,2,')).toEqual({ a: [1, 2] });
  });

  it('handles escapes and braces inside strings', () => {
    expect(parse('{"say":"She said \\"hi {there}\\" and')).toEqual({ say: 'She said "hi {there}" and' });
  });

  it('a cut-off number or literal is dropped with its key', () => {
    expect(parse('{"a":1,"b":tr')).toEqual({ a: 1 });
    expect(parse('{"a":1,"b":12.')).toEqual({ a: 1 });
  });
});

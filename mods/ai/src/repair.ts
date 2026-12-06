// Close JSON that was cut off (a reply that hit the token limit) so the parts that did arrive can still be used.
// It never invents values: a half-written key, number or literal is dropped, an open string is closed where it
// stopped, and open arrays and objects are closed.

export function repairJson(text: string): string {
  try {
    JSON.parse(text);
    return text;
  } catch {
    /* repair below */
  }
  const stack: ('{' | '[')[] = [];
  let inString = false;
  let escaped = false;
  // Position after the last complete value or opener, where cutting is safe.
  let out = '';
  for (const ch of text) {
    out += ch;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') stack.pop();
  }
  if (inString) {
    if (escaped) out = out.slice(0, -1);
    out += '"';
  }
  // A number or literal at the very end may be cut short (12 of 123, tr of true): drop it. Only at the cut itself.
  if (!inString) {
    out = out.replace(/\s+$/, '');
    out = out.replace(/(:\s*)(-?\d+\.?\d*(?:[eE][-+]?\d*)?|-|t|tr|tru|true|f|fa|fal|fals|false|n|nu|nul|null)$/, '$1');
    out = out.replace(/([[,]\s*)(-?\d+\.?\d*(?:[eE][-+]?\d*)?|-|t|tr|tru|true|f|fa|fal|fals|false|n|nu|nul|null)$/, '$1');
  }
  // Then drop what can't stand: a trailing comma, a key without a value.
  for (;;) {
    const before = out;
    out = out.replace(/\s+$/, '');
    out = out.replace(/,$/, '');
    out = out.replace(/([{,])\s*"(?:[^"\\]|\\.)*"\s*:?$/, '$1');
    if (out === before) break;
  }
  out = out.replace(/,\s*$/, '');
  for (let i = stack.length - 1; i >= 0; i--) out += stack[i] === '{' ? '}' : ']';
  return out;
}

/** A bounded integer machine for explicitly installed local activities. No host functions or ambient authority. */
export type Instruction = [string, number?];
export type Extension = {
  format: 'lifesim-extension';
  apiVersion: 1;
  id: string;
  name: string;
  version: string;
  author: string;
  license: string;
  description: string;
  permissions: string[];
  venues: string[];
  inputs: string[];
  registers: { label: string; initial: number; values?: string[] }[];
  program: Instruction[];
  outcomes: { label: string; fun: number }[];
};
const unary = ['const', 'load', 'store', 'jump', 'jz', 'finish'];
const bare = ['input', 'add', 'sub', 'mul', 'mod', 'eq', 'lt', 'halt'];
const text = (x: unknown, max: number) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const integer = (x: unknown, low: number, high: number) => typeof x === 'number' && Number.isInteger(x) && x >= low && x <= high;
export function readExtension(value: unknown): Extension {
  if (!value || typeof value !== 'object') throw Error('Choose a code extension file.');
  const d = value as Extension;
  if (d.format !== 'lifesim-extension' || d.apiVersion !== 1) throw Error('This runtime supports LifeSim code-extension API 1.');
  if (!text(d.id, 64) || !/^ext-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.id) || !text(d.version, 24) || !/^\d+\.\d+\.\d+$/.test(d.version))
    throw Error('Provide an ext-prefixed id and semantic version.');
  for (const k of ['name', 'author', 'license', 'description'] as const) if (!text(d[k], 300)) throw Error('Missing or invalid ' + k + '.');
  if (!Array.isArray(d.permissions) || d.permissions.length !== 2 || !['match-state', 'bounded-outcome'].every((k) => d.permissions.includes(k)))
    throw Error('Only match-state and bounded-outcome permissions are supported.');
  if (!Array.isArray(d.venues) || d.venues.length > 16 || !d.venues.length || !d.venues.every((v) => text(v, 48)))
    throw Error('Declare 1–16 venue tags.');
  if (!Array.isArray(d.inputs) || !d.inputs.length || d.inputs.length > 12 || !d.inputs.every((i) => text(i, 80)))
    throw Error('Declare 1–12 labelled inputs.');
  if (
    !Array.isArray(d.registers) ||
    !d.registers.length ||
    d.registers.length > 16 ||
    !d.registers.every(
      (r) =>
        r &&
        text(r.label, 64) &&
        integer(r.initial, -32768, 32767) &&
        (!r.values || (Array.isArray(r.values) && r.values.length <= 32 && r.values.every((v) => text(v, 60)))),
    )
  )
    throw Error('Declare up to 16 integer registers and their text labels.');
  if (
    !Array.isArray(d.outcomes) ||
    d.outcomes.length < 1 ||
    d.outcomes.length > 8 ||
    !d.outcomes.every((o) => o && text(o.label, 240) && integer(o.fun, 0, 5))
  )
    throw Error('Declare 1–8 outcomes, each with 0–5 fun.');
  if (!Array.isArray(d.program) || d.program.length < 1 || d.program.length > 256) throw Error('Program must contain 1–256 instructions.');
  for (const [i, op] of d.program.entries()) {
    if (
      !Array.isArray(op) ||
      !((bare.includes(op[0]) && op.length === 1) || (unary.includes(op[0]) && op.length === 2 && integer(op[1], -32768, 32767)))
    )
      throw Error('Invalid instruction ' + i + '.');
    if (
      (['load', 'store'].includes(op[0]) && !integer(op[1], 0, d.registers.length - 1)) ||
      (['jump', 'jz'].includes(op[0]) && !integer(op[1], 0, d.program.length - 1)) ||
      (op[0] === 'finish' && !integer(op[1], 0, d.outcomes.length - 1))
    )
      throw Error('Invalid operand at ' + i + '.');
  }
  return d;
}
export function runInput(d: Extension, saved: number[], input: number) {
  if (!integer(input, 0, d.inputs.length - 1) || saved.length !== d.registers.length || !saved.every((n) => integer(n, -2147483648, 2147483647)))
    throw Error('Invalid saved state or input.');
  const state = saved.slice(),
    stack: number[] = [];
  let pc = 0;
  function pop() {
    if (!stack.length) throw Error('Empty stack.');
    return stack.pop()!;
  }
  for (let step = 0; step < 512; step++) {
    const inst = d.program[pc++];
    if (!inst) throw Error('Program ended without halt or finish.');
    const [op, arg = 0] = inst;
    switch (op) {
      case 'halt':
        return { state, outcome: null };
      case 'finish':
        return { state, outcome: arg };
      case 'input':
        stack.push(input);
        break;
      case 'const':
        stack.push(arg);
        break;
      case 'load':
        stack.push(state[arg]!);
        break;
      case 'store':
        state[arg] = pop();
        break;
      case 'jump':
        pc = arg;
        break;
      case 'jz':
        if (pop() === 0) pc = arg;
        break;
      default: {
        const b = pop(),
          a = pop();
        let n: number;
        switch (op) {
          case 'add':
            n = a + b;
            break;
          case 'sub':
            n = a - b;
            break;
          case 'mul':
            n = Math.imul(a, b);
            break;
          case 'mod':
            if (!b) throw Error('Division by zero.');
            n = a % b;
            break;
          case 'eq':
            n = Number(a === b);
            break;
          case 'lt':
            n = Number(a < b);
            break;
          default:
            throw Error('Unknown instruction.');
        }
        stack.push(n | 0);
      }
    }
    if (stack.length > 32) throw Error('Stack limit exceeded.');
  }
  throw Error('512-instruction budget exceeded.');
}

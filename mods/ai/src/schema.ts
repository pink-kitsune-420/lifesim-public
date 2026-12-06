// The subset of JSON Schema our prompts use, and a checker for it. Model output is never trusted: every reply is
// checked here before anything reads it.

export type JsonSchema =
  | {
      type: 'object';
      properties: Record<string, JsonSchema>;
      required?: string[];
      additionalProperties?: boolean;
      description?: string;
    }
  | { type: 'array'; items: JsonSchema; minItems?: number; maxItems?: number; description?: string }
  | { type: 'string'; enum?: string[]; maxLength?: number; minLength?: number; description?: string }
  | { type: 'number' | 'integer'; minimum?: number; maximum?: number; description?: string }
  | { type: 'boolean'; description?: string }
  | { type: 'null'; description?: string }
  | { anyOf: JsonSchema[]; description?: string };

/** Problems with `value` against `schema`, as "path: what's wrong". Empty means valid. */
export function checkSchema(schema: JsonSchema, value: unknown, path = ''): string[] {
  const at = (p: string) => (p ? `${p}: ` : '');
  if ('anyOf' in schema) {
    return schema.anyOf.some((s) => checkSchema(s, value, path).length === 0) ? [] : [`${at(path)}matches none of the allowed shapes`];
  }
  switch (schema.type) {
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return [`${at(path)}not an object`];
      const out: string[] = [];
      const obj = value as Record<string, unknown>;
      for (const [k, sub] of Object.entries(schema.properties)) {
        const p = path ? `${path}.${k}` : k;
        if (!(k in obj) || obj[k] === undefined) {
          if (schema.required?.includes(k)) out.push(`${p}: missing`);
          continue;
        }
        out.push(...checkSchema(sub, obj[k], p));
      }
      if (schema.additionalProperties === false) {
        for (const k of Object.keys(obj)) if (!(k in schema.properties)) out.push(`${path ? `${path}.${k}` : k}: not allowed`);
      }
      return out;
    }
    case 'array': {
      if (!Array.isArray(value)) return [`${at(path)}not a list`];
      const out: string[] = [];
      if (schema.maxItems !== undefined && value.length > schema.maxItems)
        out.push(`${at(path)}too many items (${value.length} > ${schema.maxItems})`);
      if (schema.minItems !== undefined && value.length < schema.minItems)
        out.push(`${at(path)}too few items (${value.length} < ${schema.minItems})`);
      value.forEach((v, i) => out.push(...checkSchema(schema.items, v, `${path}[${i}]`)));
      return out;
    }
    case 'string': {
      if (typeof value !== 'string') return [`${at(path)}not text`];
      if (schema.enum && !schema.enum.includes(value)) return [`${at(path)}not one of ${schema.enum.join(', ')}`];
      if (schema.maxLength !== undefined && value.length > schema.maxLength) return [`${at(path)}longer than ${schema.maxLength} characters`];
      if (schema.minLength !== undefined && value.length < schema.minLength) return [`${at(path)}shorter than ${schema.minLength} characters`];
      return [];
    }
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return [`${at(path)}not a number`];
      if (schema.type === 'integer' && !Number.isInteger(value)) return [`${at(path)}not an integer`];
      if (schema.minimum !== undefined && value < schema.minimum) return [`${at(path)}below ${schema.minimum}`];
      if (schema.maximum !== undefined && value > schema.maximum) return [`${at(path)}above ${schema.maximum}`];
      return [];
    }
    case 'boolean':
      return typeof value === 'boolean' ? [] : [`${at(path)}not true/false`];
    case 'null':
      return value === null ? [] : [`${at(path)}not null`];
  }
}

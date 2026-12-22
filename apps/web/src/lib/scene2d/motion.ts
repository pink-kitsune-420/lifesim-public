import { OpenAIProvider } from '@lifesim/bundled';
import { actions, faces, type Key, type Layer } from './project';

export async function planMotion(
  settings: { endpoint: string; model: string; apiKey: string; strict: boolean },
  prompt: string,
  layer: Layer | undefined,
  first: Key,
  frames: number,
  fps: number,
  signal: AbortSignal,
): Promise<Key[]> {
  const provider = new OpenAIProvider({ ...settings, enabled: true, timeout: 100, structured: settings.strict ? 'json_schema' : 'json_object' });
  const actor = layer?.type === 'rig';
  const kind = actor
    ? layer.species + ' actor facing ' + (layer.yaw > 10 ? 'right' : layer.yaw < -10 ? 'left' : 'forward')
    : layer
      ? layer.parent
        ? 'attached image with relative coordinates'
        : 'image'
      : 'camera';
  const numeric = (minimum: number, maximum: number) => ({ type: 'number' as const, minimum, maximum });
  const properties = {
    frame: { type: 'integer' as const, minimum: 0, maximum: frames - 1 },
    x: numeric(-150, 250),
    y: numeric(-150, 250),
    scale: numeric(10, 300),
    ...(layer ? { angle: numeric(-180, 180) } : {}),
    ...(actor ? { action: { type: 'string' as const, enum: [...actions] }, face: { type: 'string' as const, enum: [...faces] } } : {}),
  };
  const response = await provider.complete({
    signal,
    maxTokens: 1800,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: [
          'Plan a short animation as JSON. Produce a keys array of 2 to 6 keyframes starting at frame 0 in increasing order.',
          'The subject is a ' + kind + '. The timeline is ' + frames + ' frames at ' + fps + ' fps. Last available frame is ' + (frames - 1) + '.',
          'Use percentages of screen width for x, height for y (downward), scale in percent and clockwise degrees for angle. Transforms tween linearly.',
          'Use action seated for sit, idle for stand, talking for speech. Keep angle 0 unless tilted on purpose. Actions and faces hold until the next key. Keep the initial ground y for walking, sitting or standing. The rig handles changes in height. Hold poses long enough to complete transitions.',
          'Initial values are ' + JSON.stringify(first) + '. Include only the fields allowed by the schema.',
        ].join(' '),
      },
      { role: 'user', content: prompt },
    ],
    schemaName: 'motion',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['keys'],
      properties: {
        keys: {
          type: 'array',
          minItems: 2,
          maxItems: Math.min(frames, 12),
          items: {
            type: 'object',
            required: Object.keys(properties),
            additionalProperties: false,
            properties,
          },
        },
      },
    },
  });
  if (!response.ok) throw Error(response.error.message);
  if (response.repaired) throw Error('The model reply was incomplete. Try fewer actions.');
  // The provider validates each value and rejects extra properties. Check temporal constraints separately.
  const keys = (response.json as { keys: Partial<Key>[] }).keys.map((k) => ({ ...first, ...k }));
  if (keys[0]?.frame !== 0 || keys.some((k, i) => i > 0 && k.frame <= keys[i - 1]!.frame)) throw Error('Ask for ascending frames starting at zero.');
  return keys;
}

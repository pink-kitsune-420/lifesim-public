import { SLOTS, type Content, type ModDefinition } from '@lifesim/engine';
import { OpenAIProvider, type Provider, type ProviderSettings } from './provider';

export * from './provider';
export * from './schema';
export * from './repair';
export * from './check';
export * from './presets';

const providers = new WeakMap<Content, Provider>();
/** Swappable for tests and the eval harness (a fake model). */
const overrides = new WeakMap<Content, Provider>();

/** The AI provider for a loaded mod set, built from the `ai` mod's settings. Null when the mod isn't loaded. */
export function providerFor(content: Content): Provider | null {
  const forced = overrides.get(content);
  if (forced) return forced;
  if (!content.isLoaded('ai')) return null;
  let p = providers.get(content);
  if (!p) {
    p = new OpenAIProvider(content.settings('ai') as unknown as ProviderSettings);
    providers.set(content, p);
  }
  return p;
}

/** Use another provider (a fake model in tests, a scripted one in evals) for this content. */
export function setProvider(content: Content, provider: Provider | null): void {
  if (provider) overrides.set(content, provider);
  else overrides.delete(content);
}

export const ai: ModDefinition = {
  id: 'ai',
  name: 'Local AI',
  version: '0.1.0',
  description:
    'Connects to a local (or any OpenAI-compatible) language model server. Other mods use it to voice characters; with it off or unreachable they use written lines.',
  settings: [
    { id: 'enabled', label: 'Use the AI', type: 'boolean', default: true, description: 'When disabled, characters always use written lines.' },
    {
      id: 'endpoint',
      label: 'Server address',
      type: 'url',
      default: 'http://127.0.0.1:8080/v1',
      description: 'An OpenAI-compatible server, e.g. llama.cpp’s llama-server. Ends in /v1.',
    },
    {
      id: 'model',
      label: 'Model',
      type: 'string',
      default: '',
      maxLength: 120,
      placeholder: 'the model the server has loaded',
      description: 'Leave empty to use whatever model the server has loaded.',
    },
    {
      id: 'apiKey',
      label: 'API key',
      type: 'secret',
      default: '',
      maxLength: 400,
      description: 'Only for servers that need one. Stored in this browser.',
    },
    { id: 'timeout', label: 'Timeout (seconds)', type: 'number', default: 30, min: 3, max: 120, integer: true },
    {
      id: 'size',
      label: 'Model size',
      type: 'select',
      default: 'medium',
      description: 'Sets how much of the story each request carries. Bigger models handle more context.',
      options: [
        { value: 'small', label: 'Small (up to 4B)' },
        { value: 'medium', label: 'Medium (7–9B)' },
        { value: 'large', label: 'Large (12B and up, or cloud)' },
      ],
    },
    {
      id: 'structured',
      label: 'JSON mode',
      type: 'select',
      default: 'json_schema',
      description: 'How replies are kept to the expected shape. Use a weaker mode only if the server rejects schemas.',
      options: [
        { value: 'json_schema', label: 'Schema (llama.cpp, OpenAI)' },
        { value: 'json_object', label: 'JSON object only' },
        { value: 'none', label: 'Prompt only' },
      ],
    },
  ],
  setup(api) {
    api.panel({
      id: 'ai.status',
      slot: SLOTS.settings,
      order: 10,
      render(game) {
        const p = providerFor(game.content);
        if (!p) return null;
        const s = p.status;
        const tone = s.state === 'ok' && s.slow === undefined ? 'good' : s.state === 'down' || s.slow !== undefined ? 'warn' : 'muted';
        const blocks: { type: 'text'; text: string; tone?: 'good' | 'warn' | 'muted' }[] = [{ type: 'text', text: s.message, tone }];
        if (s.state === 'down') blocks.push({ type: 'text', text: 'Characters use written lines until it answers again.', tone: 'muted' });
        return { title: 'AI', blocks };
      },
    });
  },
};

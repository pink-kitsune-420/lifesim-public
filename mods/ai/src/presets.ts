// Curated local & optional cloud OpenAI-compatible AI provider presets + /v1/models discovery.

export interface AIProviderPreset {
  id: string;
  label: string;
  kind: 'local' | 'cloud';
  endpoint: string;
  size: 'small' | 'medium' | 'large';
  structured: 'json_schema' | 'json_object' | 'none';
  needsKey: boolean;
  defaultModel?: string;
  note: string;
}

export const AI_PROVIDER_PRESETS: AIProviderPreset[] = [
  {
    id: 'llamacpp',
    label: 'llama.cpp',
    kind: 'local',
    endpoint: 'http://127.0.0.1:8080/v1',
    size: 'medium',
    structured: 'json_schema',
    needsKey: false,
    note: 'Local llama-server on port 8080.',
  },
  {
    id: 'ollama',
    label: 'Ollama',
    kind: 'local',
    endpoint: 'http://127.0.0.1:11434/v1',
    size: 'medium',
    structured: 'json_schema',
    needsKey: false,
    defaultModel: 'qwen2.5:7b',
    note: 'Local Ollama server on port 11434.',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio',
    kind: 'local',
    endpoint: 'http://127.0.0.1:1234/v1',
    size: 'medium',
    structured: 'json_schema',
    needsKey: false,
    note: 'Local LM Studio server on port 1234.',
  },
  {
    id: 'vllm',
    label: 'vLLM / Local',
    kind: 'local',
    endpoint: 'http://127.0.0.1:8000/v1',
    size: 'large',
    structured: 'json_schema',
    needsKey: false,
    note: 'Local vLLM or TabbyAPI server on port 8000.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    kind: 'cloud',
    endpoint: 'https://openrouter.ai/api/v1',
    size: 'large',
    structured: 'json_object',
    needsKey: true,
    defaultModel: 'google/gemini-2.5-flash',
    note: 'Multi-model gateway. Requires your OpenRouter API key.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'cloud',
    endpoint: 'https://api.openai.com/v1',
    size: 'large',
    structured: 'json_schema',
    needsKey: true,
    defaultModel: 'gpt-4o-mini',
    note: 'OpenAI API. Requires your OpenAI API key.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    kind: 'cloud',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
    size: 'large',
    structured: 'json_object',
    needsKey: true,
    defaultModel: 'gemini-2.5-flash',
    note: 'Gemini OpenAI-compatible API. Requires your Gemini API key.',
  },
  {
    id: 'groq',
    label: 'Groq',
    kind: 'cloud',
    endpoint: 'https://api.groq.com/openai/v1',
    size: 'large',
    structured: 'json_object',
    needsKey: true,
    defaultModel: 'openai/gpt-oss-120b',
    note: 'Ultra-fast cloud inference, here with an open model (gpt-oss, Apache-2.0). Requires your Groq API key.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    kind: 'cloud',
    endpoint: 'https://api.deepseek.com/v1',
    size: 'large',
    structured: 'json_object',
    needsKey: true,
    defaultModel: 'deepseek-chat',
    note: 'DeepSeek API. Requires your DeepSeek API key.',
  },
];

export interface ModelListResult {
  ok: boolean;
  models: string[];
  message: string;
}

/** Query `<endpoint>/models` (OpenAI-compatible) to discover loaded/available models. */
export async function fetchAvailableModels(
  endpoint: string,
  apiKey = '',
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000,
): Promise<ModelListResult> {
  const base = endpoint.trim().replace(/\/+$/, '');
  if (!base || !/^https?:\/\//i.test(base)) {
    return { ok: false, models: [], message: 'Enter a valid http:// or https:// server address first.' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
    const res = await fetchImpl(`${base}/models`, { method: 'GET', headers, signal: ctrl.signal });
    if (!res.ok) {
      return { ok: false, models: [], message: `Server returned HTTP ${res.status} when listing models.` };
    }
    const json = (await res.json()) as { data?: { id?: string }[]; models?: { id?: string; name?: string }[] };
    const list = [
      ...(Array.isArray(json.data) ? json.data.map((m) => m.id).filter((x): x is string => typeof x === 'string') : []),
      ...(Array.isArray(json.models) ? json.models.map((m) => m.id ?? m.name).filter((x): x is string => typeof x === 'string') : []),
    ];
    const unique = [...new Set(list)].sort((a, b) => a.localeCompare(b));
    return unique.length
      ? { ok: true, models: unique, message: `Found ${unique.length} model${unique.length === 1 ? '' : 's'}.` }
      : { ok: true, models: [], message: 'Server responded, but reported no model IDs.' };
  } catch (err) {
    const msg = err instanceof Error && err.name === 'AbortError' ? 'Timed out reaching server.' : 'Could not reach server (check CORS / address).';
    return { ok: false, models: [], message: msg };
  } finally {
    clearTimeout(timer);
  }
}

import type {
  ConnectionConfig,
  HostStatus,
  PowerAction,
  ScanResponse,
} from '../types/nirvana.ts';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload;
}

export function scanLan(): Promise<ScanResponse> {
  return postJson<ScanResponse>('/api/lan/scan', {});
}

export function fetchHostStatus(config: ConnectionConfig): Promise<HostStatus> {
  return postJson<HostStatus>('/api/lan/status', config);
}

export function sendLanPower(
  config: ConnectionConfig,
  action: PowerAction,
): Promise<{ queued: boolean; action: PowerAction; reply: string; status: HostStatus | null }> {
  return postJson('/api/lan/power', {
    ...config,
    action,
  });
}

export function sendLanChat(
  config: ConnectionConfig,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options: { temperature: number; maxTokens: number },
): Promise<{ reply: string; durationMs: number; completionTokens: number | null }> {
  return postJson('/api/lan/chat', {
    ...config,
    messages,
    temperature: options.temperature,
    maxTokens: options.maxTokens,
  });
}

export function generateLanImage(
  config: ConnectionConfig,
  params: {
    prompt: string;
    negativePrompt: string;
    width: number;
    height: number;
    steps: number;
    seed: number;
    cfgScale: number;
  },
): Promise<{
  imageUrl: string;
  seed: number;
  width: number;
  height: number;
  steps: number;
  durationMs: number;
}> {
  return postJson('/api/lan/image', {
    ...config,
    ...params,
  });
}

export type ConnectionProtocol = 'nirvana-lan' | 'direct-http';

export type ActiveTab = 'welcome' | 'chat' | 'image';

export type PowerAction =
  | 'power-on'
  | 'power-off'
  | 'select-chat-on'
  | 'select-chat-off'
  | 'select-image-on'
  | 'select-image-off';

export interface DiscoveredPeer {
  id: string;
  name: string;
  address: string;
  mode: string;
  ready: boolean;
  busy: boolean;
  seenAt: string;
}

export interface ScanResponse {
  peers: DiscoveredPeer[];
  localSubnets: string[];
  listenerWarning: string | null;
}

export interface ConnectionConfig {
  protocol: ConnectionProtocol;
  ip: string;
  port: number;
  secret: string;
}

export interface HostStatus {
  reachable: boolean;
  protocol: ConnectionProtocol;
  ip: string;
  port: number;
  version: string;
  aiState: string;
  chatReady: boolean;
  imageReady: boolean;
  busy: boolean;
  batchAllowed: boolean;
  powerAllowed: boolean;
  selectedServices: {
    chat: boolean;
    image: boolean;
    editable: boolean;
  };
  modelName: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  durationMs?: number;
  completionTokens?: number | null;
}

export interface GeneratedImageItem {
  id: string;
  imageUrl: string;
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  seed: number;
  durationMs: number;
  createdAt: string;
}

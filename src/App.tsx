import { useEffect, useState } from 'react';
import { Image as ImageIcon, MessageSquare, Power } from 'lucide-react';
import { ChatPanel } from './components/ChatPanel.tsx';
import { ImagePanel } from './components/ImagePanel.tsx';
import { WelcomeRemote } from './components/WelcomeRemote.tsx';
import {
  fetchHostStatus,
  generateLanImage,
  scanLan,
  sendLanChat,
  sendLanPower,
} from './lib/lanApi.ts';
import type {
  ActiveTab,
  ChatMessage,
  ConnectionConfig,
  DiscoveredPeer,
  GeneratedImageItem,
  HostStatus,
  PowerAction,
} from './types/nirvana.ts';

function formatTime(): string {
  return new Date().toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('welcome');

  const [config, setConfig] = useState<ConnectionConfig>({
    protocol: 'nirvana-lan',
    ip: '',
    port: 47833,
    secret: '',
  });

  const [hostStatus, setHostStatus] = useState<HostStatus | null>(null);
  const [desiredServices, setDesiredServices] = useState<{
    chat: boolean;
    image: boolean;
  }>({ chat: true, image: false });
  const [connecting, setConnecting] = useState(false);
  const [powerBusy, setPowerBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [peers, setPeers] = useState<DiscoveredPeer[]>([]);
  const [listenerWarning, setListenerWarning] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [systemPrompt, setSystemPrompt] = useState(
    'คุณคือผู้ช่วย AI บนเครื่อง PC ที่ตอบคำถามอย่างสุภาพ กระชับ และเป็นธรรมชาติ',
  );
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(512);

  const [generating, setGenerating] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GeneratedImageItem[]>([]);

  useEffect(() => {
    if (!hostStatus?.reachable) return;
    const state = (hostStatus.aiState || '').toUpperCase();
    if (!state.startsWith('LOADING')) return;

    const timer = window.setInterval(() => {
      fetchHostStatus(config)
        .then((next) => setHostStatus(next))
        .catch(() => {});
    }, 2500);

    return () => window.clearInterval(timer);
  }, [hostStatus?.reachable, hostStatus?.aiState, config]);

  const handleScan = async () => {
    setScanning(true);
    setScanError(null);
    try {
      const res = await scanLan();
      setPeers(res.peers);
      setListenerWarning(res.listenerWarning);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'สแกนวง LAN ไม่สำเร็จ');
    } finally {
      setScanning(false);
    }
  };

  const handleConnect = async (overrideConfig?: ConnectionConfig) => {
    const target = overrideConfig ?? config;
    setConnecting(true);
    setConnectError(null);
    try {
      const status = await fetchHostStatus(target);
      setHostStatus(status);
    } catch (err) {
      setHostStatus(null);
      setConnectError(
        err instanceof Error ? err.message : 'เชื่อมต่อเครื่อง PC ไม่สำเร็จ',
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    setHostStatus(null);
    setConnectError(null);
  };

  const handlePowerToggle = async () => {
    if (!hostStatus?.reachable) return;
    if (hostStatus.protocol === 'direct-http') {
      await handleConnect();
      return;
    }

    const state = (hostStatus.aiState || 'OFF').toUpperCase();
    const isCurrentlyOn =
      hostStatus.chatReady ||
      hostStatus.imageReady ||
      state === 'READY' ||
      state === 'BUSY' ||
      state.startsWith('LOADING');

    if (!isCurrentlyOn && !desiredServices.chat && !desiredServices.image) {
      setConnectError(
        'กรุณาเปิดสวิตช์ Chat AI หรือ Image AI อย่างน้อย 1 ตัวก่อนกด Power',
      );
      return;
    }

    const action: PowerAction = isCurrentlyOn ? 'power-off' : 'power-on';
    setPowerBusy(true);
    setConnectError(null);
    try {
      if (action === 'power-on' && hostStatus.selectedServices.editable) {
        if (desiredServices.chat !== hostStatus.selectedServices.chat) {
          await sendLanPower(
            config,
            desiredServices.chat ? 'select-chat-on' : 'select-chat-off',
          );
        }
        if (desiredServices.image !== hostStatus.selectedServices.image) {
          await sendLanPower(
            config,
            desiredServices.image ? 'select-image-on' : 'select-image-off',
          );
        }
      }

      const res = await sendLanPower(config, action);
      if (res.status) {
        setHostStatus(res.status);
      }
      window.setTimeout(() => {
        fetchHostStatus(config)
          .then((next) => setHostStatus(next))
          .catch(() => {});
      }, 1500);
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : 'ส่งคำสั่งเปิด/ปิด AI ไม่สำเร็จ',
      );
    } finally {
      setPowerBusy(false);
    }
  };

  const handleToggleDesiredService = async (service: 'chat' | 'image') => {
    const nextValue = !desiredServices[service];
    setDesiredServices((prev) => ({ ...prev, [service]: nextValue }));
    setConnectError(null);

    if (
      hostStatus?.reachable &&
      hostStatus.protocol === 'nirvana-lan' &&
      hostStatus.powerAllowed &&
      hostStatus.selectedServices.editable
    ) {
      const action: PowerAction =
        service === 'chat'
          ? nextValue
            ? 'select-chat-on'
            : 'select-chat-off'
          : nextValue
            ? 'select-image-on'
            : 'select-image-off';
      setPowerBusy(true);
      try {
        const res = await sendLanPower(config, action);
        if (res.status) {
          setHostStatus(res.status);
        }
      } catch (err) {
        setConnectError(
          err instanceof Error ? err.message : 'ปรับค่า AI Service ไม่สำเร็จ',
        );
      } finally {
        setPowerBusy(false);
      }
    }
  };

  const handleSendChat = async (text: string) => {
    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: formatTime(),
    };
    const nextThread = [...messages, userMessage];
    setMessages(nextThread);
    setChatSending(true);
    setChatError(null);

    try {
      const apiMessages: Array<{
        role: 'system' | 'user' | 'assistant';
        content: string;
      }> = [];

      if (systemPrompt.trim()) {
        apiMessages.push({ role: 'system', content: systemPrompt.trim() });
      }
      for (const item of nextThread) {
        apiMessages.push({ role: item.role, content: item.content });
      }

      const res = await sendLanChat(config, apiMessages, {
        temperature,
        maxTokens,
      });

      const assistantMessage: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        createdAt: formatTime(),
        durationMs: res.durationMs,
        completionTokens: res.completionTokens,
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'ไม่ได้รับคำตอบจาก PC',
      );
    } finally {
      setChatSending(false);
    }
  };

  const handleGenerateImage = async (params: {
    prompt: string;
    negativePrompt: string;
    width: number;
    height: number;
    steps: number;
    seed: number;
    cfgScale: number;
  }) => {
    setGenerating(true);
    setImageError(null);
    try {
      const res = await generateLanImage(config, params);
      const item: GeneratedImageItem = {
        id: `img-${Date.now()}`,
        imageUrl: res.imageUrl,
        prompt: params.prompt,
        negativePrompt: params.negativePrompt,
        width: res.width,
        height: res.height,
        steps: res.steps,
        seed: res.seed,
        durationMs: res.durationMs,
        createdAt: formatTime(),
      };
      setGallery((prev) => [item, ...prev]);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'สร้างรูปภาพไม่สำเร็จ',
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#161a1b] text-[#f2e9d8] md:min-h-dvh md:h-auto md:overflow-visible">
      {/* Compact Top App Bar (48px mobile / 56px desktop) */}
      <header className="shrink-0 border-b border-[#2b3133] bg-[#161a1b]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md md:sticky md:top-0 md:z-30">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 md:h-14 md:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('welcome')}
            className="font-display text-lg font-bold tracking-tight text-[#c69c53] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Nirvana
          </button>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 text-sm font-medium md:flex"
          >
            <button
              type="button"
              onClick={() => setActiveTab('welcome')}
              className={`min-h-[44px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'welcome'
                  ? 'border-[#c69c53] text-[#f2e9d8]'
                  : 'border-transparent text-[#9ea5a2] hover:text-[#f2e9d8]'
              }`}
            >
              Remote
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`min-h-[44px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'chat'
                  ? 'border-[#c69c53] text-[#f2e9d8]'
                  : 'border-transparent text-[#9ea5a2] hover:text-[#f2e9d8]'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('image')}
              className={`min-h-[44px] border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'image'
                  ? 'border-[#c69c53] text-[#f2e9d8]'
                  : 'border-transparent text-[#9ea5a2] hover:text-[#f2e9d8]'
              }`}
            >
              Image
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('welcome')}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[#3a4143] bg-[#222729] px-3 py-1 font-mono text-xs text-[#8ce0a2] hover:border-[#c69c53] whitespace-nowrap shrink-0 tabular-nums md:min-h-[40px] md:px-3.5 cursor-pointer"
            >
              {hostStatus?.reachable ? hostStatus.ip : 'Room Remote'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Viewport Area: edge-to-edge flex on phones, centered container on desktop */}
      <main
        className={`mx-auto flex w-full max-w-6xl flex-1 min-h-0 flex-col md:px-6 md:py-6 ${
          activeTab === 'chat' ? 'overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        {activeTab === 'welcome' && (
          <WelcomeRemote
            config={config}
            onChangeConfig={setConfig}
            hostStatus={hostStatus}
            desiredServices={desiredServices}
            onToggleDesiredService={handleToggleDesiredService}
            connecting={connecting}
            powerBusy={powerBusy}
            error={connectError}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
            onPowerToggle={handlePowerToggle}
            scanning={scanning}
            scanError={scanError}
            peers={peers}
            listenerWarning={listenerWarning}
            onScan={handleScan}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'chat' && (
          <ChatPanel
            config={config}
            hostStatus={hostStatus}
            messages={messages}
            sending={chatSending}
            error={chatError}
            systemPrompt={systemPrompt}
            temperature={temperature}
            maxTokens={maxTokens}
            onChangeSystemPrompt={setSystemPrompt}
            onChangeTemperature={setTemperature}
            onChangeMaxTokens={setMaxTokens}
            onSend={handleSendChat}
            onClear={() => {
              setMessages([]);
              setChatError(null);
            }}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'image' && (
          <ImagePanel
            config={config}
            hostStatus={hostStatus}
            generating={generating}
            error={imageError}
            gallery={gallery}
            onGenerate={handleGenerateImage}
            onNavigate={setActiveTab}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb Zone with Safe Area) */}
      <nav
        aria-label="Mobile Navigation"
        className="shrink-0 border-t border-[#2b3133] bg-[#161a1b]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="grid h-14 grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('welcome')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'welcome' ? 'text-[#c69c53]' : 'text-[#9ea5a2]'
            }`}
          >
            <Power className="h-5 w-5" />
            <span>Remote</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'chat' ? 'text-[#c69c53]' : 'text-[#9ea5a2]'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            <span>Chat</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('image')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'image' ? 'text-[#c69c53]' : 'text-[#9ea5a2]'
            }`}
          >
            <ImageIcon className="h-5 w-5" />
            <span>Image</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

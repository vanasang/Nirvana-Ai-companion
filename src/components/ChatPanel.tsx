import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Send,
  SlidersHorizontal,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  ActiveTab,
  ChatMessage,
  ConnectionConfig,
  HostStatus,
} from '../types/nirvana.ts';

interface ChatPanelProps {
  config: ConnectionConfig;
  hostStatus: HostStatus | null;
  messages: ChatMessage[];
  sending: boolean;
  error: string | null;
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  onChangeSystemPrompt: (value: string) => void;
  onChangeTemperature: (value: number) => void;
  onChangeMaxTokens: (value: number) => void;
  onSend: (text: string) => void;
  onClear: () => void;
  onNavigate: (tab: ActiveTab) => void;
}

export function ChatPanel({
  config,
  hostStatus,
  messages,
  sending,
  error,
  systemPrompt,
  temperature,
  maxTokens,
  onChangeSystemPrompt,
  onChangeTemperature,
  onChangeMaxTokens,
  onSend,
  onClear,
  onNavigate,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [showOptions, setShowOptions] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const isConnected = Boolean(hostStatus?.reachable);
  const canChat = isConnected && (hostStatus?.chatReady ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending || !isConnected) return;
    setDraft('');
    onSend(text);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-[#1d2224] md:h-[calc(100dvh-8.5rem)] md:flex-none md:rounded-xl md:border md:border-[#32383a]">
      {/* Compact Chat Top Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#2e3436] px-3.5 py-2.5 sm:px-5 sm:py-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-base font-semibold text-[#f2e9d8] sm:text-lg">
            แชทกับ AI ในห้อง
          </h2>
          <p className="truncate font-mono text-[11px] text-[#8ce0a2] tabular-nums sm:text-xs">
            {isConnected
              ? `${config.ip} · ${hostStatus?.chatReady ? 'Chat Ready' : 'Not Ready'}`
              : 'ยังไม่ได้เชื่อมต่อเครื่อง PC'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            aria-label="ตั้งค่าแชท"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#3a4143] bg-[#262b2d] px-3 py-2 text-xs font-medium text-[#f2e9d8] hover:bg-[#313739] whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="h-4 w-4 text-[#c69c53]" />
            <span className="hidden sm:inline">ตั้งค่า</span>
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={messages.length === 0 || sending}
            aria-label="ล้างแชท"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#3a4143] bg-[#262b2d] px-3 py-2 text-xs font-medium text-[#f2e9d8] hover:bg-[#313739] disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="h-4 w-4 text-[#c2c6c3]" />
            <span className="hidden sm:inline">ล้างแชท</span>
          </button>
        </div>
      </div>

      {/* Collapsible Prompt & Inference Options */}
      {showOptions && (
        <div className="shrink-0 border-b border-[#2e3436] bg-[#161a1b] px-3.5 py-3.5 sm:px-5">
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <label
                htmlFor="chat-system-prompt"
                className="block text-xs font-medium text-[#c2c6c3]"
              >
                System Prompt
              </label>
              <textarea
                id="chat-system-prompt"
                rows={2}
                value={systemPrompt}
                onChange={(e) => onChangeSystemPrompt(e.target.value)}
                placeholder="กำหนดบทบาทของ AI"
                className="mt-1.5 w-full rounded-xl border border-[#384042] bg-[#0c1410] px-3 py-2 text-base text-[#d9f3df] placeholder-[#4a5c51] focus:border-[#c69c53] focus:outline-none sm:rounded-lg sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 lg:col-span-6">
              <div>
                <label
                  htmlFor="chat-temp"
                  className="block text-xs font-medium text-[#c2c6c3]"
                >
                  Temp ({temperature.toFixed(2)})
                </label>
                <input
                  id="chat-temp"
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={temperature}
                  onChange={(e) => onChangeTemperature(Number(e.target.value))}
                  className="mt-3 w-full accent-[#c69c53]"
                />
              </div>

              <div>
                <label
                  htmlFor="chat-max-tokens"
                  className="block text-xs font-medium text-[#c2c6c3]"
                >
                  Max Tokens
                </label>
                <input
                  id="chat-max-tokens"
                  type="number"
                  min={64}
                  max={2048}
                  step={64}
                  value={maxTokens}
                  onChange={(e) => onChangeMaxTokens(Number(e.target.value) || 512)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#384042] bg-[#0c1410] px-3 py-2 font-mono text-base text-[#8ce0a2] focus:border-[#c69c53] focus:outline-none sm:rounded-lg sm:text-sm tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Offline Banner */}
      {!isConnected && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#5f4d28] bg-[#221d14] px-3.5 py-2.5 text-xs text-[#e5c787] sm:px-5 sm:text-sm">
          <span className="min-w-0 truncate">
            เปิด AI จากหน้า Remote ก่อนเริ่มแชท
          </span>
          <button
            type="button"
            onClick={() => onNavigate('welcome')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#c69c53] px-3 py-1.5 text-xs font-semibold text-[#161a1b] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wifi className="h-3.5 w-3.5" />
            <span>ไป Remote</span>
          </button>
        </div>
      )}

      {/* Message List */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 space-y-3 overflow-y-auto px-3.5 py-4 sm:space-y-4 sm:px-6 sm:py-5"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <p className="font-display text-lg text-[#f2e9d8]">
              พร้อมสนทนากับ AI บนเครื่อง PC
            </p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#9ca3a0] sm:text-sm">
              ข้อความจะถูกส่งผ่าน Wi-Fi ภายในห้องไปประมวลผลที่เครื่อง PC โดยตรง
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 sm:max-w-[75%] sm:rounded-xl sm:px-4 sm:py-3 ${
                    isUser
                      ? 'bg-[#c69c53] text-[#161a1b]'
                      : 'border border-[#2f3638] bg-[#141819] text-[#f2e9d8]'
                  }`}
                >
                  <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed sm:text-sm">
                    {msg.content}
                  </div>
                  <div
                    className={`mt-1.5 flex items-center justify-between gap-3 font-mono text-[11px] tabular-nums ${
                      isUser ? 'text-[#3f3116]' : 'text-[#7e8a84]'
                    }`}
                  >
                    <span>
                      {msg.createdAt}
                      {msg.durationMs !== undefined &&
                        ` · ${(msg.durationMs / 1000).toFixed(1)}s`}
                      {msg.completionTokens ? ` · ${msg.completionTokens} tok` : ''}
                    </span>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="inline-flex min-h-[36px] items-center gap-1 text-[#a8b8af] hover:text-[#f2e9d8] cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#8ce0a2]" />
                            <span>คัดลอกแล้ว</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>คัดลอก</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-[#2f3638] bg-[#141819] px-3.5 py-2.5 font-mono text-xs text-[#8ce0a2] sm:rounded-xl">
              กำลังรอคำตอบจาก Local AI...
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="shrink-0 border-t border-[#6e3636] bg-[#281818] px-3.5 py-2 text-xs text-[#f2a7a7] sm:px-5">
          {error}
        </div>
      )}

      {/* Mobile-Friendly Composer (16px text avoids iOS auto-zoom) */}
      <form
        onSubmit={handleSubmit}
        className="flex shrink-0 items-end gap-2.5 border-t border-[#2e3436] bg-[#181c1d] p-3 sm:gap-3 sm:p-4"
      >
        <textarea
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
          disabled={!isConnected || sending}
          placeholder={
            !isConnected
              ? 'เปิด AI ที่หน้า Remote ก่อน...'
              : canChat
                ? 'พิมพ์ข้อความ...'
                : 'Chat AI บน PC ยังไม่พร้อม'
          }
          className="max-h-32 min-h-[46px] flex-1 resize-none rounded-2xl border border-[#384042] bg-[#0c1410] px-3.5 py-2.5 text-base text-[#f2e9d8] placeholder-[#56665c] focus:border-[#c69c53] focus:outline-none disabled:opacity-50 sm:rounded-lg sm:text-sm"
        />
        <button
          type="submit"
          disabled={!isConnected || sending || !draft.trim()}
          aria-label="ส่งข้อความ"
          className="inline-flex min-h-[46px] min-w-[46px] items-center justify-center gap-2 rounded-2xl bg-[#c69c53] px-3.5 py-2 text-sm font-semibold text-[#161a1b] transition-transform active:scale-95 hover:bg-[#d5ae68] disabled:opacity-40 sm:rounded-lg sm:px-4 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">ส่ง</span>
        </button>
      </form>
    </div>
  );
}

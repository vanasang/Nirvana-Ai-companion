import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Image as ImageIcon,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type {
  ActiveTab,
  ConnectionConfig,
  GeneratedImageItem,
  HostStatus,
} from '../types/nirvana.ts';

interface ImagePanelProps {
  config: ConnectionConfig;
  hostStatus: HostStatus | null;
  generating: boolean;
  error: string | null;
  gallery: GeneratedImageItem[];
  onGenerate: (params: {
    prompt: string;
    negativePrompt: string;
    width: number;
    height: number;
    steps: number;
    seed: number;
    cfgScale: number;
  }) => void;
  onNavigate: (tab: ActiveTab) => void;
}

const SIZE_PRESETS = [
  { label: '512×512', width: 512, height: 512 },
  { label: '768×512', width: 768, height: 512 },
  { label: '512×768', width: 512, height: 768 },
  { label: '768×768', width: 768, height: 768 },
];

export function ImagePanel({
  config,
  hostStatus,
  generating,
  error,
  gallery,
  onGenerate,
  onNavigate,
}: ImagePanelProps) {
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState(
    'lowres, blurry, deformed, watermark, text',
  );
  const [width, setWidth] = useState(512);
  const [height, setHeight] = useState(512);
  const [steps, setSteps] = useState(20);
  const [seed, setSeed] = useState(-1);
  const [cfgScale, setCfgScale] = useState(7);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const isConnected = Boolean(hostStatus?.reachable);
  const activeImage =
    gallery.find((item) => item.id === selectedId) || gallery[0] || null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !isConnected || generating) return;
    setSelectedId(null);
    onGenerate({
      prompt: prompt.trim(),
      negativePrompt: negativePrompt.trim(),
      width,
      height,
      steps,
      seed,
      cfgScale,
    });
  };

  const handleDownload = (item: GeneratedImageItem) => {
    const link = document.createElement('a');
    link.href = item.imageUrl;
    link.download = `nirvana-lan-${item.seed}.png`;
    link.click();
  };

  return (
    <div className="grid w-full grid-cols-1 gap-4 px-3.5 py-3.5 sm:px-4 sm:py-4 md:px-0 md:py-0 lg:grid-cols-12 lg:items-start lg:gap-6">
      {/* Prompt & Parameters */}
      <form
        onSubmit={handleSubmit}
        className="space-y-3.5 rounded-2xl border border-[#32383a] bg-[#1d2224] p-4 sm:p-5 lg:col-span-5 lg:rounded-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#f2e9d8] sm:text-xl">
              สร้างรูปภาพบน PC
            </h2>
            <p className="mt-0.5 truncate font-mono text-[11px] text-[#8ce0a2] tabular-nums sm:text-xs">
              {isConnected
                ? `${config.ip} · ${hostStatus?.imageReady ? 'Image Ready' : 'Not Ready'}`
                : 'ยังไม่ได้เชื่อมต่อเครื่อง PC'}
            </p>
          </div>
        </div>

        {!isConnected && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#5f4d28] bg-[#221d14] px-3 py-2.5 text-xs text-[#e5c787]">
            <span className="min-w-0 truncate">เปิด AI จากหน้า Remote ก่อน</span>
            <button
              type="button"
              onClick={() => onNavigate('welcome')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#c69c53] px-3 py-1.5 font-semibold text-[#161a1b] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wifi className="h-3.5 w-3.5" />
              <span>ไป Remote</span>
            </button>
          </div>
        )}

        <div>
          <label
            htmlFor="img-prompt"
            className="block text-xs font-medium text-[#c2c6c3]"
          >
            Prompt (คำสั่งสร้างภาพ)
          </label>
          <textarea
            id="img-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="เช่น a quiet Japanese cafe in warm morning sunlight, 35mm film"
            className="mt-1.5 w-full rounded-xl border border-[#384042] bg-[#0c1410] px-3.5 py-2.5 text-base text-[#f2e9d8] placeholder-[#526258] focus:border-[#c69c53] focus:outline-none sm:rounded-lg sm:text-sm"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-[#c2c6c3]">
            ขนาดภาพ
          </span>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5 sm:gap-2 lg:grid-cols-2">
            {SIZE_PRESETS.map((preset) => {
              const active = width === preset.width && height === preset.height;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setWidth(preset.width);
                    setHeight(preset.height);
                  }}
                  className={`min-h-[44px] rounded-xl border px-2 py-2 font-mono text-[11px] transition-colors whitespace-nowrap tabular-nums sm:rounded-lg sm:text-xs cursor-pointer ${
                    active
                      ? 'border-[#c69c53] bg-[#c69c53] font-semibold text-[#161a1b]'
                      : 'border-[#384042] bg-[#141819] text-[#c2c6c3] hover:text-[#f2e9d8]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Collapsible Fine Controls (Keeps mobile view clean and uncluttered) */}
        <div>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[#c69c53] cursor-pointer"
          >
            <span>ตัวเลือกเพิ่มเติม (Negative, Steps, CFG, Seed)</span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-2.5 space-y-3 border-t border-[#2d3335] pt-3">
              <div>
                <label
                  htmlFor="img-negative"
                  className="block text-xs font-medium text-[#c2c6c3]"
                >
                  Negative Prompt
                </label>
                <textarea
                  id="img-negative"
                  rows={2}
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#384042] bg-[#0c1410] px-3 py-2 text-base text-[#c8d8cd] placeholder-[#526258] focus:border-[#c69c53] focus:outline-none sm:rounded-lg sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="img-steps"
                    className="block text-xs font-medium text-[#c2c6c3]"
                  >
                    Steps
                  </label>
                  <input
                    id="img-steps"
                    type="number"
                    min={1}
                    max={60}
                    value={steps}
                    onChange={(e) => setSteps(Number(e.target.value) || 20)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#384042] bg-[#0c1410] px-2.5 py-2 font-mono text-base text-[#8ce0a2] focus:border-[#c69c53] focus:outline-none sm:rounded-lg sm:text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="img-cfg"
                    className="block text-xs font-medium text-[#c2c6c3]"
                  >
                    CFG
                  </label>
                  <input
                    id="img-cfg"
                    type="number"
                    min={1}
                    max={20}
                    step={0.5}
                    value={cfgScale}
                    onChange={(e) => setCfgScale(Number(e.target.value) || 7)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#384042] bg-[#0c1410] px-2.5 py-2 font-mono text-base text-[#8ce0a2] focus:border-[#c69c53] focus:outline-none sm:rounded-lg sm:text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="img-seed"
                    className="block text-xs font-medium text-[#c2c6c3]"
                  >
                    Seed
                  </label>
                  <input
                    id="img-seed"
                    type="number"
                    min={-1}
                    max={2147483000}
                    value={seed}
                    onChange={(e) => setSeed(Number(e.target.value))}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#384042] bg-[#0c1410] px-2.5 py-2 font-mono text-base text-[#8ce0a2] focus:border-[#c69c53] focus:outline-none sm:rounded-lg sm:text-sm tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-[#6e3636] bg-[#281818] px-3.5 py-2.5 text-xs text-[#f2a7a7]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={!isConnected || generating || !prompt.trim()}
          className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#c69c53] px-5 py-3 text-sm font-semibold text-[#161a1b] transition-transform active:scale-[0.98] hover:bg-[#d5ae68] disabled:opacity-45 sm:rounded-lg whitespace-nowrap cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          <span>{generating ? 'กำลังสร้างภาพบน PC...' : 'Generate Image'}</span>
        </button>
      </form>

      {/* Output & Session Gallery */}
      <div className="space-y-4 lg:col-span-7 lg:space-y-6">
        <section className="rounded-2xl border border-[#32383a] bg-[#1d2224] p-4 sm:p-5 lg:rounded-xl">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-[#f2e9d8] sm:text-lg">
              ผลลัพธ์ภาพ
            </h3>
            {activeImage && (
              <button
                type="button"
                onClick={() => handleDownload(activeImage)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#c69c53] bg-[#262b2d] px-3.5 py-2 text-xs font-medium text-[#f2e9d8] hover:bg-[#313739] sm:rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Download className="h-4 w-4 text-[#c69c53]" />
                <span>บันทึก PNG</span>
              </button>
            )}
          </div>

          <div className="mt-3 overflow-hidden rounded-xl border border-[#2a3032] bg-[#0c1410]">
            {generating ? (
              <div className="flex aspect-square max-h-[46dvh] w-full flex-col items-center justify-center gap-3 p-6 text-center sm:max-h-[520px]">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#c69c53] border-t-transparent" />
                <p className="font-mono text-xs text-[#8ce0a2]">
                  กำลังสร้างภาพ ({width}×{height}, {steps} steps)...
                </p>
              </div>
            ) : activeImage ? (
              <img
                src={activeImage.imageUrl}
                alt={activeImage.prompt}
                referrerPolicy="no-referrer"
                className="max-h-[55dvh] w-full bg-[#070b09] object-contain sm:max-h-[560px]"
              />
            ) : (
              <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2.5 p-6 text-center text-[#7d8d83]">
                <ImageIcon className="h-9 w-9 text-[#45544a]" />
                <p className="text-xs sm:text-sm">
                  ภาพที่สร้างจากเครื่อง PC ในห้องจะแสดงที่นี่
                </p>
              </div>
            )}
          </div>

          {activeImage && (
            <div className="mt-3 space-y-1 border-t border-[#2a3032] pt-3">
              <p className="text-xs text-[#f2e9d8] sm:text-sm">{activeImage.prompt}</p>
              <p className="font-mono text-[11px] text-[#8ce0a2] tabular-nums sm:text-xs">
                {activeImage.width}×{activeImage.height} · {activeImage.steps} steps · Seed{' '}
                {activeImage.seed} · {(activeImage.durationMs / 1000).toFixed(1)}s
              </p>
            </div>
          )}
        </section>

        {gallery.length > 1 && (
          <section className="rounded-2xl border border-[#32383a] bg-[#1d2224] p-4 sm:p-5 lg:rounded-xl">
            <h3 className="text-sm font-semibold text-[#f2e9d8]">
              ภาพในเซสชัน ({gallery.length})
            </h3>
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
              {gallery.map((item) => {
                const isSelected = activeImage?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`overflow-hidden rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#c69c53]'
                        : 'border-[#2f3638] opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.prompt}
                      referrerPolicy="no-referrer"
                      className="aspect-square w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

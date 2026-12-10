import { useState } from 'react';
import {
  ChevronRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  MessageSquare,
  Power,
  Radar,
  Server,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  ConnectionConfig,
  ConnectionProtocol,
  DiscoveredPeer,
  HostStatus,
} from '../types/nirvana.ts';

interface ServiceSwitchProps {
  label: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}

function MechanicalHomeToggle({
  label,
  checked,
  disabled,
  onToggle,
}: ServiceSwitchProps) {
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onToggle}
        className="flex min-h-[64px] min-w-[80px] flex-col items-center justify-center rounded-lg px-2 py-1 transition-opacity disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
      >
        <span
          className={`text-[10px] font-semibold tracking-[0.18em] ${
            checked ? 'text-[#d0b784]' : 'text-[#7d8078]'
          }`}
        >
          ON
        </span>
        <span className="relative mt-1 flex h-9 w-4 justify-center rounded-[2px] border border-[#575b54] bg-[#090c0a] p-0.5">
          <span
            className={`absolute left-1/2 h-3.5 w-6 -translate-x-1/2 rounded-[2px] border border-[#969b96] bg-gradient-to-r from-[#eaedeb] via-[#b8bfbb] to-[#676f6b] transition-transform duration-150 ${
              checked ? 'translate-y-0' : 'translate-y-4'
            }`}
          />
        </span>
        <span
          className={`mt-1.5 font-mono text-[11px] font-medium ${
            checked ? 'text-[#8ce0a2]' : 'text-[#849289]'
          }`}
        >
          {checked ? 'ON' : 'OFF'}
        </span>
      </button>
    </div>
  );
}

interface WelcomeRemoteProps {
  config: ConnectionConfig;
  onChangeConfig: (next: ConnectionConfig) => void;
  hostStatus: HostStatus | null;
  desiredServices: { chat: boolean; image: boolean };
  onToggleDesiredService: (service: 'chat' | 'image') => void;
  connecting: boolean;
  powerBusy: boolean;
  error: string | null;
  onConnect: (overrideConfig?: ConnectionConfig) => void;
  onDisconnect: () => void;
  onPowerToggle: () => void;
  scanning: boolean;
  scanError: string | null;
  peers: DiscoveredPeer[];
  listenerWarning: string | null;
  onScan: () => void;
  onNavigate: (tab: ActiveTab) => void;
}

export function WelcomeRemote({
  config,
  onChangeConfig,
  hostStatus,
  desiredServices,
  onToggleDesiredService,
  connecting,
  powerBusy,
  error,
  onConnect,
  onDisconnect,
  onPowerToggle,
  scanning,
  scanError,
  peers,
  listenerWarning,
  onScan,
  onNavigate,
}: WelcomeRemoteProps) {
  const [showSecret, setShowSecret] = useState(false);
  const [deviceSheetOpen, setDeviceSheetOpen] = useState(false);

  const isConnected = Boolean(hostStatus?.reachable);
  const aiState = (hostStatus?.aiState || 'OFF').toUpperCase();
  const isAiRunning = Boolean(
    hostStatus?.reachable &&
      (hostStatus.chatReady ||
        hostStatus.imageReady ||
        aiState === 'READY' ||
        aiState === 'BUSY'),
  );
  const isAiLoading = Boolean(
    connecting ||
      powerBusy ||
      (hostStatus?.reachable && aiState.startsWith('LOADING')),
  );

  const chatChecked =
    isConnected && hostStatus?.protocol === 'nirvana-lan'
      ? isAiRunning || isAiLoading
        ? hostStatus.selectedServices.chat
        : desiredServices.chat
      : desiredServices.chat;

  const imageChecked =
    isConnected && hostStatus?.protocol === 'nirvana-lan'
      ? isAiRunning || isAiLoading
        ? hostStatus.selectedServices.image
        : desiredServices.image
      : desiredServices.image;

  const switchesLocked = Boolean(
    powerBusy ||
      (isConnected &&
        (hostStatus?.protocol === 'direct-http' ||
          !hostStatus?.selectedServices.editable ||
          isAiRunning ||
          isAiLoading)),
  );

  const powerColorClass = error
    ? 'text-[#ff5347]'
    : isAiLoading
      ? 'text-[#ffc039]'
      : isAiRunning
        ? 'text-[#5eff6d]'
        : 'text-[#87908a]';

  const powerLabel = powerBusy
    ? 'SENDING'
    : connecting
      ? 'CONNECTING'
      : isAiRunning
        ? 'AI ON · TAP TO TURN OFF'
        : isConnected
          ? hostStatus?.protocol === 'nirvana-lan'
            ? 'AI OFF · TAP TO START'
            : 'CONNECTED · REFRESH'
          : config.ip
            ? 'TAP TO CONNECT'
            : 'SELECT ROOM DEVICE';

  const selectedPeer = peers.find((p) => p.address === config.ip) || null;
  const activeDeviceLabel = selectedPeer
    ? `${selectedPeer.name} (${selectedPeer.address})`
    : config.ip || 'ยังไม่ได้เลือกเครื่องในห้อง';

  const switchProtocol = (protocol: ConnectionProtocol) => {
    const defaultPort = protocol === 'nirvana-lan' ? 47833 : 5001;
    onChangeConfig({
      ...config,
      protocol,
      port:
        (protocol === 'nirvana-lan' && config.port === 5001) ||
        (protocol === 'direct-http' && config.port === 47833)
          ? defaultPort
          : config.port,
    });
  };

  const handleSelectPeer = (peer: DiscoveredPeer) => {
    const nextConfig: ConnectionConfig = {
      ...config,
      protocol: 'nirvana-lan',
      ip: peer.address,
      port: 47833,
    };
    onChangeConfig(nextConfig);
    if (nextConfig.secret.trim().length >= 24) {
      onConnect(nextConfig);
      setDeviceSheetOpen(false);
    }
  };

  const handlePowerClick = () => {
    if (!config.ip.trim()) {
      setDeviceSheetOpen(true);
      onScan();
      return;
    }
    if (config.protocol === 'nirvana-lan' && config.secret.trim().length < 24) {
      setDeviceSheetOpen(true);
      return;
    }
    if (!isConnected) {
      onConnect();
      return;
    }
    onPowerToggle();
  };

  return (
    <div className="flex min-h-full w-full flex-col justify-between md:mx-auto md:max-w-3xl md:justify-center">
      {/* Mobile: clean edge-to-edge remote layout; Desktop (sm+): signature brass double-framed chassis */}
      <div className="relative flex flex-1 flex-col justify-between px-4 py-4 sm:flex-none sm:rounded-xl sm:border-2 sm:border-[#947745] sm:bg-[#1d2224] sm:p-1.5">
        <span
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-[#d4af6a]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-[#d4af6a]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-[#d4af6a]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-[#d4af6a]"
        />

        <div className="flex flex-1 flex-col justify-between gap-4 sm:rounded-lg sm:border sm:border-[#5e4b2b] sm:px-7 sm:py-7">
          {/* Brand Welcome Header */}
          <div className="pt-1 text-center sm:pt-0">
            <h1 className="font-display text-[clamp(1.65rem,7vw,2.4rem)] font-bold tracking-[0.22em] text-[#c69c53] sm:tracking-[0.28em]">
              NIRVANA
            </h1>
            <p className="mt-1 text-[11px] tracking-[0.26em] text-[#f2e9d8] sm:text-sm sm:tracking-[0.34em]">
              LOCAL AI HUB
            </p>
          </div>

          {/* Center Remote Dial + Phosphor Strip + Separate AI Switches */}
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={handlePowerClick}
              disabled={connecting || powerBusy}
              aria-label="Turn AI On or Off on selected room device"
              className="group relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-b from-[#e8c783] via-[#b88b43] to-[#7d5422] p-1.5 transition-transform active:scale-95 disabled:opacity-70 sm:h-28 sm:w-28 cursor-pointer"
            >
              <span className="flex h-full w-full items-center justify-center rounded-full border border-[#e9c173]/60 bg-gradient-to-b from-[#30332f] to-[#0d100f]">
                <Power
                  className={`h-10 w-10 transition-colors sm:h-11 sm:w-11 ${powerColorClass} ${
                    isAiLoading ? 'animate-pulse' : ''
                  }`}
                  strokeWidth={2.4}
                />
              </span>
            </button>

            <div className="mt-2.5 text-center">
              <div className="text-xs font-bold tracking-[0.22em] text-[#f2e9d8]">
                POWER
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#9ea8a1] tabular-nums sm:text-xs">
                {powerLabel}
              </div>
            </div>

            {/* Phosphor-Glass Annunciator Strip */}
            <div className="mt-4 w-full rounded-lg border border-[#947745] bg-[#0c1410] p-3 sm:mt-5 sm:p-4">
              <div className="grid grid-cols-2 divide-x divide-[#25352b] text-center font-mono text-xs sm:text-sm">
                <div className="px-1.5 py-0.5">
                  <span
                    className={
                      hostStatus?.chatReady
                        ? 'font-semibold text-[#99ffad]'
                        : 'text-[#849289]'
                    }
                  >
                    CHAT {hostStatus?.chatReady ? 'READY' : 'OFF'}
                  </span>
                </div>
                <div className="px-1.5 py-0.5">
                  <span
                    className={
                      hostStatus?.imageReady
                        ? 'font-semibold text-[#99ffad]'
                        : 'text-[#849289]'
                    }
                  >
                    IMAGE {hostStatus?.imageReady ? 'READY' : 'OFF'}
                  </span>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 border-t border-[#1e2c23] pt-2 font-mono text-[11px] text-[#7ea18a] tabular-nums">
                <span className="max-w-[200px] truncate sm:max-w-none">
                  {activeDeviceLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>{isConnected ? aiState : 'OFFLINE'}</span>
              </div>
            </div>

            {/* Separate Chat AI & Image AI Switches */}
            <div className="mt-2.5 grid w-full grid-cols-2 items-start text-center">
              <MechanicalHomeToggle
                label="Enable Chat AI"
                checked={chatChecked}
                disabled={switchesLocked}
                onToggle={() => onToggleDesiredService('chat')}
              />
              <MechanicalHomeToggle
                label="Enable Image AI"
                checked={imageChecked}
                disabled={switchesLocked}
                onToggle={() => onToggleDesiredService('image')}
              />
            </div>

            <p className="mt-0.5 text-center text-[11px] text-[#8f9693] sm:text-xs">
              {switchesLocked
                ? 'หยุด POWER ก่อนเพื่อเปลี่ยนสวิตช์ Chat / Image'
                : 'เลือกเปิดสวิตช์ Chat AI / Image AI ก่อนกด POWER'}
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-[#6e3636] bg-[#281818] px-3.5 py-2.5 text-xs text-[#f2a7a7]">
              {error}
            </div>
          )}

          {isConnected &&
            hostStatus?.protocol === 'nirvana-lan' &&
            !hostStatus.powerAllowed && (
              <p className="text-center text-xs text-[#e5c787]">
                เครื่องนี้ยังไม่ได้เปิดสิทธิ์ Remote Power บน PC
              </p>
            )}

          {isConnected &&
            hostStatus?.protocol === 'nirvana-lan' &&
            !hostStatus.batchAllowed && (
              <p className="text-center text-xs text-[#e5c787]">
                กรุณาเปิด SHARE MY AI บนเครื่อง PC เพื่อให้แชทและสร้างรูปได้
              </p>
            )}

          {/* Thumb-Zone Primary Controls: Chat + Image + Room Device Trigger */}
          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#dfc48f] to-[#ab8445] px-3 py-2.5 text-xs font-bold tracking-wide text-[#191610] transition-transform active:scale-[0.98] sm:min-h-[54px] sm:rounded-lg sm:text-sm whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
                <span>CHAT AI</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('image')}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[#947745] bg-gradient-to-b from-[#343835] to-[#1a1d1c] px-3 py-2.5 text-xs font-bold tracking-wide text-[#f2e9d8] transition-transform active:scale-[0.98] hover:border-[#c69c53] sm:min-h-[54px] sm:rounded-lg sm:text-sm whitespace-nowrap cursor-pointer"
              >
                <ImageIcon className="h-4 w-4 shrink-0 text-[#c69c53] sm:h-5 sm:w-5" />
                <span>IMAGE GEN</span>
              </button>
            </div>

            {/* Room Device Selector Row (Tap to open Mobile Bottom Sheet / Desktop Modal) */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeviceSheetOpen(true)}
                className="flex min-h-[48px] min-w-0 flex-1 items-center justify-between gap-3 rounded-xl border border-[#32383a] bg-[#141819] px-3.5 py-2 text-left transition-colors hover:border-[#c69c53] sm:rounded-lg cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-[#9ea5a2]">
                    เครื่องในห้อง (Room Device)
                  </div>
                  <div className="truncate font-mono text-xs text-[#f2e9d8] tabular-nums">
                    {activeDeviceLabel}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#c69c53]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setDeviceSheetOpen(true);
                  onScan();
                }}
                disabled={scanning}
                aria-label="Scan Room LAN"
                className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#c69c53] bg-[#222729] px-3 text-[#f2e9d8] hover:bg-[#2c3234] disabled:opacity-50 sm:rounded-lg cursor-pointer"
              >
                <Radar
                  className={`h-5 w-5 text-[#c69c53] ${scanning ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Room Device Bottom Sheet (Mobile) / Centered Dialog (Desktop) */}
      {deviceSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setDeviceSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="เลือกเครื่องที่จะเปิดใช้งานในห้อง"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85dvh] w-full flex-col rounded-t-3xl border-t border-[#4b412e] bg-[#1b2022] pb-[env(safe-area-inset-bottom)] sm:max-w-lg sm:rounded-2xl sm:border"
          >
            {/* Mobile Drag Handle */}
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#454c4e] sm:hidden" />

            <div className="flex items-center justify-between border-b border-[#2e3436] px-5 py-3.5">
              <div>
                <h2 className="text-base font-semibold text-[#f2e9d8]">
                  เลือกเครื่องในห้อง
                </h2>
                <p className="text-xs text-[#9ea5a2]">
                  เลือก PC ในวง Wi-Fi หรือกรอก IP / Key
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeviceSheetOpen(false)}
                aria-label="ปิด"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#a6aba8] hover:text-[#f2e9d8] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Scan Button */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#c2c6c3]">
                  อุปกรณ์ที่พบในวง LAN ({peers.length})
                </span>
                <button
                  type="button"
                  onClick={onScan}
                  disabled={scanning}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#c69c53] bg-[#262b2d] px-3.5 py-2 text-xs font-medium text-[#f2e9d8] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Radar
                    className={`h-4 w-4 text-[#c69c53] ${scanning ? 'animate-spin' : ''}`}
                  />
                  <span>{scanning ? 'กำลังสแกน...' : 'Scan Room'}</span>
                </button>
              </div>

              {listenerWarning && (
                <p className="rounded-lg border border-[#5f4d28] bg-[#221d14] px-3 py-2 text-xs text-[#e5c787]">
                  {listenerWarning}
                </p>
              )}

              {scanError && (
                <p className="rounded-lg border border-[#6e3636] bg-[#281818] px-3 py-2 text-xs text-[#f2a7a7]">
                  {scanError}
                </p>
              )}

              {peers.length > 0 && (
                <div className="divide-y divide-[#2a3032] rounded-xl border border-[#2a3032] bg-[#0c1410]">
                  {peers.map((peer) => {
                    const selected = config.ip === peer.address;
                    return (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => handleSelectPeer(peer)}
                        className={`flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                          selected ? 'bg-[#17281e]' : 'hover:bg-[#122018]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-medium text-[#f2e9d8]">
                            <Server className="h-4 w-4 shrink-0 text-[#c69c53]" />
                            <span className="truncate">{peer.name}</span>
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-[#8ce0a2] tabular-nums">
                            {peer.address} · {peer.ready ? (peer.busy ? 'BUSY' : 'AI ON') : 'STANDBY'}
                          </div>
                        </div>
                        <span className="text-xs font-medium text-[#c69c53] whitespace-nowrap shrink-0">
                          {selected ? 'เลือกอยู่' : 'เลือก'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Manual Host Form (16px inputs on mobile prevent iOS auto-zoom) */}
              <form
                id="room-device-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  onConnect();
                  setDeviceSheetOpen(false);
                }}
                className="space-y-3 border-t border-[#2e3436] pt-4"
              >
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#111516] p-1">
                  <button
                    type="button"
                    onClick={() => switchProtocol('nirvana-lan')}
                    className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      config.protocol === 'nirvana-lan'
                        ? 'bg-[#c69c53] text-[#161a1b]'
                        : 'text-[#c2c6c3]'
                    }`}
                  >
                    Nirvana (47833)
                  </button>
                  <button
                    type="button"
                    onClick={() => switchProtocol('direct-http')}
                    className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      config.protocol === 'direct-http'
                        ? 'bg-[#c69c53] text-[#161a1b]'
                        : 'text-[#c2c6c3]'
                    }`}
                  >
                    Direct HTTP (5001)
                  </button>
                </div>

                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-8">
                    <label htmlFor="sheet-ip" className="block text-xs text-[#b5bbb8]">
                      IP เครื่อง PC ในห้อง
                    </label>
                    <input
                      id="sheet-ip"
                      type="text"
                      inputMode="decimal"
                      placeholder="192.168.1.50"
                      value={config.ip}
                      onChange={(e) =>
                        onChangeConfig({ ...config, ip: e.target.value })
                      }
                      className="mt-1 min-h-[46px] w-full rounded-xl border border-[#384042] bg-[#0c1410] px-3 py-2 font-mono text-base text-[#8ce0a2] placeholder-[#4a5c51] focus:border-[#c69c53] focus:outline-none sm:text-sm tabular-nums"
                    />
                  </div>
                  <div className="col-span-4">
                    <label htmlFor="sheet-port" className="block text-xs text-[#b5bbb8]">
                      Port
                    </label>
                    <input
                      id="sheet-port"
                      type="number"
                      min={1}
                      max={65535}
                      value={config.port}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          port:
                            Number(e.target.value) ||
                            (config.protocol === 'nirvana-lan' ? 47833 : 5001),
                        })
                      }
                      className="mt-1 min-h-[46px] w-full rounded-xl border border-[#384042] bg-[#0c1410] px-3 py-2 font-mono text-base text-[#8ce0a2] focus:border-[#c69c53] focus:outline-none sm:text-sm tabular-nums"
                    />
                  </div>
                </div>

                {config.protocol === 'nirvana-lan' && (
                  <div>
                    <label htmlFor="sheet-key" className="block text-xs text-[#b5bbb8]">
                      Connection Key (24+ ตัวอักษร)
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        id="sheet-key"
                        type={showSecret ? 'text' : 'password'}
                        autoComplete="off"
                        placeholder="วาง Connection Key จาก PC"
                        value={config.secret}
                        onChange={(e) =>
                          onChangeConfig({ ...config, secret: e.target.value })
                        }
                        className="min-h-[46px] w-full rounded-xl border border-[#384042] bg-[#0c1410] px-3 py-2 font-mono text-base text-[#8ce0a2] placeholder-[#4a5c51] focus:border-[#c69c53] focus:outline-none sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((v) => !v)}
                        aria-label={showSecret ? 'ซ่อน Key' : 'แสดง Key'}
                        className="inline-flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border border-[#384042] bg-[#262b2d] text-[#c2c6c3] cursor-pointer"
                      >
                        {showSecret ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            </div>

            {/* Sticky Bottom Sheet Actions */}
            <div className="flex items-center gap-2.5 border-t border-[#2e3436] px-5 py-3.5">
              <button
                type="submit"
                form="room-device-form"
                disabled={connecting}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[#c69c53] px-4 py-2.5 text-sm font-semibold text-[#161a1b] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {connecting
                  ? 'กำลังเชื่อมต่อ...'
                  : isConnected
                    ? 'บันทึกและรีเฟรช'
                    : 'เชื่อมต่อเครื่องนี้'}
              </button>
              {isConnected && (
                <button
                  type="button"
                  onClick={() => {
                    onDisconnect();
                    setDeviceSheetOpen(false);
                  }}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#4a5254] bg-[#262b2d] px-4 py-2.5 text-sm font-medium text-[#f2e9d8] whitespace-nowrap cursor-pointer"
                >
                  ตัดการเชื่อมต่อ
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  ChevronRight,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Monitor,
  RefreshCw,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AI_MODELS,
  WHATSAPP_CHANNEL_URL,
  type AiConfigState,
  type AiProvider,
  type ToolId,
} from '../types';
import { collectRuntimeDeviceSpecs, parseDeviceFromUserAgent, type DeviceSpecs } from '../utils/device';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  displayName: string;
  aiConfig: AiConfigState;
  onUpdateAiConfig: (next: AiConfigState) => void;
  onOpenTool: (id: ToolId) => void;
}

export function Drawer({
  open,
  onClose,
  displayName,
  aiConfig,
  onUpdateAiConfig,
  onOpenTool,
}: DrawerProps) {
  const [specs, setSpecs] = useState<DeviceSpecs>(() =>
    parseDeviceFromUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : '', {
      deviceMemory: typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined,
      screenWidth: typeof window !== 'undefined' ? window.screen.width : undefined,
      screenHeight: typeof window !== 'undefined' ? window.screen.height : undefined,
      dpr: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
    })
  );
  const [showKey, setShowKey] = useState(false);
  const [liveGeminiModels, setLiveGeminiModels] = useState<Array<{ id: string; label: string }>>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelFetchNote, setModelFetchNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const refresh = () => {
      void collectRuntimeDeviceSpecs().then((next) => {
        if (active) setSpecs(next);
      });
    };
    refresh();
    window.addEventListener('resize', refresh);
    return () => {
      active = false;
      window.removeEventListener('resize', refresh);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedModel =
    AI_MODELS.find((m) => m.id === aiConfig.modelId) ||
    (liveGeminiModels.some((m) => m.id === aiConfig.modelId)
      ? {
          id: aiConfig.modelId,
          label: liveGeminiModels.find((m) => m.id === aiConfig.modelId)?.label || aiConfig.modelId,
          provider: 'gemini' as AiProvider,
          providerLabel: 'Gemini API',
          requiresUserKey: true,
          description: 'Model live terdeteksi langsung dari API key Google AI Studio Anda.',
        }
      : AI_MODELS[0]);
  const externalProvider = selectedModel.provider;
  const activeExternalKey = aiConfig.externalKeys[externalProvider] || '';

  const handleModelChange = (modelId: string) => {
    onUpdateAiConfig({ ...aiConfig, modelId });
  };

  const handleKeyChange = (provider: AiProvider, value: string) => {
    setModelFetchNote(null);
    onUpdateAiConfig({
      ...aiConfig,
      externalKeys: {
        ...aiConfig.externalKeys,
        [provider]: value,
      },
    });
  };

  const handleFetchLiveGeminiModels = async () => {
    const key = (aiConfig.externalKeys.gemini || '').trim();
    if (!key) {
      setModelFetchNote('Isi API key Gemini terlebih dahulu untuk memuat model aktif.');
      return;
    }
    setLoadingModels(true);
    setModelFetchNote(null);
    try {
      const resp = await fetch('/api/gemini/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionApiKey: key }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        models?: Array<{ id: string; label: string }>;
        recommended?: string | null;
        error?: string;
      };
      if (!resp.ok || !json.models?.length) {
        setModelFetchNote(json.error || 'Tidak ada model Gemini aktif yang dapat dimuat.');
        return;
      }
      setLiveGeminiModels(json.models);
      if (json.recommended) {
        onUpdateAiConfig({ ...aiConfig, modelId: json.recommended });
      }
      setModelFetchNote(`Ditemukan ${json.models.length} model aktif dari key Anda.`);
    } catch {
      setModelFetchNote('Gagal menghubungi server untuk memeriksa model Gemini.');
    } finally {
      setLoadingModels(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex"
      role="dialog"
      aria-modal="true"
      aria-label="Menu & Pengaturan Model XZTOOLS"
      data-testid="app-drawer"
    >
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <aside className="relative z-10 w-[min(90vw,360px)] h-full glass-panel-sharp border-r border-white/16 border-l-0 border-y-0 flex flex-col animate-xz-drawer">
        {/* Top Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="neu-icon-tile w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
              <span className="font-display font-bold text-sm tracking-wider text-white">XZ</span>
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-[15px] tracking-tight text-white truncate">
                XZTOOLS
              </div>
              <div className="text-xs text-[#9aa7bc] truncate">
                {displayName || 'Pengguna XZURE'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="glass-btn-secondary min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-[#9aa7bc] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Dynamic Device Specifications */}
          <section className="space-y-2.5" data-testid="drawer-device-specs">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9aa4b4]">
                Informasi Perangkat
              </h3>
              <span className="text-[11px] font-mono text-[#7aa7e0]">{specs.platformLabel}</span>
            </div>
            <div className="neu-well rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex items-center gap-2 text-xs font-mono text-[#9aa4b4] shrink-0">
                  <Smartphone className="w-3.5 h-3.5 text-[#c8d4e8]" />
                  DEVICE :
                </span>
                <span className="text-xs font-mono font-medium text-white text-right truncate" data-testid="spec-device">
                  {specs.device}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex items-center gap-2 text-xs font-mono text-[#9aa4b4] shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#c8d4e8]" />
                  ANDROID :
                </span>
                <span className="text-xs font-mono font-medium text-white text-right truncate" data-testid="spec-android">
                  {specs.androidOrOs}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex items-center gap-2 text-xs font-mono text-[#9aa4b4] shrink-0">
                  <Cpu className="w-3.5 h-3.5 text-[#c8d4e8]" />
                  RAM :
                </span>
                <span className="text-xs font-mono font-medium text-white text-right tabular-nums" data-testid="spec-ram">
                  {specs.ram}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex items-center gap-2 text-xs font-mono text-[#9aa4b4] shrink-0">
                  <Monitor className="w-3.5 h-3.5 text-[#c8d4e8]" />
                  RESOLUSI :
                </span>
                <span className="text-xs font-mono font-medium text-white text-right tabular-nums" data-testid="spec-resolution">
                  {specs.resolution}
                </span>
              </div>
            </div>
          </section>

          {/* AI Multi-Model & Optional Session Key */}
          <section className="space-y-3" data-testid="drawer-ai-settings">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9aa4b4]">
                Model AI &amp; API Key
              </h3>
              <span className="text-[11px] font-mono text-[#7fb0ee]">
                {selectedModel.providerLabel}
              </span>
            </div>

            <div className="neu-well rounded-2xl p-4 space-y-3.5">
              <div className="space-y-1.5">
                <label htmlFor="xz-model-select" className="block text-xs font-medium text-[#d4dceb]">
                  Pilih Model Aktif
                </label>
                <div className="relative">
                  <select
                    id="xz-model-select"
                    value={aiConfig.modelId}
                    onChange={(e) => handleModelChange(e.target.value)}
                    className="w-full appearance-none glass-input rounded-xl pl-3.5 pr-10 py-2.5 text-sm font-medium bg-[#0b0f17] text-white cursor-pointer"
                    data-testid="ai-model-select"
                  >
                    {AI_MODELS.map((m) => (
                      <option key={m.id} value={m.id} className="bg-[#0b0f17] text-white">
                        {m.label} ({m.providerLabel})
                      </option>
                    ))}
                    {liveGeminiModels
                      .filter((lm) => !AI_MODELS.some((m) => m.id === lm.id))
                      .map((lm) => (
                        <option key={lm.id} value={lm.id} className="bg-[#0b0f17] text-white">
                          {lm.label} (Live Key)
                        </option>
                      ))}
                  </select>
                  <ChevronRight className="w-4 h-4 text-[#9aa4b4] rotate-90 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
                <p className="text-[11px] leading-relaxed text-[#9aa4b4]">
                  {selectedModel.description}
                </p>
                {externalProvider === 'gemini' && (
                  <div className="pt-1 flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleFetchLiveGeminiModels()}
                      disabled={loadingModels}
                      className="w-full min-h-[34px] px-3 rounded-xl glass-btn-secondary text-[11px] font-medium flex items-center justify-center gap-1.5"
                    >
                      {loadingModels ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7fb0ee]" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 text-[#7fb0ee]" />
                      )}
                      <span>Deteksi Model Aktif dari API Key</span>
                    </button>
                    {modelFetchNote && (
                      <p className="text-[11px] font-mono text-[#7fb0ee]">{modelFetchNote}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <label
                  htmlFor="xz-external-key"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#d4dceb]"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#7aa7e0]" />
                  API Key {selectedModel.providerLabel} (khusus sesi ini)
                </label>
                <div className="relative">
                  <input
                    id="xz-external-key"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={activeExternalKey}
                    onChange={(e) => handleKeyChange(externalProvider, e.target.value)}
                    placeholder={`Tempel API key ${selectedModel.providerLabel}...`}
                    className="w-full glass-input rounded-xl pl-3.5 pr-11 py-2.5 text-xs font-mono"
                    data-testid="external-api-key-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    aria-label={showKey ? 'Sembunyikan API key' : 'Tampilkan API key'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#9aa4b4] hover:text-white"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[#7f8ba0] leading-relaxed">
                  Kunci hanya disimpan sementara di memori sesi ini dan tidak ditulis ke penyimpanan lokal. Mendukung API key Gemini, ChatGPT (OpenAI), DeepSeek, Claude (Anthropic), Groq, dan OpenRouter.
                </p>
              </div>
            </div>
          </section>

          {/* Quick Actions */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9aa4b4]">
              Akses Cepat
            </h3>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'aichat', label: 'AI Chat (Multi-Model)' },
                  { id: 'stream', label: 'Stream YouTube' },
                  { id: 'komik', label: 'Komik & Manhwa' },
                  { id: 'musik', label: 'Playlist Lagu' },
                  { id: 'poster', label: 'Buat Poster HD' },
                  { id: 'zxdeploy', label: 'ZXDeploy Code Studio' },
                  { id: 'profile', label: 'Profil Lokal' },
                  { id: 'settings', label: 'Pengaturan Data' },
                ] as Array<{ id: ToolId; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTool(item.id);
                  }}
                  className="w-full min-h-[46px] px-4 rounded-xl glass-btn-secondary flex items-center justify-between text-sm text-[#e6edf7]"
                >
                  <span>{item.label}</span>
                  <ChevronRight className="w-4 h-4 text-[#7f8ea6]" />
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Footer Links */}
        <div className="px-5 py-4 border-t border-white/10 space-y-2">
          <a
            href={WHATSAPP_CHANNEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[44px] px-4 rounded-xl glass-btn-secondary flex items-center justify-between text-xs font-medium"
          >
            <span>Saluran Resmi XZURE</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#9aa4b4]" />
          </a>
        </div>
      </aside>
    </div>
  );
}

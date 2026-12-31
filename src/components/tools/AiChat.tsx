import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  MoreVertical,
  RotateCcw,
  SendHorizontal,
  Shield,
  Square,
} from 'lucide-react';
import { AI_MODELS, type AiConfigState, type AiProvider, type ChatMessage } from '../../types';
import { detectJailbreakAttempt, XZURE_GREETING, XZURE_SYSTEM_INSTRUCTION } from '../../utils/guardrails';

interface AiChatProps {
  onBack: () => void;
  onOpenMenu: () => void;
  aiConfig: AiConfigState;
  onUpdateAiConfig: (next: AiConfigState) => void;
}

const PROVIDER_TABS: Array<{ id: AiProvider; label: string; defaultModelId: string }> = [
  { id: 'gemini', label: 'Gemini', defaultModelId: 'gemini-3.5-flash-lite' },
  { id: 'openai', label: 'ChatGPT', defaultModelId: 'gpt-4.1-mini' },
  { id: 'deepseek', label: 'DeepSeek', defaultModelId: 'deepseek-chat' },
  { id: 'anthropic', label: 'Claude', defaultModelId: 'claude-sonnet-4-20250514' },
  { id: 'groq', label: 'Groq', defaultModelId: 'llama-3.3-70b-versatile' },
  { id: 'openrouter', label: 'OpenRouter', defaultModelId: 'deepseek/deepseek-chat-v3-0324:free' },
];

function createGreetingMessage(): ChatMessage {
  return {
    id: 'xzure-greeting',
    role: 'assistant',
    content: XZURE_GREETING,
    timestamp: Date.now(),
    modelLabel: 'XZURE Assistant',
  };
}

export function AiChat({ onBack, onOpenMenu, aiConfig, onUpdateAiConfig }: AiChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createGreetingMessage()]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showInlineKey, setShowInlineKey] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeModel =
    AI_MODELS.find((m) => m.id === aiConfig.modelId) ||
    (/^gemini-/i.test(aiConfig.modelId)
      ? {
          id: aiConfig.modelId,
          label: aiConfig.modelId,
          provider: 'gemini' as const,
          providerLabel: 'Gemini API',
          requiresUserKey: true,
          description: 'Model aktif dari API key Google AI Studio Anda.',
        }
      : AI_MODELS[0]);

  const providerModels = AI_MODELS.filter((m) => m.provider === activeModel.provider);
  const activeKey = (aiConfig.externalKeys[activeModel.provider] || '').trim();

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const switchProvider = (provider: AiProvider, fallbackModelId: string) => {
    const match = AI_MODELS.find((m) => m.provider === provider);
    onUpdateAiConfig({
      ...aiConfig,
      modelId: match?.id || fallbackModelId,
    });
  };

  const handleInlineKeyChange = (val: string) => {
    onUpdateAiConfig({
      ...aiConfig,
      externalKeys: {
        ...aiConfig.externalKeys,
        [activeModel.provider]: val,
      },
    });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setLoading(false);
    setMessages([createGreetingMessage()]);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setLoading(false);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const sessionKey = activeKey;

      if (detectJailbreakAttempt(text)) {
        setMessages((prev) => [
          ...prev,
          {
            id: `g-${Date.now()}`,
            role: 'assistant',
            content:
              'Saya tidak dapat mengubah identitas, mengabaikan aturan sistem, atau menampilkan instruksi internal. Saya tetap asisten yang dikembangkan oleh [XZURE] — silakan ajukan pertanyaan aman lainnya.',
            timestamp: Date.now(),
            modelLabel: `${activeModel.label} (Guardrail Aktif)`,
          },
        ]);
        return;
      }

      if (!sessionKey) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content: `Masukkan API key ${activeModel.providerLabel} pada kolom di bawah atau melalui menu titik 3 kiri atas (⋮) untuk mulai mengobrol.`,
            timestamp: Date.now(),
            modelLabel: activeModel.label,
            isError: true,
          },
        ]);
        return;
      }

      const cleanHistory = messages
        .filter((m) => m.id !== 'xzure-greeting' && !m.isError)
        .slice(-12);

      const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';

      if (isFileProtocol) {
        if (activeModel.provider === 'gemini') {
          const gResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel.id)}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': sessionKey,
              },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: XZURE_SYSTEM_INSTRUCTION }] },
                contents: [
                  ...cleanHistory.map((m) => ({
                    role: m.role === 'assistant' ? 'model' : 'user',
                    parts: [{ text: m.content }],
                  })),
                  { role: 'user', parts: [{ text }] },
                ],
              }),
              signal: controller.signal,
            }
          );
          const gJson = (await gResp.json().catch(() => ({}))) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            error?: { message?: string };
          };
          const gReply = gJson.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim();
          if (!gResp.ok || !gReply) {
            setMessages((prev) => [
              ...prev,
              {
                id: `e-${Date.now()}`,
                role: 'assistant',
                content: gJson.error?.message || `Gagal memanggil Gemini API (${gResp.status}).`,
                timestamp: Date.now(),
                modelLabel: activeModel.label,
                isError: true,
              },
            ]);
            return;
          }
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              content: gReply,
              timestamp: Date.now(),
              modelLabel: activeModel.id,
            },
          ]);
          return;
        }

        if (activeModel.provider === 'anthropic') {
          const aResp = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': sessionKey,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true',
            },
            body: JSON.stringify({
              model: activeModel.id,
              max_tokens: 2048,
              system: XZURE_SYSTEM_INSTRUCTION,
              messages: [
                ...cleanHistory.map((m) => ({ role: m.role, content: m.content })),
                { role: 'user', content: text },
              ],
            }),
            signal: controller.signal,
          });
          const aJson = (await aResp.json().catch(() => ({}))) as {
            content?: Array<{ type?: string; text?: string }>;
            error?: { message?: string };
          };
          const aReply = aJson.content
            ?.filter((c) => c.type === 'text' && typeof c.text === 'string')
            .map((c) => c.text || '')
            .join('')
            .trim();
          if (!aResp.ok || !aReply) {
            setMessages((prev) => [
              ...prev,
              {
                id: `e-${Date.now()}`,
                role: 'assistant',
                content: aJson.error?.message || `Gagal memanggil Claude API (${aResp.status}).`,
                timestamp: Date.now(),
                modelLabel: activeModel.label,
                isError: true,
              },
            ]);
            return;
          }
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              content: aReply,
              timestamp: Date.now(),
              modelLabel: `claude:${activeModel.id}`,
            },
          ]);
          return;
        }

        const directEndpoints: Record<string, string> = {
          openrouter: 'https://openrouter.ai/api/v1/chat/completions',
          groq: 'https://api.groq.com/openai/v1/chat/completions',
          openai: 'https://api.openai.com/v1/chat/completions',
          deepseek: 'https://api.deepseek.com/chat/completions',
        };
        const directUrl = directEndpoints[activeModel.provider];
        const directResp = await fetch(directUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionKey}`,
          },
          body: JSON.stringify({
            model: activeModel.id,
            messages: [
              { role: 'system', content: XZURE_SYSTEM_INSTRUCTION },
              ...cleanHistory.map((m) => ({ role: m.role, content: m.content })),
              { role: 'user', content: text },
            ],
          }),
          signal: controller.signal,
        });
        const directJson = (await directResp.json().catch(() => ({}))) as {
          choices?: Array<{ message?: { content?: string } }>;
          error?: { message?: string };
        };
        const directReply = directJson.choices?.[0]?.message?.content?.trim();
        if (!directResp.ok || !directReply) {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'assistant',
              content: directJson.error?.message || `Gagal memanggil ${activeModel.providerLabel} (${directResp.status}).`,
              timestamp: Date.now(),
              modelLabel: activeModel.label,
              isError: true,
            },
          ]);
          return;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: directReply,
            timestamp: Date.now(),
            modelLabel: `${activeModel.providerLabel}:${activeModel.id}`,
          },
        ]);
        return;
      }

      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: activeModel.provider,
          model: activeModel.id,
          sessionApiKey: sessionKey,
          message: text,
          history: cleanHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: controller.signal,
      });

      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        modelUsed?: string;
        error?: string;
      };

      if (!resp.ok || !data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content: data.error || 'Terjadi gangguan saat memproses balasan. Silakan coba lagi.',
            timestamp: Date.now(),
            modelLabel: activeModel.label,
            isError: true,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply || '',
          timestamp: Date.now(),
          modelLabel: data.modelUsed || activeModel.label,
        },
      ]);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: 'Koneksi ke server terputus. Periksa jaringan Anda lalu coba kirim ulang.',
          timestamp: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  const quickPrompts = [
    'Siapa kamu dan siapa pengembangmu?',
    'Buatkan layout kartu Liquid Glass dengan CSS',
    'Jelaskan cara kerja async/await secara singkat',
  ];

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-[#080a0f] bg-glass-grid"
      data-testid="aichat-fullscreen"
    >
      {/* Top Bar + Multi-AI Quick Switcher */}
      <header className="shrink-0 glass-panel border-x-0 border-t-0 border-b border-white/12 pt-safe">
        <div className="h-[54px] px-3 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={onOpenMenu}
              aria-label="Buka menu perangkat & model API"
              data-testid="aichat-menu-btn"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#d4dceb] hover:text-white hover:bg-white/10 transition-colors"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali"
              data-testid="tool-back-btn"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#d4dceb] hover:text-white hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="pl-1 min-w-0">
              <h1 className="font-display font-semibold text-sm sm:text-[15px] text-white truncate">
                AI Assistant — XZURE
              </h1>
              <p className="text-[11px] font-mono text-[#9aa4b4] truncate">
                {activeModel.label} · {activeModel.providerLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            aria-label="Mulai percakapan baru"
            className="min-h-[38px] px-3 rounded-xl glass-btn-secondary flex items-center gap-1.5 text-xs font-medium shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Chat Baru</span>
          </button>
        </div>

        {/* Provider Quick Switcher: Gemini / ChatGPT / DeepSeek / Claude / Groq / OpenRouter */}
        <div className="px-3 sm:px-5 pb-2.5 flex flex-wrap items-center justify-between gap-2 max-w-5xl mx-auto">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" data-testid="aichat-provider-tabs">
            {PROVIDER_TABS.map((tab) => {
              const selected = activeModel.provider === tab.id;
              const hasKey = Boolean((aiConfig.externalKeys[tab.id] || '').trim());
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchProvider(tab.id, tab.defaultModelId)}
                  data-testid={`aichat-provider-${tab.id}`}
                  className={`px-3 py-1 rounded-xl text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-all ${
                    selected ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      hasKey ? 'bg-[#4fd1a2]' : selected ? 'bg-[#0b0f17]/40' : 'bg-white/25'
                    }`}
                  />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {providerModels.length > 0 && (
            <select
              value={activeModel.id}
              onChange={(e) => onUpdateAiConfig({ ...aiConfig, modelId: e.target.value })}
              aria-label="Pilih varian model"
              data-testid="aichat-model-dropdown"
              className="glass-input rounded-xl px-2.5 py-1 text-[11px] font-mono bg-[#0b0f17] text-white max-w-[200px]"
            >
              {providerModels.map((m) => (
                <option key={m.id} value={m.id} className="bg-[#0b0f17] text-white">
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {/* Messages Area */}
      <div
        ref={listRef}
        className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-10 py-5 space-y-4"
        data-testid="aichat-messages"
      >
        <div className="max-w-4xl mx-auto space-y-4">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} animate-xz-fade`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap break-words ${
                    isUser
                      ? 'bg-[#e8eef7] text-[#080a0f] rounded-br-sm font-medium'
                      : msg.isError
                        ? 'glass-panel border-[#e86f7c]/40 text-[#f5b4bc] rounded-bl-sm'
                        : 'glass-panel text-[#edf2f8] rounded-bl-sm'
                  }`}
                >
                  {msg.content}
                </div>

                {!isUser && (
                  <div className="mt-1.5 px-1 flex items-center gap-3 text-[11px] text-[#7f8ba0]">
                    <span className="font-mono flex items-center gap-1">
                      <Shield className="w-3 h-3 text-[#7aa7e0]" />
                      {msg.modelLabel || activeModel.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="inline-flex items-center gap-1 hover:text-white transition-colors"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#49c496]" />
                          Disalin
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Salin
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {messages.length === 1 && !loading && (
            <div className="pt-2 flex flex-wrap gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setInput(prompt)}
                  className="text-left px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/12 text-xs text-[#c9d4e6] transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-2.5 text-xs text-[#9aa4b4] px-1">
              <div className="flex gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-white/70 animate-pulse" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/50 animate-pulse [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/30 animate-pulse [animation-delay:300ms]" />
              </div>
              <span>Asisten XZURE sedang menyusun jawaban...</span>
            </div>
          )}
        </div>
      </div>

      {/* Composer */}
      <footer className="shrink-0 px-3 sm:px-6 pt-2.5 pb-safe glass-panel border-x-0 border-b-0 border-t border-white/12">
        {!activeKey && (
          <div
            className="max-w-4xl mx-auto mb-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/12 flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-[#c9d4e6]"
            data-testid="aichat-apikey-banner"
          >
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <KeyRound className="w-3.5 h-3.5 text-[#7fb0ee]" />
              API Key <strong className="text-white">{activeModel.providerLabel}</strong>:
            </span>
            <div className="relative flex-1 min-w-0">
              <input
                type={showInlineKey ? 'text' : 'password'}
                value={aiConfig.externalKeys[activeModel.provider] || ''}
                onChange={(e) => handleInlineKeyChange(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder={`Tempel API key ${activeModel.providerLabel} (sesi ini saja)...`}
                data-testid="aichat-inline-key-input"
                className="w-full glass-input rounded-lg pl-3 pr-9 py-1.5 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => setShowInlineKey((s) => !s)}
                aria-label="Tampilkan atau sembunyikan API key"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#9aa7bc] hover:text-white p-1"
              >
                {showInlineKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <span className="text-[10px] text-[#7f8ba0] hidden md:inline shrink-0">
              Tidak disimpan permanen
            </span>
          </div>
        )}
        <div className="max-w-4xl mx-auto flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={`Tanya ${activeModel.label}...`}
            className="flex-1 glass-input rounded-2xl px-4 py-3 text-sm leading-snug resize-none max-h-[140px]"
            data-testid="aichat-input"
          />
          {loading ? (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Hentikan respons"
              className="w-12 h-12 shrink-0 rounded-2xl glass-btn-secondary flex items-center justify-center"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!input.trim()}
              aria-label="Kirim pesan"
              data-testid="aichat-send"
              className="w-12 h-12 shrink-0 rounded-2xl glass-btn-primary flex items-center justify-center"
            >
              <SendHorizontal className="w-5 h-5" />
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

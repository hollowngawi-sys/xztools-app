import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, Trash2 } from 'lucide-react';
import { sanitizeHref, validateHttpUrl } from '../../utils/url';

interface ShortHistoryItem {
  shortUrl: string;
  targetUrl: string;
  provider: string;
  createdAt: number;
}

const HISTORY_KEY = 'xztools_shortlinks_v1';

export function PemendekLink() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latest, setLatest] = useState<ShortHistoryItem | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [history, setHistory] = useState<ShortHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? (JSON.parse(raw) as ShortHistoryItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // Ignore
    }
  }, [history]);

  const handleShorten = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Masukkan URL tujuan yang ingin dipendekkan.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const isStandalone = typeof window !== 'undefined' && window.location.protocol === 'file:';
      if (isStandalone) {
        const valid = validateHttpUrl(trimmed);
        if (!valid) {
          setError('Masukkan URL http:// atau https:// yang valid.');
          return;
        }
        const directResp = await fetch(
          `https://is.gd/create.php?format=simple&url=${encodeURIComponent(valid.toString())}`
        );
        const shortText = (await directResp.text()).trim();
        if (!directResp.ok || !/^https:\/\/is\.gd\//.test(shortText)) {
          setError('Browser memblokir CORS pemendek link dari file lokal. Jalankan lewat URL aplikasi XZTOOLS agar semua layanan aktif penuh.');
          return;
        }
        const item: ShortHistoryItem = {
          shortUrl: shortText,
          targetUrl: valid.toString(),
          provider: 'is.gd',
          createdAt: Date.now(),
        };
        setLatest(item);
        setHistory((prev) => [item, ...prev.filter((h) => h.shortUrl !== item.shortUrl)].slice(0, 20));
        setUrl('');
        return;
      }

      const resp = await fetch('/api/shortlink', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        shortUrl?: string;
        targetUrl?: string;
        provider?: string;
        error?: string;
      };
      if (!resp.ok || !data.shortUrl || !data.targetUrl) {
        setError(data.error || 'Gagal memendekkan tautan.');
        return;
      }
      const item: ShortHistoryItem = {
        shortUrl: data.shortUrl,
        targetUrl: data.targetUrl,
        provider: data.provider || 'XZTOOLS Direct',
        createdAt: Date.now(),
      };
      setLatest(item);
      setHistory((prev) => [item, ...prev.filter((h) => h.shortUrl !== item.shortUrl)].slice(0, 20));
      setUrl('');
    } catch {
      setError('Koneksi gagal atau CORS diblokir pada mode file lokal.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUrl(text);
      setTimeout(() => setCopiedUrl((c) => (c === text ? null : c)), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-5" data-testid="shortlink-view">
      <div className="space-y-2">
        <label htmlFor="shortlink-input" className="text-xs font-medium text-[#d4dceb]">
          Tautan Panjang (Website atau Aplikasi)
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-[#7f8ba0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="shortlink-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleShorten();
              }}
              placeholder="https://contoh.com/halaman-panjang"
              className="w-full glass-input rounded-xl pl-10 pr-4 py-3 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleShorten()}
            disabled={loading}
            className="min-h-[46px] px-5 rounded-xl glass-btn-primary text-sm font-semibold shrink-0"
          >
            {loading ? 'Memproses...' : 'Pendekkan'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}

      {latest && (
        <div className="rounded-2xl glass-panel p-5 space-y-3 animate-xz-fade">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#49c496]">
            Berhasil Dipendekkan · {latest.provider}
          </div>
          <a
            href={sanitizeHref(latest.shortUrl)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="shortlink-result-anchor"
            className="block text-base font-mono font-semibold text-white hover:text-[#7aa7e0] underline underline-offset-4 break-all"
          >
            {latest.shortUrl}
          </a>
          <p className="text-xs text-[#8c97aa] truncate">Tujuan: {latest.targetUrl}</p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopy(latest.shortUrl)}
              className="min-h-[44px] rounded-xl glass-btn-secondary text-xs font-medium flex items-center justify-center gap-2"
            >
              {copiedUrl === latest.shortUrl ? (
                <Check className="w-4 h-4 text-[#49c496]" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copiedUrl === latest.shortUrl ? 'Tersalin' : 'Salin Link'}</span>
            </button>
            <a
              href={sanitizeHref(latest.shortUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] rounded-xl glass-btn-primary text-xs font-semibold flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Buka Langsung</span>
            </a>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9aa4b4]">
              Riwayat Tautan
            </h3>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                setLatest(null);
              }}
              className="text-xs text-[#7f8ba0] hover:text-[#e86f7c] flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          </div>
          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.shortUrl}
                className="rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <a
                    href={sanitizeHref(item.shortUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-sm font-mono text-white hover:text-[#7aa7e0] truncate"
                  >
                    {item.shortUrl}
                  </a>
                  <div className="text-[11px] text-[#7f8ba0] truncate mt-0.5">{item.targetUrl}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.shortUrl)}
                    aria-label="Salin link"
                    className="min-w-[38px] min-h-[38px] rounded-lg glass-btn-secondary flex items-center justify-center"
                  >
                    {copiedUrl === item.shortUrl ? (
                      <Check className="w-4 h-4 text-[#49c496]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <a
                    href={sanitizeHref(item.shortUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Buka link langsung"
                    className="min-w-[38px] min-h-[38px] rounded-lg glass-btn-primary flex items-center justify-center"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

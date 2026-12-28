import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Copy, ExternalLink, MessageCircle, Trash2 } from 'lucide-react';
import QRCode from 'qrcode';
import { normalizeWaPhone } from '../../utils/toolbox';

interface RecentWa {
  phone: string;
  label: string;
  ts: number;
}

const HISTORY_KEY = 'xztools_wa_direct_v1';

const COUNTRY_CODES = [
  { code: '62', label: 'ID +62' },
  { code: '60', label: 'MY +60' },
  { code: '65', label: 'SG +65' },
  { code: '1', label: 'US +1' },
  { code: '44', label: 'UK +44' },
  { code: '61', label: 'AU +61' },
  { code: '81', label: 'JP +81' },
  { code: '966', label: 'SA +966' },
];

const QUICK_TEMPLATES = [
  'Halo, saya mau bertanya tentang...',
  'Assalamualaikum, izin menghubungi.',
  'Permisi kak, apakah masih tersedia?',
  'Halo, ini link/konfirmasi pesanan saya.',
];

export function WaDirect() {
  const [countryCode, setCountryCode] = useState('62');
  const [rawPhone, setRawPhone] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [recent, setRecent] = useState<RecentWa[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed as RecentWa[]).slice(0, 8) : [];
    } catch {
      return [];
    }
  });

  const normalizedPhone = useMemo(
    () => normalizeWaPhone(rawPhone, countryCode),
    [rawPhone, countryCode]
  );

  const waLink = useMemo(() => {
    if (!normalizedPhone) return '';
    const base = `https://wa.me/${normalizedPhone}`;
    return message.trim() ? `${base}?text=${encodeURIComponent(message.trim())}` : base;
  }, [normalizedPhone, message]);

  useEffect(() => {
    if (!waLink) {
      setQrUrl('');
      return;
    }
    let active = true;
    void QRCode.toDataURL(waLink, { width: 220, margin: 1 })
      .then((d) => {
        if (active) setQrUrl(d);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [waLink]);

  const saveRecent = () => {
    if (!normalizedPhone) return;
    setRecent((prev) => {
      const next = [
        { phone: normalizedPhone, label: rawPhone.trim() || normalizedPhone, ts: Date.now() },
        ...prev.filter((r) => r.phone !== normalizedPhone),
      ].slice(0, 8);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleCopy = async () => {
    if (!waLink) return;
    try {
      await navigator.clipboard.writeText(waLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore
    }
  };

  const clearRecent = () => {
    setRecent([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-5 items-start max-w-4xl mx-auto" data-testid="wadirect-view">
      <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-[#4fd1a2]" />
            Kirim WhatsApp Tanpa Simpan Nomor
          </h3>
          <p className="text-xs text-[#9aa7bc]">
            Masukkan nomor seperti 081234567890 — otomatis dikonversi ke format internasional (+62).
          </p>
        </div>

        <div className="grid grid-cols-[110px_1fr] gap-2.5">
          <select
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            className="glass-input rounded-xl px-2.5 py-3 text-xs font-mono bg-[#0b0f17] text-white"
          >
            {COUNTRY_CODES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            type="tel"
            inputMode="tel"
            value={rawPhone}
            onChange={(e) => setRawPhone(e.target.value)}
            placeholder="0812-3456-7890"
            data-testid="wadirect-phone-input"
            className="glass-input rounded-xl px-4 py-3 text-sm font-mono"
          />
        </div>

        <div className="space-y-2">
          <label className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
            Pesan Awal (Opsional)
          </label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ketik pesan yang ingin dikirim..."
            data-testid="wadirect-msg-input"
            className="w-full glass-input rounded-xl px-4 py-3 text-sm resize-none"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setMessage(tpl)}
                className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-[11px] text-[#c8d4e6] transition-colors"
              >
                {tpl.slice(0, 26)}...
              </button>
            ))}
          </div>
        </div>

        {waLink && (
          <div className="neu-well rounded-xl px-3.5 py-2.5 text-xs font-mono text-[#7fb0ee] break-all" data-testid="wadirect-link-preview">
            {waLink}
          </div>
        )}

        <div className="grid grid-cols-[1fr_auto] gap-2.5">
          {waLink ? (
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={saveRecent}
              data-testid="wadirect-open-btn"
              className="min-h-[48px] rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-[#052e16] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Buka Chat WhatsApp
            </a>
          ) : (
            <div className="min-h-[48px] rounded-2xl bg-white/[0.06] text-[#8f9eb6] text-sm font-semibold flex items-center justify-center">
              Masukkan nomor HP terlebih dahulu
            </div>
          )}
          <button
            type="button"
            disabled={!waLink}
            onClick={() => void handleCopy()}
            className="min-h-[48px] px-4 rounded-2xl glass-btn-secondary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            {copied ? <Check className="w-4 h-4 text-[#4fd1a2]" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Disalin' : 'Salin'}
          </button>
        </div>
      </div>

      {/* QR & Recent */}
      <div className="space-y-4">
        <div className="glass-panel rounded-3xl p-5 flex flex-col items-center text-center space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
            QR Scan WhatsApp
          </div>
          {qrUrl ? (
            <div className="bg-white p-3 rounded-2xl shadow-lg">
              <img src={qrUrl} alt="QR WhatsApp" className="w-40 h-40" />
            </div>
          ) : (
            <div className="w-40 h-40 rounded-2xl neu-well flex items-center justify-center text-xs text-[#8f9eb6] px-4">
              QR otomatis muncul saat nomor diisi
            </div>
          )}
          {normalizedPhone && (
            <div className="text-xs font-mono text-[#c8d4e6]">+{normalizedPhone}</div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Terakhir Dibuka
            </span>
            {recent.length > 0 && (
              <button type="button" onClick={clearRecent} className="text-[11px] text-[#ee7784] hover:underline inline-flex items-center gap-1">
                <Trash2 className="w-3 h-3" /> Hapus
              </button>
            )}
          </div>
          {recent.length === 0 ? (
            <div className="text-xs text-[#8f9eb6] py-3">Belum ada riwayat nomor.</div>
          ) : (
            <div className="space-y-1.5">
              {recent.map((r) => (
                <button
                  key={r.phone}
                  type="button"
                  onClick={() => setRawPhone(r.phone)}
                  className="w-full text-left neu-well rounded-xl px-3 py-2 text-xs font-mono text-[#dce5f3] hover:bg-white/[0.06] flex justify-between"
                >
                  <span>+{r.phone}</span>
                  <span className="text-[#7fb0ee]">Pakai</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

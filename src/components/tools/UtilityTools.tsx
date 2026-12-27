import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSearch,
  Music2,
  Plus,
  RefreshCcw,
  Trash2,
} from 'lucide-react';
import { decodeText, encodeText, type CodecMode } from '../../utils/codec';
import { extractQrisSummary } from '../../utils/qris';
import { formatBytes } from '../../utils/audioWav';
import { sanitizeHref, validateHttpUrl } from '../../utils/url';
import { collectRuntimeDeviceSpecs, type DeviceSpecs } from '../../utils/device';

/* -------------------- 1. BUAT QR -------------------- */
export function MakeQrTool() {
  const [text, setText] = useState('https://whatsapp.com/channel/0029Vb9G6D71yT2AUCr8ey2c');
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const content = text.trim();
    if (!content) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(content, {
      width: 512,
      margin: 2,
      color: { dark: '#080a0f', light: '#ffffff' },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError('Teks terlalu panjang untuk kode QR.');
      });
    return () => {
      active = false;
    };
  }, [text]);

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <label htmlFor="makeqr-input" className="text-xs font-medium text-[#d4dceb]">
          Teks atau URL
        </label>
        <textarea
          id="makeqr-input"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ketik tautan atau teks..."
          className="w-full glass-input rounded-xl px-4 py-3 text-sm resize-none"
        />
      </div>

      {error && <div className="text-xs text-[#ffd2d7] bg-[#e86f7c]/12 border border-[#e86f7c]/35 rounded-xl p-3">{error}</div>}

      {dataUrl && (
        <div className="rounded-2xl glass-panel p-6 flex flex-col items-center gap-4">
          <img src={dataUrl} alt="Kode QR" className="w-56 h-56 rounded-2xl bg-white p-2" />
          <a
            href={dataUrl}
            download="qr-xztools.png"
            className="w-full max-w-xs min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Unduh PNG</span>
          </a>
        </div>
      )}
    </div>
  );
}

/* -------------------- 2. QRIS PARSER -------------------- */
export function QrisTool() {
  const [payload, setPayload] = useState('');
  const summary = useMemo(() => (payload.trim().length >= 8 ? extractQrisSummary(payload) : null), [payload]);

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <label htmlFor="qris-input" className="text-xs font-medium text-[#d4dceb]">
          Tempel Payload String QRIS (EMV TLV)
        </label>
        <textarea
          id="qris-input"
          rows={4}
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          placeholder="000201010211..."
          className="w-full glass-input rounded-xl px-4 py-3 text-xs font-mono resize-none"
        />
      </div>

      {summary && summary.fields.length > 0 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { k: 'Merchant', v: summary.merchantName },
              { k: 'Kota', v: summary.merchantCity },
              { k: 'Tipe', v: summary.initiationType },
              { k: 'Mata Uang', v: summary.currency },
              { k: 'Nominal', v: summary.amount },
              { k: 'CRC16', v: summary.crc },
            ].map((item) => (
              <div key={item.k} className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                <div className="text-[11px] text-[#8c97aa]">{item.k}</div>
                <div className="text-xs font-mono font-medium text-white mt-0.5 break-all">{item.v}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl glass-panel overflow-hidden divide-y divide-white/[0.07]">
            {summary.fields.map((field, idx) => (
              <div key={`${field.tag}-${idx}`} className="px-4 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[#7aa7e0]">[{field.tag}] {field.name}</span>
                  <span className="font-mono text-[#7f8ba0]">{field.length} ch</span>
                </div>
                <div className="font-mono text-white break-all mt-1">{field.value}</div>
                {field.children && (
                  <div className="mt-2 pl-3 border-l border-white/12 space-y-1">
                    {field.children.map((ch, cIdx) => (
                      <div key={`${ch.tag}-${cIdx}`} className="text-[11px] font-mono text-[#b5c1d4] break-all">
                        <span className="text-[#9aa4b4]">{ch.tag} ({ch.name}):</span> {ch.value}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        payload.trim().length >= 8 && (
          <div className="text-xs text-[#ffd2d7] bg-[#e86f7c]/12 border border-[#e86f7c]/35 rounded-xl p-3">
            Struktur EMV TLV tidak terbaca. Pastikan Anda menempel payload QRIS mentah yang dimulai dengan 000201.
          </div>
        )
      )}
    </div>
  );
}

/* -------------------- 3. INSPECT APK -------------------- */
export function InspectApkTool() {
  const [info, setInfo] = useState<{
    name: string;
    size: number;
    type: string;
    lastModified: string;
    sha256: string;
    isZipMagic: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    try {
      const buf = await file.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 4));
      const isZipMagic = head[0] === 0x50 && head[1] === 0x4b;
      const hashBuf = await crypto.subtle.digest('SHA-256', buf);
      const sha256 = Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, '0')).join('');
      setInfo({
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        lastModified: new Date(file.lastModified).toLocaleString('id-ID'),
        sha256,
        isZipMagic,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-xs text-[#9aa4b4] leading-relaxed">
        Pemeriksaan dilakukan sepenuhnya lokal di browser Anda (file tidak diunggah ke server). Cocok untuk verifikasi integritas SHA-256 file APK/AAB/ZIP.
      </p>
      <label className="block rounded-2xl border border-dashed border-white/22 bg-white/[0.03] hover:bg-white/[0.06] p-6 text-center cursor-pointer">
        <input
          type="file"
          accept=".apk,.aab,.zip,application/vnd.android.package-archive"
          className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
        <FileSearch className="w-7 h-7 mx-auto text-[#c8d4e8]" />
        <div className="mt-2 text-sm font-medium text-white">
          {loading ? 'Menghitung SHA-256...' : 'Pilih File APK / Arsip'}
        </div>
      </label>

      {info && (
        <div className="rounded-2xl glass-panel p-4 space-y-3 text-xs">
          <div className="flex justify-between gap-2"><span className="text-[#8c97aa]">Nama</span><span className="font-mono text-white text-right break-all">{info.name}</span></div>
          <div className="flex justify-between gap-2"><span className="text-[#8c97aa]">Ukuran</span><span className="font-mono text-white tabular-nums">{formatBytes(info.size)}</span></div>
          <div className="flex justify-between gap-2"><span className="text-[#8c97aa]">Header Arsip</span><span className="font-mono text-white">{info.isZipMagic ? 'Valid PK/ZIP (APK)' : 'Bukan ZIP standar'}</span></div>
          <div className="flex justify-between gap-2"><span className="text-[#8c97aa]">Diubah</span><span className="font-mono text-white text-right">{info.lastModified}</span></div>
          <div className="pt-2 border-t border-white/10">
            <div className="text-[#8c97aa] mb-1">SHA-256</div>
            <div className="font-mono text-[11px] text-[#7aa7e0] break-all select-all">{info.sha256}</div>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------- 4. DECODE / ENCODE -------------------- */
export function CodecTool({ initialDirection }: { initialDirection: 'encode' | 'decode' }) {
  const [direction, setDirection] = useState<'encode' | 'decode'>(initialDirection);
  const [mode, setMode] = useState<CodecMode>('base64');
  const [input, setInput] = useState('');
  const [copied, setCopied] = useState(false);

  const computed = useMemo(() => {
    if (!input.trim()) return { out: '', err: null as string | null };
    try {
      return {
        out: direction === 'encode' ? encodeText(input, mode) : decodeText(input, mode),
        err: null,
      };
    } catch (err) {
      return { out: '', err: err instanceof Error ? err.message : 'Input tidak valid.' };
    }
  }, [input, direction, mode]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/[0.04] border border-white/12">
        {(['encode', 'decode'] as const).map((dir) => (
          <button
            key={dir}
            type="button"
            onClick={() => setDirection(dir)}
            className={`min-h-[42px] rounded-lg text-xs font-semibold uppercase tracking-wider ${
              direction === dir ? 'bg-[#e8eef7] text-[#080a0f]' : 'text-[#9aa4b4] hover:text-white'
            }`}
          >
            {dir === 'encode' ? 'Encode' : 'Decode'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {(['base64', 'url', 'hex', 'binary'] as CodecMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`min-h-[40px] rounded-xl text-xs font-mono uppercase border ${
              mode === m
                ? 'bg-white/15 border-white/30 text-white'
                : 'bg-white/[0.03] border-white/10 text-[#8c97aa] hover:text-white'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      <textarea
        rows={4}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={direction === 'encode' ? 'Tulis teks yang akan diubah...' : `Tempel teks ${mode.toUpperCase()}...`}
        className="w-full glass-input rounded-xl px-4 py-3 text-xs font-mono resize-none"
      />

      {computed.err ? (
        <div className="text-xs text-[#ffd2d7] bg-[#e86f7c]/12 border border-[#e86f7c]/35 rounded-xl p-3">
          {computed.err}
        </div>
      ) : (
        <div className="rounded-2xl glass-panel p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider text-[#9aa4b4]">Hasil</span>
            {computed.out && (
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(computed.out).catch(() => undefined);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
                className="text-xs text-[#7aa7e0] flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#49c496]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Disalin' : 'Salin'}
              </button>
            )}
          </div>
          <pre className="text-xs font-mono text-white whitespace-pre-wrap break-all min-h-[56px]">
            {computed.out || '—'}
          </pre>
        </div>
      )}
    </div>
  );
}

/* -------------------- 5. CONVERT FILE -------------------- */
export function ConvertFileTool() {
  const [text, setText] = useState('');
  const [out, setOut] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const runAction = (kind: 'pretty-json' | 'minify-json' | 'upper' | 'lower' | 'to-b64' | 'from-b64') => {
    setErr(null);
    try {
      switch (kind) {
        case 'pretty-json':
          setOut(JSON.stringify(JSON.parse(text), null, 2));
          break;
        case 'minify-json':
          setOut(JSON.stringify(JSON.parse(text)));
          break;
        case 'upper':
          setOut(text.toUpperCase());
          break;
        case 'lower':
          setOut(text.toLowerCase());
          break;
        case 'to-b64':
          setOut(encodeText(text, 'base64'));
          break;
        case 'from-b64':
          setOut(decodeText(text, 'base64'));
          break;
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal mengonversi teks.');
    }
  };

  return (
    <div className="space-y-4">
      <textarea
        rows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder='Tempel teks atau JSON, misal: {"nama":"XZURE"}'
        className="w-full glass-input rounded-xl px-4 py-3 text-xs font-mono resize-none"
      />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {(
          [
            ['pretty-json', 'Rapikan JSON'],
            ['minify-json', 'Minify JSON'],
            ['upper', 'HURUF BESAR'],
            ['lower', 'huruf kecil'],
            ['to-b64', 'Ke Base64'],
            ['from-b64', 'Dari Base64'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => runAction(k)}
            className="min-h-[42px] rounded-xl glass-btn-secondary text-xs font-medium"
          >
            {label}
          </button>
        ))}
      </div>
      {err && <div className="text-xs text-[#ffd2d7] bg-[#e86f7c]/12 border border-[#e86f7c]/35 rounded-xl p-3">{err}</div>}
      {out && (
        <pre className="rounded-2xl glass-panel p-4 text-xs font-mono text-white whitespace-pre-wrap break-all overflow-x-auto max-h-64">
          {out}
        </pre>
      )}
    </div>
  );
}

/* -------------------- 6. KEUANGAN -------------------- */
interface LedgerItem {
  id: string;
  label: string;
  amount: number;
  type: 'in' | 'out';
  date: string;
}

const LEDGER_KEY = 'xztools_keuangan_v1';

export function KeuanganTool() {
  const [items, setItems] = useState<LedgerItem[]>(() => {
    try {
      const raw = localStorage.getItem(LEDGER_KEY);
      return raw ? (JSON.parse(raw) as LedgerItem[]) : [];
    } catch {
      return [];
    }
  });
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'in' | 'out'>('in');

  useEffect(() => {
    try {
      localStorage.setItem(LEDGER_KEY, JSON.stringify(items));
    } catch {
      // Ignore
    }
  }, [items]);

  const totalIn = items.filter((i) => i.type === 'in').reduce((s, i) => s + i.amount, 0);
  const totalOut = items.filter((i) => i.type === 'out').reduce((s, i) => s + i.amount, 0);
  const balance = totalIn - totalOut;

  const fmtRp = (n: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);

  const handleAdd = () => {
    const val = Number(amount);
    if (!label.trim() || !Number.isFinite(val) || val <= 0) return;
    setItems((prev) => [
      {
        id: `${Date.now()}`,
        label: label.trim(),
        amount: val,
        type,
        date: new Date().toLocaleDateString('id-ID'),
      },
      ...prev,
    ]);
    setLabel('');
    setAmount('');
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
          <div className="text-[11px] text-[#8c97aa]">Saldo</div>
          <div className="text-sm font-mono font-semibold text-white mt-1 tabular-nums truncate">{fmtRp(balance)}</div>
        </div>
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
          <div className="text-[11px] text-[#49c496]">Masuk</div>
          <div className="text-sm font-mono font-semibold text-white mt-1 tabular-nums truncate">{fmtRp(totalIn)}</div>
        </div>
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
          <div className="text-[11px] text-[#e86f7c]">Keluar</div>
          <div className="text-sm font-mono font-semibold text-white mt-1 tabular-nums truncate">{fmtRp(totalOut)}</div>
        </div>
      </div>

      <div className="rounded-2xl glass-panel p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setType('in')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold ${
              type === 'in' ? 'bg-[#49c496]/20 border border-[#49c496]/45 text-[#88e6c2]' : 'bg-white/[0.04] border border-white/10 text-[#9aa4b4]'
            }`}
          >
            Pemasukan
          </button>
          <button
            type="button"
            onClick={() => setType('out')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold ${
              type === 'out' ? 'bg-[#e86f7c]/20 border border-[#e86f7c]/45 text-[#ffb4be]' : 'bg-white/[0.04] border border-white/10 text-[#9aa4b4]'
            }`}
          >
            Pengeluaran
          </button>
        </div>
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Keterangan (misal: Makan siang / Gaji)"
          className="w-full glass-input rounded-xl px-4 py-2.5 text-sm"
        />
        <input
          type="number"
          min="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Nominal (Rp)"
          className="w-full glass-input rounded-xl px-4 py-2.5 text-sm font-mono"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="w-full min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Catat Transaksi
        </button>
      </div>

      <div className="space-y-2">
        {items.map((item) => (
          <div key={item.id} className="rounded-xl bg-white/[0.03] border border-white/10 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">{item.label}</div>
              <div className="text-[11px] text-[#7f8ba0]">{item.date}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`font-mono text-sm font-semibold tabular-nums ${item.type === 'in' ? 'text-[#49c496]' : 'text-[#e86f7c]'}`}>
                {item.type === 'in' ? '+' : '-'}{fmtRp(item.amount)}
              </span>
              <button
                type="button"
                onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                aria-label="Hapus catatan"
                className="p-1.5 text-[#7f8ba0] hover:text-[#e86f7c]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------- 7. KURS VALAS -------------------- */
const CURRENCIES = ['IDR', 'USD', 'EUR', 'SGD', 'MYR', 'JPY', 'GBP', 'SAR'];

export function KursTool() {
  const [from, setFrom] = useState('USD');
  const [to, setTo] = useState('IDR');
  const [amount, setAmount] = useState('1');
  const [rate, setRate] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRate = async (base: string, target: string) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`https://open.er-api.com/v6/latest/${base}`);
      if (!resp.ok) throw new Error('Gagal memuat kurs live.');
      const data = (await resp.json()) as { rates?: Record<string, number> };
      const next = data.rates?.[target];
      if (!next) throw new Error('Pasangan mata uang tidak tersedia.');
      setRate(next);
    } catch {
      setError('Kurs live tidak dapat dijangkau. Anda dapat memasukkan kurs manual.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRate(from, to);
  }, [from, to]);

  const numericAmount = Number(amount) || 0;
  const converted = rate ? numericAmount * rate : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center">
        <select value={from} onChange={(e) => setFrom(e.target.value)} className="glass-input rounded-xl px-3 py-3 text-sm bg-[#0b0f17]">
          {CURRENCIES.map((c) => <option key={c} value={c} className="bg-[#0b0f17]">{c}</option>)}
        </select>
        <button
          type="button"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
          aria-label="Tukar mata uang"
          className="w-11 h-11 rounded-xl glass-btn-secondary flex items-center justify-center"
        >
          <ArrowLeftRight className="w-4 h-4" />
        </button>
        <select value={to} onChange={(e) => setTo(e.target.value)} className="glass-input rounded-xl px-3 py-3 text-sm bg-[#0b0f17]">
          {CURRENCIES.map((c) => <option key={c} value={c} className="bg-[#0b0f17]">{c}</option>)}
        </select>
      </div>

      <input
        type="number"
        min="0"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="Jumlah"
        className="w-full glass-input rounded-xl px-4 py-3 text-base font-mono"
      />

      <div className="rounded-2xl glass-panel p-5 space-y-2">
        <div className="flex items-center justify-between text-xs text-[#9aa4b4]">
          <span>Hasil Konversi</span>
          <button type="button" onClick={() => void loadRate(from, to)} className="flex items-center gap-1 hover:text-white">
            <RefreshCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
        <div className="font-display text-3xl font-bold text-white tabular-nums">
          {converted !== null
            ? new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(converted)
            : '—'}{' '}
          <span className="text-base font-mono text-[#7aa7e0]">{to}</span>
        </div>
        {rate !== null && (
          <div className="text-xs font-mono text-[#7f8ba0] tabular-nums">
            1 {from} = {rate.toLocaleString('id-ID', { maximumFractionDigits: 4 })} {to}
          </div>
        )}
      </div>

      {error && <div className="text-xs text-[#ffd2d7] bg-[#e86f7c]/12 border border-[#e86f7c]/35 rounded-xl p-3">{error}</div>}
    </div>
  );
}

/* -------------------- 8. PESAN NGL -------------------- */
export function NglTool() {
  const [target, setTarget] = useState('https://ngl.link/');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  const safeTarget = validateHttpUrl(target);

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#9aa4b4] leading-relaxed">
        Siapkan satu draf pesan rapi untuk disalin ke tautan NGL tujuan (manual satu kali, tanpa kirim otomatis).
      </p>
      <input
        type="url"
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        placeholder="https://ngl.link/username"
        className="w-full glass-input rounded-xl px-4 py-3 text-sm"
      />
      <textarea
        rows={4}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Tulis pesan..."
        className="w-full glass-input rounded-xl px-4 py-3 text-sm resize-none"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(message).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }}
          disabled={!message.trim()}
          className="min-h-[46px] rounded-xl glass-btn-secondary text-sm font-medium flex items-center justify-center gap-2"
        >
          {copied ? <Check className="w-4 h-4 text-[#49c496]" /> : <Copy className="w-4 h-4" />}
          {copied ? 'Disalin' : 'Salin Pesan'}
        </button>
        <a
          href={safeTarget ? sanitizeHref(safeTarget.toString()) : '#'}
          target="_blank"
          rel="noopener noreferrer"
          className={`min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2 ${!safeTarget ? 'pointer-events-none opacity-40' : ''}`}
        >
          <ExternalLink className="w-4 h-4" />
          Buka NGL
        </a>
      </div>
    </div>
  );
}

/* -------------------- 9. PEMUTAR SUARA -------------------- */
export function SuaraTool() {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  return (
    <div className="space-y-4">
      <label className="block rounded-2xl border border-dashed border-white/22 bg-white/[0.03] hover:bg-white/[0.06] p-7 text-center cursor-pointer">
        <input
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (url) URL.revokeObjectURL(url);
            setFile(f);
            setUrl(URL.createObjectURL(f));
          }}
        />
        <Music2 className="w-7 h-7 mx-auto text-[#c8d4e8]" />
        <div className="mt-2 text-sm font-medium text-white">
          {file ? file.name : 'Pilih File Audio Lokal'}
        </div>
        <div className="text-xs text-[#7f8ba0] mt-0.5">
          {file ? formatBytes(file.size) : 'MP3, WAV, OGG, M4A'}
        </div>
      </label>
      {url && (
        <div className="rounded-2xl glass-panel p-5">
          <audio src={url} controls className="w-full" />
        </div>
      )}
    </div>
  );
}

/* -------------------- 10. AL-QURAN -------------------- */
interface SurahMeta {
  nomor: number;
  nama: string;
  namaLatin: string;
  jumlahAyat: number;
  arti: string;
}

interface AyatItem {
  nomorAyat: number;
  teksArab: string;
  teksLatin: string;
  teksIndonesia: string;
}

export function QuranTool() {
  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [search, setSearch] = useState('');
  const [selectedNo, setSelectedNo] = useState<number | null>(null);
  const [detail, setDetail] = useState<{ namaLatin: string; nama: string; ayat: AyatItem[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch('https://equran.id/api/v2/surat')
      .then((r) => r.json())
      .then((json: { data?: SurahMeta[] }) => {
        if (json.data) setSurahs(json.data);
      })
      .catch(() => setError('Gagal memuat daftar surah. Periksa koneksi internet Anda.'))
      .finally(() => setLoading(false));
  }, []);

  const openSurah = async (no: number) => {
    setSelectedNo(no);
    setLoading(true);
    setError(null);
    setDetail(null);
    try {
      const resp = await fetch(`https://equran.id/api/v2/surat/${no}`);
      const json = (await resp.json()) as { data?: { namaLatin: string; nama: string; ayat: AyatItem[] } };
      if (json.data) setDetail(json.data);
    } catch {
      setError('Gagal memuat ayat surah.');
    } finally {
      setLoading(false);
    }
  };

  if (selectedNo !== null) {
    return (
      <div className="space-y-4" data-testid="quran-detail-view">
        <button
          type="button"
          onClick={() => {
            setSelectedNo(null);
            setDetail(null);
          }}
          className="px-3.5 py-2 rounded-xl glass-btn-secondary text-xs font-medium"
        >
          ← Semua Surah
        </button>
        {loading && (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="neu-well rounded-2xl p-4 space-y-2.5">
                <div className="skeleton-bar h-3 w-16 rounded-md" />
                <div className="skeleton-bar h-6 w-full rounded-lg" />
                <div className="skeleton-bar h-3 w-4/5 rounded-md" />
              </div>
            ))}
          </div>
        )}
        {error && <div className="text-xs text-[#ffd2d7] bg-[#e86f7c]/12 border border-[#e86f7c]/35 rounded-xl p-3">{error}</div>}
        {detail && (
          <div className="space-y-4">
            <div className="rounded-2xl glass-panel p-5 text-center">
              <div lang="ar" dir="rtl" className="font-arabic text-3xl text-white font-semibold leading-relaxed">
                {detail.nama}
              </div>
              <div className="font-display text-lg text-[#d4dceb] mt-1">{detail.namaLatin}</div>
            </div>
            <div className="space-y-3">
              {detail.ayat.map((a) => (
                <div key={a.nomorAyat} className="rounded-2xl glass-panel p-4 space-y-2.5">
                  <div className="text-xs font-mono tabular-nums text-[#7fb0ee]">Ayat {a.nomorAyat}</div>
                  <div lang="ar" dir="rtl" className="font-arabic text-2xl leading-[2.1] text-white text-right">
                    {a.teksArab}
                  </div>
                  <div className="text-xs italic text-[#b4c0d4]">{a.teksLatin}</div>
                  <div className="text-xs leading-relaxed text-[#e6edf7]">{a.teksIndonesia}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const filtered = surahs.filter(
    (s) =>
      s.namaLatin.toLowerCase().includes(search.toLowerCase()) ||
      s.arti.toLowerCase().includes(search.toLowerCase()) ||
      String(s.nomor) === search.trim()
  );

  return (
    <div className="space-y-4" data-testid="quran-view">
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Cari nama surah atau nomor (misal: Yasin / 36)..."
        className="w-full glass-input rounded-xl px-4 py-3 text-sm"
      />
      {loading && (
        <div className="space-y-2.5" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-panel rounded-xl px-4 py-3 flex items-center gap-3">
              <div className="skeleton-bar w-9 h-9 rounded-lg shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="skeleton-bar h-3.5 w-28 rounded-md" />
                <div className="skeleton-bar h-2.5 w-36 rounded-md" />
              </div>
              <div className="skeleton-bar h-5 w-14 rounded-md shrink-0" />
            </div>
          ))}
        </div>
      )}
      {error && <div className="text-xs text-[#ffd2d7] bg-[#e86f7c]/12 border border-[#e86f7c]/35 rounded-xl p-3">{error}</div>}
      <div className="space-y-2.5">
        {filtered.map((s) => (
          <button
            key={s.nomor}
            type="button"
            onClick={() => void openSurah(s.nomor)}
            className="w-full glass-card-interactive rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="neu-icon-tile w-9 h-9 rounded-lg flex items-center justify-center text-xs font-mono tabular-nums text-white shrink-0">
                {s.nomor}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{s.namaLatin}</div>
                <div className="text-xs text-[#8f9eb6] truncate">{s.arti} · {s.jumlahAyat} ayat</div>
              </div>
            </div>
            <span lang="ar" dir="rtl" className="font-arabic text-xl text-[#e2ebf8] shrink-0">
              {s.nama}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* -------------------- 11. PROFIL LOKAL -------------------- */
export function ProfileTool({
  displayName,
  onChangeName,
}: {
  displayName: string;
  onChangeName: (name: string) => void;
}) {
  const [draft, setDraft] = useState(displayName);
  const [specs, setSpecs] = useState<DeviceSpecs | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void collectRuntimeDeviceSpecs().then(setSpecs);
  }, []);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl glass-panel p-5 space-y-3">
        <label htmlFor="profile-name" className="text-xs font-medium text-[#d4dceb]">
          Nama Tampilan Lokal
        </label>
        <input
          id="profile-name"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Nama Anda"
          className="w-full glass-input rounded-xl px-4 py-3 text-sm"
        />
        <button
          type="button"
          onClick={() => {
            onChangeName(draft.trim() || 'Pengguna XZURE');
            setSaved(true);
            setTimeout(() => setSaved(false), 1600);
          }}
          className="w-full min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold"
        >
          {saved ? 'Nama Tersimpan' : 'Simpan Profil'}
        </button>
      </div>

      {specs && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 divide-y divide-white/[0.07] text-xs font-mono">
          <div className="flex justify-between px-4 py-3"><span className="text-[#8c97aa]">DEVICE</span><span className="text-white">{specs.device}</span></div>
          <div className="flex justify-between px-4 py-3"><span className="text-[#8c97aa]">ANDROID / OS</span><span className="text-white">{specs.androidOrOs}</span></div>
          <div className="flex justify-between px-4 py-3"><span className="text-[#8c97aa]">RAM</span><span className="text-white">{specs.ram}</span></div>
          <div className="flex justify-between px-4 py-3"><span className="text-[#8c97aa]">RESOLUSI</span><span className="text-white">{specs.resolution}</span></div>
        </div>
      )}
    </div>
  );
}

/* -------------------- 12. PENGATURAN -------------------- */
export function SettingsTool({ onResetAll }: { onResetAll: () => void }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl glass-panel p-5 space-y-2 text-sm text-[#c9d4e6]">
        <div className="font-display font-semibold text-white">XZTOOLS · Liquid Glass Edition</div>
        <p className="text-xs leading-relaxed text-[#9aa4b4]">
          Semua catatan Keuangan, riwayat tautan, profil tampilan, dan proyek ZXDeploy disimpan lokal di perangkat Anda. Kunci API eksternal yang Anda masukkan di menu titik 3 hanya bertahan selama sesi aktif.
        </p>
      </div>

      {typeof window !== 'undefined' && window.location.protocol !== 'file:' && (
        <div className="rounded-2xl glass-panel p-5 space-y-3">
          <div className="font-display font-semibold text-sm text-white">Ekspor 1 File HTML Utuh</div>
          <p className="text-xs leading-relaxed text-[#9aa4b4]">
            Unduh seluruh antarmuka dan alat client-side XZTOOLS dalam satu file HTML mandiri (bisa dibuka langsung di HP/PC). Untuk AI Chat pada mode file lokal, pilih OpenRouter/Groq/OpenAI di menu titik 3 kiri atas.
          </p>
          <a
            href="/api/download-html"
            download="XZTOOLS_STANDALONE.html"
            className="w-full min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Unduh XZTOOLS_STANDALONE.html</span>
          </a>
        </div>
      )}

      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="w-full min-h-[46px] rounded-xl bg-[#e86f7c]/12 hover:bg-[#e86f7c]/20 border border-[#e86f7c]/35 text-[#ffb4be] text-sm font-semibold"
        >
          Reset Semua Data Lokal
        </button>
      ) : (
        <div className="rounded-2xl bg-[#e86f7c]/12 border border-[#e86f7c]/40 p-4 space-y-3">
          <p className="text-xs text-[#ffd2d7]">
            Tindakan ini akan menghapus catatan keuangan, riwayat shortlink, proyek ZXDeploy tersimpan, dan nama profil lokal.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-[42px] rounded-xl glass-btn-secondary text-xs font-medium"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                onResetAll();
                setConfirming(false);
              }}
              className="min-h-[42px] rounded-xl bg-[#e86f7c] text-[#080a0f] text-xs font-semibold"
            >
              Ya, Hapus Semua
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

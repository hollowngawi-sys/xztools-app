import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { computePasswordStrength } from '../../utils/toolbox';

const WORDS = [
  'langit', 'samudra', 'angin', 'gunung', 'cahaya', 'hutan', 'bintang', 'ombak',
  'merdeka', 'kreatif', 'tangguh', 'senja', 'pagi', 'fajar', 'pelangi', 'awan',
  'komet', 'orbit', 'surya', 'bulan', 'nusa', 'raya', 'elok', 'sejuk',
  'jernih', 'damai', 'maju', 'cepat', 'kuat', 'aman', 'cerah', 'kilat',
];

function randomInt(max: number): number {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  let val = 0;
  do {
    crypto.getRandomValues(arr);
    val = arr[0];
  } while (val >= limit);
  return val % max;
}

export function PasswordGen() {
  const [mode, setMode] = useState<'random' | 'passphrase'>('random');
  const [length, setLength] = useState(18);
  const [wordCount, setWordCount] = useState(4);
  const [upper, setUpper] = useState(true);
  const [lower, setLower] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);
  const [password, setPassword] = useState('');
  const [batch, setBatch] = useState<string[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<string | null>(null);

  const generateOne = useCallback((): string => {
    if (mode === 'passphrase') {
      const picked: string[] = [];
      for (let i = 0; i < wordCount; i++) {
        const w = WORDS[randomInt(WORDS.length)];
        picked.push(upper ? w.charAt(0).toUpperCase() + w.slice(1) : w);
      }
      const sep = symbols ? '-' : ' ';
      return numbers ? `${picked.join(sep)}${sep}${randomInt(900) + 100}` : picked.join(sep);
    }

    let pool = '';
    if (lower) pool += excludeAmbiguous ? 'abcdefghjkmnpqrstuvwxyz' : 'abcdefghijklmnopqrstuvwxyz';
    if (upper) pool += excludeAmbiguous ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (numbers) pool += excludeAmbiguous ? '23456789' : '0123456789';
    if (symbols) pool += '!@#$%^&*()-_=+[]{};:,.?';
    if (!pool) pool = 'abcdefghijklmnopqrstuvwxyz23456789';

    let out = '';
    for (let i = 0; i < length; i++) {
      out += pool[randomInt(pool.length)];
    }
    return out;
  }, [excludeAmbiguous, length, lower, mode, numbers, symbols, upper, wordCount]);

  const regenerate = useCallback(() => {
    const primary = generateOne();
    setPassword(primary);
    setBatch([generateOne(), generateOne(), generateOne(), generateOne()]);
  }, [generateOne]);

  useEffect(() => {
    regenerate();
  }, [regenerate]);

  const strength = computePasswordStrength(password);

  const copy = async (val: string, id: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedIdx(id);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-4 max-w-3xl mx-auto" data-testid="passgen-view">
      {/* Main Password Card */}
      <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-white/10 p-1 bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setMode('random')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                mode === 'random' ? 'glass-btn-primary' : 'text-[#9aa7bc]'
              }`}
            >
              Acak Kuat
            </button>
            <button
              type="button"
              onClick={() => setMode('passphrase')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                mode === 'passphrase' ? 'glass-btn-primary' : 'text-[#9aa7bc]'
              }`}
            >
              Frasa Kata
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#9aa7bc]">
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: strength.color }} />
            <span style={{ color: strength.color }}>{strength.label}</span>
            <span>· {strength.entropyBits} bit</span>
          </span>
        </div>

        <div className="neu-well rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
          <div
            className="font-mono text-lg sm:text-xl font-bold text-white break-all tracking-wide"
            data-testid="passgen-output"
          >
            {password}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void copy(password, 'main')}
              className="min-w-[42px] min-h-[42px] rounded-xl glass-btn-primary flex items-center justify-center"
              aria-label="Salin password"
            >
              {copiedIdx === 'main' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={regenerate}
              data-testid="passgen-regen-btn"
              className="min-w-[42px] min-h-[42px] rounded-xl glass-btn-secondary flex items-center justify-center"
              aria-label="Buat ulang"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strength Bar */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((seg) => (
              <div
                key={seg}
                className="h-1.5 rounded-full transition-colors"
                style={{
                  background: strength.score >= seg ? strength.color : 'rgba(255,255,255,0.08)',
                }}
              />
            ))}
          </div>
          <div className="flex justify-between text-[11px] text-[#9aa7bc]">
            <span>Estimasi tahan serangan brute-force offline:</span>
            <span className="font-mono text-white">{strength.crackTimeLabel}</span>
          </div>
        </div>
      </div>

      {/* Options */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        {mode === 'random' ? (
          <label className="block space-y-1.5 text-xs text-[#c8d4e6]">
            <div className="flex justify-between">
              <span>Panjang Kata Sandi</span>
              <span className="font-mono text-white">{length} karakter</span>
            </div>
            <input
              type="range"
              min={6}
              max={64}
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
              className="w-full accent-[#7fb0ee]"
            />
          </label>
        ) : (
          <label className="block space-y-1.5 text-xs text-[#c8d4e6]">
            <div className="flex justify-between">
              <span>Jumlah Kata</span>
              <span className="font-mono text-white">{wordCount} kata</span>
            </div>
            <input
              type="range"
              min={3}
              max={8}
              value={wordCount}
              onChange={(e) => setWordCount(Number(e.target.value))}
              className="w-full accent-[#7fb0ee]"
            />
          </label>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          {[
            { label: 'Huruf Besar (A-Z)', val: upper, set: setUpper },
            { label: 'Huruf Kecil (a-z)', val: lower, set: setLower },
            { label: 'Angka (0-9)', val: numbers, set: setNumbers },
            { label: 'Simbol (!@#$%)', val: symbols, set: setSymbols },
            { label: 'Hindari Mirip (0OIl1)', val: excludeAmbiguous, set: setExcludeAmbiguous },
          ].map((opt) => (
            <label
              key={opt.label}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={opt.val}
                onChange={(e) => opt.set(e.target.checked)}
                className="accent-[#7fb0ee]"
              />
              <span className="text-[#dce5f3]">{opt.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Batch Suggestions */}
      <div className="glass-panel rounded-2xl p-4 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5 text-[#7fb0ee]" />
          Alternatif Cepat (Acak Kriptografis)
        </div>
        <div className="space-y-1.5">
          {batch.map((pw, idx) => (
            <div
              key={`${pw}-${idx}`}
              className="flex items-center justify-between gap-2 neu-well rounded-xl px-3 py-2"
            >
              <span className="font-mono text-xs text-[#dce5f3] break-all">{pw}</span>
              <button
                type="button"
                onClick={() => void copy(pw, `b-${idx}`)}
                className="p-1.5 rounded-lg text-[#9aa7bc] hover:text-white shrink-0"
              >
                {copiedIdx === `b-${idx}` ? <Check className="w-3.5 h-3.5 text-[#4fd1a2]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

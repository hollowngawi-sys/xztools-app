import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { SecurityHeaderReport } from '../../utils/toolbox';

interface HeaderApiResponse extends SecurityHeaderReport {
  url: string;
  finalUrl: string;
  status: number;
  elapsedMs: number;
  isHttps: boolean;
  redirectChain: Array<{ url: string; status: number }>;
  error?: string;
}

const PRESETS = ['https://google.com', 'https://github.com', 'https://cloudflare.com'];

export function SecHeaders() {
  const [urlInput, setUrlInput] = useState('https://cloudflare.com');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<HeaderApiResponse | null>(null);

  const runCheck = async (target = urlInput) => {
    const clean = target.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/security/headers?url=${encodeURIComponent(clean)}`);
      const json = (await resp.json().catch(() => ({}))) as HeaderApiResponse;
      if (!resp.ok || json.error) {
        setReport(null);
        setError(json.error || 'Gagal memeriksa header keamanan URL.');
        return;
      }
      setReport(json);
    } catch {
      setReport(null);
      setError('Koneksi ke server pemeriksa terputus.');
    } finally {
      setLoading(false);
    }
  };

  const gradeColor = (grade: string) => {
    if (grade.startsWith('A')) return 'text-[#4fd1a2] border-[#4fd1a2]/40 bg-[#4fd1a2]/10';
    if (grade === 'B') return 'text-[#7fb0ee] border-[#7fb0ee]/40 bg-[#7fb0ee]/10';
    if (grade === 'C') return 'text-[#ecc170] border-[#ecc170]/40 bg-[#ecc170]/10';
    return 'text-[#ee7784] border-[#ee7784]/40 bg-[#ee7784]/10';
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto" data-testid="secheaders-view">
      <div className="glass-panel rounded-3xl p-5 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runCheck();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7f8ea6] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://contoh.com"
              data-testid="secheaders-input"
              className="w-full glass-input rounded-xl pl-10 pr-4 py-3 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            data-testid="secheaders-submit"
            className="min-h-[46px] px-6 rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            {loading ? 'Memindai...' : 'Cek Header'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9aa7bc]">
          <span>Contoh cepat:</span>
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setUrlInput(p);
                void runCheck(p);
              }}
              className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 font-mono text-[11px] text-[#c8d4e6]"
            >
              {p.replace('https://', '')}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="glass-panel rounded-2xl p-4 border border-[#ee7784]/40 text-sm text-[#f5b4bc] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="space-y-4">
          {/* Score Card */}
          <div className="glass-panel rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#9aa7bc]">
                Hasil Audit Keamanan HTTP
              </div>
              <div className="font-mono text-sm text-white truncate max-w-xl">{report.finalUrl}</div>
              <div className="text-xs text-[#9aa7bc]">
                HTTP {report.status} · {report.elapsedMs} ms · {report.isHttps ? 'HTTPS Aktif' : 'HTTP Tanpa Enkripsi'}
                {report.redirectChain.length > 0 ? ` · ${report.redirectChain.length} redirect` : ''}
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="font-display text-3xl font-bold text-white tabular-nums" data-testid="secheaders-score">
                  {report.score}
                  <span className="text-sm text-[#9aa7bc] font-normal">/100</span>
                </div>
                <div className="text-[11px] text-[#9aa7bc]">Skor Keamanan</div>
              </div>
              <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center font-display text-2xl font-bold ${gradeColor(report.grade)}`}>
                {report.grade}
              </div>
            </div>
          </div>

          {/* Header Checks List */}
          <div className="space-y-2.5">
            {report.checks.map((item) => (
              <div key={item.header} className="glass-panel rounded-2xl p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {item.status === 'pass' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#4fd1a2] shrink-0" />
                    ) : item.status === 'warn' ? (
                      <AlertTriangle className="w-4 h-4 text-[#ecc170] shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#ee7784] shrink-0" />
                    )}
                    <span className="font-mono text-sm font-semibold text-white">{item.header}</span>
                    <span className="text-xs text-[#9aa7bc]">· {item.label}</span>
                  </div>
                  <span className="text-xs font-mono text-[#dce5f3]">
                    {item.score}/{item.weight}
                  </span>
                </div>
                {item.value && (
                  <div className="neu-well rounded-xl px-3 py-2 text-[11px] font-mono text-[#7fb0ee] break-all">
                    {item.value}
                  </div>
                )}
                <p className="text-xs text-[#9aa7bc]">{item.recommendation}</p>
              </div>
            ))}
          </div>

          {report.infoLeaks.length > 0 && (
            <div className="glass-panel rounded-2xl p-4 border border-[#ecc170]/35 space-y-2">
              <div className="text-xs font-semibold text-[#ecc170] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                Catatan Kebocoran Info Server
              </div>
              {report.infoLeaks.map((leak) => (
                <div key={leak.header} className="text-xs text-[#dce5f3]">
                  <span className="font-mono text-white">{leak.header}:</span> {leak.value} —{' '}
                  <span className="text-[#9aa7bc]">{leak.recommendation}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

interface SslResponse {
  domain: string;
  source: 'live-tls' | 'ct-log-probe';
  authorized: boolean;
  authorizationError: string | null;
  protocol: string;
  isProtocolDeprecated: boolean;
  cipherName: string | null;
  subjectCn: string;
  issuerOrg: string;
  issuerCn: string;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  expired: boolean;
  serialNumber: string | null;
  fingerprint256: string | null;
  keyBits: number | null;
  altNames: string[];
  warnings: string[];
  error?: string;
}

const PRESETS = ['google.com', 'cloudflare.com', 'github.com'];

export function SslCheck() {
  const [domainInput, setDomainInput] = useState('cloudflare.com');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SslResponse | null>(null);

  const inspect = async (target = domainInput) => {
    const clean = target.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/security/ssl?domain=${encodeURIComponent(clean)}`);
      const json = (await resp.json().catch(() => ({}))) as SslResponse;
      if (!resp.ok || json.error) {
        setData(null);
        setError(json.error || 'Gagal memeriksa sertifikat SSL/TLS.');
        return;
      }
      setData(json);
    } catch {
      setData(null);
      setError('Koneksi ke server pemeriksa SSL terputus.');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (val: string | null) => {
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return val;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto" data-testid="sslcheck-view">
      <div className="glass-panel rounded-3xl p-5 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void inspect();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7f8ea6] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="contoh.com"
              data-testid="sslcheck-input"
              className="w-full glass-input rounded-xl pl-10 pr-4 py-3 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            data-testid="sslcheck-submit"
            className="min-h-[46px] px-6 rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            {loading ? 'Memeriksa...' : 'Cek SSL / TLS'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9aa7bc]">
          <span>Contoh cepat:</span>
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setDomainInput(p);
                void inspect(p);
              }}
              className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 font-mono text-[11px] text-[#c8d4e6]"
            >
              {p}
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

      {data && (
        <div className="space-y-4">
          {/* Status Summary */}
          <div className="glass-panel rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {data.authorized && !data.expired && !data.isProtocolDeprecated ? (
                  <ShieldCheck className="w-5 h-5 text-[#4fd1a2]" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-[#ecc170]" />
                )}
                <span className="font-display text-lg font-bold text-white" data-testid="sslcheck-domain">
                  {data.domain}
                </span>
              </div>
              <div className="text-xs text-[#9aa7bc]">
                {data.source === 'live-tls'
                  ? 'Sumber: Live TLS Handshake langsung (port 443)'
                  : 'Sumber: Certificate Transparency Log + HTTPS Probe'}
              </div>
            </div>

            <div className="text-right">
              <div
                className={`font-display text-2xl font-bold tabular-nums ${
                  data.daysRemaining === null
                    ? 'text-[#9aa7bc]'
                    : data.daysRemaining < 0
                      ? 'text-[#ee7784]'
                      : data.daysRemaining <= 30
                        ? 'text-[#ecc170]'
                        : 'text-[#4fd1a2]'
                }`}
              >
                {data.daysRemaining === null
                  ? 'Aktif'
                  : data.daysRemaining < 0
                    ? `Kedaluwarsa`
                    : `${data.daysRemaining} hari lagi`}
              </div>
              <div className="text-[11px] text-[#9aa7bc]">Sisa masa berlaku sertifikat</div>
            </div>
          </div>

          {data.warnings.length > 0 && (
            <div className="glass-panel rounded-2xl p-4 border border-[#ecc170]/40 space-y-1.5">
              {data.warnings.map((w) => (
                <div key={w} className="text-xs text-[#f6d99a] flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="glass-panel rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">Protokol TLS</div>
              <div className={`font-display font-bold text-base ${data.isProtocolDeprecated ? 'text-[#ee7784]' : 'text-white'}`}>
                {data.protocol}
              </div>
              {data.cipherName && <div className="text-[11px] font-mono text-[#9aa7bc] break-all">{data.cipherName}</div>}
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">Penerbit (Issuer)</div>
              <div className="font-display font-bold text-base text-white">{data.issuerOrg}</div>
              {data.issuerCn && <div className="text-[11px] font-mono text-[#9aa7bc] truncate">{data.issuerCn}</div>}
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">Mulai Berlaku</div>
              <div className="font-display font-semibold text-sm text-white">{formatDate(data.validFrom)}</div>
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">Kedaluwarsa</div>
              <div className="font-display font-semibold text-sm text-white">{formatDate(data.validTo)}</div>
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">Status Kepercayaan</div>
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                <CheckCircle2 className={`w-4 h-4 ${data.authorized ? 'text-[#4fd1a2]' : 'text-[#ee7784]'}`} />
                {data.authorized ? 'Valid & Terpercaya' : 'Tidak Terverifikasi'}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">Common Name / Kunci</div>
              <div className="font-mono text-xs text-white break-all">
                {data.subjectCn}
                {data.keyBits ? ` (${data.keyBits}-bit)` : ''}
              </div>
            </div>
          </div>

          {(data.serialNumber || data.fingerprint256) && (
            <div className="glass-panel rounded-2xl p-4 space-y-2 text-xs font-mono">
              {data.serialNumber && (
                <div>
                  <span className="text-[#8f9eb6]">Serial: </span>
                  <span className="text-[#dce5f3] break-all">{data.serialNumber}</span>
                </div>
              )}
              {data.fingerprint256 && (
                <div>
                  <span className="text-[#8f9eb6]">SHA-256: </span>
                  <span className="text-[#dce5f3] break-all">{data.fingerprint256}</span>
                </div>
              )}
            </div>
          )}

          {data.altNames.length > 0 && (
            <div className="glass-panel rounded-2xl p-4 space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">
                Subject Alternative Names ({data.altNames.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {data.altNames.map((san) => (
                  <span key={san} className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] font-mono text-[#c8d4e6]">
                    {san}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

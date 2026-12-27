import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Gauge, Play, Square, Wifi } from 'lucide-react';

type Phase = 'idle' | 'ping' | 'download' | 'upload' | 'done';

export function SpeedTest() {
  const [payloadMb, setPayloadMb] = useState<2 | 6 | 12>(6);
  const [phase, setPhase] = useState<Phase>('idle');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [downMbps, setDownMbps] = useState<number | null>(null);
  const [upMbps, setUpMbps] = useState<number | null>(null);
  const [liveMbps, setLiveMbps] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const running = phase === 'ping' || phase === 'download' || phase === 'upload';

  const stopTest = () => {
    abortRef.current?.abort();
    setPhase('idle');
    setLiveMbps(0);
  };

  const runTest = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setPingMs(null);
    setJitterMs(null);
    setDownMbps(null);
    setUpMbps(null);
    setLiveMbps(0);

    try {
      const isStandalone = typeof window !== 'undefined' && window.location.protocol === 'file:';
      const pingUrl = (i: number) =>
        isStandalone
          ? `https://speed.cloudflare.com/__down?bytes=0&t=${Date.now()}-${i}`
          : `/api/speed/ping?t=${Date.now()}-${i}`;
      const downUrl = (bytes: number) =>
        isStandalone
          ? `https://speed.cloudflare.com/__down?bytes=${bytes}&t=${Date.now()}`
          : `/api/speed/down?bytes=${bytes}&t=${Date.now()}`;
      const upUrl = isStandalone ? 'https://speed.cloudflare.com/__up' : '/api/speed/up';

      // 1. Ping & Jitter (5 samples)
      setPhase('ping');
      const samples: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        const resp = await fetch(pingUrl(i), {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error('Server uji ping tidak merespons.');
        await resp.arrayBuffer();
        samples.push(performance.now() - t0);
      }
      const avgPing = samples.reduce((a, b) => a + b, 0) / samples.length;
      const diffs = samples.slice(1).map((val, idx) => Math.abs(val - samples[idx]));
      const jitter = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
      setPingMs(avgPing);
      setJitterMs(jitter);

      // 2. Download Speed (stream chunks from server or Cloudflare CDN)
      setPhase('download');
      const totalDownBytes = payloadMb * 1024 * 1024;
      const downStart = performance.now();
      const downResp = await fetch(downUrl(totalDownBytes), {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!downResp.ok || !downResp.body) throw new Error('Uji unduh gagal dijalankan.');
      const reader = downResp.body.getReader();
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        const elapsedSec = Math.max(0.05, (performance.now() - downStart) / 1000);
        const speed = (received * 8) / elapsedSec / 1_000_000;
        setLiveMbps(speed);
      }
      const finalDownSec = Math.max(0.05, (performance.now() - downStart) / 1000);
      const finalDownMbps = (received * 8) / finalDownSec / 1_000_000;
      setDownMbps(finalDownMbps);

      // 3. Upload Speed (send real random bytes)
      setPhase('upload');
      setLiveMbps(0);
      const upBytes = Math.min(payloadMb, 6) * 512 * 1024; // up to 3 MB
      const payload = new Uint8Array(upBytes);
      for (let offset = 0; offset < payload.length; offset += 65536) {
        const chunk = payload.subarray(offset, Math.min(offset + 65536, payload.length));
        crypto.getRandomValues(chunk);
      }
      const upStart = performance.now();
      const upResp = await fetch(upUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: payload,
        signal: controller.signal,
      });
      if (!upResp.ok) throw new Error('Uji unggah gagal dijalankan.');
      await upResp.arrayBuffer();
      const upSec = Math.max(0.05, (performance.now() - upStart) / 1000);
      const finalUpMbps = (upBytes * 8) / upSec / 1_000_000;
      setUpMbps(finalUpMbps);
      setLiveMbps(finalUpMbps);
      setPhase('done');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Uji kecepatan jaringan gagal.');
      setPhase('idle');
    }
  };

  const displayMbps = running
    ? liveMbps
    : phase === 'done'
      ? downMbps || 0
      : 0;
  const maxScale = 200;
  const ratio = Math.min(1, displayMbps / maxScale);
  const arcLen = 220;
  const dashOffset = arcLen - arcLen * ratio;

  const conn =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { connection?: { effectiveType?: string; type?: string } }).connection
      : undefined;

  return (
    <div className="space-y-5" data-testid="speedtest-view">
      <div className="flex items-center justify-between text-xs text-[#9aa4b4] rounded-xl bg-white/[0.03] border border-white/10 px-4 py-3">
        <span className="flex items-center gap-2">
          <Wifi className="w-4 h-4 text-[#7aa7e0]" />
          Uji Jaringan / Wi-Fi Langsung
        </span>
        <span className="font-mono uppercase text-white">
          {conn?.type || conn?.effectiveType || 'Koneksi Aktif'}
        </span>
      </div>

      {/* Sharp SVG Gauge */}
      <div className="rounded-3xl glass-panel p-6 flex flex-col items-center">
        <div className="relative w-64 h-40">
          <svg viewBox="0 0 220 130" className="w-full h-full overflow-visible">
            <path
              d="M 20 115 A 90 90 0 0 1 200 115"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={arcLen}
              pathLength={arcLen}
            />
            <path
              d="M 20 115 A 90 90 0 0 1 200 115"
              fill="none"
              stroke={phase === 'upload' ? '#49c496' : '#e8eef7'}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={arcLen}
              strokeDashoffset={dashOffset}
              pathLength={arcLen}
              className="transition-[stroke-dashoffset] duration-150"
            />
          </svg>
          <div className="absolute inset-x-0 bottom-2 text-center">
            <div className="font-display text-4xl font-bold text-white tabular-nums">
              {displayMbps.toFixed(1)}
            </div>
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9aa4b4] mt-1">
              {phase === 'ping'
                ? 'Mengukur Ping...'
                : phase === 'download'
                  ? 'Download · Mbps'
                  : phase === 'upload'
                    ? 'Upload · Mbps'
                    : 'Mbps'}
            </div>
          </div>
        </div>

        {/* Size Selector */}
        <div className="mt-5 flex items-center gap-2">
          {([2, 6, 12] as const).map((mb) => (
            <button
              key={mb}
              type="button"
              disabled={running}
              onClick={() => setPayloadMb(mb)}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono border transition-colors ${
                payloadMb === mb
                  ? 'bg-white/15 border-white/35 text-white'
                  : 'bg-white/[0.03] border-white/10 text-[#9aa4b4] hover:text-white'
              }`}
            >
              {mb} MB
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => (running ? stopTest() : void runTest())}
          data-testid="speedtest-start-btn"
          className={`mt-5 w-full max-w-xs min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 ${
            running ? 'glass-btn-secondary' : 'glass-btn-primary'
          }`}
        >
          {running ? (
            <>
              <Square className="w-4 h-4 fill-current" />
              <span>Hentikan Uji</span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" />
              <span>{phase === 'done' ? 'Uji Ulang Jaringan' : 'Mulai Uji Kecepatan'}</span>
            </>
          )}
        </button>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
          <div className="text-[11px] text-[#8c97aa] flex items-center gap-1">
            <Gauge className="w-3.5 h-3.5" /> Ping
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
            {pingMs !== null ? `${pingMs.toFixed(0)} ms` : '—'}
          </div>
        </div>
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
          <div className="text-[11px] text-[#8c97aa]">Jitter</div>
          <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
            {jitterMs !== null ? `${jitterMs.toFixed(1)} ms` : '—'}
          </div>
        </div>
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
          <div className="text-[11px] text-[#7aa7e0] flex items-center gap-1">
            <ArrowDown className="w-3.5 h-3.5" /> Download
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
            {downMbps !== null ? `${downMbps.toFixed(1)}` : '—'}
          </div>
        </div>
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
          <div className="text-[11px] text-[#49c496] flex items-center gap-1">
            <ArrowUp className="w-3.5 h-3.5" /> Upload
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
            {upMbps !== null ? `${upMbps.toFixed(1)}` : '—'}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}
    </div>
  );
}

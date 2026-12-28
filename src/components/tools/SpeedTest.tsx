import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Gauge, Play, Square, Wifi } from 'lucide-react';
import { computePingStats, computeThroughputMbps, pickAdaptiveScale } from '../../utils/speedtest';

type Phase = 'idle' | 'ping' | 'download' | 'upload' | 'done';
type EngineMode = 'auto' | 'server';

export function SpeedTest() {
  const [payloadMb, setPayloadMb] = useState<4 | 12 | 24>(12);
  const [engine, setEngine] = useState<EngineMode>('auto');
  const [phase, setPhase] = useState<Phase>('idle');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [downMbps, setDownMbps] = useState<number | null>(null);
  const [upMbps, setUpMbps] = useState<number | null>(null);
  const [liveMbps, setLiveMbps] = useState(0);
  const [usedLabel, setUsedLabel] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const running = phase === 'ping' || phase === 'download' || phase === 'upload';

  const stopTest = () => {
    abortRef.current?.abort();
    setPhase('idle');
    setLiveMbps(0);
  };

  const buildEndpoints = (useEdge: boolean) => ({
    label: useEdge ? 'Cloudflare Edge CDN' : 'Server XZTOOLS',
    ping: (i: number) =>
      useEdge
        ? `https://speed.cloudflare.com/__down?bytes=0&t=${Date.now()}-${i}`
        : `/api/speed/ping?t=${Date.now()}-${i}`,
    down: (bytes: number, s: number) =>
      useEdge
        ? `https://speed.cloudflare.com/__down?bytes=${bytes}&t=${Date.now()}-${s}`
        : `/api/speed/down?bytes=${bytes}&t=${Date.now()}-${s}`,
    up: useEdge ? 'https://speed.cloudflare.com/__up' : '/api/speed/up',
  });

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

    let endpoints = buildEndpoints(engine === 'auto');

    try {
      setPhase('ping');

      // Test reachability for Cloudflare Edge; fallback automatically to local/worker server
      if (engine === 'auto') {
        try {
          const probe = await fetch(endpoints.ping(0), {
            cache: 'no-store',
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(3500)]),
          });
          if (!probe.ok) throw new Error('edge unavailable');
          await probe.arrayBuffer();
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          endpoints = buildEndpoints(false);
        }
      }

      setUsedLabel(endpoints.label);

      // 1. Accurate Ping & Jitter (8 samples, first cold handshake discarded inside computePingStats)
      const samples: number[] = [];
      for (let i = 0; i < 8; i++) {
        const t0 = performance.now();
        const resp = await fetch(endpoints.ping(i + 1), {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error('Server uji ping tidak merespons.');
        await resp.arrayBuffer();
        samples.push(performance.now() - t0);
      }
      const stats = computePingStats(samples);
      setPingMs(stats.medianMs);
      setJitterMs(stats.jitterMs);

      // 2. Parallel Multi-Stream Download (3 concurrent streams, discard first 300ms slow-start warm-up)
      setPhase('download');
      const streams = 3;
      const bytesPerStream = Math.round((payloadMb * 1024 * 1024) / streams);
      const warmUpMs = 300;
      const downStart = performance.now();
      let totalReceived = 0;
      let warmReceived = 0;
      let warmStart: number | null = null;

      await Promise.all(
        Array.from({ length: streams }, async (_, idx) => {
          const resp = await fetch(endpoints.down(bytesPerStream, idx), {
            cache: 'no-store',
            signal: controller.signal,
          });
          if (!resp.ok || !resp.body) throw new Error('Uji unduh gagal dijalankan.');
          const reader = resp.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const now = performance.now();
            totalReceived += value.byteLength;
            if (now - downStart >= warmUpMs) {
              if (warmStart === null) warmStart = now;
              warmReceived += value.byteLength;
              const speed = computeThroughputMbps(warmReceived, Math.max(40, now - warmStart));
              setLiveMbps(speed);
            } else {
              const speed = computeThroughputMbps(totalReceived, Math.max(40, now - downStart));
              setLiveMbps(speed);
            }
          }
        })
      );

      const finalDown =
        warmStart !== null && warmReceived > 0
          ? computeThroughputMbps(warmReceived, Math.max(40, performance.now() - warmStart))
          : computeThroughputMbps(totalReceived, Math.max(40, performance.now() - downStart));
      setDownMbps(finalDown);
      setLiveMbps(finalDown);

      // 3. Parallel Multi-Stream Upload (2 concurrent streams)
      setPhase('upload');
      setLiveMbps(0);
      const upStreams = 2;
      const upBytesPerStream = Math.min(4, Math.max(2, Math.round(payloadMb / 4))) * 1024 * 1024;
      const upPayload = new Uint8Array(upBytesPerStream);
      for (let off = 0; off < upPayload.length; off += 65536) {
        crypto.getRandomValues(upPayload.subarray(off, Math.min(off + 65536, upPayload.length)));
      }
      const upStart = performance.now();
      let totalUploaded = 0;

      await Promise.all(
        Array.from({ length: upStreams }, async () => {
          const resp = await fetch(endpoints.up, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: upPayload,
            signal: controller.signal,
          });
          if (!resp.ok) throw new Error('Uji unggah gagal dijalankan.');
          await resp.arrayBuffer();
          totalUploaded += upBytesPerStream;
          setLiveMbps(computeThroughputMbps(totalUploaded, Math.max(40, performance.now() - upStart)));
        })
      );

      const finalUp = computeThroughputMbps(totalUploaded, Math.max(40, performance.now() - upStart));
      setUpMbps(finalUp);
      setLiveMbps(finalUp);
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
  const maxScale = pickAdaptiveScale(Math.max(displayMbps, downMbps || 0, upMbps || 0));
  const ratio = Math.min(1, displayMbps / maxScale);
  const arcLen = 220;
  const dashOffset = arcLen - arcLen * ratio;

  const conn =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { connection?: { effectiveType?: string; type?: string } }).connection
      : undefined;

  return (
    <div className="space-y-5" data-testid="speedtest-view">
      <div className="flex items-center justify-between text-xs text-[#9aa4b4] rounded-xl neu-well px-4 py-3">
        <span className="flex items-center gap-2 truncate">
          <Wifi className="w-4 h-4 text-[#7fb0ee] shrink-0" />
          <span className="truncate">{usedLabel || 'Multi-Stream · Warm-Up Trimmed'}</span>
        </span>
        <span className="font-mono uppercase text-white shrink-0 ml-2">
          {conn?.type || conn?.effectiveType || 'Aktif'}
        </span>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl neu-pill-track text-xs">
        <button
          type="button"
          disabled={running}
          onClick={() => setEngine('auto')}
          className={`min-h-[38px] rounded-lg font-semibold transition-colors ${
            engine === 'auto' ? 'bg-[#f1f5fb] text-[#0b0f17]' : 'text-[#9aa7bc] hover:text-white'
          }`}
        >
          Auto (Cloudflare Edge)
        </button>
        <button
          type="button"
          disabled={running}
          onClick={() => setEngine('server')}
          className={`min-h-[38px] rounded-lg font-semibold transition-colors ${
            engine === 'server' ? 'bg-[#f1f5fb] text-[#0b0f17]' : 'text-[#9aa7bc] hover:text-white'
          }`}
        >
          Server XZTOOLS
        </button>
      </div>

      {/* Sharp Adaptive SVG Gauge */}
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
                ? 'Mengukur Ping (8×)...'
                : phase === 'download'
                  ? `Download · /${maxScale} Mbps`
                  : phase === 'upload'
                    ? `Upload · /${maxScale} Mbps`
                    : `Mbps (skala ${maxScale})`}
            </div>
          </div>
        </div>

        {/* Size Selector */}
        <div className="mt-5 flex items-center gap-2">
          {([4, 12, 24] as const).map((mb) => (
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
        <div className="rounded-2xl neu-well p-3.5">
          <div className="text-[11px] text-[#8c97aa] flex items-center gap-1">
            <Gauge className="w-3.5 h-3.5" /> Ping (Med)
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
            {pingMs !== null ? `${pingMs.toFixed(0)} ms` : '—'}
          </div>
        </div>
        <div className="rounded-2xl neu-well p-3.5">
          <div className="text-[11px] text-[#8c97aa]">Jitter</div>
          <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
            {jitterMs !== null ? `${jitterMs.toFixed(1)} ms` : '—'}
          </div>
        </div>
        <div className="rounded-2xl neu-well p-3.5">
          <div className="text-[11px] text-[#7fb0ee] flex items-center gap-1">
            <ArrowDown className="w-3.5 h-3.5" /> Download
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
            {downMbps !== null ? `${downMbps.toFixed(1)}` : '—'}
          </div>
        </div>
        <div className="rounded-2xl neu-well p-3.5">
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

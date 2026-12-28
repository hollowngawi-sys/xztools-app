import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  RotateCcw,
  Shuffle,
  SortAsc,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';

const SLICE_COLORS = [
  '#2563eb',
  '#0f766e',
  '#be123c',
  '#7c3aed',
  '#d97706',
  '#0284c7',
  '#059669',
  '#db2777',
  '#4f46e5',
  '#ea580c',
];

const DEFAULT_NAMES = [
  'Andi',
  'Budi',
  'Citra',
  'Dina',
  'Eko',
  'Fitri',
  'Galih',
  'Hana',
].join('\n');

const HISTORY_KEY = 'xztools_wheel_history_v1';

export function WheelOfNames() {
  const [rawText, setRawText] = useState(DEFAULT_NAMES);
  const [spinning, setSpinning] = useState(false);
  const [angle, setAngle] = useState(0);
  const [winner, setWinner] = useState<string | null>(null);
  const [removeAfterWin, setRemoveAfterWin] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [durationSec, setDurationSec] = useState(4.5);
  const [groupCount, setGroupCount] = useState(2);
  const [teams, setTeams] = useState<string[][]>([]);
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed as string[]).slice(0, 15) : [];
    } catch {
      return [];
    }
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animRef = useRef<number | null>(null);
  const lastSliceRef = useRef(-1);

  const items = useMemo(
    () => rawText.split('\n').map((s) => s.trim()).filter(Boolean),
    [rawText]
  );

  const playTick = useCallback(() => {
    if (!soundOn) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 680;
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    } catch {
      // Ignore audio block
    }
  }, [soundOn]);

  const drawWheel = useCallback(
    (rot: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const size = 560;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cx = size / 2;
      const cy = size / 2;
      const radius = size / 2 - 22;

      ctx.clearRect(0, 0, size, size);

      if (!items.length) {
        ctx.fillStyle = '#182235';
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#9aa7bc';
        ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Tambahkan nama di panel kanan', cx, cy);
        return;
      }

      const slice = (Math.PI * 2) / items.length;
      for (let i = 0; i < items.length; i++) {
        const start = rot + i * slice;
        const end = start + slice;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, start, end);
        ctx.closePath();
        ctx.fillStyle = SLICE_COLORS[i % SLICE_COLORS.length];
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start + slice / 2);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        const fontSize = Math.max(13, Math.min(26, Math.round(320 / Math.max(8, items.length))));
        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
        const label = items[i].length > 18 ? `${items[i].slice(0, 17)}…` : items[i];
        ctx.fillText(label, radius - 22, 0);
        ctx.restore();
      }

      // Outer rim
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Center hub
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fillStyle = '#0e131c';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
    },
    [items]
  );

  useEffect(() => {
    drawWheel(angle);
  }, [angle, drawWheel]);

  useEffect(() => {
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const spin = () => {
    if (spinning || items.length < 2) return;
    setWinner(null);
    setSpinning(true);

    const startAngle = angle;
    const extraTurns = 6 + Math.random() * 4;
    const targetOffset = Math.random() * Math.PI * 2;
    const totalDelta = extraTurns * Math.PI * 2 + targetOffset;
    const durationMs = durationSec * 1000;
    const startTs = performance.now();
    const slice = (Math.PI * 2) / items.length;

    const step = (now: number) => {
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3.2);
      const current = startAngle + totalDelta * eased;
      setAngle(current);

      // Pointer sits at right (angle 0)
      const norm = ((-current) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const idx = Math.floor(norm / slice) % items.length;
      if (idx !== lastSliceRef.current) {
        lastSliceRef.current = idx;
        playTick();
      }

      if (t < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        setSpinning(false);
        const picked = items[idx];
        setWinner(picked);
        setHistory((prev) => {
          const next = [picked, ...prev].slice(0, 15);
          try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
        if (removeAfterWin) {
          setRawText((prev) => {
            const list = prev.split('\n').map((s) => s.trim()).filter(Boolean);
            list.splice(idx, 1);
            return list.join('\n');
          });
        }
      }
    };

    animRef.current = requestAnimationFrame(step);
  };

  const shuffleNames = () => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    setRawText(arr.join('\n'));
  };

  const sortNames = () => {
    setRawText([...items].sort((a, b) => a.localeCompare(b, 'id')).join('\n'));
  };

  const makeTeams = () => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const buckets: string[][] = Array.from({ length: Math.max(2, groupCount) }, () => []);
    arr.forEach((name, idx) => buckets[idx % buckets.length].push(name));
    setTeams(buckets);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-5 items-start" data-testid="wheel-view">
      {/* Spinning Wheel */}
      <div className="glass-panel rounded-3xl p-5 flex flex-col items-center space-y-4">
        <div className="relative w-full max-w-[400px] aspect-square flex items-center justify-center">
          <canvas
            ref={canvasRef}
            onClick={spin}
            className="w-full h-full cursor-pointer drop-shadow-2xl"
            data-testid="wheel-canvas"
          />
          {/* Pointer at 3 o'clock */}
          <div
            className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1 w-0 h-0 border-t-[16px] border-t-transparent border-b-[16px] border-b-transparent border-r-[28px] border-r-white drop-shadow-lg"
            aria-hidden="true"
          />
        </div>

        <button
          type="button"
          onClick={spin}
          disabled={spinning || items.length < 2}
          data-testid="wheel-spin-btn"
          className="w-full max-w-xs min-h-[50px] rounded-2xl glass-btn-primary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-45"
        >
          <Play className="w-4 h-4 fill-current" />
          {spinning ? 'Memutar...' : 'Putar Roda!'}
        </button>

        {winner && (
          <div
            className="w-full rounded-2xl border border-[#4fd1a2]/40 bg-[#4fd1a2]/10 p-4 text-center space-y-1 animate-xz-fade"
            data-testid="wheel-winner-banner"
          >
            <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#4fd1a2]">
              <Trophy className="w-4 h-4" /> Pemenang Terpilih
            </div>
            <div className="font-display text-2xl font-bold text-white">{winner}</div>
          </div>
        )}
      </div>

      {/* Controls & Names List */}
      <div className="space-y-4">
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
              Daftar Peserta ({items.length})
            </span>
            <div className="flex gap-1.5">
              <button type="button" onClick={shuffleNames} title="Acak" className="p-1.5 rounded-lg glass-btn-secondary">
                <Shuffle className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={sortNames} title="Urut A-Z" className="p-1.5 rounded-lg glass-btn-secondary">
                <SortAsc className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSoundOn((v) => !v)}
                title="Suara"
                className="p-1.5 rounded-lg glass-btn-secondary"
              >
                {soundOn ? <Volume2 className="w-3.5 h-3.5 text-[#7fb0ee]" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setRawText(DEFAULT_NAMES)}
                title="Reset"
                className="p-1.5 rounded-lg glass-btn-secondary"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Satu nama per baris..."
            className="w-full glass-input rounded-xl p-3 text-sm leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#c8d4e6]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={removeAfterWin}
                onChange={(e) => setRemoveAfterWin(e.target.checked)}
                className="accent-[#7fb0ee]"
              />
              Hapus pemenang setelah menang
            </label>
            <label className="inline-flex items-center gap-2">
              <span>Durasi</span>
              <input
                type="range"
                min={2}
                max={8}
                step={0.5}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-20 accent-[#7fb0ee]"
              />
              <span className="font-mono w-7">{durationSec}d</span>
            </label>
          </div>
        </div>

        {/* Random Teams Mode */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#7fb0ee]" /> Bagi Kelompok Acak
            </span>
            <div className="flex items-center gap-2">
              <select
                value={groupCount}
                onChange={(e) => setGroupCount(Number(e.target.value))}
                className="glass-input rounded-lg px-2 py-1 text-xs bg-[#0b0f17] text-white"
              >
                {[2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>{n} Grup</option>
                ))}
              </select>
              <button
                type="button"
                onClick={makeTeams}
                className="px-3 py-1.5 rounded-lg glass-btn-secondary text-xs font-semibold"
              >
                Bagi
              </button>
            </div>
          </div>

          {teams.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {teams.map((grp, i) => (
                <div key={i} className="neu-well rounded-xl p-2.5 text-xs space-y-1">
                  <div className="font-semibold text-[#7fb0ee]">Kelompok {i + 1}</div>
                  <div className="text-[#dce5f3] leading-relaxed">{grp.join(', ') || '-'}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {history.length > 0 && (
          <div className="glass-panel rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                Riwayat Pemenang
              </span>
              <button
                type="button"
                onClick={() => {
                  setHistory([]);
                  try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
                }}
                className="text-[11px] text-[#ee7784] inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" /> Hapus
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {history.map((h, i) => (
                <span key={`${h}-${i}`} className="px-2.5 py-1 rounded-lg bg-white/[0.05] text-xs text-white border border-white/10">
                  {h}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Flashlight,
  Image as ImageIcon,
  RefreshCw,
} from 'lucide-react';
import { sanitizeHref, validateHttpUrl } from '../../utils/url';

interface ScanQrProps {
  onBack: () => void;
}

export function ScanQr({ onBack }: ScanQrProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Browser atau perangkat ini tidak menyediakan akses kamera langsung. Gunakan tombol Pilih Gambar di bawah.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        const scanLoop = () => {
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2 && !result) {
            const w = v.videoWidth;
            const h = v.videoHeight;
            if (w > 0 && h > 0) {
              c.width = w;
              c.height = h;
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, w, h);
                const imgData = ctx.getImageData(0, 0, w, h);
                const code = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
                if (code && code.data) {
                  setResult(code.data);
                  if (navigator.vibrate) navigator.vibrate(60);
                  return;
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanLoop);
        };
        rafRef.current = requestAnimationFrame(scanLoop);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/denied|permission/i.test(msg)) {
          setCameraError('Izin kamera ditolak. Aktifkan izin kamera pada browser Anda atau pilih gambar QR dari galeri.');
        } else {
          setCameraError('Kamera tidak terdeteksi atau sedang dipakai aplikasi lain. Gunakan tombol Pilih Gambar untuk memindai QR.');
        }
      }
    },
    [result, stopCamera]
  );

  useEffect(() => {
    if (!result) {
      void startCamera(facing);
    }
    return () => stopCamera();
  }, [facing, result, startCamera, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleImagePick = async (file: File | undefined) => {
    if (!file) return;
    setCameraError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Gagal membaca gambar.'));
      });
      const c = canvasRef.current || document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Kanvas tidak tersedia.');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height);
      const code = jsQR(data.data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
      if (code && code.data) {
        setResult(code.data);
      } else {
        setCameraError('Tidak ditemukan kode QR yang terbaca pada gambar tersebut. Coba gambar lebih jelas atau crop ke area QR.');
      }
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal memindai gambar.');
    } finally {
      URL.revokeObjectURL(url);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const parsedUrl = result ? validateHttpUrl(result) : null;

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full bg-black overflow-hidden flex flex-col"
      data-testid="scanqr-fullscreen"
    >
      {/* Full-screen Live Camera Layer */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="absolute inset-0 w-full h-full object-cover"
      />
      <canvas ref={canvasRef} className="hidden" />

      {/* Subtle vignette overlay leaving viewfinder bright & crisp */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, transparent 30%, rgba(4,6,10,0.68) 76%)',
        }}
      />

      {/* Top Overlay Header */}
      <header className="relative z-20 shrink-0 px-3 pt-safe h-[64px] flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali"
          data-testid="tool-back-btn"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-black/45 backdrop-blur-xl border border-white/18 flex items-center justify-center text-white hover:bg-black/65"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="px-3.5 py-1.5 rounded-xl bg-black/45 backdrop-blur-xl border border-white/15">
          <span className="font-display text-sm font-semibold text-white">Scan QR</span>
        </div>

        <div className="flex items-center gap-2">
          {torchSupported && (
            <button
              type="button"
              onClick={() => void toggleTorch()}
              aria-label="Lampu kilat"
              className={`min-w-[44px] min-h-[44px] rounded-xl backdrop-blur-xl border flex items-center justify-center ${
                torchOn
                  ? 'bg-white text-black border-white'
                  : 'bg-black/45 text-white border-white/18'
              }`}
            >
              <Flashlight className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
            aria-label="Balik kamera"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-black/45 backdrop-blur-xl border border-white/18 flex items-center justify-center text-white hover:bg-black/65"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Center Reticle Viewfinder */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6">
        <div className="relative w-[min(74vw,290px)] h-[min(74vw,290px)]">
          {/* Corner Brackets */}
          <span className="absolute top-0 left-0 w-10 h-10 border-t-[3px] border-l-[3px] border-white rounded-tl-2xl" />
          <span className="absolute top-0 right-0 w-10 h-10 border-t-[3px] border-r-[3px] border-white rounded-tr-2xl" />
          <span className="absolute bottom-0 left-0 w-10 h-10 border-b-[3px] border-l-[3px] border-white rounded-bl-2xl" />
          <span className="absolute bottom-0 right-0 w-10 h-10 border-b-[3px] border-r-[3px] border-white rounded-br-2xl" />
          {!result && !cameraError && (
            <div className="absolute left-3 right-3 top-6 h-[2px] bg-gradient-to-r from-transparent via-white to-transparent shadow-[0_0_12px_rgba(255,255,255,0.85)] animate-xz-scan" />
          )}
        </div>

        <p className="mt-6 text-center text-xs sm:text-sm text-white/90 bg-black/45 backdrop-blur-xl border border-white/15 px-4 py-2 rounded-xl max-w-sm">
          {cameraError
            ? cameraError
            : 'Arahkan kamera ke kode QR agar terbaca otomatis.'}
        </p>
      </main>

      {/* Bottom Controls */}
      <footer className="relative z-20 shrink-0 px-5 pb-safe pt-3 flex items-center justify-center gap-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleImagePick(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="min-h-[48px] px-5 rounded-2xl bg-black/55 backdrop-blur-xl border border-white/22 text-white text-sm font-medium flex items-center gap-2 hover:bg-black/75"
        >
          <ImageIcon className="w-4 h-4" />
          <span>Pilih Gambar</span>
        </button>
        {cameraError && (
          <button
            type="button"
            onClick={() => void startCamera(facing)}
            className="min-h-[48px] px-5 rounded-2xl glass-btn-primary text-sm font-semibold flex items-center gap-2"
          >
            <Camera className="w-4 h-4" />
            <span>Coba Kamera</span>
          </button>
        )}
      </footer>

      {/* Result Sheet */}
      {result && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-4 pb-safe animate-xz-overlay">
          <div className="max-w-lg mx-auto glass-panel-sharp rounded-3xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#49c496]">
                  QR Terdeteksi
                </div>
                <p className="mt-1.5 text-sm font-mono text-white break-all max-h-32 overflow-y-auto">
                  {result}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="min-h-[46px] rounded-xl glass-btn-secondary text-sm font-medium flex items-center justify-center gap-2"
              >
                {copied ? <Check className="w-4 h-4 text-[#49c496]" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Disalin' : 'Salin'}</span>
              </button>
              {parsedUrl ? (
                <a
                  href={sanitizeHref(parsedUrl.toString())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Buka Tautan</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="min-h-[46px] rounded-xl glass-btn-primary text-sm font-semibold"
                >
                  Pindai Lagi
                </button>
              )}
            </div>
            {parsedUrl && (
              <button
                type="button"
                onClick={() => setResult(null)}
                className="w-full py-2 text-xs text-[#9aa4b4] hover:text-white"
              >
                Pindai QR lainnya
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

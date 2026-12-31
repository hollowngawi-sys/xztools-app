import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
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
  Wifi,
} from 'lucide-react';
import { parseQrPayload } from '../../utils/qrFormat';
import { sanitizeActionHref, sanitizeHref } from '../../utils/url';

interface ScanQrProps {
  onBack: () => void;
}

interface DetectedBarcode {
  rawValue?: string;
  format?: string;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource | ImageBitmap | HTMLCanvasElement | HTMLVideoElement): Promise<DetectedBarcode[]>;
}

const ALL_BARCODE_FORMATS = [
  'qr_code',
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'code_93',
  'upc_a',
  'upc_e',
  'data_matrix',
  'aztec',
  'pdf417',
  'itf',
  'codabar',
];

function createBarcodeDetector(): BarcodeDetectorLike | null {
  try {
    const win = window as unknown as {
      BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
    };
    if (typeof win.BarcodeDetector !== 'function') return null;
    try {
      return new win.BarcodeDetector({ formats: ALL_BARCODE_FORMATS });
    } catch {
      return new win.BarcodeDetector();
    }
  } catch {
    return null;
  }
}

function boostGrayscaleContrast(imageData: ImageData): ImageData {
  const src = imageData.data;
  const out = new Uint8ClampedArray(src.length);
  // Compute average luminance for adaptive threshold
  let sum = 0;
  const totalPixels = src.length / 4;
  for (let i = 0; i < src.length; i += 4) {
    sum += 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  }
  const threshold = Math.max(60, Math.min(200, sum / Math.max(1, totalPixels) - 6));
  for (let i = 0; i < src.length; i += 4) {
    const lum = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
    const v = lum < threshold ? 0 : 255;
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  return new ImageData(out, imageData.width, imageData.height);
}

function decodeCanvasWithJsQr(canvas: HTMLCanvasElement, aggressive: boolean): string | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width < 8 || canvas.height < 8) return null;

  // Pass 1: Direct full-frame with both normal & inverted colors
  const full = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const direct = jsQR(full.data, full.width, full.height, { inversionAttempts: 'attemptBoth' });
  if (direct?.data) return direct.data;

  // Pass 2: Center square crop (helps tiny/distant QR codes inside a wide viewfinder)
  if (aggressive) {
    const side = Math.floor(Math.min(canvas.width, canvas.height) * 0.72);
    if (side >= 64) {
      const sx = Math.floor((canvas.width - side) / 2);
      const sy = Math.floor((canvas.height - side) / 2);
      const center = ctx.getImageData(sx, sy, side, side);
      const centerCode = jsQR(center.data, side, side, { inversionAttempts: 'attemptBoth' });
      if (centerCode?.data) return centerCode.data;
    }

    // Pass 3: High-contrast binarized grayscale (helps glossy screens, shadows, low light)
    const highContrast = boostGrayscaleContrast(full);
    const hcCode = jsQR(highContrast.data, highContrast.width, highContrast.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (hcCode?.data) return hcCode.data;
  }

  return null;
}

async function decodeStaticImage(img: HTMLImageElement, detector: BarcodeDetectorLike | null): Promise<{ data: string; format: string } | null> {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) return null;

  // Try native BarcodeDetector first (handles QR + all 1D/2D barcodes)
  if (detector) {
    try {
      const found = await detector.detect(img);
      const hit = found.find((b) => b.rawValue && b.rawValue.trim());
      if (hit?.rawValue) {
        return { data: hit.rawValue, format: (hit.format || 'qr_code').replace(/_/g, ' ').toUpperCase() };
      }
    } catch {
      // Fall through to multi-pass jsQR
    }
  }

  const work = document.createElement('canvas');
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Multi-scale decode passes (1200px, 720px, 420px, plus original size if smaller than 1800px)
  const maxDims = [1200, 720, 420];
  if (Math.max(natW, natH) <= 1800 && !maxDims.includes(Math.max(natW, natH))) {
    maxDims.unshift(Math.max(natW, natH));
  }

  for (const maxDim of maxDims) {
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    work.width = w;
    work.height = h;
    ctx.imageSmoothingEnabled = scale >= 1 ? false : true;
    ctx.drawImage(img, 0, 0, w, h);

    if (detector) {
      try {
        const found = await detector.detect(work);
        const hit = found.find((b) => b.rawValue && b.rawValue.trim());
        if (hit?.rawValue) {
          return { data: hit.rawValue, format: (hit.format || 'qr_code').replace(/_/g, ' ').toUpperCase() };
        }
      } catch {
        // Continue to jsQR
      }
    }

    const decoded = decodeCanvasWithJsQr(work, true);
    if (decoded) {
      return { data: decoded, format: 'QR CODE' };
    }
  }

  // Last resort: try 90° rotated versions for sideways photos
  for (const deg of [90, 180, 270]) {
    const scale = Math.min(1, 900 / Math.max(natW, natH));
    const rw = Math.round(natW * scale);
    const rh = Math.round(natH * scale);
    const swap = deg === 90 || deg === 270;
    work.width = swap ? rh : rw;
    work.height = swap ? rw : rh;
    ctx.save();
    ctx.translate(work.width / 2, work.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(img, -rw / 2, -rh / 2, rw, rh);
    ctx.restore();
    const decoded = decodeCanvasWithJsQr(work, false);
    if (decoded) return { data: decoded, format: 'QR CODE' };
  }

  return null;
}

export function ScanQr({ onBack }: ScanQrProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const scannedRef = useRef(false);
  const frameCountRef = useRef(0);
  const busyDetectRef = useRef(false);

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [resultFormat, setResultFormat] = useState<string>('QR CODE');
  const [copied, setCopied] = useState(false);
  const [scanningFile, setScanningFile] = useState(false);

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

  const handleDetected = useCallback((value: string, format: string) => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    setResultFormat(format);
    setResult(value);
    if (navigator.vibrate) navigator.vibrate(60);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Browser ini tidak menyediakan akses kamera langsung. Gunakan tombol Pilih Gambar di bawah.');
        return;
      }

      const constraintsList: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        {
          video: { facingMode: mode },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      let stream: MediaStream | null = null;
      let lastError: unknown = null;
      for (const c of constraintsList) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(c);
          break;
        } catch (err) {
          lastError = err;
          const msg = err instanceof Error ? err.message : '';
          if (/denied|permission|NotAllowedError/i.test(msg)) break;
        }
      }

      if (!stream) {
        const msg = lastError instanceof Error ? lastError.message : '';
        if (/denied|permission|NotAllowedError/i.test(msg)) {
          setCameraError('Izin kamera ditolak. Aktifkan izin kamera pada browser Anda atau pilih gambar QR dari galeri.');
        } else {
          setCameraError('Kamera tidak terdeteksi atau sedang dipakai aplikasi lain. Gunakan tombol Pilih Gambar untuk memindai QR.');
        }
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
      setTorchSupported(Boolean(caps?.torch));

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }

      detectorRef.current = createBarcodeDetector();

      const scanLoop = async () => {
        const v = videoRef.current;
        const c = canvasRef.current;
        if (v && c && v.readyState >= 2 && !scannedRef.current && !busyDetectRef.current) {
          const vw = v.videoWidth;
          const vh = v.videoHeight;
          if (vw > 0 && vh > 0) {
            busyDetectRef.current = true;
            try {
              // Fast native BarcodeDetector (supports QR + all 1D/2D barcodes)
              if (detectorRef.current) {
                try {
                  const found = await detectorRef.current.detect(v);
                  const hit = found.find((b) => b.rawValue && b.rawValue.trim());
                  if (hit?.rawValue) {
                    handleDetected(hit.rawValue, (hit.format || 'qr_code').replace(/_/g, ' ').toUpperCase());
                    return;
                  }
                } catch {
                  // Fallback to jsQR below
                }
              }

              // Downscale huge video feeds to max 800px for crisp fast jsQR frames
              const scale = Math.min(1, 800 / Math.max(vw, vh));
              const w = Math.max(1, Math.round(vw * scale));
              const h = Math.max(1, Math.round(vh * scale));
              c.width = w;
              c.height = h;
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, w, h);
                frameCountRef.current++;
                const aggressive = frameCountRef.current % 2 === 0;
                const decoded = decodeCanvasWithJsQr(c, aggressive);
                if (decoded) {
                  handleDetected(decoded, 'QR CODE');
                  return;
                }
              }
            } finally {
              busyDetectRef.current = false;
            }
          }
        }
        rafRef.current = requestAnimationFrame(() => {
          void scanLoop();
        });
      };

      rafRef.current = requestAnimationFrame(() => {
        void scanLoop();
      });
    },
    [handleDetected, stopCamera]
  );

  useEffect(() => {
    void startCamera(facing);
    return () => stopCamera();
  }, [facing, startCamera, stopCamera]);

  const handleScanFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setScanningFile(true);
    setCameraError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Gagal membaca gambar.'));
      });
      if (!detectorRef.current) {
        detectorRef.current = createBarcodeDetector();
      }
      const found = await decodeStaticImage(img, detectorRef.current);
      if (found) {
        handleDetected(found.data, found.format);
      } else {
        setCameraError('Tidak ditemukan kode QR / barcode yang terbaca. Coba foto lebih terang, lurus, atau crop ke area kode.');
      }
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal memindai gambar.');
    } finally {
      URL.revokeObjectURL(url);
      if (fileRef.current) fileRef.current.value = '';
      setScanningFile(false);
    }
  }, [handleDetected]);

  // Support Ctrl+V image paste directly on desktop
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const f = items[i].getAsFile();
          if (f) {
            void handleScanFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleScanFile]);

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f && f.type.startsWith('image/')) {
      void handleScanFile(f);
    }
  };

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

  const resetScan = () => {
    scannedRef.current = false;
    setResult(null);
    setCopied(false);
    setCameraError(null);
  };

  const handleCopy = async (textToCopy?: string) => {
    const val = textToCopy ?? result;
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const payload = result ? parseQrPayload(result) : null;

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full bg-black overflow-hidden flex flex-col"
      data-testid="scanqr-fullscreen"
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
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

      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, transparent 32%, rgba(4,6,10,0.68) 78%)',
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
          <span className="font-display text-sm font-semibold text-white">Scan QR &amp; Barcode</span>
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
          <span className="absolute top-0 left-0 w-10 h-10 border-t-[3px] border-l-[3px] border-white rounded-tl-2xl" />
          <span className="absolute top-0 right-0 w-10 h-10 border-t-[3px] border-r-[3px] border-white rounded-tr-2xl" />
          <span className="absolute bottom-0 left-0 w-10 h-10 border-b-[3px] border-l-[3px] border-white rounded-bl-2xl" />
          <span className="absolute bottom-0 right-0 w-10 h-10 border-b-[3px] border-r-[3px] border-white rounded-br-2xl" />
          {!result && !cameraError && (
            <div className="absolute left-3 right-3 top-6 h-[2px] bg-gradient-to-r from-transparent via-white to-transparent shadow-[0_0_12px_rgba(255,255,255,0.85)] animate-xz-scan" />
          )}
        </div>

        <p className="mt-6 text-center text-xs sm:text-sm text-white/90 bg-black/50 backdrop-blur-xl border border-white/15 px-4 py-2 rounded-xl max-w-sm">
          {scanningFile
            ? 'Memindai gambar (multi-pass & rotasi)...'
            : cameraError
              ? cameraError
              : 'Arahkan kamera ke QR/barcode, pilih gambar, atau tempel (Ctrl+V).'}
        </p>
      </main>

      {/* Bottom Controls */}
      <footer className="relative z-20 shrink-0 px-5 pb-safe pt-3 flex items-center justify-center gap-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          data-testid="scanqr-file-input"
          className="hidden"
          onChange={(e) => void handleScanFile(e.target.files?.[0])}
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

      {/* Full-Screen Result Overlay */}
      {payload && (
        <div
          className="fixed inset-0 z-40 h-[100dvh] w-full bg-[#090d15]/98 backdrop-blur-xl flex flex-col p-5 sm:p-8 pt-safe pb-safe animate-xz-fade overflow-y-auto"
          data-testid="scanqr-result-sheet"
        >
          <div className="max-w-xl w-full mx-auto flex-1 flex flex-col justify-between gap-6 py-4">
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#49c496]/15 border border-[#49c496]/35 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6ee7b7]">
                <Check className="w-3.5 h-3.5" />
                <span>{payload.label}</span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 font-mono text-[11px] text-[#93c5fd]">
                {resultFormat}
              </span>
            </div>

            <div className="glass-panel rounded-3xl p-6 space-y-4 my-auto">
              <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#8f9eb6]">
                Hasil Pemindaian Layar Penuh
              </div>
              {payload.wifi ? (
                <div className="neu-well rounded-2xl p-4 space-y-2 text-sm font-mono">
                  <div className="flex items-center gap-2 text-white font-semibold">
                    <Wifi className="w-4 h-4 text-[#7fb0ee]" />
                    <span>SSID: {payload.wifi.ssid || '—'}</span>
                  </div>
                  <div className="text-[#dce5f3]">Sandi: {payload.wifi.password || '(Tanpa sandi)'}</div>
                  <div className="text-[#8f9eb6] text-xs">Enkripsi: {payload.wifi.encryption}</div>
                </div>
              ) : (
                <p
                  className="text-base sm:text-lg font-mono leading-relaxed text-white break-all max-h-[42vh] overflow-y-auto select-all"
                  data-testid="scanqr-result-text"
                >
                  {payload.raw}
                </p>
              )}
              {payload.type === 'url' && (
                <p className="text-xs text-[#9aa7bc]">
                  Tautan web terdeteksi. Pastikan alamat situs aman sebelum membukanya.
                </p>
              )}
            </div>

            <div className="space-y-3">
              {payload.url && payload.type === 'url' ? (
                <a
                  href={sanitizeHref(payload.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="scanqr-open-url"
                  className="w-full min-h-[52px] rounded-2xl glass-btn-primary text-base font-bold flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-5 h-5" />
                  <span>Buka Website</span>
                </a>
              ) : payload.url ? (
                <a
                  href={sanitizeActionHref(payload.url)}
                  data-testid="scanqr-open-action"
                  className="w-full min-h-[52px] rounded-2xl glass-btn-primary text-base font-bold flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-5 h-5" />
                  <span>Buka</span>
                </a>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void handleCopy(payload.wifi?.password || payload.raw)}
                  className="min-h-[48px] rounded-2xl glass-btn-secondary text-sm font-semibold flex items-center justify-center gap-2"
                >
                  {copied ? <Check className="w-4 h-4 text-[#49c496]" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Disalin' : payload.wifi ? 'Salin Sandi' : 'Salin Hasil'}</span>
                </button>
                <button
                  type="button"
                  onClick={resetScan}
                  data-testid="scanqr-rescan-btn"
                  className="min-h-[48px] rounded-2xl bg-white/10 hover:bg-white/16 border border-white/15 text-white text-sm font-semibold"
                >
                  Scan Lagi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

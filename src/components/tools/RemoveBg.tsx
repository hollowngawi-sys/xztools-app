import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Brush,
  Columns2,
  Download,
  Eraser,
  Lock,
  Pipette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { computePortraitSafeAlpha } from '../../utils/bgRemover';

type BrushTool = 'none' | 'erase' | 'restore' | 'protect' | 'pick';

export function RemoveBg() {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('xztools-cutout');
  const [tolerance, setTolerance] = useState(34);
  const [feather, setFeather] = useState(12);
  const [edgeOnly, setEdgeOnly] = useState(true);
  const [protectSkin, setProtectSkin] = useState(true);
  const [edgeBarrier, setEdgeBarrier] = useState(78);
  const [subjectShield, setSubjectShield] = useState(75);
  const [bgPreview, setBgPreview] = useState<'checker' | 'white' | 'black' | 'color'>('checker');
  const [bgColor, setBgColor] = useState('#1d4ed8');
  const [pickColor, setPickColor] = useState<[number, number, number] | null>(null);
  const [tool, setTool] = useState<BrushTool>('none');
  const [brushSize, setBrushSize] = useState(30);
  const [processing, setProcessing] = useState(false);
  const [showBefore, setShowBefore] = useState(false);
  const [maskVersion, setMaskVersion] = useState(0);
  const [canUndo, setCanUndo] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const origPixelsRef = useRef<{ data: Uint8ClampedArray; w: number; h: number } | null>(null);
  const protectMaskRef = useRef<Uint8Array | null>(null);
  const eraseMaskRef = useRef<Uint8Array | null>(null);
  const undoStackRef = useRef<Array<{ protect: Uint8Array; erase: Uint8Array }>>([]);

  const renderCanvas = useCallback(
    (overlayProtect: boolean) => {
      const base = origPixelsRef.current;
      const outCanvas = outCanvasRef.current;
      if (!base || !outCanvas) return;
      const { w, h, data } = base;
      if (outCanvas.width !== w) outCanvas.width = w;
      if (outCanvas.height !== h) outCanvas.height = h;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return;

      if (showBefore) {
        ctx.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
        return;
      }

      const alpha = computePortraitSafeAlpha(data, w, h, {
        tolerance,
        feather,
        edgeOnly,
        protectSkin,
        edgeBarrierStrength: edgeBarrier,
        subjectShield,
        customSeed: pickColor,
        protectMask: protectMaskRef.current,
        eraseMask: eraseMaskRef.current,
      });

      const out = new Uint8ClampedArray(data.length);
      const pm = protectMaskRef.current;
      for (let p = 0; p < w * h; p++) {
        const idx = p * 4;
        if (overlayProtect && pm && pm[p]) {
          // Subtle green tint while painting Kunci Subjek mask
          out[idx] = Math.round(data[idx] * 0.65 + 45 * 0.35);
          out[idx + 1] = Math.round(data[idx + 1] * 0.65 + 212 * 0.35);
          out[idx + 2] = Math.round(data[idx + 2] * 0.65 + 150 * 0.35);
          out[idx + 3] = 255;
        } else {
          out[idx] = data[idx];
          out[idx + 1] = data[idx + 1];
          out[idx + 2] = data[idx + 2];
          out[idx + 3] = alpha[p];
        }
      }
      ctx.putImageData(new ImageData(out, w, h), 0, 0);
    },
    [edgeBarrier, edgeOnly, feather, pickColor, protectSkin, showBefore, subjectShield, tolerance]
  );

  useEffect(() => {
    if (!origPixelsRef.current) return;
    setProcessing(true);
    const id = window.setTimeout(() => {
      renderCanvas(tool === 'protect');
      setProcessing(false);
    }, 10);
    return () => window.clearTimeout(id);
  }, [renderCanvas, maskVersion, tool]);

  useEffect(() => {
    if (!sourceUrl) return;
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const origCanvas = origCanvasRef.current;
      if (!origCanvas) return;
      const maxDim = 960;
      const scale = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 1);
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      origCanvas.width = w;
      origCanvas.height = h;
      const octx = origCanvas.getContext('2d');
      if (!octx) return;
      octx.drawImage(img, 0, 0, w, h);
      const imgData = octx.getImageData(0, 0, w, h);
      origPixelsRef.current = { data: new Uint8ClampedArray(imgData.data), w, h };
      protectMaskRef.current = new Uint8Array(w * h);
      eraseMaskRef.current = new Uint8Array(w * h);
      undoStackRef.current = [];
      setCanUndo(false);
      setMaskVersion((v) => v + 1);
    };
    img.src = sourceUrl;
  }, [sourceUrl]);

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name.replace(/\.[^.]+$/, '') || 'xztools-cutout');
    setPickColor(null);
    setShowBefore(false);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setSourceUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const getCanvasPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = outCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * canvas.width),
      y: Math.round(((e.clientY - rect.top) / rect.height) * canvas.height),
    };
  };

  const pushUndoSnapshot = () => {
    if (!protectMaskRef.current || !eraseMaskRef.current) return;
    undoStackRef.current.push({
      protect: new Uint8Array(protectMaskRef.current),
      erase: new Uint8Array(eraseMaskRef.current),
    });
    if (undoStackRef.current.length > 12) undoStackRef.current.shift();
    setCanUndo(true);
  };

  const handleUndo = () => {
    const last = undoStackRef.current.pop();
    if (!last) return;
    protectMaskRef.current = last.protect;
    eraseMaskRef.current = last.erase;
    setCanUndo(undoStackRef.current.length > 0);
    setMaskVersion((v) => v + 1);
  };

  const stampMask = (cx: number, cy: number) => {
    const base = origPixelsRef.current;
    const pm = protectMaskRef.current;
    const em = eraseMaskRef.current;
    if (!base || !pm || !em) return;
    const { w, h } = base;
    const r = Math.max(4, Math.round(brushSize));
    const r2 = r * r;
    const minX = Math.max(0, cx - r);
    const maxX = Math.min(w - 1, cx + r);
    const minY = Math.max(0, cy - r);
    const maxY = Math.min(h - 1, cy + r);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy > r2) continue;
        const p = row + x;
        if (tool === 'erase') {
          em[p] = 1;
          pm[p] = 0;
        } else if (tool === 'restore' || tool === 'protect') {
          pm[p] = 1;
          em[p] = 0;
        }
      }
    }
    setMaskVersion((v) => v + 1);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (!pt || !origPixelsRef.current) return;
    if (tool === 'pick') {
      const { data, w } = origPixelsRef.current;
      const idx = (pt.y * w + pt.x) * 4;
      setPickColor([data[idx], data[idx + 1], data[idx + 2]]);
      setTool('none');
      return;
    }
    if (tool === 'erase' || tool === 'restore' || tool === 'protect') {
      pushUndoSnapshot();
      drawingRef.current = true;
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
      stampMask(pt.x, pt.y);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = getCanvasPoint(e);
    if (pt) stampMask(pt.x, pt.y);
  };

  const handleResetMasks = () => {
    const base = origPixelsRef.current;
    if (!base) return;
    protectMaskRef.current = new Uint8Array(base.w * base.h);
    eraseMaskRef.current = new Uint8Array(base.w * base.h);
    undoStackRef.current = [];
    setCanUndo(false);
    setPickColor(null);
    setMaskVersion((v) => v + 1);
  };

  const handleDownload = () => {
    const base = origPixelsRef.current;
    if (!base) return;
    const { w, h, data } = base;
    const alpha = computePortraitSafeAlpha(data, w, h, {
      tolerance,
      feather,
      edgeOnly,
      protectSkin,
      edgeBarrierStrength: edgeBarrier,
      subjectShield,
      customSeed: pickColor,
      protectMask: protectMaskRef.current,
      eraseMask: eraseMaskRef.current,
    });
    const fgCanvas = document.createElement('canvas');
    fgCanvas.width = w;
    fgCanvas.height = h;
    const fctx = fgCanvas.getContext('2d');
    if (!fctx) return;
    const out = new Uint8ClampedArray(data.length);
    for (let p = 0; p < w * h; p++) {
      const idx = p * 4;
      out[idx] = data[idx];
      out[idx + 1] = data[idx + 1];
      out[idx + 2] = data[idx + 2];
      out[idx + 3] = alpha[p];
    }
    fctx.putImageData(new ImageData(out, w, h), 0, 0);

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = w;
    exportCanvas.height = h;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;
    if (bgPreview === 'white') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    } else if (bgPreview === 'black') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
    } else if (bgPreview === 'color') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(fgCanvas, 0, 0);
    const a = document.createElement('a');
    a.download = `${fileName}-nobg.png`;
    a.href = exportCanvas.toDataURL('image/png');
    a.click();
  };

  const previewBgStyle =
    bgPreview === 'white'
      ? { background: '#ffffff' }
      : bgPreview === 'black'
        ? { background: '#05070c' }
        : bgPreview === 'color'
          ? { background: bgColor }
          : {
              backgroundImage:
                'linear-gradient(45deg, rgba(255,255,255,0.09) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.09) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.09) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.09) 75%)',
              backgroundSize: '20px 20px',
              backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
            };

  return (
    <div className="space-y-4" data-testid="removebg-view">
      <canvas ref={origCanvasRef} className="hidden" />
      <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} className="hidden" />

      {!sourceUrl ? (
        <div className="glass-panel rounded-3xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#7fb0ee]/15 border border-[#7fb0ee]/30 flex items-center justify-center mx-auto text-[#7fb0ee]">
            <Sparkles className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="font-display text-lg font-bold text-white">
              Hapus Latar Mode Potret (Aman untuk Orang)
            </h3>
            <p className="text-xs sm:text-sm text-[#9aa7bc]">
              Dilengkapi pelindung warna kulit, penghalang kontur tepi (Sobel), pelindung subjek tengah, dan kuas <strong className="text-white">Kunci Subjek</strong> agar wajah, baju, dan tubuh tidak ikut terhapus.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            data-testid="removebg-upload-btn"
            className="min-h-[48px] px-7 rounded-2xl glass-btn-primary text-sm font-semibold inline-flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            Pilih Foto
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-5 items-start">
          <div className="glass-panel rounded-3xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9aa7bc]">
              <span>
                {processing
                  ? 'Memproses...'
                  : tool === 'pick'
                    ? 'Ketuk warna latar yang ingin dihapus'
                    : tool === 'protect'
                      ? 'Sapukan di tubuh/wajah untuk mengunci subjek (hijau)'
                      : tool === 'erase'
                        ? 'Geser untuk menghapus sisa latar'
                        : tool === 'restore'
                          ? 'Geser untuk memulihkan bagian foto'
                          : showBefore
                            ? 'Pratinjau Foto Asli'
                            : 'Hasil PNG Potret Aman'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBefore((b) => !b)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
                    showBefore ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Columns2 className="w-3 h-3" />
                  {showBefore ? 'Sesudah' : 'Bandingkan'}
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="text-[#7fb0ee] hover:underline"
                >
                  Ganti Foto
                </button>
              </div>
            </div>

            <div
              className="rounded-2xl overflow-hidden flex items-center justify-center min-h-[300px] max-h-[500px] p-2"
              style={previewBgStyle}
            >
              <canvas
                ref={outCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={() => { drawingRef.current = false; }}
                onPointerCancel={() => { drawingRef.current = false; }}
                className={`max-w-full max-h-[460px] w-auto h-auto touch-none ${
                  tool !== 'none' ? 'cursor-crosshair' : ''
                }`}
              />
            </div>

            <button
              type="button"
              onClick={handleDownload}
              className="w-full min-h-[48px] rounded-2xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Unduh PNG {bgPreview === 'checker' ? 'Transparan' : 'Berlatar'}
            </button>
          </div>

          <div className="glass-panel rounded-2xl p-4 space-y-4">
            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4fd1a2] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                Perlindungan Subjek / Orang
              </div>

              <label className="flex items-center gap-2 text-xs text-[#dce5f3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectSkin}
                  onChange={(e) => setProtectSkin(e.target.checked)}
                  className="accent-[#4fd1a2]"
                />
                Lindungi Warna Kulit (Wajah, Leher &amp; Tangan)
              </label>

              <label className="block space-y-1 text-xs text-[#c8d4e6]">
                <div className="flex justify-between">
                  <span>Lindungi Subjek Tengah</span>
                  <span className="font-mono">{subjectShield}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={subjectShield}
                  onChange={(e) => setSubjectShield(Number(e.target.value))}
                  className="w-full accent-[#4fd1a2]"
                />
              </label>

              <label className="block space-y-1 text-xs text-[#c8d4e6]">
                <div className="flex justify-between">
                  <span>Penghalang Tepi (Sobel)</span>
                  <span className="font-mono">{edgeBarrier}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={edgeBarrier}
                  onChange={(e) => setEdgeBarrier(Number(e.target.value))}
                  className="w-full accent-[#4fd1a2]"
                />
              </label>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                Sensitivitas Latar
              </div>
              <label className="block space-y-1 text-xs text-[#c8d4e6]">
                <div className="flex justify-between">
                  <span>Toleransi Warna</span>
                  <span className="font-mono">{tolerance}</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={120}
                  value={tolerance}
                  onChange={(e) => setTolerance(Number(e.target.value))}
                  className="w-full accent-[#7fb0ee]"
                />
              </label>
              <label className="block space-y-1 text-xs text-[#c8d4e6]">
                <div className="flex justify-between">
                  <span>Kehalusan Tepi</span>
                  <span className="font-mono">{feather}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={40}
                  value={feather}
                  onChange={(e) => setFeather(Number(e.target.value))}
                  className="w-full accent-[#7fb0ee]"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-[#dce5f3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={edgeOnly}
                  onChange={(e) => setEdgeOnly(e.target.checked)}
                  className="accent-[#7fb0ee]"
                />
                Hanya hapus latar yang menyentuh tepi luar
              </label>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/[0.08]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                  Kuas Perhalus &amp; Kunci
                </span>
                {canUndo && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="text-[11px] text-[#7fb0ee] inline-flex items-center gap-1 hover:underline"
                  >
                    <Undo2 className="w-3 h-3" /> Undo
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTool((t) => (t === 'protect' ? 'none' : 'protect'))}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                    tool === 'protect' ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Kunci Subjek
                </button>
                <button
                  type="button"
                  onClick={() => setTool((t) => (t === 'pick' ? 'none' : 'pick'))}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                    tool === 'pick' ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Pipette className="w-3.5 h-3.5" />
                  Pipet Latar
                </button>
                <button
                  type="button"
                  onClick={() => setTool((t) => (t === 'erase' ? 'none' : 'erase'))}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                    tool === 'erase' ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setTool((t) => (t === 'restore' ? 'none' : 'restore'))}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                    tool === 'restore' ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Brush className="w-3.5 h-3.5" />
                  Pulih
                </button>
              </div>
              {(tool === 'erase' || tool === 'restore' || tool === 'protect') && (
                <label className="block space-y-1 text-xs text-[#c8d4e6]">
                  <div className="flex justify-between">
                    <span>Ukuran Kuas</span>
                    <span className="font-mono">{brushSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={90}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-full accent-[#7fb0ee]"
                  />
                </label>
              )}
              <button
                type="button"
                onClick={handleResetMasks}
                className="text-[11px] text-[#9aa7bc] inline-flex items-center gap-1 hover:text-white"
              >
                <RotateCcw className="w-3 h-3" /> Reset semua sapuan &amp; warna pipet
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/[0.08]">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                Latar Pengganti
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: 'checker', label: 'Transp.' },
                  { id: 'white', label: 'Putih' },
                  { id: 'black', label: 'Hitam' },
                  { id: 'color', label: 'Warna' },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBgPreview(b.id as typeof bgPreview)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-semibold ${
                      bgPreview === b.id ? 'glass-btn-primary' : 'glass-btn-secondary'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              {bgPreview === 'color' && (
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="w-full h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

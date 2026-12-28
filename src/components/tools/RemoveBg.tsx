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
  Download,
  Eraser,
  Pipette,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';

type BrushTool = 'none' | 'erase' | 'restore' | 'pick';

function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  // Weighted perceptual RGB distance
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db);
}

export function RemoveBg() {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('xztools-cutout');
  const [tolerance, setTolerance] = useState(38);
  const [feather, setFeather] = useState(14);
  const [edgeOnly, setEdgeOnly] = useState(true);
  const [bgPreview, setBgPreview] = useState<'checker' | 'white' | 'black' | 'color'>('checker');
  const [bgColor, setBgColor] = useState('#1d4ed8');
  const [pickColor, setPickColor] = useState<[number, number, number] | null>(null);
  const [tool, setTool] = useState<BrushTool>('none');
  const [brushSize, setBrushSize] = useState(28);
  const [processing, setProcessing] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const runRemoval = useCallback(
    (img: HTMLImageElement, targetColor: [number, number, number] | null) => {
      const origCanvas = origCanvasRef.current;
      const outCanvas = outCanvasRef.current;
      if (!origCanvas || !outCanvas) return;

      const maxDim = 1200;
      const scale = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 1);
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));

      origCanvas.width = w;
      origCanvas.height = h;
      outCanvas.width = w;
      outCanvas.height = h;

      const octx = origCanvas.getContext('2d');
      const ctx = outCanvas.getContext('2d');
      if (!octx || !ctx) return;

      octx.drawImage(img, 0, 0, w, h);
      const imgData = octx.getImageData(0, 0, w, h);
      const d = imgData.data;

      // Sample average corner background color when user hasn't eyedropper-picked
      const samplePixel = (x: number, y: number): [number, number, number] => {
        const idx = (y * w + x) * 4;
        return [d[idx], d[idx + 1], d[idx + 2]];
      };
      const seeds: Array<[number, number, number]> = targetColor
        ? [targetColor]
        : [
            samplePixel(2, 2),
            samplePixel(w - 3, 2),
            samplePixel(2, h - 3),
            samplePixel(w - 3, h - 3),
          ];

      const minSeedDist = (r: number, g: number, b: number) => {
        let best = Infinity;
        for (const s of seeds) {
          const dist = colorDistance(r, g, b, s[0], s[1], s[2]);
          if (dist < best) best = dist;
        }
        return best;
      };

      const softEdge = Math.max(1, feather);

      if (edgeOnly) {
        // BFS Flood Fill from all 4 image edges so interior matching colors stay intact
        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0;
        let tail = 0;

        const tryPush = (x: number, y: number) => {
          const p = y * w + x;
          if (visited[p]) return;
          const idx = p * 4;
          const dist = minSeedDist(d[idx], d[idx + 1], d[idx + 2]);
          if (dist <= tolerance + softEdge) {
            visited[p] = 1;
            queue[tail++] = p;
          }
        };

        for (let x = 0; x < w; x++) {
          tryPush(x, 0);
          tryPush(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          tryPush(0, y);
          tryPush(w - 1, y);
        }

        while (head < tail) {
          const p = queue[head++];
          const x = p % w;
          const y = (p - x) / w;
          const idx = p * 4;
          const dist = minSeedDist(d[idx], d[idx + 1], d[idx + 2]);
          if (dist <= tolerance) {
            d[idx + 3] = 0;
          } else {
            const ratio = (dist - tolerance) / softEdge;
            d[idx + 3] = Math.min(d[idx + 3], Math.round(255 * Math.max(0, Math.min(1, ratio))));
          }
          if (x > 0) tryPush(x - 1, y);
          if (x < w - 1) tryPush(x + 1, y);
          if (y > 0) tryPush(x, y - 1);
          if (y < h - 1) tryPush(x, y + 1);
        }
      } else {
        for (let i = 0; i < d.length; i += 4) {
          const dist = minSeedDist(d[i], d[i + 1], d[i + 2]);
          if (dist <= tolerance) {
            d[i + 3] = 0;
          } else if (dist <= tolerance + softEdge) {
            const ratio = (dist - tolerance) / softEdge;
            d[i + 3] = Math.round(255 * ratio);
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
    },
    [edgeOnly, feather, tolerance]
  );

  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!sourceUrl) return;
    setProcessing(true);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      runRemoval(img, pickColor);
      setProcessing(false);
    };
    img.src = sourceUrl;
  }, [sourceUrl, pickColor, runRemoval]);

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name.replace(/\.[^.]+$/, '') || 'xztools-cutout');
    setPickColor(null);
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

  const applyBrushAt = (x: number, y: number) => {
    const outCanvas = outCanvasRef.current;
    const origCanvas = origCanvasRef.current;
    if (!outCanvas || !origCanvas) return;
    const ctx = outCanvas.getContext('2d');
    const octx = origCanvas.getContext('2d');
    if (!ctx || !octx) return;

    if (tool === 'erase') {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, brushSize, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (tool === 'restore') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, brushSize, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(origCanvas, 0, 0);
      ctx.restore();
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (!pt) return;
    if (tool === 'pick') {
      const octx = origCanvasRef.current?.getContext('2d');
      if (!octx) return;
      const px = octx.getImageData(pt.x, pt.y, 1, 1).data;
      setPickColor([px[0], px[1], px[2]]);
      setTool('none');
      return;
    }
    if (tool === 'erase' || tool === 'restore') {
      drawingRef.current = true;
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
      applyBrushAt(pt.x, pt.y);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = getCanvasPoint(e);
    if (pt) applyBrushAt(pt.x, pt.y);
  };

  const handleDownload = () => {
    const outCanvas = outCanvasRef.current;
    if (!outCanvas) return;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outCanvas.width;
    exportCanvas.height = outCanvas.height;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;
    if (bgPreview === 'white') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    } else if (bgPreview === 'black') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    } else if (bgPreview === 'color') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    }
    ctx.drawImage(outCanvas, 0, 0);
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
              Hapus Latar Belakang 100% di Browser
            </h3>
            <p className="text-xs sm:text-sm text-[#9aa7bc]">
              Gratis tanpa server & privasi terjaga. Mendukung deteksi tepi otomatis, pipet warna latar, kuas hapus/pulihkan manual, dan ekspor PNG transparan.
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
              <span>{processing ? 'Memproses...' : tool === 'pick' ? 'Ketuk warna latar yang ingin dihapus' : tool === 'erase' ? 'Geser untuk menghapus manual' : tool === 'restore' ? 'Geser untuk memulihkan bagian foto' : 'Hasil PNG Transparan'}</span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="text-[#7fb0ee] hover:underline"
              >
                Ganti Foto
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden flex items-center justify-center min-h-[300px] max-h-[500px] p-2" style={previewBgStyle}>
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
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                Sensitivitas Otomatis
              </div>
              <label className="block space-y-1 text-xs text-[#c8d4e6]">
                <div className="flex justify-between">
                  <span>Toleransi Warna</span>
                  <span className="font-mono">{tolerance}</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={140}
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
                  min={1}
                  max={60}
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
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                Kuas Perhalus & Pipet
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setTool((t) => (t === 'pick' ? 'none' : 'pick'))}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1 ${
                    tool === 'pick' ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Pipette className="w-3.5 h-3.5" />
                  Pipet
                </button>
                <button
                  type="button"
                  onClick={() => setTool((t) => (t === 'erase' ? 'none' : 'erase'))}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1 ${
                    tool === 'erase' ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setTool((t) => (t === 'restore' ? 'none' : 'restore'))}
                  className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1 ${
                    tool === 'restore' ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  <Brush className="w-3.5 h-3.5" />
                  Pulih
                </button>
              </div>
              {(tool === 'erase' || tool === 'restore') && (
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
              {pickColor && (
                <button
                  type="button"
                  onClick={() => setPickColor(null)}
                  className="text-[11px] text-[#7fb0ee] inline-flex items-center gap-1 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" /> Reset warna latar otomatis
                </button>
              )}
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

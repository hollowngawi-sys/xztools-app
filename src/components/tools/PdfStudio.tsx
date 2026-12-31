import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSearch,
  FileText,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildImagesPdf,
  buildTextPdf,
  formatFileBytes,
  inspectPdfBytes,
  sanitizePdfFilename,
  type DiscoveredPdfLink,
  type PdfImageInput,
  type PdfInspectResult,
} from '../../utils/pdfTools';
import { sanitizeHref } from '../../utils/url';

type PdfTab = 'web' | 'inspect' | 'create';
type CreateMode = 'images' | 'text';

interface ScanPdfResponse {
  kind: 'pdf';
  url: string;
  filename: string;
  sizeBytes: number;
  truncatedSample?: boolean;
  locked: boolean;
  lockedReason: string | null;
  pdfVersion: string | null;
  pageCountEstimate: number;
  hasJavaScript: boolean;
  hasLaunchAction: boolean;
  hasForms: boolean;
  title: string | null;
  author: string | null;
}

interface ScanPageResponse {
  kind: 'page';
  url: string;
  count: number;
  items: DiscoveredPdfLink[];
  note?: string;
}

interface ScanLockedResponse {
  kind: 'locked';
  url: string;
  status: number;
  reason: string;
}

type ScanResult = ScanPdfResponse | ScanPageResponse | ScanLockedResponse;

interface UploadedImageItem {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (!crypto?.subtle) return '-';
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function dataUrlToJpegBytes(
  dataUrl: string,
  maxDim = 2000,
  quality = 0.88
): Promise<PdfImageInput> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal membaca gambar.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas browser tidak tersedia.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Gagal mengonversi gambar ke JPEG.'))),
      'image/jpeg',
      quality
    );
  });
  const ab = await blob.arrayBuffer();
  return { jpegBytes: new Uint8Array(ab), width: w, height: h };
}

function triggerBlobDownload(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizePdfFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function PdfStudio() {
  const [tab, setTab] = useState<PdfTab>('web');

  // Tab 1: Web PDF Finder & Downloader
  const [urlInput, setUrlInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewName, setPreviewName] = useState('');

  // Tab 2: Local PDF Inspector
  const [localFileName, setLocalFileName] = useState('');
  const [localInspect, setLocalInspect] = useState<PdfInspectResult | null>(null);
  const [localHash, setLocalHash] = useState('');
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [localError, setLocalError] = useState('');

  // Tab 3: Create PDF (Images / Text)
  const [createMode, setCreateMode] = useState<CreateMode>('images');
  const [images, setImages] = useState<UploadedImageItem[]>([]);
  const [imgPageSize, setImgPageSize] = useState<'A4' | 'Letter' | 'fit'>('A4');
  const [imgMargin, setImgMargin] = useState(24);
  const [imgQuality, setImgQuality] = useState<'compact' | 'balanced' | 'hd'>('balanced');
  const [docTitle, setDocTitle] = useState('');
  const [docBody, setDocBody] = useState('');
  const [docPageSize, setDocPageSize] = useState<'A4' | 'Letter'>('A4');
  const [docFilename, setDocFilename] = useState('dokumen-xztools.pdf');
  const [building, setBuilding] = useState(false);
  const [createMsg, setCreateMsg] = useState('');
  const [createErr, setCreateErr] = useState('');

  const previewRef = useRef<string>('');
  const localPreviewRef = useRef<string>('');

  useEffect(() => {
    previewRef.current = previewBlobUrl;
  }, [previewBlobUrl]);

  useEffect(() => {
    localPreviewRef.current = localPreviewUrl;
  }, [localPreviewUrl]);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      if (localPreviewRef.current) URL.revokeObjectURL(localPreviewRef.current);
    };
  }, []);

  const clearPreview = () => {
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    setPreviewBlobUrl('');
    setPreviewName('');
  };

  const handleScan = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? urlInput).trim();
    if (!target) {
      setScanError('Masukkan tautan PDF atau halaman web publik terlebih dahulu.');
      return;
    }
    if (overrideUrl) setUrlInput(overrideUrl);
    setScanning(true);
    setScanError('');
    setScanResult(null);
    clearPreview();

    try {
      const resp = await fetch(`/api/pdf/scan?url=${encodeURIComponent(target)}`);
      const data = (await resp.json()) as ScanResult & { error?: string };
      if (!resp.ok || data.error) {
        setScanError(data.error || 'Gagal memindai URL.');
        return;
      }
      setScanResult(data);
    } catch {
      setScanError('Tidak dapat terhubung ke layanan pemindai PDF.');
    } finally {
      setScanning(false);
    }
  };

  const handlePreviewRemote = async (targetUrl: string, filename: string) => {
    setPreviewLoading(true);
    setScanError('');
    clearPreview();
    try {
      const dlUrl = `/api/pdf/download?url=${encodeURIComponent(targetUrl)}&name=${encodeURIComponent(filename)}`;
      const resp = await fetch(dlUrl);
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        setScanError(errData.error || 'Gagal memuat pratinjau PDF.');
        return;
      }
      const blob = await resp.blob();
      setPreviewBlobUrl(URL.createObjectURL(blob));
      setPreviewName(filename);
    } catch {
      setScanError('Pratinjau PDF gagal dimuat.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalError('');
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setLocalPreviewUrl('');

    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const result = inspectPdfBytes(bytes);
      setLocalFileName(file.name);
      setLocalInspect(result);
      const hex = await computeSha256Hex(bytes);
      setLocalHash(hex);
      if (result.isValidPdf && !result.isEncrypted) {
        setLocalPreviewUrl(URL.createObjectURL(file));
      }
    } catch {
      setLocalError('Gagal membaca file PDF lokal.');
    }
  };

  const handleAddImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setCreateErr('');
    setCreateMsg('');

    const loaded: UploadedImageItem[] = [];
    for (const f of files.slice(0, 20)) {
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Gagal membaca file'));
          reader.readAsDataURL(f);
        });
        const dims = await new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
          img.onerror = () => resolve({ w: 800, h: 600 });
          img.src = dataUrl;
        });
        loaded.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: f.name,
          dataUrl,
          width: dims.w,
          height: dims.h,
        });
      } catch {
        // skip unreadable item
      }
    }
    setImages((prev) => [...prev, ...loaded].slice(0, 30));
  };

  const moveImage = (idx: number, delta: number) => {
    setImages((prev) => {
      const next = idx + delta;
      if (next < 0 || next >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      return copy;
    });
  };

  const handleBuildPdf = async () => {
    setCreateErr('');
    setCreateMsg('');
    setBuilding(true);
    try {
      if (createMode === 'images') {
        if (images.length === 0) {
          setCreateErr('Tambahkan minimal 1 gambar terlebih dahulu.');
          return;
        }
        const qMap = { compact: 0.65, balanced: 0.85, hd: 0.94 } as const;
        const dimMap = { compact: 1400, balanced: 1850, hd: 2400 } as const;
        const inputs: PdfImageInput[] = [];
        for (const item of images) {
          inputs.push(await dataUrlToJpegBytes(item.dataUrl, dimMap[imgQuality], qMap[imgQuality]));
        }
        const pdfBytes = buildImagesPdf({
          images: inputs,
          pageSize: imgPageSize,
          marginPt: imgMargin,
        });
        const outName = sanitizePdfFilename(docFilename || 'gambar-xztools.pdf');
        triggerBlobDownload(pdfBytes, outName);
        setCreateMsg(`PDF berhasil dibuat (${inputs.length} halaman, ${formatFileBytes(pdfBytes.byteLength)}).`);
      } else {
        if (!docBody.trim() && !docTitle.trim()) {
          setCreateErr('Isi judul atau isi teks dokumen terlebih dahulu.');
          return;
        }
        const pdfBytes = buildTextPdf({
          title: docTitle.trim(),
          body: docBody,
          pageSize: docPageSize,
        });
        const outName = sanitizePdfFilename(docFilename || docTitle || 'catatan-xztools.pdf');
        triggerBlobDownload(pdfBytes, outName);
        setCreateMsg(`PDF teks berhasil dibuat (${formatFileBytes(pdfBytes.byteLength)}).`);
      }
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Gagal membuat file PDF.');
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="space-y-4 text-[#f2f6fc]" data-testid="pdfstudio-root">
      {/* Honest Policy Notice */}
      <div className="rounded-2xl border border-[#fbbf24]/25 bg-[#fbbf24]/[0.07] p-4 flex items-start gap-3">
        <Lock className="w-4 h-4 text-[#fbbf24] shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed text-[#e8ecf4]">
          <strong className="text-white">Catatan PDF Terkunci:</strong> XZTOOLS hanya mengunduh{' '}
          <strong>PDF publik</strong> yang diizinkan pemilik. File yang terkunci password, memerlukan login,
          paywall, atau proteksi <em>view-only</em>/DRM <strong>tidak dapat dibobol</strong>. Untuk dokumen resmi
          milik Anda, minta izin/password pemilik atau gunakan menu <em>Cetak → Simpan sebagai PDF</em> bila
          diizinkan oleh situs sumber.
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {(
          [
            { id: 'web', label: 'Unduh & Cari PDF Web', icon: Globe },
            { id: 'inspect', label: 'Inspeksi PDF Lokal', icon: FileSearch },
            { id: 'create', label: 'Buat PDF (Gambar / Teks)', icon: FileText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`pdfstudio-tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                active ? 'bg-white text-[#0b0f17] shadow-sm' : 'glass-btn-secondary text-[#b9c6db]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: WEB PDF SCANNER & DOWNLOADER */}
      {tab === 'web' && (
        <div className="space-y-4">
          <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
            <label className="text-xs font-semibold text-[#b9c6db] block">
              Tempel URL File PDF Langsung atau Halaman Web Publik
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleScan();
                }}
                placeholder="https://contoh.com/dokumen.pdf atau https://arxiv.org/abs/..."
                data-testid="pdfstudio-url-input"
                className="flex-1 min-w-0 glass-input rounded-xl px-4 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={() => handleScan()}
                disabled={scanning}
                data-testid="pdfstudio-scan-btn"
                className="min-h-[44px] px-5 rounded-xl bg-white text-[#0b0f17] text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 shrink-0"
              >
                {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSearch className="w-4 h-4" />}
                <span>{scanning ? 'Memindai...' : 'Cek & Cari PDF'}</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8f9eb6]">
              <span>Contoh publik:</span>
              <button
                type="button"
                onClick={() =>
                  handleScan('https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf')
                }
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#dce5f3] transition-colors"
              >
                Contoh PDF W3C
              </button>
              <button
                type="button"
                onClick={() => handleScan('https://arxiv.org/abs/1706.03762')}
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#dce5f3] transition-colors"
              >
                Halaman Jurnal arXiv
              </button>
              <button
                type="button"
                onClick={() => handleScan('https://pdfobject.com/pdf/sample.pdf')}
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#dce5f3] transition-colors"
              >
                Sample PDF Publik
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="ml-auto px-2.5 py-1 rounded-lg bg-[#7fb0ee]/12 hover:bg-[#7fb0ee]/22 text-[#93c5fd] transition-colors"
              >
                Cetak ke PDF
              </button>
            </div>
          </div>

          {scanError && (
            <div className="rounded-2xl border border-[#ef4444]/30 bg-[#ef4444]/10 px-4 py-3 text-xs text-[#fca5a5] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{scanError}</span>
            </div>
          )}

          {scanResult && scanResult.kind === 'locked' && (
            <div className="glass-panel rounded-3xl p-5 border border-[#fbbf24]/30 space-y-2" data-testid="pdfstudio-locked-card">
              <div className="flex items-center gap-2 text-[#fbbf24] font-display font-bold text-sm">
                <Lock className="w-4 h-4" />
                <span>Akses Ditolak oleh Sumber (HTTP {scanResult.status})</span>
              </div>
              <p className="text-xs leading-relaxed text-[#cbd5e1]">{scanResult.reason}</p>
              <a
                href={sanitizeHref(scanResult.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7fb0ee] hover:underline pt-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka langsung di tab baru untuk login resmi</span>
              </a>
            </div>
          )}

          {scanResult && scanResult.kind === 'pdf' && (
            <div className="glass-panel rounded-3xl p-5 space-y-4" data-testid="pdfstudio-result-pdf">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="w-5 h-5 text-[#4fd1a2] shrink-0" />
                    <h3 className="font-display font-bold text-base text-white truncate">
                      {scanResult.title || scanResult.filename}
                    </h3>
                  </div>
                  <p className="text-xs font-mono text-[#8f9eb6] break-all">{scanResult.filename}</p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                    scanResult.locked
                      ? 'bg-[#fbbf24]/15 text-[#fbbf24] border border-[#fbbf24]/30'
                      : 'bg-[#4fd1a2]/15 text-[#4fd1a2] border border-[#4fd1a2]/30'
                  }`}
                >
                  {scanResult.locked ? 'Terenkripsi Password' : 'PDF Publik Terbuka'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="neu-well rounded-xl p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Ukuran</div>
                  <div className="font-mono font-semibold text-white mt-0.5">
                    {formatFileBytes(scanResult.sizeBytes)}
                  </div>
                </div>
                <div className="neu-well rounded-xl p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Versi PDF</div>
                  <div className="font-mono font-semibold text-white mt-0.5">
                    {scanResult.pdfVersion ? `PDF ${scanResult.pdfVersion}` : '-'}
                  </div>
                </div>
                <div className="neu-well rounded-xl p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Est. Halaman</div>
                  <div className="font-mono font-semibold text-white mt-0.5">
                    {scanResult.pageCountEstimate > 0
                      ? `${scanResult.pageCountEstimate}${scanResult.truncatedSample ? '+' : ''}`
                      : '-'}
                  </div>
                </div>
                <div className="neu-well rounded-xl p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Cek Keamanan</div>
                  <div
                    className={`font-semibold mt-0.5 ${
                      scanResult.hasJavaScript || scanResult.hasLaunchAction
                        ? 'text-[#fbbf24]'
                        : 'text-[#4fd1a2]'
                    }`}
                  >
                    {scanResult.hasJavaScript || scanResult.hasLaunchAction ? 'Ada Script' : 'Aman'}
                  </div>
                </div>
              </div>

              {scanResult.lockedReason && (
                <div className="rounded-xl bg-[#fbbf24]/10 border border-[#fbbf24]/25 px-3.5 py-2.5 text-xs text-[#fde68a]">
                  {scanResult.lockedReason}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5">
                <a
                  href={`/api/pdf/download?url=${encodeURIComponent(scanResult.url)}&name=${encodeURIComponent(scanResult.filename)}`}
                  download={scanResult.filename}
                  data-testid="pdfstudio-download-btn"
                  className="min-h-[42px] px-5 rounded-xl bg-white text-[#0b0f17] text-xs font-bold inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh PDF</span>
                </a>
                {!scanResult.locked && (
                  <button
                    type="button"
                    onClick={() => handlePreviewRemote(scanResult.url, scanResult.filename)}
                    disabled={previewLoading}
                    className="min-h-[42px] px-4 rounded-xl glass-btn-secondary text-xs font-semibold inline-flex items-center gap-2"
                  >
                    {previewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                    <span>Pratinjau di Sini</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {scanResult && scanResult.kind === 'page' && (
            <div className="glass-panel rounded-3xl p-5 space-y-3" data-testid="pdfstudio-result-page">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-white">
                  Ditemukan {scanResult.count} Tautan PDF Publik
                </h3>
                <span className="text-[11px] font-mono text-[#7fb0ee] truncate max-w-[200px]">
                  {scanResult.url}
                </span>
              </div>

              {scanResult.items.length === 0 ? (
                <p className="text-xs text-[#9aa7bc] leading-relaxed">
                  {scanResult.note || 'Tidak ada file PDF publik yang tertaut langsung di halaman tersebut.'}
                </p>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {scanResult.items.map((item) => (
                    <div
                      key={item.url}
                      className="neu-well rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                        <div className="text-[11px] font-mono text-[#8f9eb6] truncate">{item.filename}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePreviewRemote(item.url, item.filename)}
                          className="min-h-[34px] px-3 rounded-lg glass-btn-secondary text-[11px] font-semibold inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat</span>
                        </button>
                        <a
                          href={`/api/pdf/download?url=${encodeURIComponent(item.url)}&name=${encodeURIComponent(item.filename)}`}
                          download={item.filename}
                          className="min-h-[34px] px-3 rounded-lg bg-white text-[#0b0f17] text-[11px] font-bold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh</span>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {previewBlobUrl && (
            <div className="glass-panel rounded-3xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white truncate">Pratinjau: {previewName}</span>
                <button
                  type="button"
                  onClick={clearPreview}
                  className="text-xs text-[#9aa7bc] hover:text-white"
                >
                  Tutup
                </button>
              </div>
              <iframe
                src={previewBlobUrl}
                title={`Pratinjau ${previewName}`}
                className="w-full h-[520px] rounded-2xl border border-white/10 bg-white"
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LOCAL PDF INSPECTOR */}
      {tab === 'inspect' && (
        <div className="space-y-4">
          <label className="glass-panel rounded-3xl p-6 border border-dashed border-white/20 flex flex-col items-center justify-center text-center gap-2 cursor-pointer hover:bg-white/[0.04] transition-colors">
            <Upload className="w-7 h-7 text-[#7fb0ee]" />
            <div className="font-display font-semibold text-sm text-white">
              Pilih File PDF Lokal untuk Diperiksa
            </div>
            <p className="text-xs text-[#8f9eb6]">
              Diproses 100% di browser Anda (file tidak dikirim ke server).
            </p>
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={handleLocalFile}
              data-testid="pdfstudio-local-input"
              className="sr-only"
            />
          </label>

          {localError && (
            <div className="rounded-2xl border border-[#ef4444]/30 bg-[#ef4444]/10 px-4 py-3 text-xs text-[#fca5a5]">
              {localError}
            </div>
          )}

          {localInspect && (
            <div className="glass-panel rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-white truncate">{localFileName}</div>
                  <div className="text-[11px] font-mono text-[#8f9eb6]">
                    {formatFileBytes(localInspect.sizeBytes)}
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                    !localInspect.isValidPdf
                      ? 'bg-[#ef4444]/15 text-[#fca5a5]'
                      : localInspect.isEncrypted
                        ? 'bg-[#fbbf24]/15 text-[#fbbf24]'
                        : 'bg-[#4fd1a2]/15 text-[#4fd1a2]'
                  }`}
                >
                  {!localInspect.isValidPdf
                    ? 'Bukan PDF Valid'
                    : localInspect.isEncrypted
                      ? 'Terkunci Password'
                      : 'Terbuka & Valid'}
                </span>
              </div>

              {localInspect.isValidPdf && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="neu-well rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Versi</div>
                      <div className="font-mono font-semibold text-white mt-0.5">
                        {localInspect.pdfVersion ? `PDF ${localInspect.pdfVersion}` : '-'}
                      </div>
                    </div>
                    <div className="neu-well rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Est. Halaman</div>
                      <div className="font-mono font-semibold text-white mt-0.5">
                        {localInspect.pageCountEstimate || '-'}
                      </div>
                    </div>
                    <div className="neu-well rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Formulir</div>
                      <div className="font-semibold text-white mt-0.5">
                        {localInspect.hasForms ? 'Ada' : 'Tidak'}
                      </div>
                    </div>
                    <div className="neu-well rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[#7b89a1]">Script / Launch</div>
                      <div
                        className={`font-semibold mt-0.5 inline-flex items-center gap-1 ${
                          localInspect.hasJavaScript || localInspect.hasLaunchAction
                            ? 'text-[#fbbf24]'
                            : 'text-[#4fd1a2]'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>
                          {localInspect.hasJavaScript || localInspect.hasLaunchAction ? 'Waspada' : 'Bersih'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-[#cbd5e1]">
                    {localInspect.title && (
                      <div>
                        <span className="text-[#7b89a1]">Judul:</span> {localInspect.title}
                      </div>
                    )}
                    {localInspect.author && (
                      <div>
                        <span className="text-[#7b89a1]">Penulis:</span> {localInspect.author}
                      </div>
                    )}
                    {localInspect.creator && (
                      <div>
                        <span className="text-[#7b89a1]">Pembuat:</span> {localInspect.creator}
                      </div>
                    )}
                    {localInspect.producer && (
                      <div>
                        <span className="text-[#7b89a1]">Producer:</span> {localInspect.producer}
                      </div>
                    )}
                    <div className="pt-1">
                      <span className="text-[#7b89a1] block">SHA-256:</span>
                      <span className="font-mono text-[11px] break-all text-[#dce5f3]">{localHash}</span>
                    </div>
                  </div>

                  {localInspect.isEncrypted && (
                    <div className="rounded-xl bg-[#fbbf24]/10 border border-[#fbbf24]/25 px-3.5 py-2.5 text-xs text-[#fde68a]">
                      Dokumen ini memiliki flag enkripsi <code>/Encrypt</code>. XZTOOLS tidak membobol atau
                      menghapus password PDF — gunakan password resmi dari pembuat dokumen.
                    </div>
                  )}

                  {localPreviewUrl && (
                    <iframe
                      src={localPreviewUrl}
                      title="Pratinjau PDF lokal"
                      className="w-full h-[460px] rounded-2xl border border-white/10 bg-white"
                    />
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PURE CLIENT-SIDE PDF BUILDER */}
      {tab === 'create' && (
        <div className="glass-panel rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-white/12 p-0.5 bg-white/[0.04]">
              <button
                type="button"
                onClick={() => setCreateMode('images')}
                data-testid="pdfstudio-create-images"
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                  createMode === 'images' ? 'bg-white text-[#0b0f17]' : 'text-[#9aa7bc]'
                }`}
              >
                Gambar → PDF
              </button>
              <button
                type="button"
                onClick={() => setCreateMode('text')}
                data-testid="pdfstudio-create-text"
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                  createMode === 'text' ? 'bg-white text-[#0b0f17]' : 'text-[#9aa7bc]'
                }`}
              >
                Teks → PDF
              </button>
            </div>

            <input
              type="text"
              value={docFilename}
              onChange={(e) => setDocFilename(e.target.value)}
              placeholder="nama-file.pdf"
              className="glass-input rounded-xl px-3 py-1.5 text-xs font-mono w-full sm:w-52"
            />
          </div>

          {createMode === 'images' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="min-h-[40px] px-4 rounded-xl glass-btn-secondary inline-flex items-center gap-2 cursor-pointer font-semibold">
                  <ImagePlus className="w-4 h-4 text-[#7fb0ee]" />
                  <span>Tambah Gambar (JPG/PNG/WebP)</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleAddImages}
                    className="sr-only"
                  />
                </label>

                <select
                  value={imgPageSize}
                  onChange={(e) => setImgPageSize(e.target.value as 'A4' | 'Letter' | 'fit')}
                  className="glass-input rounded-xl px-3 py-2 bg-[#0b0f17] text-white"
                >
                  <option value="A4">Ukuran A4</option>
                  <option value="Letter">Ukuran Letter</option>
                  <option value="fit">Sesuai Gambar</option>
                </select>

                <select
                  value={imgQuality}
                  onChange={(e) => setImgQuality(e.target.value as 'compact' | 'balanced' | 'hd')}
                  aria-label="Kualitas kompresi gambar"
                  className="glass-input rounded-xl px-3 py-2 bg-[#0b0f17] text-white"
                >
                  <option value="compact">Ukuran Kecil</option>
                  <option value="balanced">Seimbang</option>
                  <option value="hd">HD Tajam</option>
                </select>

                <label className="flex items-center gap-2 text-[#b9c6db]">
                  <span>Margin: {imgMargin}pt</span>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    value={imgMargin}
                    onChange={(e) => setImgMargin(Number(e.target.value))}
                    className="w-24 accent-[#4fd1a2]"
                  />
                </label>
              </div>

              {images.length === 0 ? (
                <div className="neu-well rounded-2xl p-6 text-center text-xs text-[#8f9eb6]">
                  Belum ada gambar ditambahkan. Pilih hingga 30 gambar untuk digabung menjadi satu PDF HD langsung
                  di browser.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {images.map((item, idx) => (
                    <div key={item.id} className="neu-well rounded-2xl p-2.5 space-y-2">
                      <img
                        src={item.dataUrl}
                        alt={item.name}
                        className="w-full h-36 object-cover rounded-xl bg-black/40"
                      />
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-[#dce5f3] font-medium">
                          {idx + 1}. {item.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveImage(idx, -1)}
                            aria-label="Naikkan urutan"
                            className="p-1 rounded bg-white/5 hover:bg-white/15"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveImage(idx, 1)}
                            aria-label="Turunkan urutan"
                            className="p-1 rounded bg-white/5 hover:bg-white/15"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setImages((prev) => prev.filter((x) => x.id !== item.id))}
                            aria-label="Hapus gambar"
                            className="p-1 rounded text-[#fca5a5] hover:bg-white/10"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Judul dokumen (opsional)"
                  data-testid="pdfstudio-text-title"
                  className="sm:col-span-3 glass-input rounded-xl px-4 py-2.5 text-sm"
                />
                <select
                  value={docPageSize}
                  onChange={(e) => setDocPageSize(e.target.value as 'A4' | 'Letter')}
                  className="glass-input rounded-xl px-3 py-2.5 text-sm bg-[#0b0f17] text-white"
                >
                  <option value="A4">Kertas A4</option>
                  <option value="Letter">Kertas Letter</option>
                </select>
              </div>
              <textarea
                rows={9}
                value={docBody}
                onChange={(e) => setDocBody(e.target.value)}
                placeholder="Tulis atau tempel catatan, laporan, atau isi artikel di sini untuk diubah menjadi PDF multi-halaman rapi..."
                data-testid="pdfstudio-text-body"
                className="w-full glass-input rounded-2xl p-4 text-sm leading-relaxed"
              />
            </div>
          )}

          {createErr && (
            <div className="rounded-xl border border-[#ef4444]/30 bg-[#ef4444]/10 px-3.5 py-2.5 text-xs text-[#fca5a5]">
              {createErr}
            </div>
          )}
          {createMsg && (
            <div className="rounded-xl border border-[#4fd1a2]/30 bg-[#4fd1a2]/10 px-3.5 py-2.5 text-xs text-[#6ee7b7] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{createMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleBuildPdf}
            disabled={building}
            data-testid="pdfstudio-build-btn"
            className="min-h-[44px] px-6 rounded-xl bg-white text-[#0b0f17] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
          >
            {building ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>{building ? 'Membuat PDF...' : 'Buat & Unduh PDF'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

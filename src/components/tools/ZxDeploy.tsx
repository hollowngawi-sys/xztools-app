import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Code2,
  Download,
  FilePlus2,
  Files,
  Play,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildHtmlPreviewBundle,
  detectLanguage,
  validateZxFileName,
  type ProjectFile,
} from '../../utils/zxdeploy';

interface ZxDeployProps {
  onBack: () => void;
}

interface ConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  text: string;
  time: string;
}

const STORAGE_KEY = 'xztools_zxdeploy_files_v1';

const DEFAULT_FILES: ProjectFile[] = [
  {
    id: 'f-index',
    name: 'index.html',
    language: 'html',
    updatedAt: Date.now(),
    content: `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Proyek ZXDeploy</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <h1>Halo dari ZXDeploy</h1>
    <p>Edit file HTML, CSS, JS, atau Python lalu klik Jalankan.</p>
    <button id="btn">Hitung Klik: 0</button>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
  },
  {
    id: 'f-css',
    name: 'style.css',
    language: 'css',
    updatedAt: Date.now(),
    content: `* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #080a0f;
  color: #f2f5fa;
  font-family: system-ui, -apple-system, sans-serif;
  padding: 24px;
}
.card {
  width: min(100%, 420px);
  padding: 28px;
  border-radius: 18px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.16);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.22);
}
h1 { margin: 0 0 8px; font-size: 22px; }
p { margin: 0 0 18px; color: #9aa4b4; font-size: 14px; line-height: 1.5; }
button {
  width: 100%;
  padding: 12px 16px;
  border-radius: 12px;
  border: none;
  background: #edf2f8;
  color: #080a0f;
  font-weight: 600;
  cursor: pointer;
}`,
  },
  {
    id: 'f-js',
    name: 'app.js',
    language: 'javascript',
    updatedAt: Date.now(),
    content: `let count = 0;
const btn = document.getElementById('btn');
if (btn) {
  btn.addEventListener('click', () => {
    count += 1;
    btn.textContent = 'Hitung Klik: ' + count;
    console.log('Tombol ditekan ke-' + count);
  });
}
console.log('ZXDeploy siap dijalankan!');`,
  },
  {
    id: 'f-py',
    name: 'main.py',
    language: 'python',
    updatedAt: Date.now(),
    content: `nama = "XZURE"
angka = [2, 4, 6, 8, 10]
print("Halo dari Python di ZXDeploy,", nama)
print("Total jumlah:", sum(angka))
for i in range(1, 4):
    print("Langkah ke-", i)`,
  },
];

function loadSavedFiles(): ProjectFile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_FILES;
    const parsed = JSON.parse(raw) as ProjectFile[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Use defaults
  }
  return DEFAULT_FILES;
}

declare global {
  interface Window {
    Sk?: {
      configure: (opts: Record<string, unknown>) => void;
      misceval: { asyncToPromise: <T>(fn: () => Promise<T>) => Promise<T> };
      importMainWithBody: (name: string, dumpJS: boolean, body: string, canSuspend: boolean) => unknown;
      builtinFiles?: { files: Record<string, string> };
    };
  }
}

const skulptScriptCache = new Map<string, Promise<void>>();

function loadExternalScript(src: string): Promise<void> {
  const cached = skulptScriptCache.get(src);
  if (cached) return cached;

  const promise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing && existing.dataset.loaded === 'true') {
      resolve();
      return;
    }
    const script = existing || document.createElement('script');
    if (!existing) {
      script.src = src;
      script.async = true;
      script.crossOrigin = 'anonymous';
    }
    script.addEventListener(
      'load',
      () => {
        script.dataset.loaded = 'true';
        resolve();
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        skulptScriptCache.delete(src);
        reject(new Error(`Gagal memuat runtime Python (${src}).`));
      },
      { once: true }
    );
    if (!existing) {
      document.head.appendChild(script);
    }
  });

  skulptScriptCache.set(src, promise);
  return promise;
}

async function ensureSkulptLoaded(): Promise<NonNullable<Window['Sk']>> {
  if (window.Sk) return window.Sk;
  await loadExternalScript('https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/skulpt.min.js');
  await loadExternalScript('https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/skulpt-stdlib.js');
  if (!window.Sk) {
    throw new Error('Runtime Python browser belum tersedia.');
  }
  return window.Sk;
}

export function ZxDeploy({ onBack }: ZxDeployProps) {
  const [files, setFiles] = useState<ProjectFile[]>(loadSavedFiles);
  const [activeId, setActiveId] = useState<string>(() => loadSavedFiles()[0]?.id || 'f-index');
  const [mode, setMode] = useState<'editor' | 'preview' | 'console'>('editor');
  const [showFilesMobile, setShowFilesMobile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [addingFile, setAddingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState('');
  const [runKey, setRunKey] = useState(0);
  const [runningPython, setRunningPython] = useState(false);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeId) || files[0],
    [files, activeId]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
    } catch {
      // Storage quota fallback ignored
    }
  }, [files]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (!ev.data || ev.data.source !== 'zxdeploy') return;
      const lvl = (['log', 'info', 'warn', 'error'].includes(ev.data.level)
        ? ev.data.level
        : 'log') as ConsoleEntry['level'];
      setLogs((prev) => [
        ...prev.slice(-120),
        {
          id: `${Date.now()}-${Math.random()}`,
          level: lvl,
          text: String(ev.data.text ?? ''),
          time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
        },
      ]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const pushLog = (level: ConsoleEntry['level'], text: string) => {
    setLogs((prev) => [
      ...prev.slice(-120),
      {
        id: `${Date.now()}-${Math.random()}`,
        level,
        text,
        time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      },
    ]);
  };

  const handleCreateFile = () => {
    const check = validateZxFileName(newFileName);
    if (!check.ok || !check.cleanName) {
      setErrorMsg(check.error || 'Nama file tidak valid.');
      return;
    }
    if (files.some((f) => f.name.toLowerCase() === check.cleanName!.toLowerCase())) {
      setErrorMsg(`File "${check.cleanName}" sudah ada di proyek ini.`);
      return;
    }
    const created: ProjectFile = {
      id: `f-${Date.now()}`,
      name: check.cleanName,
      language: detectLanguage(check.cleanName),
      content: '',
      updatedAt: Date.now(),
    };
    setFiles((prev) => [...prev, created]);
    setActiveId(created.id);
    setNewFileName('');
    setAddingFile(false);
    setErrorMsg(null);
    setShowFilesMobile(false);
  };

  const handleUploadFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setErrorMsg(null);
    const errors: string[] = [];
    const imported: ProjectFile[] = [];

    for (const file of Array.from(list)) {
      const check = validateZxFileName(file.name, file.type);
      if (!check.ok || !check.cleanName) {
        errors.push(check.error || `${file.name} ditolak.`);
        continue;
      }
      if (file.size > 1024 * 1024) {
        errors.push(`${file.name} terlalu besar (maks 1 MB untuk editor teks).`);
        continue;
      }
      const text = await file.text();
      imported.push({
        id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: check.cleanName,
        language: detectLanguage(check.cleanName),
        content: text,
        updatedAt: Date.now(),
      });
    }

    if (imported.length > 0) {
      setFiles((prev) => {
        const next = [...prev];
        for (const item of imported) {
          const idx = next.findIndex((f) => f.name.toLowerCase() === item.name.toLowerCase());
          if (idx >= 0) next[idx] = { ...item, id: next[idx].id };
          else next.push(item);
        }
        return next;
      });
      setActiveId(imported[0].id);
      setShowFilesMobile(false);
    }

    if (errors.length > 0) {
      setErrorMsg(errors.join(' '));
    }
    if (uploadRef.current) uploadRef.current.value = '';
  };

  const handleDeleteFile = (id: string) => {
    if (files.length <= 1) {
      setErrorMsg('Minimal harus ada 1 file tersisa di workspace.');
      return;
    }
    const next = files.filter((f) => f.id !== id);
    setFiles(next);
    if (activeId === id) {
      setActiveId(next[0].id);
    }
  };

  const handleUpdateContent = (value: string) => {
    if (!activeFile) return;
    setFiles((prev) =>
      prev.map((f) => (f.id === activeFile.id ? { ...f, content: value, updatedAt: Date.now() } : f))
    );
  };

  const handleDownloadActive = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRun = async () => {
    if (!activeFile) return;
    setErrorMsg(null);

    if (activeFile.language === 'python') {
      setMode('console');
      setLogs([]);
      setRunningPython(true);
      pushLog('info', `Menjalankan ${activeFile.name} di sandbox Python browser...`);
      try {
        const Sk = await ensureSkulptLoaded();
        Sk.configure({
          output: (txt: string) => {
            const clean = txt.replace(/\n$/, '');
            if (clean.length > 0) pushLog('log', clean);
          },
          read: (x: string) => {
            if (!Sk.builtinFiles || !Sk.builtinFiles.files[x]) {
              throw new Error(`Modul tidak ditemukan: '${x}'`);
            }
            return Sk.builtinFiles.files[x];
          },
        });
        await Sk.misceval.asyncToPromise(() =>
          Promise.resolve(Sk.importMainWithBody('<stdin>', false, activeFile.content, true))
        );
        pushLog('info', 'Eksekusi selesai tanpa error.');
      } catch (err) {
        pushLog('error', err instanceof Error ? err.message : String(err));
      } finally {
        setRunningPython(false);
      }
      return;
    }

    if (activeFile.language === 'json') {
      setMode('console');
      setLogs([]);
      try {
        JSON.parse(activeFile.content);
        pushLog('info', `${activeFile.name}: JSON valid.`);
      } catch (err) {
        pushLog('error', `JSON error: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    // HTML / CSS / JS bundle inside strictly sandboxed iframe (NO allow-same-origin)
    setLogs([]);
    const bundled = buildHtmlPreviewBundle(files, activeFile.language === 'html' ? activeFile.name : 'index.html');
    setPreviewDoc(bundled);
    setRunKey((k) => k + 1);
    setMode('preview');
  };

  const lineCount = Math.max(1, (activeFile?.content || '').split('\n').length);

  const fileListContent = (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-white/10 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9aa4b4]">
          File Proyek
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAddingFile((s) => !s)}
            aria-label="Buat file baru"
            data-testid="zx-new-file-btn"
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/15 flex items-center justify-center text-white"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            aria-label="Impor file"
            data-testid="zx-upload-btn"
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/15 flex items-center justify-center text-white"
          >
            <Upload className="w-4 h-4" />
          </button>
          <input
            ref={uploadRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handleUploadFiles(e.target.files)}
            data-testid="zx-upload-input"
          />
        </div>
      </div>

      {addingFile && (
        <div className="p-3 border-b border-white/10 space-y-2 bg-white/[0.02]">
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFile();
            }}
            placeholder="misal: script.js / app.py"
            className="w-full glass-input rounded-lg px-2.5 py-2 text-xs font-mono"
            data-testid="zx-new-file-input"
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={handleCreateFile}
              data-testid="zx-create-file-confirm"
              className="flex-1 py-1.5 rounded-lg glass-btn-primary text-xs font-semibold"
            >
              Buat
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingFile(false);
                setNewFileName('');
              }}
              className="px-3 py-1.5 rounded-lg glass-btn-secondary text-xs"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {files.map((file) => {
          const active = activeFile?.id === file.id;
          return (
            <div
              key={file.id}
              className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors ${
                active
                  ? 'bg-white/12 border-white/25 text-white'
                  : 'bg-transparent border-transparent text-[#a5b0c2] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveId(file.id);
                  setShowFilesMobile(false);
                }}
                className="flex-1 min-w-0 text-left flex items-center gap-2 text-xs font-mono truncate"
              >
                <Code2 className="w-3.5 h-3.5 shrink-0 text-[#7aa7e0]" />
                <span className="truncate">{file.name}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteFile(file.id)}
                aria-label={`Hapus ${file.name}`}
                className="p-1 rounded-md text-[#7f8ba0] hover:text-[#e86f7c] opacity-80 hover:opacity-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-white/10 text-[11px] text-[#7f8ba0] leading-relaxed">
        Mendukung HTML, CSS, JS, Python, JSON, MD, TXT, XML. File <span className="font-mono text-[#e86f7c]">.APK</span> diblokir otomatis.
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-[#080a0f]"
      data-testid="zxdeploy-studio"
    >
      {/* Top IDE Bar */}
      <header className="shrink-0 h-[56px] px-2.5 sm:px-4 flex items-center justify-between gap-2 glass-panel border-x-0 border-t-0 border-b border-white/12 pt-safe">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            data-testid="tool-back-btn"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#d4dceb] hover:text-white hover:bg-white/10"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setShowFilesMobile(true)}
            aria-label="Daftar file"
            className="lg:hidden min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#d4dceb] hover:text-white hover:bg-white/10"
          >
            <Files className="w-5 h-5" />
          </button>
          <div className="pl-1 min-w-0">
            <h1 className="font-display font-semibold text-sm text-white truncate">ZXDeploy</h1>
            <p className="text-[11px] font-mono text-[#9aa4b4] truncate">
              {activeFile?.name} · {activeFile?.language.toUpperCase()}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadActive}
            aria-label="Unduh file aktif"
            className="min-w-[40px] min-h-[40px] rounded-xl glass-btn-secondary flex items-center justify-center"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={runningPython}
            data-testid="zx-run-btn"
            className="min-h-[40px] px-3.5 rounded-xl glass-btn-primary flex items-center gap-1.5 text-xs font-semibold"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{runningPython ? 'Menjalankan...' : 'Run'}</span>
          </button>
        </div>
      </header>

      {/* Error Toast Bar (e.g. APK blocked) */}
      {errorMsg && (
        <div
          role="alert"
          data-testid="zx-error-banner"
          className="shrink-0 px-4 py-2.5 bg-[#e86f7c]/15 border-b border-[#e86f7c]/40 text-xs text-[#ffd2d7] flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Tutup pesan"
            className="p-1 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Workspace Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Desktop File Explorer */}
        <aside className="hidden lg:flex w-64 shrink-0 border-r border-white/10 bg-[#0b0e15] flex-col">
          {fileListContent}
        </aside>

        {/* Mobile File Explorer Drawer */}
        {showFilesMobile && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={() => setShowFilesMobile(false)} />
            <aside className="relative z-10 w-72 max-w-[85vw] h-full glass-panel-sharp border-r border-white/16 flex flex-col animate-xz-drawer">
              <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
                <span className="font-display text-sm font-semibold text-white">Workspace</span>
                <button
                  type="button"
                  onClick={() => setShowFilesMobile(false)}
                  aria-label="Tutup daftar file"
                  className="p-2 text-[#9aa4b4] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{fileListContent}</div>
            </aside>
          </div>
        )}

        {/* Right Editor / Preview / Console */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* View Mode Bar */}
          <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-white/10 bg-[#0a0d13]">
            <div className="inline-flex rounded-xl bg-white/[0.04] p-1 border border-white/10">
              {(
                [
                  { id: 'editor', label: 'Editor' },
                  { id: 'preview', label: 'Preview' },
                  { id: 'console', label: `Console (${logs.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  data-testid={`zx-tab-${tab.id}`}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    mode === tab.id ? 'bg-white/15 text-white' : 'text-[#8e99ad] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="hidden sm:inline text-[11px] font-mono text-[#7f8ba0]">
              {lineCount} baris
            </span>
          </div>

          {/* Active Pane */}
          <div className="flex-1 min-h-0 overflow-hidden relative">
            {mode === 'editor' && activeFile && (
              <div className="h-full w-full flex overflow-auto bg-[#07090e]">
                <div
                  aria-hidden="true"
                  className="select-none shrink-0 py-4 px-3 text-right font-mono text-[12px] leading-[1.6] text-[#556175] border-r border-white/[0.07] bg-[#0a0d14] tabular-nums"
                >
                  {Array.from({ length: lineCount }, (_, idx) => (
                    <div key={idx}>{idx + 1}</div>
                  ))}
                </div>
                <textarea
                  value={activeFile.content}
                  onChange={(e) => handleUpdateContent(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      const updated =
                        activeFile.content.slice(0, start) + '  ' + activeFile.content.slice(end);
                      handleUpdateContent(updated);
                      requestAnimationFrame(() => {
                        el.selectionStart = el.selectionEnd = start + 2;
                      });
                    }
                  }}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  data-testid="zx-editor-textarea"
                  className="flex-1 min-w-0 h-full resize-none bg-transparent text-[#e9eef6] font-mono text-[13px] leading-[1.6] p-4 focus:outline-none whitespace-pre overflow-x-auto"
                />
              </div>
            )}

            {mode === 'preview' && (
              <div className="h-full w-full flex flex-col bg-[#080a0f]">
                {previewDoc ? (
                  <iframe
                    key={runKey}
                    title="ZXDeploy Live Preview"
                    srcDoc={previewDoc}
                    sandbox="allow-scripts"
                    className="w-full flex-1 bg-white border-0"
                    data-testid="zx-preview-iframe"
                  />
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#9aa4b4] gap-3">
                    <Code2 className="w-8 h-8 text-[#7f8ba0]" />
                    <p className="text-sm">Klik tombol <strong className="text-white">Run</strong> untuk menjalankan kode HTML, CSS, dan JavaScript di pratinjau sandbox.</p>
                  </div>
                )}
              </div>
            )}

            {mode === 'console' && (
              <div className="h-full overflow-y-auto p-4 font-mono text-xs bg-[#07090e] space-y-2" data-testid="zx-console-output">
                <div className="flex items-center justify-between pb-2 border-b border-white/10 text-[#9aa4b4]">
                  <span className="flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5" /> Output Console
                  </span>
                  <button
                    type="button"
                    onClick={() => setLogs([])}
                    className="text-[11px] hover:text-white"
                  >
                    Bersihkan
                  </button>
                </div>
                {logs.length === 0 ? (
                  <div className="text-[#6f7b8e] py-6 text-center">Belum ada log. Jalankan file JS, HTML, atau Python untuk melihat output di sini.</div>
                ) : (
                  logs.map((entry) => (
                    <div
                      key={entry.id}
                      className={`p-2.5 rounded-lg border whitespace-pre-wrap break-words ${
                        entry.level === 'error'
                          ? 'bg-[#e86f7c]/10 border-[#e86f7c]/30 text-[#ffb8c0]'
                          : entry.level === 'warn'
                            ? 'bg-[#e5b567]/10 border-[#e5b567]/30 text-[#f3d194]'
                            : entry.level === 'info'
                              ? 'bg-[#7aa7e0]/10 border-[#7aa7e0]/25 text-[#bcd5f5]'
                              : 'bg-white/[0.03] border-white/[0.08] text-[#e6edf7]'
                      }`}
                    >
                      <span className="text-[#6f7b8e] mr-2">[{entry.time}]</span>
                      {entry.text}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

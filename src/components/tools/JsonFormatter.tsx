import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownAZ,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Minimize2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatJsonWithStats } from '../../utils/toolbox';

const SAMPLE_JSON = `{
"app":"XZTOOLS",
"version":2.0,
"active":true,
"features":["Stream","Poster","Security","JSON"],
"meta":{"author":"XZURE","free":true,"tools":38}
}`;

export function JsonFormatter() {
  const [input, setInput] = useState(SAMPLE_JSON);
  const [indent, setIndent] = useState<2 | 4 | '\t'>(2);
  const [sortKeys, setSortKeys] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => formatJsonWithStats(input, indent, sortKeys), [input, indent, sortKeys]);

  const handleFormat = () => {
    if (stats.valid && stats.formatted !== undefined) {
      setInput(stats.formatted);
    }
  };

  const handleMinify = () => {
    const min = formatJsonWithStats(input, 0, sortKeys);
    if (min.valid && min.formatted !== undefined) {
      setInput(min.formatted);
    }
  };

  const handleCopy = async () => {
    const text = stats.valid && stats.formatted !== undefined ? stats.formatted : input;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    const text = stats.valid && stats.formatted !== undefined ? stats.formatted : input;
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xztools-formatted-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setInput(reader.result);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4" data-testid="jsonformatter-view">
      {/* Status Banner */}
      <div
        className={`glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border ${
          !input.trim()
            ? 'border-white/10'
            : stats.valid
              ? 'border-[#4fd1a2]/40 bg-[#4fd1a2]/[0.06]'
              : 'border-[#ee7784]/40 bg-[#ee7784]/[0.06]'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          {stats.valid ? (
            <CheckCircle2 className="w-5 h-5 text-[#4fd1a2] shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-[#ee7784] shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white" data-testid="json-status-label">
              {stats.valid ? 'JSON Valid & Siap Dipakai' : 'Syntax Error Ditemukan'}
            </div>
            <div className="text-xs text-[#9aa7bc] break-words">
              {stats.valid
                ? `Tipe: ${stats.type} · ${stats.keys} key · Kedalaman ${stats.depth} · ${stats.bytes} byte`
                : `${stats.error || 'Format JSON tidak valid'}${
                    stats.errorLine ? ` (Baris ${stats.errorLine}, Kolom ${stats.errorColumn})` : ''
                  }`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {[
            { label: '2 Spasi', val: 2 as const },
            { label: '4 Spasi', val: 4 as const },
            { label: 'Tab', val: '\t' as const },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setIndent(opt.val)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                indent === opt.val ? 'glass-btn-primary' : 'glass-btn-secondary'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleFormat}
          disabled={!stats.valid}
          data-testid="json-format-btn"
          className="min-h-[40px] px-4 rounded-xl glass-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Rapikan (Format)
        </button>
        <button
          type="button"
          onClick={handleMinify}
          disabled={!stats.valid}
          className="min-h-[40px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          Minify
        </button>
        <button
          type="button"
          onClick={() => setSortKeys((v) => !v)}
          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
            sortKeys ? 'glass-btn-primary' : 'glass-btn-secondary'
          }`}
        >
          <ArrowDownAZ className="w-3.5 h-3.5" />
          Urutkan Key
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json,text/plain" onChange={handleUpload} className="hidden" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="min-h-[40px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
        >
          <Upload className="w-3.5 h-3.5" />
          Muat File
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="min-h-[40px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#4fd1a2]" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Disalin' : 'Salin'}
        </button>
        <button
          type="button"
          onClick={handleDownload}
          disabled={!stats.valid}
          className="min-h-[40px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
        >
          <Download className="w-3.5 h-3.5" />
          Unduh .json
        </button>
        <button
          type="button"
          onClick={() => setInput('')}
          className="min-h-[40px] px-3 rounded-xl glass-btn-secondary text-xs text-[#ee7784] inline-flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Bersihkan
        </button>
      </div>

      {/* Editor & Formatted Output */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
            <span>Input JSON</span>
            <button
              type="button"
              onClick={() => setInput(SAMPLE_JSON)}
              className="text-[#7fb0ee] normal-case tracking-normal hover:underline"
            >
              Muat Contoh
            </button>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            placeholder='{"contoh": "tempel kode JSON di sini"}'
            data-testid="json-input"
            className="w-full h-[360px] glass-input rounded-xl p-3.5 text-xs font-mono leading-relaxed resize-y"
          />
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
            Hasil Terformat
          </div>
          <pre
            className="w-full h-[360px] neu-well rounded-xl p-3.5 text-xs font-mono leading-relaxed text-[#dce8f8] overflow-auto whitespace-pre"
            data-testid="json-output"
          >
            {stats.valid ? stats.formatted : stats.error || 'Menunggu JSON valid...'}
          </pre>
        </div>
      </div>
    </div>
  );
}

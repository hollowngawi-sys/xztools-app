import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Check, Copy, Download, Hash, Image as ImageIcon, ShieldCheck, Upload } from 'lucide-react';
import { md5Hex } from '../../utils/toolbox';

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

async function digestHex(algo: 'SHA-1' | 'SHA-256' | 'SHA-512', data: BufferSource): Promise<string> {
  const buf = await crypto.subtle.digest(algo, data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function Base64Hash() {
  const [tab, setTab] = useState<'base64' | 'hash'>('base64');
  // Base64 state
  const [b64Mode, setB64Mode] = useState<'text' | 'image'>('text');
  const [plainText, setPlainText] = useState('Halo XZTOOLS!');
  const [b64Output, setB64Output] = useState(() => utf8ToBase64('Halo XZTOOLS!'));
  const [b64Error, setB64Error] = useState<string | null>(null);
  const [imgDataUrl, setImgDataUrl] = useState('');
  const [imgFileName, setImgFileName] = useState('');
  // Hash state
  const [hashText, setHashText] = useState('XZTOOLS 2026');
  const [hashFileBytes, setHashFileBytes] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [hashes, setHashes] = useState<{ md5: string; sha1: string; sha256: string; sha512: string }>({
    md5: '',
    sha1: '',
    sha256: '',
    sha512: '',
  });
  const [uppercase, setUppercase] = useState(false);
  const [compareInput, setCompareInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const hashFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const data = hashFileBytes ? hashFileBytes.bytes : new TextEncoder().encode(hashText);
    const md5 = md5Hex(data);
    void Promise.all([
      digestHex('SHA-1', data as BufferSource),
      digestHex('SHA-256', data as BufferSource),
      digestHex('SHA-512', data as BufferSource),
    ]).then(([sha1, sha256, sha512]) => {
      if (active) setHashes({ md5, sha1, sha256, sha512 });
    });
    return () => {
      active = false;
    };
  }, [hashText, hashFileBytes]);

  const copyText = async (val: string, key: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore
    }
  };

  const handleEncodeText = (val: string) => {
    setPlainText(val);
    setB64Error(null);
    try {
      setB64Output(utf8ToBase64(val));
    } catch {
      setB64Error('Gagal mengonversi teks ke Base64.');
    }
  };

  const handleDecodeBase64 = (val: string) => {
    setB64Output(val);
    setB64Error(null);
    try {
      if (!val.trim()) {
        setPlainText('');
        return;
      }
      if (val.trim().startsWith('data:image/')) {
        setImgDataUrl(val.trim());
        setB64Mode('image');
        return;
      }
      setPlainText(base64ToUtf8(val));
    } catch {
      setB64Error('String Base64 tidak valid.');
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImgFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImgDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleHashFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        setHashFileBytes({ name: file.name, bytes: new Uint8Array(reader.result) });
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const fmt = (h: string) => (uppercase ? h.toUpperCase() : h);
  const cleanCompare = compareInput.trim().toLowerCase();
  const matchedAlgo = cleanCompare
    ? (['md5', 'sha1', 'sha256', 'sha512'] as const).find((k) => hashes[k].toLowerCase() === cleanCompare)
    : undefined;

  return (
    <div className="space-y-4" data-testid="base64hash-view">
      {/* Main Mode Tabs */}
      <div className="glass-panel rounded-2xl p-1.5 grid grid-cols-2 gap-1.5 max-w-md">
        <button
          type="button"
          onClick={() => setTab('base64')}
          className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 ${
            tab === 'base64' ? 'glass-btn-primary' : 'text-[#9aa7bc] hover:text-white'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          Base64 (Teks & Gambar)
        </button>
        <button
          type="button"
          onClick={() => setTab('hash')}
          data-testid="tab-hash"
          className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 ${
            tab === 'hash' ? 'glass-btn-primary' : 'text-[#9aa7bc] hover:text-white'
          }`}
        >
          <Hash className="w-4 h-4" />
          Hash (MD5 / SHA)
        </button>
      </div>

      {tab === 'base64' ? (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setB64Mode('text')}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                b64Mode === 'text' ? 'glass-btn-primary' : 'glass-btn-secondary'
              }`}
            >
              Teks ↔ Base64
            </button>
            <button
              type="button"
              onClick={() => setB64Mode('image')}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                b64Mode === 'image' ? 'glass-btn-primary' : 'glass-btn-secondary'
              }`}
            >
              Gambar ↔ Base64
            </button>
          </div>

          {b64Mode === 'text' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="glass-panel rounded-2xl p-4 space-y-2.5">
                <div className="flex justify-between items-center text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                  <span>Teks Biasa (UTF-8)</span>
                  <button
                    type="button"
                    onClick={() => void copyText(plainText, 'plain')}
                    className="inline-flex items-center gap-1 text-[#7fb0ee] normal-case tracking-normal"
                  >
                    {copiedKey === 'plain' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'plain' ? 'Disalin' : 'Salin'}
                  </button>
                </div>
                <textarea
                  value={plainText}
                  onChange={(e) => handleEncodeText(e.target.value)}
                  placeholder="Ketik teks untuk diubah ke Base64..."
                  className="w-full h-56 glass-input rounded-xl p-3 text-sm font-mono resize-y"
                />
              </div>

              <div className="glass-panel rounded-2xl p-4 space-y-2.5">
                <div className="flex justify-between items-center text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                  <span>Base64</span>
                  <button
                    type="button"
                    onClick={() => void copyText(b64Output, 'b64')}
                    className="inline-flex items-center gap-1 text-[#7fb0ee] normal-case tracking-normal"
                  >
                    {copiedKey === 'b64' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'b64' ? 'Disalin' : 'Salin'}
                  </button>
                </div>
                <textarea
                  value={b64Output}
                  onChange={(e) => handleDecodeBase64(e.target.value)}
                  placeholder="Tempel string Base64 untuk di-decode..."
                  data-testid="b64-output"
                  className="w-full h-56 glass-input rounded-xl p-3 text-xs font-mono break-all resize-y"
                />
                {b64Error && <p className="text-xs text-[#ee7784]">{b64Error}</p>}
              </div>
            </div>
          ) : (
            <div className="glass-panel rounded-2xl p-5 space-y-4">
              <input ref={imgInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="w-full min-h-[52px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                {imgFileName ? `Ganti Gambar (${imgFileName})` : 'Pilih Gambar untuk Konversi ke Base64'}
              </button>

              {imgDataUrl && (
                <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4 items-start">
                  <div className="neu-well rounded-xl p-2 flex flex-col items-center gap-2">
                    <img src={imgDataUrl} alt="Preview Base64" className="w-full max-h-44 object-contain rounded-lg" />
                    <a
                      href={imgDataUrl}
                      download={imgFileName || 'xztools-base64.png'}
                      className="text-[11px] text-[#7fb0ee] inline-flex items-center gap-1 hover:underline"
                    >
                      <Download className="w-3 h-3" /> Unduh Gambar
                    </a>
                  </div>
                  <div className="space-y-2">
                    <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-[#9aa7bc]">
                      <span>Data URL ({imgDataUrl.length.toLocaleString('id-ID')} karakter)</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void copyText(imgDataUrl, 'img-data')}
                          className="px-3 py-1 rounded-lg glass-btn-secondary text-[11px]"
                        >
                          {copiedKey === 'img-data' ? 'Disalin!' : 'Salin Data URL'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyText(`<img src="${imgDataUrl}" alt="image" />`, 'img-html')}
                          className="px-3 py-1 rounded-lg glass-btn-secondary text-[11px]"
                        >
                          {copiedKey === 'img-html' ? 'Disalin!' : 'Salin Tag <img>'}
                        </button>
                      </div>
                    </div>
                    <textarea
                      readOnly
                      value={imgDataUrl}
                      className="w-full h-36 glass-input rounded-xl p-3 text-[11px] font-mono break-all"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                {hashFileBytes ? `Mode File: ${hashFileBytes.name}` : 'Input Teks'}
              </span>
              <div className="flex items-center gap-2">
                <input ref={hashFileRef} type="file" onChange={handleHashFile} className="hidden" />
                <button
                  type="button"
                  onClick={() => hashFileRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg glass-btn-secondary text-[11px] font-medium inline-flex items-center gap-1"
                >
                  <Upload className="w-3 h-3" /> Hash File
                </button>
                {hashFileBytes && (
                  <button
                    type="button"
                    onClick={() => setHashFileBytes(null)}
                    className="px-2.5 py-1.5 rounded-lg glass-btn-secondary text-[11px] text-[#ee7784]"
                  >
                    Mode Teks
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setUppercase((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold ${
                    uppercase ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  {uppercase ? 'HURUF BESAR' : 'huruf kecil'}
                </button>
              </div>
            </div>

            {!hashFileBytes && (
              <textarea
                rows={3}
                value={hashText}
                onChange={(e) => setHashText(e.target.value)}
                placeholder="Masukkan teks yang ingin dibuat hash..."
                data-testid="hash-input"
                className="w-full glass-input rounded-xl p-3 text-sm font-mono resize-y"
              />
            )}
          </div>

          <div className="space-y-2.5">
            {(
              [
                { id: 'md5', label: 'MD5 (128-bit)' },
                { id: 'sha1', label: 'SHA-1 (160-bit)' },
                { id: 'sha256', label: 'SHA-256 (256-bit)' },
                { id: 'sha512', label: 'SHA-512 (512-bit)' },
              ] as const
            ).map((row) => {
              const val = fmt(hashes[row.id]);
              return (
                <div key={row.id} className="glass-panel rounded-2xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc]">
                    <span>{row.label}</span>
                    <button
                      type="button"
                      onClick={() => void copyText(val, row.id)}
                      className="inline-flex items-center gap-1 text-[#7fb0ee] normal-case tracking-normal"
                    >
                      {copiedKey === row.id ? <Check className="w-3.5 h-3.5 text-[#4fd1a2]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === row.id ? 'Disalin' : 'Salin'}
                    </button>
                  </div>
                  <div
                    className="neu-well rounded-xl px-3 py-2 text-xs font-mono text-white break-all"
                    data-testid={`hash-out-${row.id}`}
                  >
                    {val}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="glass-panel rounded-2xl p-4 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9aa7bc] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#7fb0ee]" />
              Verifikasi / Bandingkan Hash
            </div>
            <input
              type="text"
              value={compareInput}
              onChange={(e) => setCompareInput(e.target.value)}
              placeholder="Tempel hash referensi untuk mencocokkan..."
              className="w-full glass-input rounded-xl px-3.5 py-2.5 text-xs font-mono"
            />
            {cleanCompare && (
              <div className={`text-xs font-semibold ${matchedAlgo ? 'text-[#4fd1a2]' : 'text-[#ee7784]'}`}>
                {matchedAlgo
                  ? `Cocok 100% dengan ${matchedAlgo.toUpperCase()}!`
                  : 'Tidak cocok dengan hash MD5, SHA-1, SHA-256, atau SHA-512.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

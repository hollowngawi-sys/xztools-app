import { useState } from 'react';
import { Download, Film, Link2, Music2, Search } from 'lucide-react';
import { formatDuration } from '../../utils/audioWav';
import { detectMediaPlatform, validateHttpUrl } from '../../utils/url';

interface FormatOption {
  id: string;
  label: string;
  sublabel: string;
  ext: 'mp4' | 'mp3' | 'bin';
  qualityTag: 'no-wm-hd' | 'watermark' | 'mp3' | 'direct';
  url: string;
}

interface MediaInfoResponse {
  platform: string;
  title: string;
  author: string;
  thumbnail: string | null;
  durationSec?: number;
  formats: FormatOption[];
}

export function UnduhMedia() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<MediaInfoResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string>('mp4-nowm-hd');

  const handleFetch = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Tempel tautan video/media terlebih dahulu.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const isStandalone = typeof window !== 'undefined' && window.location.protocol === 'file:';
      if (isStandalone) {
        const valid = validateHttpUrl(trimmed);
        if (!valid) {
          setError('URL tidak valid.');
          return;
        }
        const platform = detectMediaPlatform(valid.toString());
        if (platform === 'direct') {
          const isAudio = /\.(mp3|wav|m4a|ogg)(\?|$)/i.test(valid.pathname);
          setInfo({
            platform: 'direct',
            title: decodeURIComponent(valid.pathname.split('/').pop() || 'Media Langsung'),
            author: valid.hostname,
            thumbnail: null,
            formats: [
              {
                id: 'direct-main',
                label: isAudio ? 'MP3 / Audio Langsung' : 'MP4 / Video Langsung',
                sublabel: 'Tautan langsung sumber',
                ext: isAudio ? 'mp3' : 'mp4',
                qualityTag: isAudio ? 'mp3' : 'direct',
                url: valid.toString(),
              },
            ],
          });
          setSelectedId('direct-main');
          return;
        }
        if (platform === 'tiktok') {
          const resp = await fetch(
            `https://www.tikwm.com/api/?url=${encodeURIComponent(valid.toString())}&hd=1`
          );
          const payload = (await resp.json()) as {
            code?: number;
            data?: {
              title?: string;
              cover?: string;
              duration?: number;
              author?: { nickname?: string };
              hdplay?: string;
              play?: string;
              wmplay?: string;
              music?: string;
            };
          };
          if (payload.code === 0 && payload.data) {
            const d = payload.data;
            const fmts: FormatOption[] = [];
            if (d.hdplay || d.play) {
              fmts.push({
                id: 'mp4-nowm-hd',
                label: 'MP4 No Watermark HD',
                sublabel: 'Kualitas tinggi tanpa watermark',
                ext: 'mp4',
                qualityTag: 'no-wm-hd',
                url: String(d.hdplay || d.play),
              });
            }
            if (d.wmplay) {
              fmts.push({
                id: 'mp4-wm',
                label: 'MP4 Watermark',
                sublabel: 'Dengan watermark kreator',
                ext: 'mp4',
                qualityTag: 'watermark',
                url: String(d.wmplay),
              });
            }
            if (d.music) {
              fmts.push({
                id: 'mp3-audio',
                label: 'MP3 Audio',
                sublabel: 'Audio musik asli',
                ext: 'mp3',
                qualityTag: 'mp3',
                url: String(d.music),
              });
            }
            setInfo({
              platform: 'tiktok',
              title: d.title || 'Video TikTok',
              author: d.author?.nickname || 'Kreator TikTok',
              thumbnail: d.cover || null,
              durationSec: d.duration || 0,
              formats: fmts,
            });
            setSelectedId(fmts[0]?.id || 'mp4-nowm-hd');
            return;
          }
        }
        setError(
          'Mode 1 file HTML langsung mendukung tautan TikTok publik atau URL .mp4/.mp3 langsung. Platform lain membutuhkan proxy server XZTOOLS karena pembatasan CORS browser.'
        );
        return;
      }

      const resp = await fetch('/api/media/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await resp.json().catch(() => ({}))) as MediaInfoResponse & { error?: string };
      if (!resp.ok) {
        setError(data.error || 'Gagal membaca tautan media.');
        return;
      }
      setInfo(data);
      if (data.formats?.length) {
        setSelectedId(data.formats[0].id);
      }
    } catch {
      setError('Tidak dapat terhubung ke layanan media (atau diblokir CORS pada file lokal).');
    } finally {
      setLoading(false);
    }
  };

  const selectedFormat = info?.formats.find((f) => f.id === selectedId) || info?.formats[0];
  const isStandaloneFile = typeof window !== 'undefined' && window.location.protocol === 'file:';
  const downloadHref = selectedFormat
    ? isStandaloneFile
      ? selectedFormat.url
      : `/api/media/download?url=${encodeURIComponent(selectedFormat.url)}&name=${encodeURIComponent(
          `xztools-${info?.platform || 'media'}.${selectedFormat.ext}`
        )}`
    : '#';

  return (
    <div className="space-y-5" data-testid="unduh-media-view">
      <div className="space-y-2">
        <label htmlFor="media-url-input" className="text-xs font-medium text-[#d4dceb]">
          Tautan Media (TikTok, Instagram, YouTube, X, Facebook, Pinterest, atau URL .mp4/.mp3)
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-[#7f8ba0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="media-url-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleFetch();
              }}
              placeholder="https://vt.tiktok.com/..."
              className="w-full glass-input rounded-xl pl-10 pr-4 py-3 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleFetch()}
            disabled={loading}
            className="min-h-[46px] px-5 rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'Memeriksa...' : 'Ambil Format'}</span>
          </button>
        </div>
      </div>

      {/* Format Preset Reference */}
      {!info && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { label: 'MP4 No Watermark HD', desc: 'Kualitas jernih tanpa watermark' },
            { label: 'MP4 Watermark', desc: 'Format asli dengan watermark' },
            { label: 'MP3 Audio', desc: 'Ambil suara/lagu dari video' },
          ].map((preset) => (
            <div key={preset.label} className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5">
              <div className="text-xs font-semibold text-white">{preset.label}</div>
              <div className="text-[11px] text-[#7f8ba0] mt-1">{preset.desc}</div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs leading-relaxed text-[#ffd2d7]">
          {error}
        </div>
      )}

      {info && (
        <div className="rounded-2xl glass-panel p-4 space-y-4 animate-xz-fade">
          <div className="flex gap-3.5">
            {info.thumbnail && (
              <img
                src={info.thumbnail}
                alt={info.title}
                className="w-20 h-24 rounded-xl object-cover border border-white/15 shrink-0"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#7aa7e0]">
                {info.platform}
                {info.durationSec ? ` · ${formatDuration(info.durationSec)}` : ''}
              </div>
              <h3 className="mt-1 text-sm font-semibold text-white line-clamp-2">{info.title}</h3>
              <p className="text-xs text-[#9aa4b4] mt-1 truncate">{info.author}</p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#d4dceb]">Pilih Format Unduhan</div>
            <div className="space-y-2">
              {info.formats.map((fmt) => {
                const active = selectedFormat?.id === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setSelectedId(fmt.id)}
                    className={`w-full min-h-[54px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      active
                        ? 'bg-white/12 border-white/35 text-white'
                        : 'bg-white/[0.03] border-white/10 text-[#c9d4e6] hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {fmt.ext === 'mp3' ? (
                        <Music2 className="w-4 h-4 shrink-0 text-[#49c496]" />
                      ) : (
                        <Film className="w-4 h-4 shrink-0 text-[#7aa7e0]" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{fmt.label}</div>
                        <div className="text-[11px] text-[#8c97aa] truncate">{fmt.sublabel}</div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-md bg-white/10 text-white shrink-0">
                      {fmt.ext}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedFormat && (
            <a
              href={downloadHref}
              className="w-full min-h-[48px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Unduh {selectedFormat.label}</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

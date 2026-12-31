import { useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, Link2, Music2, Search, X } from 'lucide-react';
import { formatDuration } from '../../utils/audioWav';
import { extractTwitterStatusPath, mapFxTwitterPayload } from '../../utils/mediaExtract';
import { detectMediaPlatform, validateHttpUrl } from '../../utils/url';

interface FormatOption {
  id: string;
  label: string;
  sublabel: string;
  ext: 'mp4' | 'mp3' | 'jpg' | 'png' | 'webp' | 'bin';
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
  provider?: string;
}

// Client-side cache (10 min TTL) so repeated lookups burn 0 API quota
const CLIENT_CACHE_TTL_MS = 10 * 60 * 1000;

function mapTikwmPayload(payload: {
  code?: number;
  msg?: string;
  data?: {
    title?: string;
    cover?: string;
    origin_cover?: string;
    duration?: number;
    author?: { nickname?: string; unique_id?: string };
    hdplay?: string;
    play?: string;
    wmplay?: string;
    music?: string;
    music_info?: { title?: string };
  };
}): MediaInfoResponse | null {
  if (payload.code !== 0 || !payload.data) return null;
  const d = payload.data;
  const formats: FormatOption[] = [];
  if (d.hdplay || d.play) {
    formats.push({
      id: 'mp4-nowm-hd',
      label: 'MP4 No Watermark HD',
      sublabel: d.hdplay ? 'Kualitas HD tanpa watermark' : 'Kualitas standar tanpa watermark',
      ext: 'mp4',
      qualityTag: 'no-wm-hd',
      url: String(d.hdplay || d.play),
    });
  }
  if (d.wmplay) {
    formats.push({
      id: 'mp4-wm',
      label: 'MP4 Watermark',
      sublabel: 'Dengan watermark kreator asli',
      ext: 'mp4',
      qualityTag: 'watermark',
      url: String(d.wmplay),
    });
  }
  if (d.music) {
    formats.push({
      id: 'mp3-audio',
      label: 'MP3 Audio',
      sublabel: d.music_info?.title || 'Audio musik asli',
      ext: 'mp3',
      qualityTag: 'mp3',
      url: String(d.music),
    });
  }
  if (!formats.length) return null;
  return {
    platform: 'tiktok',
    title: d.title || 'Video TikTok',
    author: d.author?.nickname || d.author?.unique_id || 'Kreator TikTok',
    thumbnail: d.origin_cover || d.cover || null,
    durationSec: d.duration || 0,
    formats,
    provider: 'tikwm (langsung)',
  };
}

async function tryClientTikTokFallback(targetUrl: string): Promise<MediaInfoResponse | null> {
  // Runs directly from the user's browser IP so shared cloud-IP rate limits (10000/day) are bypassed cleanly
  try {
    const resp = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(targetUrl)}&hd=1`);
    if (resp.ok) {
      const json = (await resp.json()) as Parameters<typeof mapTikwmPayload>[0];
      const mapped = mapTikwmPayload(json);
      if (mapped) return mapped;
    }
  } catch {
    // Try secondary provider below
  }
  try {
    const resp = await fetch(`https://api.tiklydown.eu.org/api/download?url=${encodeURIComponent(targetUrl)}`);
    if (resp.ok) {
      const json = (await resp.json()) as {
        title?: string;
        author?: { name?: string; unique_id?: string };
        video?: { noWatermark?: string; watermark?: string; cover?: string };
        music?: { play_url?: string; title?: string };
      };
      const formats: FormatOption[] = [];
      if (json.video?.noWatermark) {
        formats.push({
          id: 'mp4-nowm-hd',
          label: 'MP4 No Watermark HD',
          sublabel: 'Kualitas tanpa watermark (tiklydown)',
          ext: 'mp4',
          qualityTag: 'no-wm-hd',
          url: json.video.noWatermark,
        });
      }
      if (json.video?.watermark) {
        formats.push({
          id: 'mp4-wm',
          label: 'MP4 Watermark',
          sublabel: 'Termasuk watermark kreator',
          ext: 'mp4',
          qualityTag: 'watermark',
          url: json.video.watermark,
        });
      }
      if (json.music?.play_url) {
        formats.push({
          id: 'mp3-audio',
          label: 'MP3 Audio',
          sublabel: json.music.title || 'Audio musik asli',
          ext: 'mp3',
          qualityTag: 'mp3',
          url: json.music.play_url,
        });
      }
      if (formats.length) {
        return {
          platform: 'tiktok',
          title: json.title || 'Video TikTok',
          author: json.author?.name || json.author?.unique_id || 'Kreator TikTok',
          thumbnail: json.video?.cover || null,
          formats,
          provider: 'tiklydown (langsung)',
        };
      }
    }
  } catch {
    // Return null cleanly
  }
  return null;
}

async function tryClientTwitterFallback(targetUrl: string): Promise<MediaInfoResponse | null> {
  const path = extractTwitterStatusPath(targetUrl);
  if (!path) return null;
  try {
    const resp = await fetch(`https://api.fxtwitter.com/${path.user}/status/${path.id}`);
    if (!resp.ok) return null;
    const json = await resp.json();
    const mapped = mapFxTwitterPayload(json);
    if (!mapped || !mapped.formats.length) return null;
    return {
      platform: 'twitter',
      title: mapped.title,
      author: mapped.author,
      thumbnail: mapped.thumbnail,
      durationSec: mapped.durationSec,
      formats: mapped.formats.map((f) => ({
        ...f,
        ext: (f.ext === 'mp4' || f.ext === 'mp3' || f.ext === 'jpg' || f.ext === 'png' || f.ext === 'webp' ? f.ext : 'bin') as FormatOption['ext'],
        qualityTag: 'direct' as const,
      })),
      provider: 'fxtwitter (langsung)',
    };
  } catch {
    return null;
  }
}

export function UnduhMedia() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<MediaInfoResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string>('mp4-nowm-hd');
  const cacheRef = useRef(new Map<string, { ts: number; data: MediaInfoResponse }>());

  const handleFetch = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Tempel tautan video/media terlebih dahulu.');
      return;
    }
    const valid = validateHttpUrl(trimmed);
    if (!valid) {
      setError('Masukkan URL http:// atau https:// yang valid.');
      return;
    }
    const normalized = valid.toString();

    // Serve from client cache when fresh (saves free API quota)
    const cached = cacheRef.current.get(normalized);
    if (cached && Date.now() - cached.ts < CLIENT_CACHE_TTL_MS) {
      setError(null);
      setInfo(cached.data);
      setSelectedId(cached.data.formats[0]?.id || 'mp4-nowm-hd');
      return;
    }

    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const resp = await fetch('/api/media/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalized }),
      });
      const data = (await resp.json().catch(() => ({}))) as MediaInfoResponse & {
        error?: string;
        retryClient?: boolean;
      };

      if (resp.ok && data.formats?.length) {
        cacheRef.current.set(normalized, { ts: Date.now(), data });
        setInfo(data);
        setSelectedId(data.formats[0].id);
        return;
      }

      // If shared server/Worker IP hit public free-API limit, retry directly from user's own IP!
      const platform = detectMediaPlatform(normalized);
      if (platform === 'tiktok') {
        const directRes = await tryClientTikTokFallback(normalized);
        if (directRes) {
          cacheRef.current.set(normalized, { ts: Date.now(), data: directRes });
          setInfo(directRes);
          setSelectedId(directRes.formats[0].id);
          return;
        }
      } else if (platform === 'twitter') {
        const directRes = await tryClientTwitterFallback(normalized);
        if (directRes) {
          cacheRef.current.set(normalized, { ts: Date.now(), data: directRes });
          setInfo(directRes);
          setSelectedId(directRes.formats[0].id);
          return;
        }
      }

      setError(
        data.error ||
          'Gagal membaca tautan media. Semua provider gratis sedang membatasi permintaan sementara — coba beberapa menit lagi.'
      );
    } catch {
      const platform = detectMediaPlatform(normalized);
      if (platform === 'tiktok') {
        const directRes = await tryClientTikTokFallback(normalized);
        if (directRes) {
          cacheRef.current.set(normalized, { ts: Date.now(), data: directRes });
          setInfo(directRes);
          setSelectedId(directRes.formats[0].id);
          return;
        }
      } else if (platform === 'twitter') {
        const directRes = await tryClientTwitterFallback(normalized);
        if (directRes) {
          cacheRef.current.set(normalized, { ts: Date.now(), data: directRes });
          setInfo(directRes);
          setSelectedId(directRes.formats[0].id);
          return;
        }
      }
      setError('Tidak dapat terhubung ke layanan media saat ini.');
    } finally {
      setLoading(false);
    }
  };

  const selectedFormat = info?.formats.find((f) => f.id === selectedId) || info?.formats[0];
  const downloadHref = selectedFormat
    ? `/api/media/download?url=${encodeURIComponent(selectedFormat.url)}&name=${encodeURIComponent(
        `xztools-${info?.platform || 'media'}.${selectedFormat.ext}`
      )}`
    : '#';

  return (
    <div className="space-y-5" data-testid="unduh-media-view">
      <div className="space-y-2">
        <label htmlFor="media-url-input" className="text-xs font-medium text-[#d4dceb]">
          Tautan Media Multi-Platform (TikTok, YouTube, X, Reddit, IG, Threads, FB, Pinterest, atau URL langsung)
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
              placeholder="Tempel tautan TikTok, YouTube, X/Twitter, Reddit, Instagram, FB..."
              className="w-full glass-input rounded-xl pl-10 pr-9 py-3 text-sm"
            />
            {url && (
              <button
                type="button"
                onClick={() => {
                  setUrl('');
                  setInfo(null);
                  setError(null);
                }}
                aria-label="Hapus tautan"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7f8ba0] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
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
        <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-mono text-[#9aa7bc]">
          {['TikTok', 'YouTube', 'X / Twitter', 'Reddit', 'Instagram', 'Threads', 'Facebook', 'Pinterest', 'MP4 / MP3 / JPG'].map((p) => (
            <span key={p} className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08]">
              {p}
            </span>
          ))}
        </div>
      </div>

      {!info && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { label: 'MP4 Video HD', desc: 'TikTok no-WM, YouTube, X, Reddit, IG & FB' },
            { label: 'MP3 Audio', desc: 'Ekstrak musik/suara asli dari tautan video' },
            { label: 'Foto / Multi-Slide', desc: 'Unduh gambar HD dari X, Reddit, Pinterest' },
          ].map((preset) => (
            <div key={preset.label} className="rounded-xl neu-well p-3.5">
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
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#7fb0ee]">
                {info.platform}
                {info.durationSec ? ` · ${formatDuration(info.durationSec)}` : ''}
                {info.provider ? ` · ${info.provider}` : ''}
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
                      ) : fmt.ext === 'jpg' || fmt.ext === 'png' || fmt.ext === 'webp' ? (
                        <ImageIcon className="w-4 h-4 shrink-0 text-[#fbbf24]" />
                      ) : (
                        <Film className="w-4 h-4 shrink-0 text-[#7fb0ee]" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{fmt.label}</div>
                        <div className="text-[11px] text-[#8c97aa] truncate">{fmt.sublabel}</div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-md bg-white/10 text-white shrink-0">
                      {fmt.ext === 'bin' ? 'FILE' : fmt.ext}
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

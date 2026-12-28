import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Loader2,
  Play,
  PlaySquare,
  RotateCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildYouTubeEmbedUrl,
  extractYouTubeId,
  getYouTubeThumbUrl,
  type YouTubeVideoItem,
} from '../../utils/youtube';

interface StreamProps {
  onBack: () => void;
}

const HISTORY_KEY = 'xztools_stream_history_v1';

const CATEGORIES = [
  { label: 'Trending ID', query: 'trending indonesia terbaru' },
  { label: 'Musik', query: 'musik indonesia terbaru official' },
  { label: 'Teknologi', query: 'review teknologi gadget indonesia' },
  { label: 'Gaming', query: 'gaming indonesia terbaru' },
  { label: 'Berita', query: 'berita terkini indonesia hari ini' },
  { label: 'Podcast', query: 'podcast indonesia populer' },
  { label: 'Olahraga', query: 'highlight sepak bola terbaru' },
] as const;

export function Stream({ onBack }: StreamProps) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>(CATEGORIES[0].query);
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<YouTubeVideoItem | null>(null);
  const [embedMode, setEmbedMode] = useState<'standard' | 'nocookie'>('standard');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [history, setHistory] = useState<YouTubeVideoItem[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed as YouTubeVideoItem[]).slice(0, 12) : [];
    } catch {
      return [];
    }
  });
  const [showHistory, setShowHistory] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const playerSectionRef = useRef<HTMLElement | null>(null);
  const appOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;

  const pushHistory = useCallback((item: YouTubeVideoItem) => {
    setHistory((prev) => {
      const next = [item, ...prev.filter((p) => p.id !== item.id)].slice(0, 12);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore
    }
  };

  const fetchVideos = useCallback(async (searchTerm: string) => {
    setLoading(true);
    setError(null);
    setShowHistory(false);
    try {
      const resp = await fetch(`/api/youtube/search?q=${encodeURIComponent(searchTerm)}`);
      const json = (await resp.json().catch(() => ({}))) as {
        items?: YouTubeVideoItem[];
        error?: string;
      };
      if (!resp.ok || !Array.isArray(json.items)) {
        setVideos([]);
        setError(json.error || 'Tidak dapat memuat hasil YouTube saat ini.');
        return;
      }
      setVideos(json.items);
      if (!json.items.length) {
        setError('Tidak ada video ditemukan. Coba kata kunci lain atau tempel URL YouTube langsung.');
      }
    } catch {
      setVideos([]);
      setError('Koneksi ke server pencarian YouTube terputus.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchVideos(CATEGORIES[0].query);
  }, [fetchVideos]);

  const scrollPlayerIntoView = useCallback(() => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTo({ top: 0, behavior: 'smooth' });
    }
    requestAnimationFrame(() => {
      playerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const handlePlayVideo = useCallback(
    (item: YouTubeVideoItem) => {
      setCurrent(item);
      setReloadNonce((n) => n + 1);
      setShowHistory(false);
      pushHistory(item);
      // Scroll the actual inner overflow-y-auto container to top (window.scrollTo had no effect!)
      scrollPlayerIntoView();
    },
    [pushHistory, scrollPlayerIntoView]
  );

  useEffect(() => {
    if (current) {
      const timer = window.setTimeout(scrollPlayerIntoView, 60);
      return () => window.clearTimeout(timer);
    }
  }, [current, scrollPlayerIntoView]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    const directId = extractYouTubeId(trimmed);
    if (directId) {
      const directItem: YouTubeVideoItem = {
        id: directId,
        title: `YouTube Video (${directId})`,
        channel: 'Tautan Langsung',
        duration: '',
        views: '',
        published: '',
        thumbnail: getYouTubeThumbUrl(directId),
      };
      handlePlayVideo(directItem);
      return;
    }

    setActiveCategory('');
    void fetchVideos(trimmed);
  };

  const handleSelectCategory = (catQuery: string) => {
    setActiveCategory(catQuery);
    setQuery('');
    void fetchVideos(catQuery);
  };

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-[#090d15] text-[#f2f6fc]"
      data-testid="stream-fullscreen"
    >
      {/* Top YouTube Stream Bar */}
      <header className="shrink-0 bg-[#0d1320]/95 border-b border-white/[0.08] px-3 sm:px-5 py-2.5 pt-safe z-20">
        <div className="max-w-7xl mx-auto flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            data-testid="tool-back-btn"
            className="min-w-[40px] min-h-[40px] rounded-xl glass-btn-secondary flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="hidden sm:flex items-center gap-2 shrink-0 pr-1">
            <div className="w-8 h-8 rounded-xl bg-[#ff2a3c]/20 border border-[#ff2a3c]/40 flex items-center justify-center text-[#ff5b69]">
              <PlaySquare className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-sm tracking-tight text-white">Stream</span>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 flex items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#7f8ea6] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari video YouTube atau tempel tautan..."
                data-testid="stream-search-input"
                className="w-full glass-input rounded-2xl pl-10 pr-9 py-2.5 text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[30px] min-h-[30px] flex items-center justify-center text-[#8e9cb4] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              data-testid="stream-search-btn"
              className="min-h-[40px] px-4 rounded-xl glass-btn-primary text-xs font-semibold shrink-0"
            >
              Cari
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-label="Riwayat tontonan"
            className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center shrink-0 transition-all ${
              showHistory ? 'glass-btn-primary' : 'glass-btn-secondary'
            }`}
          >
            <Clock className="w-4 h-4" />
          </button>
        </div>

        {/* Category Pills */}
        <div className="max-w-7xl mx-auto mt-2.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 min-w-max pb-0.5">
            {CATEGORIES.map((cat) => {
              const active = !showHistory && activeCategory === cat.query;
              return (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => handleSelectCategory(cat.query)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                    active ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Scrollable YouTube Workspace */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto overscroll-contain px-3 sm:px-5 lg:px-8 py-4 sm:py-6"
        data-testid="stream-scroll-area"
      >
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Active Player — NO backdrop-filter, NO CSS transform, NO clipped rounded overflow on iframe layer */}
          {current && (
            <section
              ref={playerSectionRef}
              className="max-w-5xl mx-auto bg-[#101624] border border-white/[0.12] rounded-2xl scroll-mt-4"
              data-testid="stream-player-card"
            >
              <div className="relative w-full aspect-video bg-black">
                <iframe
                  key={`${current.id}-${embedMode}-${reloadNonce}`}
                  src={buildYouTubeEmbedUrl(current.id, true, embedMode, appOrigin)}
                  title={current.title}
                  loading="eager"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="block w-full h-full border-0"
                  data-testid="stream-iframe"
                />
              </div>

              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-base sm:text-lg text-white leading-snug line-clamp-2">
                      {current.title}
                    </h2>
                    <p className="mt-1 text-xs text-[#9aa7bc] font-mono truncate">
                      {[current.channel, current.views, current.published].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setReloadNonce((n) => n + 1)}
                      data-testid="stream-reload-btn"
                      className="min-h-[38px] px-3 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Muat Ulang</span>
                    </button>
                    <a
                      href={`https://www.youtube.com/watch?v=${encodeURIComponent(current.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka YouTube</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setCurrent(null)}
                      aria-label="Tutup pemutar"
                      className="min-w-[38px] min-h-[38px] rounded-xl glass-btn-secondary flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Switch between standard & privacy-enhanced player if one fails to paint */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08] text-[11px] text-[#9aa7bc]">
                  <span>
                    Video hanya keluar suara atau blank? Ganti mode pemutar atau tekan Muat Ulang.
                  </span>
                  <div className="inline-flex rounded-lg border border-white/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setEmbedMode('standard');
                        setReloadNonce((n) => n + 1);
                      }}
                      className={`px-2.5 py-1 font-medium transition-colors ${
                        embedMode === 'standard'
                          ? 'bg-white text-[#0b0f17]'
                          : 'bg-transparent text-[#9aa7bc] hover:text-white'
                      }`}
                    >
                      Standar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmbedMode('nocookie');
                        setReloadNonce((n) => n + 1);
                      }}
                      className={`px-2.5 py-1 font-medium transition-colors ${
                        embedMode === 'nocookie'
                          ? 'bg-white text-[#0b0f17]'
                          : 'bg-transparent text-[#9aa7bc] hover:text-white'
                      }`}
                    >
                      No-Cookie
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* History View */}
          {showHistory ? (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-white">Riwayat Tontonan</h2>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="text-xs text-[#ee7784] hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Semua
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[#9aa7bc]">
                  Belum ada video yang ditonton. Pilih video YouTube untuk mulai streaming.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {history.map((vid) => (
                    <button
                      key={vid.id}
                      type="button"
                      onClick={() => handlePlayVideo(vid)}
                      className="glass-card-interactive rounded-2xl overflow-hidden text-left flex flex-col"
                    >
                      <div className="relative aspect-video w-full bg-black overflow-hidden">
                        <img
                          src={vid.thumbnail}
                          alt={vid.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        {vid.duration && (
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                            {vid.duration}
                          </span>
                        )}
                      </div>
                      <div className="p-3 space-y-1">
                        <div className="font-display font-semibold text-sm text-white line-clamp-2 leading-snug">
                          {vid.title}
                        </div>
                        <div className="text-xs text-[#9aa7bc] truncate">{vid.channel}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="space-y-4">
              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="glass-panel rounded-2xl overflow-hidden">
                      <div className="skeleton-bar aspect-video w-full" />
                      <div className="p-3 space-y-2">
                        <div className="skeleton-bar h-4 w-5/6 rounded-md" />
                        <div className="skeleton-bar h-3 w-1/2 rounded-md" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
                  <p className="text-sm text-[#f5b4bc]">{error}</p>
                  <button
                    type="button"
                    onClick={() => void fetchVideos(activeCategory || CATEGORIES[0].query)}
                    className="min-h-[40px] px-5 rounded-xl glass-btn-secondary text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Loader2 className="w-3.5 h-3.5" />
                    Coba Muat Ulang
                  </button>
                </div>
              ) : (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
                  data-testid="stream-video-grid"
                >
                  {videos.map((vid) => {
                    const isPlaying = current?.id === vid.id;
                    return (
                      <button
                        key={vid.id}
                        type="button"
                        onClick={() => handlePlayVideo(vid)}
                        className={`glass-card-interactive rounded-2xl overflow-hidden text-left flex flex-col group ${
                          isPlaying ? 'ring-2 ring-[#ff5b69]/70' : ''
                        }`}
                      >
                        <div className="relative aspect-video w-full bg-black overflow-hidden">
                          <img
                            src={vid.thumbnail}
                            alt={vid.title}
                            loading="lazy"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <div className="w-11 h-11 rounded-full bg-white/90 text-[#090d15] flex items-center justify-center shadow-lg">
                              <Play className="w-5 h-5 fill-current ml-0.5" />
                            </div>
                          </div>
                          {isPlaying && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#ff2a3c] text-[10px] font-bold text-white uppercase tracking-wide">
                              Diputar
                            </span>
                          )}
                          {vid.duration && (
                            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                              {vid.duration}
                            </span>
                          )}
                        </div>
                        <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
                          <div className="font-display font-semibold text-sm text-white line-clamp-2 leading-snug">
                            {vid.title}
                          </div>
                          <div className="text-[11px] text-[#9aa7bc] font-mono truncate pt-1">
                            {[vid.channel, vid.views].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

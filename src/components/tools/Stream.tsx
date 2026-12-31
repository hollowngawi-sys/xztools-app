import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  Home,
  Loader2,
  Play,
  PlaySquare,
  RotateCw,
  Search,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildYouTubeEmbedUrl,
  extractYouTubeId,
  getYouTubeThumbUrl,
  type YouTubeSortMode,
  type YouTubeVideoItem,
} from '../../utils/youtube';

interface StreamProps {
  onBack: () => void;
}

const HISTORY_KEY = 'xztools_stream_history_v1';
const WATCH_LATER_KEY = 'xztools_stream_watchlater_v1';
const SUBS_KEY = 'xztools_stream_subs_v1';

const CATEGORIES = [
  { label: 'Semua', query: 'indonesia terbaru hari ini' },
  { label: 'Trending ID', query: 'trending indonesia terbaru' },
  { label: 'Musik', query: 'musik indonesia terbaru official' },
  { label: 'Teknologi', query: 'review teknologi gadget indonesia' },
  { label: 'Gaming', query: 'gaming indonesia terbaru' },
  { label: 'Berita', query: 'berita terkini indonesia hari ini' },
  { label: 'Podcast', query: 'podcast indonesia populer' },
  { label: 'Olahraga', query: 'highlight sepak bola terbaru' },
  { label: 'Film', query: 'trailer film terbaru subtitle indonesia' },
  { label: 'Anime', query: 'anime terbaru sub indo official' },
  { label: 'Kuliner', query: 'kuliner street food indonesia' },
  { label: 'Edukasi', query: 'sains edukasi indonesia menarik' },
] as const;

const SORT_OPTIONS: Array<{ id: YouTubeSortMode; label: string }> = [
  { id: 'relevance', label: 'Relevansi' },
  { id: 'date', label: 'Terbaru' },
  { id: 'views', label: 'Populer' },
  { id: 'long', label: 'Video Panjang' },
  { id: 'live', label: 'Live' },
];

type StreamTab = 'home' | 'later' | 'subs' | 'history';

function readList<T>(key: string, max: number): T[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as T[]).slice(0, max) : [];
  } catch {
    return [];
  }
}

export function Stream({ onBack }: StreamProps) {
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState<string>(CATEGORIES[1].query);
  const [activeCategory, setActiveCategory] = useState<string>(CATEGORIES[1].query);
  const [sortMode, setSortMode] = useState<YouTubeSortMode>('relevance');
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<YouTubeVideoItem | null>(null);
  const [embedMode, setEmbedMode] = useState<'standard' | 'nocookie'>('standard');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [history, setHistory] = useState<YouTubeVideoItem[]>(() => readList<YouTubeVideoItem>(HISTORY_KEY, 24));
  const [watchLater, setWatchLater] = useState<YouTubeVideoItem[]>(() => readList<YouTubeVideoItem>(WATCH_LATER_KEY, 30));
  const [subs, setSubs] = useState<string[]>(() => readList<string>(SUBS_KEY, 40));
  const [activeTab, setActiveTab] = useState<StreamTab>('home');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const playerSectionRef = useRef<HTMLElement | null>(null);
  const appOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;

  const toggleWatchLater = useCallback((item: YouTubeVideoItem) => {
    setWatchLater((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      const next = exists ? prev.filter((p) => p.id !== item.id) : [item, ...prev].slice(0, 30);
      try {
        localStorage.setItem(WATCH_LATER_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const toggleSub = useCallback((channel: string) => {
    const clean = channel.trim();
    if (!clean || clean === 'Tautan Langsung') return;
    setSubs((prev) => {
      const exists = prev.includes(clean);
      const next = exists ? prev.filter((c) => c !== clean) : [clean, ...prev].slice(0, 40);
      try {
        localStorage.setItem(SUBS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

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

  const fetchVideos = useCallback(async (searchTerm: string, mode: YouTubeSortMode = 'relevance') => {
    setLoading(true);
    setError(null);
    setActiveTab('home');
    setActiveQuery(searchTerm);
    try {
      const resp = await fetch(
        `/api/youtube/search?q=${encodeURIComponent(searchTerm)}&sort=${encodeURIComponent(mode)}`
      );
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
    void fetchVideos(CATEGORIES[1].query, 'relevance');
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
      pushHistory(item);
      scrollPlayerIntoView();
    },
    [pushHistory, scrollPlayerIntoView]
  );

  const playNextVideo = useCallback(() => {
    if (!videos.length) return;
    const idx = current ? videos.findIndex((v) => v.id === current.id) : -1;
    const nextVid = videos[(idx + 1) % videos.length];
    if (nextVid) handlePlayVideo(nextVid);
  }, [current, handlePlayVideo, videos]);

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
    void fetchVideos(trimmed, sortMode);
  };

  const handleSelectCategory = (catQuery: string) => {
    setActiveCategory(catQuery);
    setQuery('');
    void fetchVideos(catQuery, sortMode);
  };

  const handleSelectSort = (nextSort: YouTubeSortMode) => {
    setSortMode(nextSort);
    void fetchVideos(activeQuery || activeCategory || CATEGORIES[0].query, nextSort);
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
            onClick={() => void fetchVideos(activeQuery || CATEGORIES[1].query, sortMode)}
            aria-label="Segarkan video"
            title="Segarkan hasil terbaru"
            className="min-w-[38px] min-h-[38px] rounded-xl glass-btn-secondary flex items-center justify-center shrink-0"
          >
            <RotateCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Workspace Tabs + Category & Sort Filter Bar */}
        <div className="max-w-7xl mx-auto mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'home', label: 'Beranda', Icon: Home },
                { id: 'later', label: `Nanti (${watchLater.length})`, Icon: Bookmark },
                { id: 'subs', label: `Subscribe (${subs.length})`, Icon: Bell },
                { id: 'history', label: `Riwayat (${history.length})`, Icon: Clock },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                  activeTab === id ? 'bg-white text-[#0b0f17]' : 'glass-btn-secondary'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectSort(opt.id)}
                data-testid={`stream-sort-${opt.id}`}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-colors ${
                  sortMode === opt.id
                    ? 'bg-white text-[#0b0f17] border-white'
                    : 'bg-white/[0.04] border-white/10 text-[#9aa7bc] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-w-7xl mx-auto mt-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 min-w-max pb-0.5">
            {CATEGORIES.map((cat) => {
              const active = activeTab === 'home' && activeCategory === cat.query;
              return (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => handleSelectCategory(cat.query)}
                  className={`px-3 py-1 rounded-xl text-[11px] font-semibold transition-all whitespace-nowrap ${
                    active ? 'glass-btn-primary' : 'bg-white/[0.04] border border-white/10 text-[#9aa7bc] hover:text-white'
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
                    {current.channel && current.channel !== 'Tautan Langsung' && (
                      <button
                        type="button"
                        onClick={() => toggleSub(current.channel)}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                          subs.includes(current.channel) ? 'bg-[#ff2a3c] text-white' : 'glass-btn-secondary'
                        }`}
                      >
                        {subs.includes(current.channel) ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                        <span>{subs.includes(current.channel) ? 'Subscribed' : 'Subscribe'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleWatchLater(current)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
                        watchLater.some((w) => w.id === current.id) ? 'glass-btn-primary' : 'glass-btn-secondary'
                      }`}
                    >
                      {watchLater.some((w) => w.id === current.id) ? (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                      <span>{watchLater.some((w) => w.id === current.id) ? 'Tersimpan' : 'Tonton Nanti'}</span>
                    </button>
                    {videos.length > 1 && (
                      <button
                        type="button"
                        onClick={playNextVideo}
                        className="min-h-[38px] px-3 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>Berikutnya</span>
                      </button>
                    )}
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
                      <span>YouTube</span>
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

          {/* Watch Later View */}
          {activeTab === 'later' ? (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-white">Tonton Nanti ({watchLater.length})</h2>
                {watchLater.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setWatchLater([]);
                      try { localStorage.removeItem(WATCH_LATER_KEY); } catch { /* ignore */ }
                    }}
                    className="text-xs text-[#ee7784] hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus Semua
                  </button>
                )}
              </div>
              {watchLater.length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[#9aa7bc]">
                  Belum ada video disimpan. Saat memutar video, klik tombol &ldquo;Tonton Nanti&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {watchLater.map((vid) => (
                    <button
                      key={vid.id}
                      type="button"
                      onClick={() => handlePlayVideo(vid)}
                      className="glass-card-interactive rounded-2xl overflow-hidden text-left flex flex-col"
                    >
                      <div className="relative aspect-video w-full bg-black overflow-hidden">
                        <img src={vid.thumbnail} alt={vid.title} loading="lazy" className="w-full h-full object-cover" />
                        {vid.duration && (
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                            {vid.duration}
                          </span>
                        )}
                      </div>
                      <div className="p-3 space-y-1">
                        <div className="font-display font-semibold text-sm text-white line-clamp-2 leading-snug">{vid.title}</div>
                        <div className="text-xs text-[#9aa7bc] truncate">{vid.channel}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          ) : activeTab === 'subs' ? (
            <section className="space-y-4">
              <h2 className="font-display text-lg font-bold text-white">Channel Subscribe ({subs.length})</h2>
              {subs.length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[#9aa7bc]">
                  Belum ada channel favorit. Klik tombol Subscribe saat menonton video untuk memantau konten mereka.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {subs.map((ch) => (
                    <div key={ch} className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setQuery(ch);
                          setActiveCategory('');
                          void fetchVideos(ch, 'date');
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="font-display font-semibold text-sm text-white truncate">{ch}</div>
                        <div className="text-[11px] text-[#7fb0ee] mt-0.5">Lihat video terbaru →</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSub(ch)}
                        aria-label={`Batal subscribe ${ch}`}
                        className="p-2 rounded-xl glass-btn-secondary text-[#ee7784] shrink-0"
                      >
                        <BellOff className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : activeTab === 'history' ? (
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
                    onClick={() => void fetchVideos(activeQuery || CATEGORIES[0].query, sortMode)}
                    className="min-h-[40px] px-5 rounded-xl glass-btn-secondary text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Loader2 className="w-3.5 h-3.5" />
                    Coba Muat Ulang
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs text-[#8f9eb6] px-0.5">
                    <span>
                      Hasil untuk <strong className="text-white">&ldquo;{activeQuery}&rdquo;</strong>
                    </span>
                    <span className="font-mono text-[#7fb0ee]">{videos.length} video</span>
                  </div>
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
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

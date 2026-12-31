import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { MusicTrackItem } from '../../utils/mediaServices';
import { buildYouTubeEmbedUrl } from '../../utils/youtube';

interface PlaylistLaguProps {
  onBack: () => void;
}

interface CustomPlaylist {
  id: string;
  name: string;
  tracks: MusicTrackItem[];
  createdAt: number;
}

const PLAYLISTS_KEY = 'xztools_music_playlists_v1';

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const GENRE_QUERIES: Record<string, string> = {
  'genre-pop': 'lagu pop indonesia viral terbaru 2025 2026',
  'genre-kpop': 'kpop hits terbaru 2025 2026',
  'genre-jpop': 'anime opening jpop hits',
  'genre-lofi': 'lofi chill beats study relax',
};

export function PlaylistLagu({ onBack }: PlaylistLaguProps) {
  const [view, setView] = useState<'trending-id' | 'trending-global' | 'genre-pop' | 'genre-kpop' | 'genre-jpop' | 'genre-lofi' | 'search' | 'playlists'>('trending-id');
  const [query, setQuery] = useState('');
  const [trendingId, setTrendingId] = useState<MusicTrackItem[]>([]);
  const [trendingGlobal, setTrendingGlobal] = useState<MusicTrackItem[]>([]);
  const [genreCache, setGenreCache] = useState<Record<string, MusicTrackItem[]>>({});
  const [searchTracks, setSearchTracks] = useState<MusicTrackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(() => {
    try {
      const raw = localStorage.getItem(PLAYLISTS_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed as CustomPlaylist[]) : [];
    } catch {
      return [];
    }
  });
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [pickerTrack, setPickerTrack] = useState<MusicTrackItem | null>(null);

  // Playback state
  const [queue, setQueue] = useState<MusicTrackItem[]>([]);
  const [currentTrack, setCurrentTrack] = useState<MusicTrackItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  // Full song YouTube embed state
  const [ytVideoId, setYtVideoId] = useState<string | null>(null);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const appOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;

  const savePlaylists = (next: CustomPlaylist[]) => {
    setPlaylists(next);
    try {
      localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const fetchTrending = useCallback(async (region: 'id' | 'global') => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/music/trending?region=${region}`);
      const json = (await resp.json().catch(() => ({}))) as {
        items?: MusicTrackItem[];
        tracks?: MusicTrackItem[];
        error?: string;
      };
      const list = Array.isArray(json.items) ? json.items : Array.isArray(json.tracks) ? json.tracks : null;
      if (!resp.ok || !list) {
        setError(json.error || 'Gagal memuat lagu trending saat ini.');
        return;
      }
      if (region === 'id') setTrendingId(list);
      else setTrendingGlobal(list);
    } catch {
      setError('Koneksi gagal saat memuat tangga lagu trending.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTrending('id');
  }, [fetchTrending]);

  const handleSearch = useCallback(async (term: string, cacheKey?: string) => {
    const clean = term.trim();
    if (!clean) return;
    if (!cacheKey) setView('search');
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/music/search?q=${encodeURIComponent(clean)}`);
      const json = (await resp.json().catch(() => ({}))) as {
        items?: MusicTrackItem[];
        tracks?: MusicTrackItem[];
        error?: string;
      };
      const list = Array.isArray(json.items) ? json.items : Array.isArray(json.tracks) ? json.tracks : null;
      if (!resp.ok || !list) {
        if (!cacheKey) setSearchTracks([]);
        setError(json.error || 'Pencarian lagu gagal.');
        return;
      }
      if (cacheKey) {
        setGenreCache((prev) => ({ ...prev, [cacheKey]: list }));
      } else {
        setSearchTracks(list);
      }
      if (!list.length) {
        setError('Lagu tidak ditemukan. Coba ketik judul lagu atau nama penyanyi lain.');
      }
    } catch {
      if (!cacheKey) setSearchTracks([]);
      setError('Koneksi pencarian musik terputus.');
    } finally {
      setLoading(false);
    }
  }, []);

  const stopPreviewAudio = () => {
    const el = audioRef.current;
    if (el) {
      el.pause();
    }
    setIsPlaying(false);
  };

  const playFullViaYouTube = useCallback(async (track: MusicTrackItem, list?: MusicTrackItem[]) => {
    if (list) setQueue(list);
    setCurrentTrack(track);
    stopPreviewAudio();
    setYtVideoId(null);
    setYtError(null);
    setYtLoading(true);
    try {
      const resp = await fetch(
        `/api/youtube/search?q=${encodeURIComponent(track.ytQuery || `${track.title} ${track.artist}`)}&sort=relevance`
      );
      const json = (await resp.json().catch(() => ({}))) as { items?: Array<{ id?: string }> };
      const firstId = json.items?.[0]?.id;
      if (!firstId) {
        setYtError('Sumber video lagu penuh belum ditemukan.');
        return;
      }
      setYtVideoId(firstId);
      setIsPlaying(true);
    } catch {
      setYtError('Gagal memuat pemutar lagu penuh.');
    } finally {
      setYtLoading(false);
    }
  }, []);

  const playTrack = useCallback(
    (track: MusicTrackItem, list: MusicTrackItem[]) => {
      setQueue(list);
      setCurrentTrack(track);
      setYtVideoId(null);
      setYtError(null);
      if (track.previewUrl && audioRef.current) {
        const el = audioRef.current;
        el.src = track.previewUrl;
        el.currentTime = 0;
        el.play()
          .then(() => setIsPlaying(true))
          .catch(() => {
            // Autoplay or audio error: fall back seamlessly to YouTube full player
            void playFullViaYouTube(track, list);
          });
      } else {
        void playFullViaYouTube(track, list);
      }
    },
    [playFullViaYouTube]
  );

  const handleTogglePlay = () => {
    if (!currentTrack) return;
    if (ytVideoId) {
      // Closing YouTube stops it cleanly; for audio preview toggle directly
      setYtVideoId(null);
      setIsPlaying(false);
      return;
    }
    const el = audioRef.current;
    if (!el || !currentTrack.previewUrl) {
      void playFullViaYouTube(currentTrack, queue);
      return;
    }
    if (el.paused) {
      void el.play().then(() => setIsPlaying(true));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSkip = useCallback(
    (dir: 'prev' | 'next') => {
      if (!queue.length || !currentTrack) return;
      if (shuffle && dir === 'next' && queue.length > 1) {
        const pool = queue.filter((t) => t.id !== currentTrack.id);
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick) playTrack(pick, queue);
        return;
      }
      const idx = queue.findIndex((t) => t.id === currentTrack.id);
      if (idx === -1) return;
      const nextIdx =
        dir === 'next' ? (idx + 1) % queue.length : (idx - 1 + queue.length) % queue.length;
      playTrack(queue[nextIdx], queue);
    },
    [currentTrack, playTrack, queue, shuffle]
  );

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;
    const pl: CustomPlaylist = {
      id: `pl-${Date.now()}`,
      name,
      tracks: [],
      createdAt: Date.now(),
    };
    const next = [pl, ...playlists];
    savePlaylists(next);
    setActivePlaylistId(pl.id);
    setNewPlaylistName('');
  };

  const handleAddTrackToPlaylist = (playlistId: string, track: MusicTrackItem) => {
    const next = playlists.map((pl) => {
      if (pl.id !== playlistId) return pl;
      if (pl.tracks.some((t) => t.id === track.id)) return pl;
      return { ...pl, tracks: [...pl.tracks, track] };
    });
    savePlaylists(next);
    setPickerTrack(null);
  };

  const handleRemoveTrackFromPlaylist = (playlistId: string, trackId: string) => {
    savePlaylists(
      playlists.map((pl) =>
        pl.id === playlistId ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) } : pl
      )
    );
  };

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) || playlists[0] || null;

  const displayedTracks =
    view === 'trending-id'
      ? trendingId
      : view === 'trending-global'
        ? trendingGlobal
        : view in GENRE_QUERIES
          ? genreCache[view] || []
          : view === 'search'
            ? searchTracks
            : activePlaylist?.tracks || [];

  const refreshActiveView = () => {
    if (view === 'trending-id') void fetchTrending('id');
    else if (view === 'trending-global') void fetchTrending('global');
    else if (view in GENRE_QUERIES) void handleSearch(GENRE_QUERIES[view], view);
    else if (view === 'search' && query.trim()) void handleSearch(query);
  };

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-[#090d15] text-[#f2f6fc]"
      data-testid="musik-fullscreen"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setAudioProgress(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            void audioRef.current.play();
          } else {
            handleSkip('next');
          }
        }}
        className="hidden"
      />

      {/* Header */}
      <header className="shrink-0 bg-[#0d1320]/95 border-b border-white/[0.08] px-3 sm:px-5 py-2.5 pt-safe z-20">
        <div className="max-w-7xl mx-auto flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            data-testid="musik-back-btn"
            className="min-w-[40px] min-h-[40px] rounded-xl glass-btn-secondary flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="hidden sm:flex items-center gap-2 shrink-0 pr-1">
            <div className="w-8 h-8 rounded-xl bg-[#4fd1a2]/20 border border-[#4fd1a2]/35 flex items-center justify-center text-[#6ee7b7]">
              <ListMusic className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-sm tracking-tight text-white">
              Playlist Lagu
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSearch(query);
            }}
            className="flex-1 flex items-center gap-2 min-w-0"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#7f8ea6] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari judul lagu atau penyanyi..."
                data-testid="musik-search-input"
                className="w-full glass-input rounded-2xl pl-10 pr-8 py-2 text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8e9cb4] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              data-testid="musik-search-btn"
              className="min-h-[38px] px-4 rounded-xl glass-btn-primary text-xs font-semibold shrink-0"
            >
              Cari
            </button>
          </form>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto mt-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'trending-id', label: 'Trending ID', icon: Flame },
            { id: 'trending-global', label: 'Global', icon: Flame },
            { id: 'genre-pop', label: 'Pop Viral ID', icon: Flame },
            { id: 'genre-kpop', label: 'K-Pop', icon: Flame },
            { id: 'genre-jpop', label: 'Anime / J-Pop', icon: Flame },
            { id: 'genre-lofi', label: 'Lo-Fi', icon: ListMusic },
            { id: 'search', label: 'Hasil Cari', icon: Search },
            { id: 'playlists', label: `Playlist (${playlists.length})`, icon: ListMusic },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  const id = tab.id as typeof view;
                  setView(id);
                  if (id === 'trending-id' && !trendingId.length) void fetchTrending('id');
                  else if (id === 'trending-global' && !trendingGlobal.length) void fetchTrending('global');
                  else if (id in GENRE_QUERIES && !genreCache[id]?.length) void handleSearch(GENRE_QUERIES[id], id);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  active ? 'glass-btn-primary' : 'glass-btn-secondary'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={refreshActiveView}
            aria-label="Segarkan tangga lagu"
            title="Segarkan daftar lagu terbaru"
            className="ml-auto p-2 rounded-xl glass-btn-secondary shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 sm:px-5 lg:px-8 py-5 pb-32">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Embedded Full-Song Player (NO backdrop-filter, NO transform, NO clipped rounded overflow) */}
          {(ytLoading || ytVideoId || ytError) && (
            <section className="max-w-3xl mx-auto bg-[#101624] border border-white/[0.12] rounded-2xl">
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08]">
                <div className="min-w-0 text-xs">
                  <span className="font-semibold text-white truncate block">
                    {currentTrack ? `Putar Penuh: ${currentTrack.title} — ${currentTrack.artist}` : 'Pemutar Penuh'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const idx = queue.findIndex((t) => t.id === currentTrack?.id);
                      if (idx !== -1 && queue.length > 1) {
                        const prev = queue[(idx - 1 + queue.length) % queue.length];
                        void playFullViaYouTube(prev, queue);
                      }
                    }}
                    aria-label="Lagu penuh sebelumnya"
                    className="p-1.5 rounded-lg glass-btn-secondary"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = queue.findIndex((t) => t.id === currentTrack?.id);
                      if (idx !== -1 && queue.length > 1) {
                        const next = shuffle
                          ? queue.filter((t) => t.id !== currentTrack?.id)[Math.floor(Math.random() * (queue.length - 1))]
                          : queue[(idx + 1) % queue.length];
                        if (next) void playFullViaYouTube(next, queue);
                      }
                    }}
                    aria-label="Lagu penuh berikutnya"
                    className="p-1.5 rounded-lg glass-btn-secondary"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setYtVideoId(null);
                      setYtError(null);
                      setIsPlaying(false);
                    }}
                    className="p-1.5 rounded-lg glass-btn-secondary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {ytLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#9aa7bc]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#4fd1a2]" />
                  Menyiapkan pemutar lagu penuh tanpa iklan pelacak...
                </div>
              ) : ytError ? (
                <div className="p-6 text-center text-xs text-[#f5b4bc]">{ytError}</div>
              ) : ytVideoId ? (
                <div className="relative w-full aspect-video bg-black">
                  <iframe
                    key={ytVideoId}
                    src={buildYouTubeEmbedUrl(ytVideoId, true, 'nocookie', appOrigin)}
                    title={currentTrack?.title || 'Pemutar Musik'}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="block w-full h-full border-0"
                  />
                </div>
              ) : null}
            </section>
          )}

          {/* Custom Playlist Controls */}
          {view === 'playlists' && (
            <section className="glass-panel rounded-2xl p-4 space-y-3">
              <form onSubmit={handleCreatePlaylist} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Nama playlist baru (misal: Santai Malam)"
                  className="flex-1 min-w-[200px] glass-input rounded-xl px-3.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-4 rounded-xl glass-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Buat Playlist
                </button>
              </form>

              {playlists.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {playlists.map((pl) => (
                    <div key={pl.id} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setActivePlaylistId(pl.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                          activePlaylist?.id === pl.id ? 'glass-btn-primary' : 'glass-btn-secondary'
                        }`}
                      >
                        {pl.name} ({pl.tracks.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = playlists.filter((p) => p.id !== pl.id);
                          savePlaylists(next);
                          if (activePlaylistId === pl.id) setActivePlaylistId(next[0]?.id || null);
                        }}
                        aria-label={`Hapus playlist ${pl.name}`}
                        className="p-1.5 rounded-lg text-[#ee7784] hover:bg-white/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Track List */}
          {loading && view !== 'playlists' ? (
            <div className="space-y-2.5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="glass-panel rounded-2xl p-3 flex items-center gap-3">
                  <div className="skeleton-bar w-12 h-12 rounded-xl shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton-bar h-3.5 w-1/2 rounded" />
                    <div className="skeleton-bar h-2.5 w-1/3 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : error && view !== 'playlists' ? (
            <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm text-[#f5b4bc]">{error}</p>
              <button
                type="button"
                onClick={() =>
                  view === 'search' ? void handleSearch(query) : void fetchTrending(view === 'trending-global' ? 'global' : 'id')
                }
                className="px-5 py-2 rounded-xl glass-btn-secondary text-xs font-semibold"
              >
                Muat Ulang
              </button>
            </div>
          ) : displayedTracks.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[#9aa7bc]">
              {view === 'playlists'
                ? 'Belum ada lagu di playlist ini. Cari lagu atau pilih dari Trending lalu tekan tombol +.'
                : 'Ketik judul lagu atau nama penyanyi di kotak pencarian atas.'}
            </div>
          ) : (
            <section className="space-y-2" data-testid="musik-track-list">
              <div className="flex items-center justify-between text-xs text-[#8f9eb6] px-1">
                <span>
                  {view === 'trending-id'
                    ? 'Tangga Lagu Trending Indonesia'
                    : view === 'trending-global'
                      ? 'Tangga Lagu Trending Global'
                      : view === 'genre-pop'
                        ? 'Pop Viral Indonesia'
                        : view === 'genre-kpop'
                          ? 'K-Pop Hits Terbaru'
                          : view === 'genre-jpop'
                            ? 'Anime & J-Pop'
                            : view === 'genre-lofi'
                              ? 'Lo-Fi Santai & Fokus'
                              : view === 'search'
                                ? `Hasil Pencarian (${displayedTracks.length})`
                                : activePlaylist?.name || 'Playlist'}
                </span>
                <span className="font-mono">{displayedTracks.length} lagu</span>
              </div>

              <div className="divide-y divide-white/[0.06] glass-panel rounded-2xl overflow-hidden">
                {displayedTracks.map((track, idx) => {
                  const active = currentTrack?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`px-3 sm:px-4 py-2.5 flex items-center gap-3 transition-colors ${
                        active ? 'bg-[#4fd1a2]/10' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="w-5 text-[11px] font-mono text-[#7f8ea6] text-center shrink-0">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => playTrack(track, displayedTracks)}
                        className="relative w-12 h-12 rounded-xl overflow-hidden bg-black/50 shrink-0 group"
                      >
                        {track.coverUrl ? (
                          <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#9aa7bc]">
                            <ListMusic className="w-5 h-5" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play className="w-4 h-4 fill-white text-white ml-0.5" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => playTrack(track, displayedTracks)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className={`text-sm font-semibold truncate ${active ? 'text-[#6ee7b7]' : 'text-white'}`}>
                          {track.title}
                        </div>
                        <div className="text-xs text-[#9aa7bc] truncate">
                          {track.artist}
                          {track.album ? ` · ${track.album}` : ''}
                        </div>
                      </button>

                      <span className="hidden sm:inline text-[11px] font-mono text-[#7f8ea6] shrink-0">
                        {formatSec(track.durationSec)}
                      </span>

                      <button
                        type="button"
                        onClick={() => void playFullViaYouTube(track, displayedTracks)}
                        title="Putar lagu penuh (YouTube)"
                        className="px-2.5 py-1.5 rounded-lg glass-btn-secondary text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
                      >
                        <Video className="w-3.5 h-3.5 text-[#ff5b69]" />
                        <span className="hidden md:inline">Penuh</span>
                      </button>

                      {view === 'playlists' && activePlaylist ? (
                        <button
                          type="button"
                          onClick={() => handleRemoveTrackFromPlaylist(activePlaylist.id, track.id)}
                          aria-label="Hapus dari playlist"
                          className="p-2 rounded-lg glass-btn-secondary text-[#ee7784] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPickerTrack(track)}
                          aria-label="Tambahkan ke playlist"
                          className="p-2 rounded-lg glass-btn-secondary shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Add-to-Playlist Picker Modal */}
      {pickerTrack && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setPickerTrack(null)} />
          <div className="relative z-10 w-full max-w-sm glass-panel-sharp rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm text-white">Simpan ke Playlist</h3>
                <p className="text-xs text-[#9aa7bc] truncate">{pickerTrack.title} — {pickerTrack.artist}</p>
              </div>
              <button type="button" onClick={() => setPickerTrack(null)} className="p-1 text-[#9aa7bc] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {playlists.length === 0 ? (
                <p className="text-xs text-[#9aa7bc]">Belum ada playlist. Buat baru di bawah ini:</p>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => handleAddTrackToPlaylist(pl.id, pickerTrack)}
                    className="w-full px-3.5 py-2.5 rounded-xl glass-btn-secondary text-xs font-semibold flex items-center justify-between"
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="font-mono text-[#7fb0ee]">{pl.tracks.length}</span>
                  </button>
                ))
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = newPlaylistName.trim();
                if (!name) return;
                const pl: CustomPlaylist = {
                  id: `pl-${Date.now()}`,
                  name,
                  tracks: [pickerTrack],
                  createdAt: Date.now(),
                };
                savePlaylists([pl, ...playlists]);
                setNewPlaylistName('');
                setPickerTrack(null);
              }}
              className="flex gap-2 pt-2 border-t border-white/10"
            >
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Buat playlist baru..."
                className="flex-1 glass-input rounded-xl px-3 py-2 text-xs"
              />
              <button type="submit" className="px-3.5 py-2 rounded-xl glass-btn-primary text-xs font-semibold">
                Simpan
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Persistent Bottom Mini Player Bar */}
      {currentTrack && (
        <footer className="shrink-0 bg-[#0d1320]/98 border-t border-white/[0.12] px-3 sm:px-5 py-2.5 pb-safe z-30">
          <div className="max-w-6xl mx-auto flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl overflow-hidden bg-black/50 shrink-0">
              {currentTrack.coverUrl && (
                <img src={currentTrack.coverUrl} alt={currentTrack.title} className="w-full h-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-sm font-semibold text-white truncate">{currentTrack.title}</div>
              <div className="text-[11px] text-[#9aa7bc] truncate">{currentTrack.artist}</div>
              {!ytVideoId && audioDuration > 0 && (
                <div className="mt-1 flex items-center gap-2">
                  <div className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#4fd1a2]"
                      style={{ width: `${Math.min(100, (audioProgress / audioDuration) * 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-[#7f8ea6]">
                    {formatSec(audioProgress)} / {formatSec(audioDuration)}
                  </span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShuffle((s) => !s)}
                aria-label="Acak"
                className={`hidden sm:flex p-2 rounded-lg ${shuffle ? 'text-[#4fd1a2]' : 'text-[#8f9eb6] hover:text-white'}`}
              >
                <Shuffle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleSkip('prev')}
                aria-label="Lagu sebelumnya"
                className="p-2 rounded-lg text-[#dce5f3] hover:bg-white/10"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Jeda' : 'Putar'}
                className="w-10 h-10 rounded-full glass-btn-primary flex items-center justify-center"
              >
                {isPlaying && !ytVideoId ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => handleSkip('next')}
                aria-label="Lagu berikutnya"
                className="p-2 rounded-lg text-[#dce5f3] hover:bg-white/10"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRepeat((r) => !r)}
                aria-label="Ulangi"
                className={`hidden sm:flex p-2 rounded-lg ${repeat ? 'text-[#4fd1a2]' : 'text-[#8f9eb6] hover:text-white'}`}
              >
                <Repeat className="w-4 h-4" />
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

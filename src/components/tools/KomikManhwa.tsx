import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Globe,
  History,
  Languages,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AiConfigState } from '../../types';
import type { MangaChapterItem, MangaItem } from '../../utils/mediaServices';

interface KomikManhwaProps {
  onBack: () => void;
  aiConfig: AiConfigState;
}

const BOOKMARKS_KEY = 'xztools_manga_bookmarks_v1';
const HISTORY_KEY = 'xztools_manga_history_v1';
const AGE_KEY = 'xztools_manga_age_v1';

interface MangaHistoryEntry {
  manga: MangaItem;
  chapterId: string;
  chapterLabel: string;
  updatedAt: number;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function KomikManhwa({ onBack, aiConfig }: KomikManhwaProps) {
  const [userAge, setUserAge] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(AGE_KEY);
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 5 && n <= 120 ? Math.floor(n) : null;
    } catch {
      return null;
    }
  });
  const [ageDraft, setAgeDraft] = useState<string>(() => {
    try {
      return localStorage.getItem(AGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [ageError, setAgeError] = useState<string | null>(null);
  const [showAgeModal, setShowAgeModal] = useState(false);

  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [comicType, setComicType] = useState<'all' | 'manga' | 'manhwa' | 'manhua'>('all');
  const [sortBy, setSortBy] = useState<'popular' | 'latest' | 'rating'>('popular');
  const [lang, setLang] = useState<'id' | 'en'>('id');
  const [autoTranslate, setAutoTranslate] = useState(true);

  const [items, setItems] = useState<MangaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedManga, setSelectedManga] = useState<MangaItem | null>(null);
  const [translatedDesc, setTranslatedDesc] = useState<string | null>(null);
  const [translatingDesc, setTranslatingDesc] = useState(false);
  const [chapters, setChapters] = useState<MangaChapterItem[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [chaptersFallbackUsed, setChaptersFallbackUsed] = useState(false);

  const [activeChapter, setActiveChapter] = useState<MangaChapterItem | null>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [pagesLoading, setPagesLoading] = useState(false);
  const [pagesError, setPagesError] = useState<string | null>(null);
  const [readerMode, setReaderMode] = useState<'webtoon' | 'page'>('webtoon');
  const [pageIndex, setPageIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [quality, setQuality] = useState<'dataSaver' | 'data'>('dataSaver');

  const [showPanel, setShowPanel] = useState<'none' | 'bookmarks' | 'history' | 'translate'>('none');
  const [bookmarks, setBookmarks] = useState<MangaItem[]>(() => readJsonStorage(BOOKMARKS_KEY, []));
  const [history, setHistory] = useState<MangaHistoryEntry[]>(() => readJsonStorage(HISTORY_KEY, []));

  // Dialog translator drawer state
  const [dialogInput, setDialogInput] = useState('');
  const [dialogOutput, setDialogOutput] = useState('');
  const [dialogLoading, setDialogLoading] = useState(false);
  const [dialogSrcLang, setDialogSrcLang] = useState<'auto' | 'en' | 'ja' | 'ko' | 'zh' | 'id'>('auto');
  const [dialogProvider, setDialogProvider] = useState('');

  const readerScrollRef = useRef<HTMLDivElement | null>(null);

  const saveBookmarks = (next: MangaItem[]) => {
    setBookmarks(next);
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota
    }
  };

  const toggleBookmark = (manga: MangaItem) => {
    const exists = bookmarks.some((b) => b.id === manga.id);
    if (exists) saveBookmarks(bookmarks.filter((b) => b.id !== manga.id));
    else saveBookmarks([manga, ...bookmarks].slice(0, 60));
  };

  const pushHistory = useCallback((manga: MangaItem, chapter: MangaChapterItem) => {
    setHistory((prev) => {
      const next: MangaHistoryEntry[] = [
        {
          manga,
          chapterId: chapter.id,
          chapterLabel: chapter.chapter !== '-' ? `Ch. ${chapter.chapter}` : chapter.title || 'Chapter',
          updatedAt: Date.now(),
        },
        ...prev.filter((h) => h.manga.id !== manga.id),
      ].slice(0, 40);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const fetchCatalog = useCallback(
    async (opts: { q: string; type: string; sort: string; targetLang: 'id' | 'en'; nextOffset: number; append: boolean; age: number }) => {
      if (opts.append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          q: opts.q,
          type: opts.type,
          sort: opts.sort,
          lang: opts.targetLang,
          offset: String(opts.nextOffset),
          limit: '24',
          maxAge: String(opts.age),
        });
        const resp = await fetch(`/api/manga/search?${params.toString()}`);
        const json = (await resp.json().catch(() => ({}))) as {
          items?: MangaItem[];
          total?: number;
          error?: string;
        };
        if (!resp.ok || !Array.isArray(json.items)) {
          if (!opts.append) setItems([]);
          setError(json.error || 'Gagal memuat katalog komik & manhwa.');
          return;
        }
        setTotal(Number(json.total || 0));
        setOffset(opts.nextOffset);
        setItems((prev) => {
          if (!opts.append) return json.items || [];
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...(json.items || []).filter((it) => !seen.has(it.id))];
        });
      } catch {
        if (!opts.append) setItems([]);
        setError('Koneksi ke katalog komik terputus. Coba muat ulang.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    if (userAge === null) return;
    void fetchCatalog({
      q: submittedQuery,
      type: comicType,
      sort: sortBy,
      targetLang: lang,
      nextOffset: 0,
      append: false,
      age: userAge,
    });
  }, [submittedQuery, comicType, sortBy, lang, userAge, fetchCatalog]);

  const translateText = useCallback(
    async (text: string, target: 'id' | 'en', src: 'auto' | 'en' | 'id' | 'ja' | 'ko' | 'zh' = 'auto') => {
      try {
        const resp = await fetch('/api/manga/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, targetLang: target, sourceLang: src }),
        });
        const json = (await resp.json().catch(() => ({}))) as { translated?: string; provider?: string };
        if (resp.ok && json.translated && json.provider !== 'fallback-original') {
          return { translated: json.translated, provider: json.provider || 'free' };
        }
      } catch {
        // Retry directly from user's own IP below
      }
      try {
        const gtUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(src)}&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text.slice(0, 1800))}`;
        const direct = await fetch(gtUrl);
        if (direct.ok) {
          const data = (await direct.json()) as unknown;
          if (Array.isArray(data) && Array.isArray(data[0])) {
            const out = (data[0] as unknown[])
              .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
              .join('')
              .trim();
            if (out) return { translated: out, provider: 'google-direct' };
          }
        }
      } catch {
        // Return original safely
      }
      return { translated: text, provider: 'fallback' };
    },
    []
  );

  const openMangaDetail = useCallback(
    async (manga: MangaItem) => {
      setSelectedManga(manga);
      setActiveChapter(null);
      setPages([]);
      setTranslatedDesc(null);
      setChaptersLoading(true);
      setChaptersFallbackUsed(false);

      if (autoTranslate && manga.description && manga.descriptionLang !== lang) {
        setTranslatingDesc(true);
        void translateText(manga.description.slice(0, 1200), lang, 'auto')
          .then((res) => setTranslatedDesc(res.translated))
          .finally(() => setTranslatingDesc(false));
      }

      try {
        const ageQuery = userAge !== null ? `&maxAge=${userAge}` : '';
        const resp = await fetch(`/api/manga/${encodeURIComponent(manga.id)}/chapters?lang=${lang}${ageQuery}`);
        const json = (await resp.json().catch(() => ({}))) as {
          chapters?: MangaChapterItem[];
          fallbackUsed?: boolean;
          usedFallback?: boolean;
        };
        setChapters(Array.isArray(json.chapters) ? json.chapters : []);
        setChaptersFallbackUsed(Boolean(json.fallbackUsed || json.usedFallback));
      } catch {
        setChapters([]);
      } finally {
        setChaptersLoading(false);
      }
    },
    [autoTranslate, lang, translateText, userAge]
  );

  // Re-translate synopsis if user switches language or autoTranslate while viewing detail
  useEffect(() => {
    if (!selectedManga || !selectedManga.description) return;
    if (!autoTranslate || selectedManga.descriptionLang === lang) {
      setTranslatedDesc(null);
      return;
    }
    let active = true;
    setTranslatingDesc(true);
    void translateText(selectedManga.description.slice(0, 1200), lang, 'auto')
      .then((res) => {
        if (active) setTranslatedDesc(res.translated);
      })
      .finally(() => {
        if (active) setTranslatingDesc(false);
      });
    return () => {
      active = false;
    };
  }, [lang, autoTranslate, selectedManga, translateText]);

  const openChapter = useCallback(
    async (manga: MangaItem, chapter: MangaChapterItem, targetQuality: 'dataSaver' | 'data' = quality) => {
      setActiveChapter(chapter);
      setPagesLoading(true);
      setPagesError(null);
      setPageIndex(0);
      setPages([]);
      pushHistory(manga, chapter);
      try {
        const resp = await fetch(`/api/manga/chapter/${encodeURIComponent(chapter.id)}?quality=${targetQuality}`);
        const json = (await resp.json().catch(() => ({}))) as { pages?: string[]; error?: string };
        if (!resp.ok || !Array.isArray(json.pages) || !json.pages.length) {
          setPagesError(json.error || 'Halaman chapter gagal dimuat.');
          return;
        }
        setPages(json.pages);
        readerScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      } catch {
        setPagesError('Koneksi gagal saat memuat halaman komik.');
      } finally {
        setPagesLoading(false);
      }
    },
    [pushHistory, quality]
  );

  const chapterIndex = useMemo(() => {
    if (!activeChapter) return -1;
    return chapters.findIndex((c) => c.id === activeChapter.id);
  }, [activeChapter, chapters]);

  const goAdjacentChapter = (dir: 'prev' | 'next') => {
    if (!selectedManga || chapterIndex === -1) return;
    // Chapters are sorted descending (newest first), so "next" chapter is index - 1
    const targetIdx = dir === 'next' ? chapterIndex - 1 : chapterIndex + 1;
    if (targetIdx < 0 || targetIdx >= chapters.length) return;
    void openChapter(selectedManga, chapters[targetIdx]);
  };

  const handleTranslateDialog = async () => {
    const clean = dialogInput.trim();
    if (!clean) return;
    setDialogLoading(true);
    setDialogProvider('');
    try {
      const res = await translateText(clean, lang, dialogSrcLang);
      setDialogOutput(res.translated);
      setDialogProvider(
        res.provider === 'google-free' || res.provider === 'google-direct'
          ? 'Terjemahan Otomatis'
          : res.provider === 'fallback'
            ? 'Teks Asli (Offline)'
            : 'MyMemory Fallback'
      );
    } finally {
      setDialogLoading(false);
    }
  };

  const handleAiTranslateDialog = async () => {
    const clean = dialogInput.trim();
    const gKey = (aiConfig.externalKeys.gemini || '').trim();
    if (!clean || !gKey) return;
    setDialogLoading(true);
    setDialogProvider('');
    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          sessionApiKey: gKey,
          message: `Terjemahkan dialog komik/manhwa berikut ke ${
            lang === 'id' ? 'Bahasa Indonesia yang natural seperti scanlation lokal' : 'natural English manga dialogue'
          }. Balas HANYA hasil terjemahan:\n\n${clean}`,
          history: [],
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { reply?: string };
      if (resp.ok && json.reply) {
        setDialogOutput(json.reply);
        setDialogProvider('Gemini AI');
      } else {
        const res = await translateText(clean, lang, dialogSrcLang);
        setDialogOutput(res.translated);
        setDialogProvider('Terjemahan Otomatis');
      }
    } finally {
      setDialogLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowPanel('none');
    setSelectedManga(null);
    setActiveChapter(null);
    setSubmittedQuery(query.trim());
  };

  const isBookmarked = selectedManga ? bookmarks.some((b) => b.id === selectedManga.id) : false;
  const hasGeminiKey = Boolean((aiConfig.externalKeys.gemini || '').trim());

  const typeBadge = (t: MangaItem['type']) => {
    if (t === 'manhwa') return { label: 'MANHWA', cls: 'bg-[#2563eb]/25 text-[#93c5fd] border-[#60a5fa]/30' };
    if (t === 'manhua') return { label: 'MANHUA', cls: 'bg-[#d97706]/25 text-[#fcd34d] border-[#fbbf24]/30' };
    if (t === 'manga') return { label: 'MANGA', cls: 'bg-[#e11d48]/25 text-[#fda4af] border-[#fb7185]/30' };
    return { label: 'KOMIK', cls: 'bg-white/10 text-[#dce5f3] border-white/15' };
  };

  const handleConfirmAge = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Math.floor(Number(ageDraft.trim()));
    if (!Number.isFinite(n) || n < 5 || n > 120) {
      setAgeError('Masukkan angka usia yang valid (5 - 120 tahun).');
      return;
    }
    setAgeError(null);
    setUserAge(n);
    setShowAgeModal(false);
    try {
      localStorage.setItem(AGE_KEY, String(n));
    } catch {
      // Ignore storage error
    }
  };

  const ageTierLabel = (age: number) => {
    if (age < 13) return 'Aman (<13)';
    if (age < 18) return 'Remaja (13–17)';
    return 'Dewasa (18+)';
  };

  if (userAge === null || showAgeModal) {
    return (
      <div
        className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col items-center justify-center bg-[#090d15] text-[#f2f6fc] p-4"
        data-testid="komik-age-gate"
      >
        <div className="w-full max-w-md glass-panel-sharp rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#7fb0ee]/20 border border-[#7fb0ee]/35 flex items-center justify-center text-[#93c5fd] shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg text-white">Verifikasi Usia Pembaca</h2>
                <p className="text-xs text-[#8f9eb6]">Komik &amp; Manhwa · Filter konten otomatis</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (userAge !== null ? setShowAgeModal(false) : onBack())}
              aria-label="Kembali"
              className="p-2 rounded-xl glass-btn-secondary shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs leading-relaxed text-[#cbd5e1]">
            Masukkan usia Anda dalam angka sebelum membuka katalog. Sistem otomatis menyesuaikan daftar komik &amp; manhwa agar sesuai batas usia Anda (bisa diubah kapan saja).
          </p>

          <form onSubmit={handleConfirmAge} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="komik-age-input" className="text-xs font-semibold text-[#dce5f3] block">
                Usia Anda (Tahun)
              </label>
              <input
                id="komik-age-input"
                type="number"
                inputMode="numeric"
                min={5}
                max={120}
                value={ageDraft}
                onChange={(e) => {
                  setAgeDraft(e.target.value);
                  setAgeError(null);
                }}
                placeholder="Contoh: 17"
                data-testid="komik-age-input"
                className="w-full glass-input rounded-2xl px-4 py-3 text-base font-mono text-white"
                autoFocus
              />
              {ageError && <p className="text-xs text-[#fda4af]">{ageError}</p>}
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <div className="neu-well rounded-xl p-2.5 text-center">
                <div className="font-mono font-bold text-[#4fd1a2]">&lt; 13</div>
                <div className="text-[#8f9eb6] mt-0.5">Aman Semua</div>
              </div>
              <div className="neu-well rounded-xl p-2.5 text-center">
                <div className="font-mono font-bold text-[#7fb0ee]">13 – 17</div>
                <div className="text-[#8f9eb6] mt-0.5">Remaja</div>
              </div>
              <div className="neu-well rounded-xl p-2.5 text-center">
                <div className="font-mono font-bold text-[#fbbf24]">18+</div>
                <div className="text-[#8f9eb6] mt-0.5">Semua Rating</div>
              </div>
            </div>

            <button
              type="submit"
              data-testid="komik-age-submit"
              className="w-full min-h-[46px] rounded-2xl glass-btn-primary text-sm font-bold"
            >
              Masuk ke Katalog Komik
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-[#090d15] text-[#f2f6fc]"
      data-testid="komik-fullscreen"
    >
      {/* Top Bar */}
      <header className="shrink-0 bg-[#0d1320]/95 border-b border-white/[0.08] px-3 sm:px-5 py-2.5 pt-safe z-20">
        <div className="max-w-7xl mx-auto flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              if (activeChapter) {
                setActiveChapter(null);
                setPages([]);
              } else if (selectedManga) {
                setSelectedManga(null);
              } else {
                onBack();
              }
            }}
            aria-label="Kembali"
            data-testid="komik-back-btn"
            className="min-w-[40px] min-h-[40px] rounded-xl glass-btn-secondary flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="hidden md:flex items-center gap-2 shrink-0 pr-1">
            <div className="w-8 h-8 rounded-xl bg-[#7fb0ee]/20 border border-[#7fb0ee]/35 flex items-center justify-center text-[#93c5fd]">
              <BookOpen className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-sm tracking-tight text-white">
              Komik &amp; Manhwa
            </span>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex-1 flex items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#7f8ea6] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari manga, manhwa, manhua (Solo Leveling, One Piece...)"
                data-testid="komik-search-input"
                className="w-full glass-input rounded-2xl pl-10 pr-8 py-2 text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSubmittedQuery('');
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8e9cb4] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              data-testid="komik-search-btn"
              className="min-h-[38px] px-3.5 rounded-xl glass-btn-primary text-xs font-semibold shrink-0 hidden sm:inline-flex items-center"
            >
              Cari
            </button>
          </form>

          {/* Language Switcher ID / EN */}
          <div
            className="inline-flex rounded-xl border border-white/12 bg-white/[0.04] p-0.5 shrink-0"
            data-testid="komik-lang-switch"
          >
            <button
              type="button"
              onClick={() => setLang('id')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                lang === 'id' ? 'bg-white text-[#0b0f17]' : 'text-[#9aa7bc] hover:text-white'
              }`}
            >
              ID
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                lang === 'en' ? 'bg-white text-[#0b0f17]' : 'text-[#9aa7bc] hover:text-white'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowPanel((p) => (p === 'translate' ? 'none' : 'translate'))}
            aria-label="Penerjemah dialog"
            title="Terjemahkan Dialog"
            data-testid="komik-translate-btn"
            className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center shrink-0 ${
              showPanel === 'translate' ? 'glass-btn-primary' : 'glass-btn-secondary'
            }`}
          >
            <Languages className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowPanel((p) => (p === 'bookmarks' ? 'none' : 'bookmarks'))}
            aria-label="Bookmark"
            className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center shrink-0 ${
              showPanel === 'bookmarks' ? 'glass-btn-primary' : 'glass-btn-secondary'
            }`}
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowPanel((p) => (p === 'history' ? 'none' : 'history'))}
            aria-label="Riwayat baca"
            className={`hidden sm:flex min-w-[38px] min-h-[38px] rounded-xl items-center justify-center shrink-0 ${
              showPanel === 'history' ? 'glass-btn-primary' : 'glass-btn-secondary'
            }`}
          >
            <History className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-filter row (only in browse mode) */}
        {!selectedManga && !activeChapter && (
          <div className="max-w-7xl mx-auto mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'manga', label: 'Manga' },
                { id: 'manhwa', label: 'Manhwa' },
                { id: 'manhua', label: 'Manhua' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setComicType(t.id as typeof comicType)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap ${
                    comicType === t.id ? 'glass-btn-primary' : 'glass-btn-secondary'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setAgeDraft(String(userAge));
                  setShowAgeModal(true);
                }}
                title="Ubah usia pembaca"
                data-testid="komik-age-badge"
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/12 text-[#dce5f3] font-mono hover:bg-white/[0.12]"
              >
                {userAge} th · {ageTierLabel(userAge)}
              </button>

              <button
                type="button"
                onClick={() => setAutoTranslate((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border inline-flex items-center gap-1.5 font-medium transition-colors ${
                  autoTranslate
                    ? 'bg-[#4fd1a2]/15 border-[#4fd1a2]/40 text-[#6ee7b7]'
                    : 'bg-white/[0.04] border-white/10 text-[#9aa7bc]'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>Auto-Translate: {autoTranslate ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void fetchCatalog({
                    q: submittedQuery,
                    type: comicType,
                    sort: sortBy,
                    targetLang: lang,
                    nextOffset: 0,
                    append: false,
                    age: userAge,
                  })
                }
                aria-label="Muat ulang katalog"
                title="Segarkan katalog terbaru"
                className="p-1.5 rounded-lg glass-btn-secondary"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="glass-input rounded-lg px-2 py-1 text-[11px] bg-[#0b0f17] text-white"
              >
                <option value="popular">Populer</option>
                <option value="latest">Terbaru</option>
                <option value="rating">Rating</option>
              </select>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto overscroll-contain relative" ref={readerScrollRef}>
        {/* Slide-over Translator / Bookmarks / History Drawer */}
        {showPanel !== 'none' && (
          <div className="sticky top-0 z-30 bg-[#0d1424]/98 border-b border-white/12 px-4 sm:px-6 py-4 shadow-2xl">
            <div className="max-w-4xl mx-auto space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-white flex items-center gap-2">
                  {showPanel === 'translate' && (
                    <>
                      <Languages className="w-4 h-4 text-[#4fd1a2]" />
                      Terjemah Dialog Komik Otomatis ({lang === 'id' ? '→ Bahasa Indonesia' : '→ English'})
                    </>
                  )}
                  {showPanel === 'bookmarks' && (
                    <>
                      <Bookmark className="w-4 h-4 text-[#7fb0ee]" />
                      Komik Tersimpan ({bookmarks.length})
                    </>
                  )}
                  {showPanel === 'history' && (
                    <>
                      <History className="w-4 h-4 text-[#7fb0ee]" />
                      Riwayat Baca ({history.length})
                    </>
                  )}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPanel('none')}
                  className="p-1.5 rounded-lg glass-btn-secondary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {showPanel === 'translate' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#9aa7bc]">
                      <span>Teks Dialog Asli</span>
                      <select
                        value={dialogSrcLang}
                        onChange={(e) => setDialogSrcLang(e.target.value as typeof dialogSrcLang)}
                        className="glass-input rounded-lg px-2 py-0.5 text-[11px] bg-[#0b0f17] text-white"
                      >
                        <option value="auto">Deteksi Otomatis</option>
                        <option value="en">Inggris (EN)</option>
                        <option value="ja">Jepang (JA)</option>
                        <option value="ko">Korea (KO)</option>
                        <option value="zh">Mandarin (ZH)</option>
                        <option value="id">Indonesia (ID)</option>
                      </select>
                    </div>
                    <textarea
                      rows={3}
                      value={dialogInput}
                      onChange={(e) => setDialogInput(e.target.value)}
                      placeholder="Tempel teks balon dialog komik di sini..."
                      className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleTranslateDialog()}
                        disabled={dialogLoading || !dialogInput.trim()}
                        className="min-h-[34px] px-3.5 rounded-xl glass-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {dialogLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
                        Terjemahkan Gratis
                      </button>
                      {hasGeminiKey && (
                        <button
                          type="button"
                          onClick={() => void handleAiTranslateDialog()}
                          disabled={dialogLoading || !dialogInput.trim()}
                          className="min-h-[34px] px-3 rounded-xl glass-btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#7fb0ee]" />
                          Gaya AI (Gemini)
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#9aa7bc]">
                      <span>Hasil ({lang.toUpperCase()})</span>
                      {dialogProvider && <span className="font-mono text-[#4fd1a2]">{dialogProvider}</span>}
                    </div>
                    <div className="min-h-[82px] rounded-xl neu-well p-3 text-xs leading-relaxed text-white whitespace-pre-wrap">
                      {dialogOutput || 'Hasil terjemahan instan akan muncul di sini tanpa perlu API key.'}
                    </div>
                  </div>
                </div>
              )}

              {showPanel === 'bookmarks' && (
                bookmarks.length === 0 ? (
                  <p className="text-xs text-[#9aa7bc]">Belum ada komik disimpan. Tekan tombol Simpan pada detail komik.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                    {bookmarks.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setShowPanel('none');
                          void openMangaDetail(b);
                        }}
                        className="text-left rounded-xl overflow-hidden glass-card-interactive"
                      >
                        <div className="aspect-[3/4] bg-black/50">
                          {b.coverUrl && <img src={b.coverUrl} alt={b.title} className="w-full h-full object-cover" />}
                        </div>
                        <div className="p-2 text-[11px] font-semibold line-clamp-2 text-white">{b.title}</div>
                      </button>
                    ))}
                  </div>
                )
              )}

              {showPanel === 'history' && (
                history.length === 0 ? (
                  <p className="text-xs text-[#9aa7bc]">Belum ada riwayat bacaan.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {history.map((h) => (
                      <button
                        key={`${h.manga.id}-${h.chapterId}`}
                        type="button"
                        onClick={() => {
                          setShowPanel('none');
                          void openMangaDetail(h.manga);
                        }}
                        className="flex items-center gap-3 p-2 rounded-xl glass-card-interactive text-left"
                      >
                        <div className="w-10 h-14 rounded-lg bg-black/50 overflow-hidden shrink-0">
                          {h.manga.coverUrl && (
                            <img src={h.manga.coverUrl} alt={h.manga.title} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{h.manga.title}</div>
                          <div className="text-[11px] text-[#7fb0ee] font-mono">{h.chapterLabel}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        )}

        {/* READER VIEW */}
        {activeChapter && selectedManga ? (
          <div className="pb-16">
            {/* Reader Controls */}
            <div className="sticky top-0 z-20 bg-[#0b101b]/95 border-b border-white/[0.08] px-3 py-2">
              <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{selectedManga.title}</div>
                  <div className="text-[11px] text-[#9aa7bc] font-mono">
                    Ch. {activeChapter.chapter} · {activeChapter.language.toUpperCase()}
                    {activeChapter.isFallbackLang ? ' (Fallback → Auto-Translate)' : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setReaderMode((m) => (m === 'webtoon' ? 'page' : 'webtoon'))}
                    className="px-2.5 py-1.5 rounded-lg glass-btn-secondary inline-flex items-center gap-1"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    <span>{readerMode === 'webtoon' ? 'Webtoon' : 'Halaman'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(60, z - 15))}
                    className="p-1.5 rounded-lg glass-btn-secondary"
                    aria-label="Perkecil"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono w-10 text-center text-[11px]">{zoom}%</span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(160, z + 15))}
                    className="p-1.5 rounded-lg glass-btn-secondary"
                    aria-label="Perbesar"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextQ = quality === 'dataSaver' ? 'data' : 'dataSaver';
                      setQuality(nextQ);
                      void openChapter(selectedManga, activeChapter, nextQ);
                    }}
                    className="px-2.5 py-1.5 rounded-lg glass-btn-secondary font-mono text-[10px]"
                  >
                    {quality === 'dataSaver' ? 'Hemat' : 'HD'}
                  </button>
                </div>
              </div>
            </div>

            {pagesLoading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[#9aa7bc]">
                <Loader2 className="w-7 h-7 animate-spin text-[#7fb0ee]" />
                <span>Memuat halaman chapter...</span>
              </div>
            ) : pagesError ? (
              <div className="max-w-lg mx-auto my-12 p-6 glass-panel rounded-2xl text-center space-y-3">
                <p className="text-sm text-[#f5b4bc]">{pagesError}</p>
                <button
                  type="button"
                  onClick={() => void openChapter(selectedManga, activeChapter)}
                  className="px-4 py-2 rounded-xl glass-btn-secondary text-xs font-semibold"
                >
                  Coba Lagi
                </button>
              </div>
            ) : readerMode === 'webtoon' ? (
              <div
                className="mx-auto flex flex-col items-center py-2"
                style={{ maxWidth: `${Math.round((780 * zoom) / 100)}px` }}
              >
                {pages.map((src, idx) => (
                  <img
                    key={src}
                    src={src}
                    alt={`Halaman ${idx + 1}`}
                    loading={idx < 3 ? 'eager' : 'lazy'}
                    className="w-full h-auto block select-none bg-[#101624]"
                  />
                ))}
              </div>
            ) : (
              <div className="max-w-4xl mx-auto px-3 py-4 flex flex-col items-center gap-3">
                <img
                  src={pages[pageIndex]}
                  alt={`Halaman ${pageIndex + 1}`}
                  style={{ width: `${Math.min(100, zoom)}%` }}
                  className="h-auto block rounded-lg bg-[#101624]"
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={pageIndex <= 0}
                    onClick={() => {
                      setPageIndex((i) => Math.max(0, i - 1));
                      readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="px-4 py-2 rounded-xl glass-btn-secondary text-xs font-semibold disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4 inline" /> Sebelumnya
                  </button>
                  <span className="text-xs font-mono text-[#9aa7bc]">
                    {pageIndex + 1} / {pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={pageIndex >= pages.length - 1}
                    onClick={() => {
                      setPageIndex((i) => Math.min(pages.length - 1, i + 1));
                      readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="px-4 py-2 rounded-xl glass-btn-primary text-xs font-semibold disabled:opacity-40"
                  >
                    Berikutnya <ChevronRight className="w-4 h-4 inline" />
                  </button>
                </div>
              </div>
            )}

            {/* Prev / Next Chapter */}
            {!pagesLoading && (
              <div className="max-w-2xl mx-auto px-4 pt-6 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={chapterIndex === -1 || chapterIndex >= chapters.length - 1}
                  onClick={() => goAdjacentChapter('prev')}
                  className="px-4 py-2.5 rounded-xl glass-btn-secondary text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" /> Chapter Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={chapterIndex <= 0}
                  onClick={() => goAdjacentChapter('next')}
                  className="px-4 py-2.5 rounded-xl glass-btn-primary text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1.5"
                >
                  Chapter Berikutnya <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ) : selectedManga ? (
          /* DETAIL VIEW */
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
            <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row gap-5">
              <div className="w-36 sm:w-44 shrink-0 mx-auto sm:mx-0">
                <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-black/50 border border-white/10">
                  {selectedManga.coverUrl && (
                    <img
                      src={selectedManga.coverUrl}
                      alt={selectedManga.title}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>
              <div className="flex-1 min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${typeBadge(selectedManga.type).cls}`}>
                    {typeBadge(selectedManga.type).label}
                  </span>
                  <span className="text-[11px] font-mono text-[#9aa7bc] uppercase">
                    {selectedManga.status} {selectedManga.year ? `· ${selectedManga.year}` : ''}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
                  {selectedManga.title}
                </h2>
                {selectedManga.altTitle && (
                  <p className="text-xs text-[#8f9eb6]">{selectedManga.altTitle}</p>
                )}
                <div className="text-xs sm:text-sm leading-relaxed text-[#cbd5e1] whitespace-pre-wrap">
                  {translatingDesc ? (
                    <span className="inline-flex items-center gap-2 text-[#7fb0ee]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Menerjemahkan sinopsis ke {lang === 'id' ? 'Bahasa Indonesia' : 'English'}...
                    </span>
                  ) : (
                    translatedDesc || selectedManga.description || 'Belum ada sinopsis tersedia.'
                  )}
                </div>
                {translatedDesc && (
                  <div className="text-[11px] font-mono text-[#4fd1a2]">
                    Sinopsis otomatis diterjemahkan ke {lang === 'id' ? 'Bahasa Indonesia' : 'English'}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedManga.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-0.5 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-[#cbd5e1]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => toggleBookmark(selectedManga)}
                    className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                      isBookmarked ? 'glass-btn-primary' : 'glass-btn-secondary'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {isBookmarked ? 'Tersimpan' : 'Simpan Komik'}
                  </button>
                  {chapters.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void openChapter(selectedManga, chapters[chapters.length - 1])}
                      className="min-h-[38px] px-4 rounded-xl glass-btn-primary text-xs font-semibold"
                    >
                      Mulai Chapter {chapters[chapters.length - 1].chapter}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-white">
                  Daftar Chapter ({chapters.length})
                </h3>
                {chaptersFallbackUsed && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#fbbf24]/12 border border-[#fbbf24]/30 text-[11px] font-mono text-[#fcd34d]">
                    Bahasa Inggris (Internasional) — scan ID belum tersedia, pakai menu Terjemah Dialog
                  </span>
                )}
              </div>

              {chaptersLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#9aa7bc]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#7fb0ee]" />
                  Memuat daftar chapter...
                </div>
              ) : chapters.length === 0 ? (
                <div className="glass-panel rounded-2xl p-6 text-center text-xs text-[#9aa7bc]">
                  Belum ada chapter tersedia dalam bahasa ID/EN di katalog publik untuk judul ini.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {chapters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => void openChapter(selectedManga, ch)}
                      className="glass-card-interactive rounded-xl px-4 py-3 text-left flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-white truncate">
                          Ch. {ch.chapter} {ch.title ? `— ${ch.title}` : ''}
                        </div>
                        <div className="text-[11px] text-[#8f9eb6] truncate mt-0.5">
                          {ch.scanlationGroup || 'MangaDex'} · {ch.pages} hal.
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          ch.language === 'id'
                            ? 'bg-[#4fd1a2]/20 text-[#6ee7b7]'
                            : 'bg-[#7fb0ee]/20 text-[#93c5fd]'
                        }`}
                      >
                        {ch.language.toUpperCase()}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* BROWSE GRID */
          <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-8 py-5 space-y-5">
            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="glass-panel rounded-2xl overflow-hidden">
                    <div className="skeleton-bar aspect-[3/4] w-full" />
                    <div className="p-2.5 space-y-1.5">
                      <div className="skeleton-bar h-3.5 w-4/5 rounded" />
                      <div className="skeleton-bar h-2.5 w-1/2 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
                <p className="text-sm text-[#f5b4bc]">{error}</p>
                <button
                  type="button"
                  onClick={() =>
                    void fetchCatalog({
                      q: submittedQuery,
                      type: comicType,
                      sort: sortBy,
                      targetLang: lang,
                      nextOffset: 0,
                      append: false,
                      age: userAge,
                    })
                  }
                  className="px-5 py-2.5 rounded-xl glass-btn-secondary text-xs font-semibold"
                >
                  Coba Muat Ulang
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[#9aa7bc]">
                Tidak ada komik ditemukan untuk pencarian ini.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs text-[#8f9eb6]">
                  <span>
                    Menampilkan <strong className="text-white">{items.length}</strong> dari{' '}
                    <span className="font-mono">{total.toLocaleString('id-ID')}</span> judul komik &amp; manhwa
                  </span>
                  <span className="font-mono text-[#4fd1a2]">
                    Bahasa: {lang === 'id' ? 'Indonesia' : 'English'}
                  </span>
                </div>

                <div
                  className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5"
                  data-testid="komik-grid"
                >
                  {items.map((m) => {
                    const badge = typeBadge(m.type);
                    const hasId = m.availableLanguages.includes('id');
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void openMangaDetail(m)}
                        className="glass-card-interactive rounded-2xl overflow-hidden text-left flex flex-col group"
                      >
                        <div className="relative aspect-[3/4] w-full bg-[#101624] overflow-hidden">
                          {m.coverUrl ? (
                            <img
                              src={m.coverUrl}
                              alt={m.title}
                              loading="lazy"
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#7b89a1]">
                              <BookOpen className="w-8 h-8" />
                            </div>
                          )}
                          <span
                            className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-bold border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span
                            className={`absolute top-2 right-2 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                              hasId ? 'bg-[#0b0f17]/85 text-[#6ee7b7]' : 'bg-[#0b0f17]/85 text-[#93c5fd]'
                            }`}
                          >
                            {hasId ? 'ID' : 'EN→ID'}
                          </span>
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                          <div className="font-display font-semibold text-xs text-white line-clamp-2 leading-snug">
                            {m.title}
                          </div>
                          <div className="text-[10px] text-[#8f9eb6] font-mono truncate">
                            {[m.year, m.status].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {items.length < total && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() =>
                        void fetchCatalog({
                          q: submittedQuery,
                          type: comicType,
                          sort: sortBy,
                          targetLang: lang,
                          nextOffset: offset + 24,
                          append: true,
                          age: userAge,
                        })
                      }
                      className="min-h-[42px] px-6 rounded-xl glass-btn-secondary text-xs font-semibold inline-flex items-center gap-2"
                    >
                      {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Muat Lebih Banyak
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

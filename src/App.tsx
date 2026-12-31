import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Grid2X2,
  KeyRound,
  MoreVertical,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import {
  AI_MODELS,
  TOOL_CATALOG,
  WHATSAPP_CHANNEL_URL,
  type AiConfigState,
  type NavTab,
  type ToolCategory,
  type ToolId,
} from './types';
import { ToolIcon } from './components/ToolIcon';
import { Drawer } from './components/Drawer';
import { BottomNav } from './components/BottomNav';
import { Sidebar } from './components/Sidebar';
import { ToolOverlay } from './components/ToolOverlay';
import { SpotlightCardButton } from './components/SpotlightCard';
import { SkeletonGrid } from './components/SkeletonGrid';
import { PullToRefresh } from './components/PullToRefresh';
import { ScrollReveal } from './components/ScrollReveal';
import { AiChat } from './components/tools/AiChat';
import { ZxDeploy } from './components/tools/ZxDeploy';
import { ScanQr } from './components/tools/ScanQr';
import { Stream } from './components/tools/Stream';
import { KomikManhwa } from './components/tools/KomikManhwa';
import { PlaylistLagu } from './components/tools/PlaylistLagu';
import { BuatPoster } from './components/tools/BuatPoster';
import { StudioStiker } from './components/tools/StudioStiker';
import { AmbilAudio } from './components/tools/AmbilAudio';
import { UnduhMedia } from './components/tools/UnduhMedia';
import { PemendekLink } from './components/tools/PemendekLink';
import { SpeedTest } from './components/tools/SpeedTest';
import { Kompas } from './components/tools/Kompas';
import { JsonFormatter } from './components/tools/JsonFormatter';
import { Base64Hash } from './components/tools/Base64Hash';
import { Kalkulator } from './components/tools/Kalkulator';
import { PasswordGen } from './components/tools/PasswordGen';
import { RemoveBg } from './components/tools/RemoveBg';
import { WaDirect } from './components/tools/WaDirect';
import { WheelOfNames } from './components/tools/WheelOfNames';
import { SecHeaders } from './components/tools/SecHeaders';
import { SslCheck } from './components/tools/SslCheck';
import { FakeWaChat } from './components/tools/FakeWaChat';
import { PdfStudio } from './components/tools/PdfStudio';
import {
  CodecTool,
  ConvertFileTool,
  InspectApkTool,
  KeuanganTool,
  KursTool,
  MakeQrTool,
  NglTool,
  ProfileTool,
  QrisTool,
  QuranTool,
  SettingsTool,
  SuaraTool,
} from './components/tools/UtilityTools';
import {
  CekDomainTool,
  CekIpTool,
  CuacaTool,
  InspectWebTool,
} from './components/tools/NetworkTools';
import { parseDeviceFromUserAgent } from './utils/device';

const PROFILE_NAME_KEY = 'xztools_profile_name_v1';
const SCROLL_PREFIX = 'xz_scroll_';

const CATEGORY_KEYS = [
  'semua',
  'utama',
  'media',
  'jaringan',
  'developer',
  'keamanan',
  'keuangan',
  'harian',
] as const;

const CATEGORY_LABELS: Record<ToolCategory | 'semua', string> = {
  semua: 'Semua',
  utama: 'Utama',
  media: 'Media',
  jaringan: 'Jaringan',
  developer: 'Developer',
  keamanan: 'Keamanan',
  keuangan: 'Keuangan',
  harian: 'Harian',
};

const CATEGORY_NOTES: Record<ToolCategory, string> = {
  utama: 'AI Chat: DeepSeek, ChatGPT, Claude & Gemini',
  media: 'Stream, Komik/Manhwa, Playlist Lagu, Poster & Fake WA',
  jaringan: 'Cek Domain, Cek IP, Speed Test, QR & Link',
  developer: 'ZXDeploy, PDF Studio, Inspect Web, JSON & Base64/Hash',
  keamanan: 'Security Headers, SSL/TLS, Password Kuat & APK',
  keuangan: 'Catat Keuangan, QRIS Parser & Kurs Valas',
  harian: 'Kalkulator, WA Direct, Wheel, Cuaca, Kompas & Quran',
};

function formatGreeting(hour: number): string {
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeToolId, setActiveToolId] = useState<ToolId | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<ToolCategory | 'semua'>('semua');
  const [isLoadingView, setIsLoadingView] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [displayName, setDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem(PROFILE_NAME_KEY) || 'Pengguna XZURE';
    } catch {
      return 'Pengguna XZURE';
    }
  });
  // Session-only external API keys (never saved to localStorage)
  const [aiConfig, setAiConfig] = useState<AiConfigState>({
    modelId: AI_MODELS[0].id,
    externalKeys: {},
  });

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pushedToolHistoryRef = useRef(false);
  const loadingTimerRef = useRef<number | null>(null);

  const deviceSummary = useMemo(
    () =>
      parseDeviceFromUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : '', {
        deviceMemory:
          typeof navigator !== 'undefined'
            ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
            : undefined,
        screenWidth: typeof window !== 'undefined' ? window.screen.width : undefined,
        screenHeight: typeof window !== 'undefined' ? window.screen.height : undefined,
        dpr: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
      }),
    []
  );

  // Live clock on Home (updates every 30s)
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Floating Pill Highlight for Category Filter Bar
  const catTrackRef = useRef<HTMLDivElement | null>(null);
  const catBtnRefs = useRef<Partial<Record<ToolCategory | 'semua', HTMLButtonElement | null>>>({});
  const [catPill, setCatPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 68,
    ready: false,
  });

  const measureCatPill = useCallback(() => {
    const activeBtn = catBtnRefs.current[category];
    const track = catTrackRef.current;
    if (!activeBtn || !track) return;
    setCatPill({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  }, [category]);

  useLayoutEffect(() => {
    if (activeTab !== 'tools' || isLoadingView || isRefreshing) return;
    measureCatPill();
  }, [activeTab, category, isLoadingView, isRefreshing, measureCatPill]);

  useEffect(() => {
    window.addEventListener('resize', measureCatPill);
    return () => window.removeEventListener('resize', measureCatPill);
  }, [measureCatPill]);

  useEffect(() => {
    return () => {
      if (loadingTimerRef.current !== null) {
        window.clearTimeout(loadingTimerRef.current);
      }
    };
  }, []);

  const triggerBriefSkeleton = useCallback((durationMs: number, asRefresh = false) => {
    if (loadingTimerRef.current !== null) {
      window.clearTimeout(loadingTimerRef.current);
    }
    if (asRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoadingView(true);
    }
    loadingTimerRef.current = window.setTimeout(() => {
      setIsLoadingView(false);
      setIsRefreshing(false);
      loadingTimerRef.current = null;
    }, durationMs);
  }, []);

  const saveScrollForTab = useCallback((tab: NavTab) => {
    try {
      sessionStorage.setItem(`${SCROLL_PREFIX}${tab}`, String(window.scrollY));
    } catch {
      // Ignore storage error
    }
  }, []);

  const restoreScrollForTab = useCallback((tab: NavTab, fallbackY?: number) => {
    let targetY = typeof fallbackY === 'number' ? fallbackY : 0;
    try {
      const stored = sessionStorage.getItem(`${SCROLL_PREFIX}${tab}`);
      if (stored !== null) {
        const parsed = Number(stored);
        if (Number.isFinite(parsed) && parsed >= 0) targetY = parsed;
      }
    } catch {
      // Ignore
    }
    requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
    });
  }, []);

  // Open tool as overlay/full-screen while preserving exact scrollY in sessionStorage + history state
  const openTool = useCallback(
    (id: ToolId) => {
      const currentY = window.scrollY;
      saveScrollForTab(activeTab);
      try {
        window.history.pushState(
          { xzTool: id, scrollY: currentY, tab: activeTab },
          '',
          `#${id}`
        );
        pushedToolHistoryRef.current = true;
      } catch {
        // History API fallback
      }
      setActiveToolId(id);
    },
    [activeTab, saveScrollForTab]
  );

  // Back button uses history.back() so scroll position returns cleanly without jumping to top
  const closeTool = useCallback(() => {
    if (pushedToolHistoryRef.current) {
      window.history.back();
      return;
    }
    setActiveToolId(null);
    restoreScrollForTab(activeTab);
  }, [activeTab, restoreScrollForTab]);

  // Listen to browser back/forward (popstate) and hash boot
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '') as ToolId;
    if (hash && TOOL_CATALOG.some((t) => t.id === hash)) {
      setActiveToolId(hash);
    }

    const onPopState = (ev: PopStateEvent) => {
      const state = ev.state as { xzTool?: ToolId | null; scrollY?: number; tab?: NavTab } | null;
      if (state?.xzTool && TOOL_CATALOG.some((t) => t.id === state.xzTool)) {
        setActiveToolId(state.xzTool);
      } else {
        pushedToolHistoryRef.current = false;
        const targetTab = state?.tab || activeTab;
        setActiveToolId(null);
        restoreScrollForTab(targetTab, state?.scrollY);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeTab, restoreScrollForTab]);

  const handleSelectTab = (tab: NavTab) => {
    if (tab === activeTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    saveScrollForTab(activeTab);
    setActiveTab(tab);
    triggerBriefSkeleton(180, false);
    restoreScrollForTab(tab);
  };

  const handleOpenCategoryInTools = (cat: ToolCategory | 'semua') => {
    setCategory(cat);
    setSearchQuery('');
    if (activeTab !== 'tools') {
      saveScrollForTab(activeTab);
      setActiveTab('tools');
      triggerBriefSkeleton(160, false);
      restoreScrollForTab('tools', 0);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleRefresh = useCallback(() => {
    triggerBriefSkeleton(400, true);
  }, [triggerBriefSkeleton]);

  const handleQuickSearch = () => {
    if (activeTab !== 'tools') {
      saveScrollForTab(activeTab);
      setActiveTab('tools');
      restoreScrollForTab('tools', 0);
    }
    setCategory('semua');
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  const handleSaveProfileName = (name: string) => {
    setDisplayName(name);
    try {
      localStorage.setItem(PROFILE_NAME_KEY, name);
    } catch {
      // Ignore
    }
  };

  const handleResetAll = () => {
    try {
      localStorage.removeItem(PROFILE_NAME_KEY);
      localStorage.removeItem('xztools_keuangan_v1');
      localStorage.removeItem('xztools_shortlinks_v1');
      localStorage.removeItem('xztools_zxdeploy_files_v1');
      localStorage.removeItem('xztools_stream_history_v1');
      localStorage.removeItem('xztools_manga_bookmarks_v1');
      localStorage.removeItem('xztools_manga_history_v1');
      localStorage.removeItem('xztools_music_playlists_v1');
      sessionStorage.clear();
    } catch {
      // Ignore
    }
    setDisplayName('Pengguna XZURE');
    closeTool();
  };

  const activeTool = useMemo(
    () => (activeToolId ? TOOL_CATALOG.find((t) => t.id === activeToolId) || null : null),
    [activeToolId]
  );

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOL_CATALOG.filter((t) => {
      const catMatch = category === 'semua' || t.category === category;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        String(t.order) === q ||
        t.keywords.some((k) => k.includes(q))
      );
    });
  }, [category, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<ToolCategory, number>();
    for (const tool of TOOL_CATALOG) {
      counts.set(tool.category, (counts.get(tool.category) || 0) + 1);
    }
    return counts;
  }, []);

  const activeModel =
    AI_MODELS.find((m) => m.id === aiConfig.modelId) ||
    (/^gemini-/i.test(aiConfig.modelId)
      ? {
          id: aiConfig.modelId,
          label: aiConfig.modelId,
          provider: 'gemini' as const,
          providerLabel: 'Gemini API',
          requiresUserKey: true,
          description: 'Model aktif dari API key Google AI Studio Anda.',
        }
      : AI_MODELS[0]);

  const hasActiveApiKey = Boolean((aiConfig.externalKeys[activeModel.provider] || '').trim());

  const renderToolBody = (id: ToolId) => {
    switch (id) {
      case 'mediadl':
        return <UnduhMedia />;
      case 'shortlink':
        return <PemendekLink />;
      case 'stiker':
        return <StudioStiker />;
      case 'voice':
        return <AmbilAudio />;
      case 'speedtest':
        return <SpeedTest />;
      case 'kompas':
        return <Kompas />;
      case 'makeqr':
        return <MakeQrTool />;
      case 'qris':
        return <QrisTool />;
      case 'inspect':
        return <InspectApkTool />;
      case 'decode':
        return <CodecTool initialDirection="decode" />;
      case 'encrypt':
        return <CodecTool initialDirection="encode" />;
      case 'convertfile':
        return <ConvertFileTool />;
      case 'keuangan':
        return <KeuanganTool />;
      case 'kurs':
        return <KursTool />;
      case 'ngl':
        return <NglTool />;
      case 'suara':
        return <SuaraTool />;
      case 'quran':
        return <QuranTool />;
      case 'profile':
        return <ProfileTool displayName={displayName} onChangeName={handleSaveProfileName} />;
      case 'settings':
        return <SettingsTool onResetAll={handleResetAll} />;
      case 'cekdomain':
        return <CekDomainTool />;
      case 'cuaca':
        return <CuacaTool />;
      case 'cekip':
        return <CekIpTool />;
      case 'inspectweb':
        return <InspectWebTool />;
      case 'poster':
        return <BuatPoster />;
      case 'jsonformatter':
        return <JsonFormatter />;
      case 'base64hash':
        return <Base64Hash />;
      case 'kalkulator':
        return <Kalkulator />;
      case 'passgen':
        return <PasswordGen />;
      case 'removebg':
        return <RemoveBg />;
      case 'wadirect':
        return <WaDirect />;
      case 'wheel':
        return <WheelOfNames />;
      case 'sec-headers':
        return <SecHeaders />;
      case 'sslcheck':
        return <SslCheck />;
      case 'fake-wa':
        return <FakeWaChat />;
      case 'pdfstudio':
        return <PdfStudio />;
      default:
        return null;
    }
  };

  const tabHeading = activeTab === 'home' ? 'Beranda' : 'Semua Alat';
  const greeting = formatGreeting(now.getHours());
  const dateLabel = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeLabel = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="min-h-[100dvh] bg-glass-grid text-[#f2f6fc] flex">
      {/* Desktop Sidebar Navigation */}
      <Sidebar
        activeTab={activeTab}
        activeCategory={category}
        activeModelLabel={activeModel.label}
        displayName={displayName}
        onSelectTab={handleSelectTab}
        onSelectCategory={handleOpenCategoryInTools}
        onOpenTool={openTool}
        onOpenDrawer={() => setDrawerOpen(true)}
      />

      {/* Right Scrollable Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 h-[52px] lg:h-[64px] px-3 sm:px-5 lg:px-8 pt-safe">
          <div className="h-full max-w-6xl mx-auto flex items-center justify-between gap-3 lg:mt-3 lg:h-[52px] lg:px-4 lg:rounded-2xl glass-panel border-x-0 border-t-0 lg:border lg:border-white/10 -mx-3 sm:-mx-5 px-3 sm:px-5 lg:mx-auto">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Buka menu perangkat & model AI"
                data-testid="topbar-menu-btn"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#dce5f3] hover:text-white hover:bg-white/[0.08] active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-all shrink-0"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('home')}
                className="lg:hidden font-display font-bold text-[16px] tracking-tight text-white whitespace-nowrap shrink-0"
              >
                XZTOOLS
              </button>

              <div className="hidden lg:flex items-center gap-2 text-xs text-[#8f9eb6] whitespace-nowrap">
                <span className="font-display font-semibold text-white text-sm">{tabHeading}</span>
                {activeTab === 'tools' && category !== 'semua' && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span className="text-[#7fb0ee]">{CATEGORY_LABELS[category]}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleQuickSearch}
                aria-label="Cari alat"
                className="hidden sm:flex min-h-[36px] px-3.5 rounded-xl neu-well items-center gap-2 text-xs text-[#9aa7bc] hover:text-white active:scale-95 transition-all whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Cari {TOOL_CATALOG.length} alat...</span>
              </button>

              <button
                type="button"
                onClick={handleRefresh}
                aria-label="Muat ulang tampilan"
                data-testid="header-refresh-btn"
                className="min-w-[36px] min-h-[36px] rounded-xl glass-btn-secondary flex items-center justify-center text-[#b7c5da] hover:text-white shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#7fb0ee]' : ''}`}
                />
              </button>

              <button
                type="button"
                onClick={() => openTool('aichat')}
                className="min-h-[36px] px-3.5 rounded-xl glass-btn-primary text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>AI Chat</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-24 lg:pb-12">
          <PullToRefresh onRefresh={handleRefresh} refreshing={isRefreshing} disabled={Boolean(activeTool)}>
            {isLoadingView || isRefreshing ? (
              <SkeletonGrid variant={activeTab} />
            ) : (
              <>
                {/* ==================== BERANDA (PURE HOME — ZERO DUPLICATED TOOL GRID) ==================== */}
                {activeTab === 'home' && (
                  <div className="space-y-6" data-testid="home-dashboard">
                    <ScrollReveal staggerMs={0}>
                      <section className="glass-panel-sharp rounded-3xl p-6 sm:p-9 lg:p-11 space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[#9aa7bc]">
                          <span className="inline-flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5 text-[#7fb0ee]" />
                            {dateLabel}
                          </span>
                          <span className="tabular-nums text-[#dce5f3]">{timeLabel}</span>
                        </div>

                        <div className="space-y-3 max-w-2xl">
                          <h1
                            className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-[-0.03em] leading-[1.08] text-white"
                            style={{ textWrap: 'balance' }}
                          >
                            {greeting}, {displayName}.
                          </h1>
                          <p className="text-sm sm:text-[15px] leading-relaxed text-[#9aa7bc]">
                            Ini adalah ringkasan ruang kerja XZTOOLS Anda. Semua fitur lengkap tersedia rapi di tab <strong className="text-white">Alat</strong> agar beranda tetap ringan, fokus, dan tidak ganda.
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenCategoryInTools('semua')}
                            data-testid="home-open-tools"
                            className="min-h-[46px] px-6 rounded-xl glass-btn-primary text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
                          >
                            <Grid2X2 className="w-4 h-4" />
                            <span>Buka {TOOL_CATALOG.length} Alat</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleQuickSearch}
                            className="min-h-[46px] px-5 rounded-xl glass-btn-secondary text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
                          >
                            <Search className="w-4 h-4 text-[#7fb0ee]" />
                            <span>Cari Cepat</span>
                          </button>
                        </div>
                      </section>
                    </ScrollReveal>

                    {/* Workspace Overview Metrics (Not tool cards) */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                      <ScrollReveal staggerMs={40}>
                        <div className="glass-panel rounded-2xl p-4 sm:p-5 h-full space-y-1.5">
                          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">
                            Total Alat
                          </div>
                          <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                            {TOOL_CATALOG.length}
                          </div>
                          <div className="text-xs text-[#9aa7bc]">Tersedia di menu Alat</div>
                        </div>
                      </ScrollReveal>

                      <ScrollReveal staggerMs={110}>
                        <div className="glass-panel rounded-2xl p-4 sm:p-5 h-full space-y-1.5">
                          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6]">
                            Kategori
                          </div>
                          <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                            {CATEGORY_KEYS.length - 1}
                          </div>
                          <div className="text-xs text-[#9aa7bc]">Tersusun rapi per fungsi</div>
                        </div>
                      </ScrollReveal>

                      <ScrollReveal staggerMs={180}>
                        <div className="glass-panel rounded-2xl p-4 sm:p-5 h-full space-y-1.5">
                          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6] flex items-center gap-1.5">
                            <KeyRound className="w-3 h-3 text-[#7fb0ee]" />
                            Model AI
                          </div>
                          <div className="font-display text-[13px] sm:text-base font-bold text-white leading-tight line-clamp-2">
                            {activeModel.label}
                          </div>
                          <div className={`text-xs ${hasActiveApiKey ? 'text-[#4fd1a2]' : 'text-[#ecc170]'}`}>
                            {hasActiveApiKey ? 'API key siap (sesi ini)' : 'API key belum diisi'}
                          </div>
                        </div>
                      </ScrollReveal>

                      <ScrollReveal staggerMs={250}>
                        <div className="glass-panel rounded-2xl p-4 sm:p-5 h-full space-y-1.5">
                          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8f9eb6] flex items-center gap-1.5">
                            <Smartphone className="w-3 h-3 text-[#7fb0ee]" />
                            Perangkat
                          </div>
                          <div className="font-display text-sm sm:text-base font-bold text-white truncate">
                            {deviceSummary.platformLabel}
                          </div>
                          <div className="text-xs text-[#9aa7bc] truncate">
                            {deviceSummary.androidOrOs}
                          </div>
                        </div>
                      </ScrollReveal>
                    </div>

                    {/* Directory Index by Category (Clean navigation rows, zero duplicated tool grid) */}
                    <ScrollReveal staggerMs={80}>
                      <section className="glass-panel rounded-3xl p-5 sm:p-7 space-y-4">
                        <div className="flex items-end justify-between gap-4">
                          <div>
                            <h2 className="font-display text-lg font-bold text-white">
                              Indeks Kategori
                            </h2>
                            <p className="text-xs text-[#8f9eb6] mt-0.5">
                              Pilih kategori untuk membuka daftar lengkap alat terkait
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenCategoryInTools('semua')}
                            className="text-xs font-medium text-[#7fb0ee] hover:text-white transition-colors whitespace-nowrap"
                          >
                            Lihat semua →
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {(Object.keys(CATEGORY_NOTES) as ToolCategory[]).map((cat, idx) => (
                            <ScrollReveal key={cat} staggerMs={(idx % 3) * 60}>
                              <button
                                type="button"
                                onClick={() => handleOpenCategoryInTools(cat)}
                                className="w-full h-full neu-well hover:bg-white/[0.04] rounded-2xl p-4 text-left flex items-center justify-between gap-3 transition-all group"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-display font-semibold text-sm text-white">
                                      {CATEGORY_LABELS[cat]}
                                    </span>
                                    <span className="text-[11px] font-mono text-[#7fb0ee] tabular-nums">
                                      {categoryCounts.get(cat) || 0}
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#8f9eb6] mt-0.5 truncate">
                                    {CATEGORY_NOTES[cat]}
                                  </p>
                                </div>
                                <ArrowRight className="w-4 h-4 text-[#7b89a1] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                              </button>
                            </ScrollReveal>
                          ))}
                        </div>
                      </section>
                    </ScrollReveal>

                    {/* Account / Configuration & Official Channel Summary */}
                    <ScrollReveal staggerMs={80}>
                      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4">
                          <div className="space-y-1.5">
                            <h3 className="font-display font-bold text-base text-white">
                              Konfigurasi Model &amp; API Key
                            </h3>
                            <p className="text-xs leading-relaxed text-[#9aa7bc]">
                              Chat langsung dengan <span className="font-mono text-[#dce5f3]">DeepSeek</span>, <span className="font-mono text-[#dce5f3]">ChatGPT</span>, <span className="font-mono text-[#dce5f3]">Claude</span>, <span className="font-mono text-[#dce5f3]">Gemini</span> (3.5 Flash-Lite / 4 Hydrogen), Groq, atau OpenRouter menggunakan API key sesi Anda.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDrawerOpen(true)}
                            className="self-start min-h-[40px] px-4 rounded-xl glass-btn-secondary text-xs font-semibold flex items-center gap-2"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#7fb0ee]" />
                            <span>Atur Model &amp; API Key</span>
                          </button>
                        </div>

                        <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4">
                          <div className="space-y-1.5">
                            <h3 className="font-display font-bold text-base text-white">
                              Pembaruan Resmi XZURE
                            </h3>
                            <p className="text-xs leading-relaxed text-[#9aa7bc]">
                              Ikuti saluran resmi untuk informasi rilis fitur baru, tips pemakaian, dan pembaruan layanan XZTOOLS.
                            </p>
                          </div>
                          <a
                            href={WHATSAPP_CHANNEL_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="self-start min-h-[40px] px-4 rounded-xl glass-btn-secondary text-xs font-semibold inline-flex items-center gap-2"
                          >
                            <span>Buka Saluran Resmi</span>
                            <ExternalLink className="w-3.5 h-3.5 text-[#7fb0ee]" />
                          </a>
                        </div>
                      </section>
                    </ScrollReveal>
                  </div>
                )}

                {/* ==================== SEMUA ALAT (SINGLE UNIFIED DIRECTORY WITH 1-BY-1 SCROLL REVEAL) ==================== */}
                {activeTab === 'tools' && (
                  <div className="space-y-6 animate-xz-fade">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div>
                        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                          Semua Alat
                        </h1>
                        <p className="text-xs sm:text-sm text-[#8f9eb6] mt-1">
                          Geser ke bawah untuk melihat setiap alat muncul satu per satu. Posisi scroll terjaga saat kembali.
                        </p>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-[#7f8ea6]">
                        {filteredTools.length} / {TOOL_CATALOG.length} alat
                      </div>
                    </div>

                    {/* Search & Floating Pill Category Filter */}
                    <div className="space-y-3">
                      <div className="relative">
                        <Search className="w-4 h-4 text-[#7f8ea6] absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          ref={searchInputRef}
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Cari nama alat, nomor (misal: 28), atau fungsi..."
                          className="w-full glass-input rounded-2xl pl-11 pr-11 py-3 text-sm"
                          data-testid="tools-search-input"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label="Hapus pencarian"
                            className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#9aa7bc] hover:text-white active:scale-95 transition-all"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto no-scrollbar pb-1">
                        <div
                          ref={catTrackRef}
                          className="neu-pill-track inline-flex items-center gap-1 p-1 rounded-2xl relative min-w-max"
                          role="tablist"
                          aria-label="Filter kategori alat"
                        >
                          {catPill.ready && (
                            <div
                              aria-hidden="true"
                              className="neu-floating-pill-light rounded-xl top-1 bottom-1 left-0"
                              style={{
                                width: `${catPill.width}px`,
                                transform: `translate3d(${catPill.left}px, 0, 0)`,
                              }}
                            />
                          )}
                          {CATEGORY_KEYS.map((cat) => {
                            const active = category === cat;
                            return (
                              <button
                                key={cat}
                                ref={(el) => {
                                  catBtnRefs.current[cat] = el;
                                }}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setCategory(cat)}
                                className={`relative z-10 shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors duration-200 whitespace-nowrap ${
                                  active
                                    ? 'text-[#0b0f17]'
                                    : 'text-[#9aa7bc] hover:text-white'
                                }`}
                              >
                                {CATEGORY_LABELS[cat]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Unified 28-Tool Directory with 1-by-1 IntersectionObserver ScrollReveal */}
                    <div
                      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5"
                      data-testid="tools-list-grid"
                    >
                      {filteredTools.map((tool, idx) => (
                        <ScrollReveal
                          key={tool.id}
                          staggerMs={(idx % 3) * 85}
                          offsetY={26}
                        >
                          <SpotlightCardButton
                            type="button"
                            onClick={() => openTool(tool.id)}
                            data-testid={`tool-item-${tool.order}`}
                            className="w-full h-full glass-card-interactive rounded-2xl px-4 py-4 flex items-center gap-3.5 text-left min-h-[84px]"
                          >
                            <div className="neu-icon-tile w-11 h-11 rounded-xl flex items-center justify-center text-[#eef3fa] shrink-0">
                              <ToolIcon id={tool.id} className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-display font-semibold text-sm text-white truncate">
                                  {tool.title}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-[#7fb0ee] shrink-0">
                                  #{String(tool.order).padStart(2, '0')}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[#91a0b7] line-clamp-2 leading-relaxed">
                                {tool.subtitle}
                              </p>
                            </div>
                          </SpotlightCardButton>
                        </ScrollReveal>
                      ))}
                    </div>

                    {filteredTools.length === 0 && (
                      <div className="rounded-2xl glass-panel p-8 text-center text-sm text-[#9aa7bc]">
                        Tidak ada alat yang cocok dengan kata kunci &ldquo;{searchQuery}&rdquo;.
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </PullToRefresh>
        </main>
      </div>

      {/* Mobile Floating Dock (Beranda, Alat, Cari — no duplicate Jelajah) */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onQuickSearch={handleQuickSearch}
      />

      {/* Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        displayName={displayName}
        aiConfig={aiConfig}
        onUpdateAiConfig={setAiConfig}
        onOpenTool={openTool}
      />

      {/* Full-Screen / Overlay Tools */}
      {activeTool?.id === 'aichat' && (
        <AiChat
          onBack={closeTool}
          onOpenMenu={() => setDrawerOpen(true)}
          aiConfig={aiConfig}
          onUpdateAiConfig={setAiConfig}
        />
      )}
      {activeTool?.id === 'zxdeploy' && <ZxDeploy onBack={closeTool} />}
      {activeTool?.id === 'scanqr' && <ScanQr onBack={closeTool} />}
      {activeTool?.id === 'stream' && <Stream onBack={closeTool} />}
      {activeTool?.id === 'komik' && <KomikManhwa onBack={closeTool} aiConfig={aiConfig} />}
      {activeTool?.id === 'musik' && <PlaylistLagu onBack={closeTool} />}
      {activeTool && !activeTool.fullScreen && (
        <ToolOverlay tool={activeTool} onBack={closeTool}>
          {renderToolBody(activeTool.id)}
        </ToolOverlay>
      )}
    </div>
  );
}

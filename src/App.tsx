import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  MoreVertical,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  AI_MODELS,
  TOOL_CATALOG,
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
import { AiChat } from './components/tools/AiChat';
import { ZxDeploy } from './components/tools/ZxDeploy';
import { ScanQr } from './components/tools/ScanQr';
import { StudioStiker } from './components/tools/StudioStiker';
import { AmbilAudio } from './components/tools/AmbilAudio';
import { UnduhMedia } from './components/tools/UnduhMedia';
import { PemendekLink } from './components/tools/PemendekLink';
import { SpeedTest } from './components/tools/SpeedTest';
import { Kompas } from './components/tools/Kompas';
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

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeToolId, setActiveToolId] = useState<ToolId | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<ToolCategory | 'semua'>('semua');
  const [isLoadingView, setIsLoadingView] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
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
    if (activeTab === 'home' || isLoadingView || isRefreshing) return;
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
    triggerBriefSkeleton(190, false);
    restoreScrollForTab(tab);
  };

  const handleSelectCategoryFromSidebar = (cat: ToolCategory | 'semua') => {
    setCategory(cat);
    if (activeTab === 'home') {
      saveScrollForTab(activeTab);
      setActiveTab('tools');
      triggerBriefSkeleton(180, false);
      restoreScrollForTab('tools', 0);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleRefresh = useCallback(() => {
    triggerBriefSkeleton(420, true);
  }, [triggerBriefSkeleton]);

  const handleQuickSearch = () => {
    if (activeTab !== 'explore') {
      saveScrollForTab(activeTab);
      setActiveTab('explore');
    }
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

  const featuredTools = useMemo(() => TOOL_CATALOG.filter((t) => t.featured), []);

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

  const activeModel = AI_MODELS.find((m) => m.id === aiConfig.modelId) || AI_MODELS[0];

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
      default:
        return null;
    }
  };

  const tabHeading =
    activeTab === 'home' ? 'Beranda' : activeTab === 'explore' ? 'Jelajah' : 'Semua Alat';

  return (
    <div className="min-h-[100dvh] bg-glass-grid text-[#f2f6fc] flex">
      {/* Modern Desktop Sidebar Navigation with Floating Pill Highlight */}
      <Sidebar
        activeTab={activeTab}
        activeCategory={category}
        activeModelLabel={activeModel.label}
        displayName={displayName}
        onSelectTab={handleSelectTab}
        onSelectCategory={handleSelectCategoryFromSidebar}
        onOpenTool={openTool}
        onOpenDrawer={() => setDrawerOpen(true)}
      />

      {/* Right Scrollable Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Header (52px mobile, 64px desktop) */}
        <header className="sticky top-0 z-30 h-[52px] lg:h-[64px] px-3 sm:px-5 lg:px-8 pt-safe">
          <div className="h-full max-w-6xl mx-auto flex items-center justify-between gap-3 lg:mt-3 lg:h-[52px] lg:px-4 lg:rounded-2xl glass-panel border-x-0 border-t-0 lg:border lg:border-white/10 -mx-3 sm:-mx-5 px-3 sm:px-5 lg:mx-auto">
            <div className="flex items-center gap-2 min-w-0">
              {/* Top-left 3-dots menu trigger as explicitly requested */}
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
                {activeTab !== 'home' && category !== 'semua' && (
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
                <span className="hidden md:inline">Cari 22 alat...</span>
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

        {/* Main Content (stays mounted behind overlays so scrollY never collapses) */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-24 lg:pb-12">
          <PullToRefresh onRefresh={handleRefresh} refreshing={isRefreshing} disabled={Boolean(activeTool)}>
            {isLoadingView || isRefreshing ? (
              <SkeletonGrid variant={activeTab} />
            ) : (
              <>
                {activeTab === 'home' && (
                  <div className="space-y-8 animate-xz-fade">
                    {/* Hero Workspace Launch */}
                    <section className="glass-panel-sharp rounded-3xl p-6 sm:p-8 lg:p-10 grid lg:grid-cols-[1.28fr_0.92fr] gap-7 lg:gap-10 items-stretch">
                      <div className="flex flex-col justify-between gap-5">
                        <div className="space-y-4">
                          <h1
                            className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-[-0.03em] leading-[1.09] text-white"
                            style={{ textWrap: 'balance' }}
                          >
                            Satu ruang kerja tajam untuk 22 alat harian Anda.
                          </h1>
                          <p className="text-sm sm:text-[15px] leading-relaxed text-[#9aa7bc] max-w-xl">
                            AI Chat layar penuh tahan jailbreak, editor &amp; runner ZXDeploy, pengunduh media multi-aplikasi, Studio Stiker bermusik, Speed Test Wi-Fi, Scan QR kamera penuh, dan utilitas praktis dalam balutan Neumorphism &amp; Liquid Glass.
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => openTool('aichat')}
                            data-testid="hero-open-aichat"
                            className="min-h-[46px] px-6 rounded-xl glass-btn-primary text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
                          >
                            <span>Buka AI Chat</span>
                            <ArrowUpRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openTool('zxdeploy')}
                            data-testid="hero-open-zxdeploy"
                            className="min-h-[46px] px-6 rounded-xl glass-btn-secondary text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
                          >
                            <span>ZXDeploy Studio</span>
                          </button>
                        </div>
                      </div>

                      {/* Tactile Quick Launch Spotlight Cards */}
                      <div className="grid grid-cols-2 gap-3.5">
                        {(
                          [
                            { id: 'scanqr', label: 'Scan QR', note: 'Kamera penuh' },
                            { id: 'stiker', label: 'Studio Stiker', note: 'Gambar + MP3' },
                            { id: 'speedtest', label: 'Speed Test', note: 'Wi-Fi / Jaringan' },
                            { id: 'kompas', label: 'Kompas', note: 'Arah presisi' },
                          ] as Array<{ id: ToolId; label: string; note: string }>
                        ).map((quick, idx) => (
                          <SpotlightCardButton
                            key={quick.id}
                            type="button"
                            onClick={() => openTool(quick.id)}
                            style={{ animationDelay: `${idx * 45}ms` }}
                            className="fade-up-item glass-card-interactive rounded-2xl p-4 text-left flex flex-col justify-between min-h-[112px]"
                          >
                            <div className="neu-icon-tile w-10 h-10 rounded-xl flex items-center justify-center text-[#eef3fa]">
                              <ToolIcon id={quick.id} className="w-4 h-4" />
                            </div>
                            <div className="mt-3">
                              <div className="font-display font-semibold text-sm text-white">
                                {quick.label}
                              </div>
                              <div className="text-[11px] text-[#8f9eb6]">{quick.note}</div>
                            </div>
                          </SpotlightCardButton>
                        ))}
                      </div>
                    </section>

                    {/* Primary Featured Spotlight Grid */}
                    <section className="space-y-4">
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                            Alat Unggulan
                          </h2>
                          <p className="text-xs text-[#8f9eb6] mt-0.5">
                            Model aktif:{' '}
                            <span className="font-mono text-[#dce5f3]">{activeModel.label}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('tools')}
                          className="text-xs font-medium text-[#7fb0ee] hover:text-white transition-colors whitespace-nowrap"
                        >
                          Lihat semua 22 →
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                        {featuredTools.map((tool, idx) => (
                          <SpotlightCardButton
                            key={tool.id}
                            type="button"
                            onClick={() => openTool(tool.id)}
                            data-testid={`tool-card-${tool.id}`}
                            style={{ animationDelay: `${Math.min(idx * 40, 320)}ms` }}
                            className="fade-up-item glass-card-interactive rounded-2xl p-4 text-left flex items-start gap-3.5 min-h-[94px]"
                          >
                            <div className="neu-icon-tile w-11 h-11 rounded-xl flex items-center justify-center text-[#eef3fa] shrink-0">
                              <ToolIcon id={tool.id} className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <h3 className="font-display font-semibold text-[15px] text-white truncate">
                                  {tool.title}
                                </h3>
                                <span className="text-[11px] font-mono tabular-nums text-[#7b89a1]">
                                  {String(tool.order).padStart(2, '0')}
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-[#94a3ba] line-clamp-2">
                                {tool.subtitle}
                              </p>
                            </div>
                          </SpotlightCardButton>
                        ))}
                      </div>
                    </section>
                  </div>
                )}

                {(activeTab === 'explore' || activeTab === 'tools') && (
                  <div className="space-y-6 animate-xz-fade">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div>
                        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                          {activeTab === 'explore' ? 'Jelajah & Cari' : 'Semua Alat'}
                        </h1>
                        <p className="text-xs sm:text-sm text-[#8f9eb6] mt-1">
                          Setiap alat dibuka sebagai overlay sehingga posisi scroll Anda tetap terjaga saat kembali.
                        </p>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-[#7f8ea6]">
                        {filteredTools.length} / {TOOL_CATALOG.length} alat
                      </div>
                    </div>

                    {/* Recessed Search Input & Floating Pill Category Filter */}
                    <div className="space-y-3">
                      <div className="relative">
                        <Search className="w-4 h-4 text-[#7f8ea6] absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          ref={searchInputRef}
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Cari nama alat, nomor (misal: 20), atau fungsi..."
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

                    {/* Responsive Directory Grid (#01–#22) with Spotlight Cards & Fade Up */}
                    <div
                      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5"
                      data-testid="tools-list-grid"
                    >
                      {filteredTools.map((tool, idx) => (
                        <SpotlightCardButton
                          key={tool.id}
                          type="button"
                          onClick={() => openTool(tool.id)}
                          data-testid={`tool-item-${tool.order}`}
                          style={{ animationDelay: `${Math.min(idx * 24, 280)}ms` }}
                          className="fade-up-item glass-card-interactive rounded-2xl px-4 py-4 flex items-center gap-3.5 text-left min-h-[82px]"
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

      {/* Mobile Floating Dock with Floating Pill Highlight */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onQuickSearch={handleQuickSearch}
      />

      {/* Top-Left 3-Dots Liquid Glass + Neumorphic Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        displayName={displayName}
        aiConfig={aiConfig}
        onUpdateAiConfig={setAiConfig}
        onOpenTool={openTool}
      />

      {/* Active Tool View (Full-screen for AI Chat, ZXDeploy, Scan QR; Overlay for all others) */}
      {activeTool?.id === 'aichat' && (
        <AiChat
          onBack={closeTool}
          onOpenMenu={() => setDrawerOpen(true)}
          aiConfig={aiConfig}
        />
      )}
      {activeTool?.id === 'zxdeploy' && <ZxDeploy onBack={closeTool} />}
      {activeTool?.id === 'scanqr' && <ScanQr onBack={closeTool} />}
      {activeTool && !activeTool.fullScreen && (
        <ToolOverlay tool={activeTool} onBack={closeTool}>
          {renderToolBody(activeTool.id)}
        </ToolOverlay>
      )}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BookMarked,
  FileText,
  Grid2X2,
  Home,
  ListMusic,
  MessageSquareText,
  PlaySquare,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import type { NavTab, ToolCategory, ToolId } from '../types';
import { parseDeviceFromUserAgent, type DeviceSpecs } from '../utils/device';

interface SidebarProps {
  activeTab: NavTab;
  activeCategory: ToolCategory | 'semua';
  activeModelLabel: string;
  displayName: string;
  onSelectTab: (tab: NavTab) => void;
  onSelectCategory: (cat: ToolCategory | 'semua') => void;
  onOpenTool: (id: ToolId) => void;
  onOpenDrawer: () => void;
}

const PRIMARY_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'tools', label: 'Semua Alat', icon: Grid2X2 },
];

const QUICK_CATEGORIES: Array<{ id: ToolCategory; label: string }> = [
  { id: 'media', label: 'Media & Stiker' },
  { id: 'jaringan', label: 'Jaringan & QR' },
  { id: 'developer', label: 'Developer' },
  { id: 'keamanan', label: 'Keamanan' },
  { id: 'keuangan', label: 'Keuangan' },
  { id: 'harian', label: 'Harian' },
];

export function Sidebar({
  activeTab,
  activeCategory,
  activeModelLabel,
  displayName,
  onSelectTab,
  onSelectCategory,
  onOpenTool,
  onOpenDrawer,
}: SidebarProps) {
  const navRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Partial<Record<NavTab, HTMLButtonElement | null>>>({});
  const [pill, setPill] = useState<{ top: number; height: number; ready: boolean }>({
    top: 0,
    height: 44,
    ready: false,
  });

  const [specs] = useState<DeviceSpecs>(() =>
    parseDeviceFromUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : '', {
      deviceMemory:
        typeof navigator !== 'undefined'
          ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
          : undefined,
      screenWidth: typeof window !== 'undefined' ? window.screen.width : undefined,
      screenHeight: typeof window !== 'undefined' ? window.screen.height : undefined,
      dpr: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
    })
  );

  const measurePill = () => {
    const activeBtn = btnRefs.current[activeTab];
    const container = navRef.current;
    if (!activeBtn || !container) return;
    setPill({
      top: activeBtn.offsetTop,
      height: activeBtn.offsetHeight,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    measurePill();
  }, [activeTab]);

  useEffect(() => {
    window.addEventListener('resize', measurePill);
    return () => window.removeEventListener('resize', measurePill);
  }, [activeTab]);

  return (
    <aside
      aria-label="Navigasi samping desktop"
      className="hidden lg:flex lg:w-[268px] shrink-0 sticky top-0 h-[100dvh] flex-col p-4 pr-0 z-20"
    >
      <div className="glass-panel-sharp rounded-3xl h-full flex flex-col overflow-hidden">
        {/* Brand Emblem */}
        <div className="px-5 pt-5 pb-4 flex items-center gap-3 border-b border-white/[0.07]">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-3 min-w-0 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-xl"
          >
            <div className="neu-icon-tile w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
              <span className="font-display font-bold text-sm tracking-wider text-white">XZ</span>
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-[16px] tracking-tight text-white truncate">
                XZTOOLS
              </div>
              <div className="text-[11px] font-mono text-[#7f8ea6] truncate">by XZURE</div>
            </div>
          </button>
        </div>

        {/* Primary Navigation with Floating Pill Highlight */}
        <div className="px-4 py-4 space-y-5 flex-1 overflow-y-auto no-scrollbar">
          <div className="space-y-1.5">
            <div className="px-2 text-[11px] font-medium text-[#7b89a1]">Menu Utama</div>
            <div ref={navRef} className="neu-pill-track rounded-2xl p-1.5 space-y-1 relative">
              {pill.ready && (
                <div
                  aria-hidden="true"
                  className="neu-floating-pill rounded-xl left-1.5 right-1.5 top-0"
                  style={{
                    height: `${pill.height}px`,
                    transform: `translate3d(0, ${pill.top}px, 0)`,
                  }}
                />
              )}
              {PRIMARY_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      btnRefs.current[item.id] = el;
                    }}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`sidebar-nav-${item.id}`}
                    className={`relative z-10 w-full h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors duration-200 whitespace-nowrap ${
                      active ? 'text-white' : 'text-[#92a0b8] hover:text-[#e9f0fa]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#7fb0ee]' : ''}`}
                      strokeWidth={active ? 2.2 : 1.8}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Studio Launchers */}
          <div className="space-y-2">
            <div className="px-2 text-[11px] font-medium text-[#7b89a1]">Studio Cepat</div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onOpenTool('aichat')}
                data-testid="sidebar-open-aichat"
                className="w-full h-[42px] px-3.5 rounded-xl glass-btn-secondary text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap"
              >
                <MessageSquareText className="w-4 h-4 shrink-0 text-[#7fb0ee]" />
                <span>Buka AI Chat</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTool('zxdeploy')}
                data-testid="sidebar-open-zxdeploy"
                className="w-full h-[42px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium flex items-center gap-2.5 whitespace-nowrap"
              >
                <Terminal className="w-4 h-4 shrink-0 text-[#7fb0ee]" />
                <span>ZXDeploy Studio</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTool('stream')}
                data-testid="sidebar-open-stream"
                className="w-full h-[42px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium flex items-center gap-2.5 whitespace-nowrap"
              >
                <PlaySquare className="w-4 h-4 shrink-0 text-[#ff5b69]" />
                <span>Stream YouTube</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTool('komik')}
                data-testid="sidebar-open-komik"
                className="w-full h-[42px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium flex items-center gap-2.5 whitespace-nowrap"
              >
                <BookMarked className="w-4 h-4 shrink-0 text-[#93c5fd]" />
                <span>Komik &amp; Manhwa</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTool('musik')}
                data-testid="sidebar-open-musik"
                className="w-full h-[42px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium flex items-center gap-2.5 whitespace-nowrap"
              >
                <ListMusic className="w-4 h-4 shrink-0 text-[#6ee7b7]" />
                <span>Playlist Lagu</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTool('pdfstudio')}
                data-testid="sidebar-open-pdfstudio"
                className="w-full h-[42px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium flex items-center gap-2.5 whitespace-nowrap"
              >
                <FileText className="w-4 h-4 shrink-0 text-[#fbbf24]" />
                <span>PDF Studio &amp; Unduh</span>
              </button>
            </div>
          </div>

          {/* Category Jump Shortcuts */}
          <div className="space-y-1.5">
            <div className="px-2 text-[11px] font-medium text-[#7b89a1]">Kategori</div>
            <div className="space-y-0.5">
              {QUICK_CATEGORIES.map((cat) => {
                const isSelected = activeTab !== 'home' && activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onSelectCategory(cat.id)}
                    className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium transition-all duration-150 flex items-center justify-between whitespace-nowrap ${
                      isSelected
                        ? 'text-white bg-white/[0.08] shadow-[var(--neu-inset-sm)]'
                        : 'text-[#8e9db5] hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Compact Device + Model Panel */}
        <div className="p-4 pt-3 border-t border-white/[0.07] space-y-2.5">
          <div className="neu-well rounded-2xl p-3 space-y-1 text-[11px] font-mono">
            <div className="flex items-center justify-between gap-2 text-[#9aa7bc]">
              <span>Pengguna</span>
              <span className="text-[#eef3fa] truncate max-w-[130px]">{displayName}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[#9aa7bc]">
              <span>Perangkat</span>
              <span className="text-[#7fb0ee] truncate max-w-[130px]">{specs.platformLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[#9aa7bc]">
              <span>Model</span>
              <span className="text-[#eef3fa] truncate max-w-[130px]">{activeModelLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenDrawer}
            className="w-full h-[40px] px-3.5 rounded-xl glass-btn-secondary text-xs font-medium flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#7fb0ee]" />
            <span>Model &amp; API Key</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

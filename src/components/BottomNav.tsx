import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Compass, Grid2X2, Home, Search } from 'lucide-react';
import type { NavTab } from '../types';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onQuickSearch: () => void;
}

const ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'explore', label: 'Jelajah', icon: Compass },
  { id: 'tools', label: 'Alat', icon: Grid2X2 },
];

export function BottomNav({ activeTab, onSelectTab, onQuickSearch }: BottomNavProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Partial<Record<NavTab, HTMLButtonElement | null>>>({});
  const [pill, setPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 72,
    ready: false,
  });

  const measure = () => {
    const activeBtn = btnRefs.current[activeTab];
    const track = trackRef.current;
    if (!activeBtn || !track) return;
    setPill({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    measure();
  }, [activeTab]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeTab]);

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed bottom-0 left-0 right-0 z-40 px-3 pb-safe pointer-events-none lg:hidden"
    >
      <div
        ref={trackRef}
        className="mx-auto max-w-md glass-panel-sharp rounded-2xl h-[56px] grid grid-cols-4 items-center px-1.5 relative pointer-events-auto"
      >
        {pill.ready && (
          <div
            aria-hidden="true"
            className="neu-floating-pill rounded-xl top-[5px] bottom-[5px] left-0"
            style={{
              width: `${pill.width}px`,
              transform: `translate3d(${pill.left}px, 0, 0)`,
            }}
          />
        )}

        {ITEMS.map((item) => {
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
              data-testid={`nav-${item.id}`}
              className={`relative z-10 min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors duration-200 ${
                active ? 'text-white' : 'text-[#8e9cb4] hover:text-white'
              }`}
            >
              <Icon
                className={`w-[18px] h-[18px] transition-transform duration-200 ${
                  active ? 'text-[#7fb0ee] scale-105' : ''
                }`}
                strokeWidth={active ? 2.25 : 1.75}
              />
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onQuickSearch}
          data-testid="nav-search"
          className="relative z-10 min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[#8e9cb4] hover:text-white active:scale-95 transition-all duration-150"
        >
          <Search className="w-[18px] h-[18px]" strokeWidth={1.75} />
          <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">Cari</span>
        </button>
      </div>
    </nav>
  );
}

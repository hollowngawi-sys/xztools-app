import { useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { ArrowDown, RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh: () => void;
  refreshing: boolean;
  disabled?: boolean;
  children: ReactNode;
}

const THRESHOLD = 66;
const MAX_PULL = 96;

export function PullToRefresh({ onRefresh, refreshing, disabled, children }: PullToRefreshProps) {
  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const [pullY, setPullY] = useState(0);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (disabled || refreshing || window.scrollY > 2) {
      startYRef.current = null;
      return;
    }
    startYRef.current = e.touches[0].clientY;
    pullingRef.current = false;
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (startYRef.current === null || disabled || refreshing) return;
    if (window.scrollY > 2) {
      startYRef.current = null;
      setPullY(0);
      return;
    }
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 6) {
      pullingRef.current = true;
      // Smooth elastic damping
      const damped = Math.min(MAX_PULL, Math.pow(delta, 0.82) * 1.45);
      setPullY(damped);
    } else if (pullingRef.current) {
      setPullY(0);
    }
  };

  const handleTouchEnd = () => {
    if (startYRef.current === null) return;
    const shouldRefresh = pullingRef.current && pullY >= THRESHOLD;
    startYRef.current = null;
    pullingRef.current = false;
    setPullY(0);
    if (shouldRefresh) {
      onRefresh();
    }
  };

  const activeOffset = refreshing ? 54 : pullY;
  const ready = pullY >= THRESHOLD;
  const visible = activeOffset > 4;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className="relative"
    >
      {/* Floating Elastic Pull Indicator */}
      <div
        aria-live="polite"
        className="pointer-events-none flex justify-center overflow-hidden transition-[height,opacity] duration-200 ease-out"
        style={{
          height: visible ? `${activeOffset}px` : '0px',
          opacity: visible ? 1 : 0,
        }}
      >
        <div className="my-auto inline-flex items-center gap-2 px-4 py-2 rounded-full glass-panel-sharp text-xs font-medium text-[#eef3fa]">
          {refreshing ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#7fb0ee]" />
          ) : (
            <ArrowDown
              className="w-3.5 h-3.5 text-[#7fb0ee] transition-transform duration-150"
              style={{ transform: ready ? 'rotate(180deg)' : 'rotate(0deg)' }}
            />
          )}
          <span className="whitespace-nowrap">
            {refreshing
              ? 'Memperbarui...'
              : ready
              ? 'Lepas untuk muat ulang'
              : 'Tarik untuk muat ulang'}
          </span>
        </div>
      </div>

      <div
        className="transition-transform duration-200 ease-out"
        style={{ transform: pullY > 0 && !refreshing ? `translate3d(0, ${pullY * 0.16}px, 0)` : undefined }}
      >
        {children}
      </div>
    </div>
  );
}

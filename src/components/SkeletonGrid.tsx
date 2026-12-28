import type { NavTab } from '../types';

interface SkeletonGridProps {
  variant: NavTab;
}

export function SkeletonGrid({ variant }: SkeletonGridProps) {
  if (variant === 'home') {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Memuat beranda" data-testid="skeleton-loader">
        <div className="glass-panel-sharp rounded-3xl p-6 sm:p-8 lg:p-10 space-y-5">
          <div className="skeleton-bar h-4 w-36 rounded-md" />
          <div className="skeleton-bar h-10 w-3/4 rounded-xl" />
          <div className="skeleton-bar h-4 w-full max-w-xl rounded-lg" />
          <div className="flex gap-3 pt-2">
            <div className="skeleton-bar h-11 w-40 rounded-xl" />
            <div className="skeleton-bar h-11 w-32 rounded-xl" />
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="skeleton-bar h-3 w-20 rounded-md" />
              <div className="skeleton-bar h-7 w-16 rounded-lg" />
            </div>
          ))}
        </div>
        <div className="glass-panel rounded-3xl p-6 space-y-3">
          <div className="skeleton-bar h-5 w-44 rounded-lg" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton-bar h-14 rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat daftar alat" data-testid="skeleton-loader">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="skeleton-bar h-8 w-44 rounded-xl" />
          <div className="skeleton-bar h-3.5 w-72 max-w-full rounded-md" />
        </div>
        <div className="skeleton-bar h-4 w-20 rounded-md" />
      </div>
      <div className="skeleton-bar h-12 w-full rounded-2xl" />
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton-bar h-9 w-20 rounded-xl shrink-0" />
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {Array.from({ length: 9 }).map((_, i) => (
          <div key={i} className="glass-panel rounded-2xl p-4 flex items-center gap-3.5 min-h-[82px]">
            <div className="skeleton-bar w-11 h-11 rounded-xl shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="flex justify-between gap-2">
                <div className="skeleton-bar h-4 w-28 rounded-md" />
                <div className="skeleton-bar h-3 w-8 rounded-md" />
              </div>
              <div className="skeleton-bar h-3 w-5/6 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import type { NavTab } from '../types';

interface SkeletonGridProps {
  variant: NavTab;
}

export function SkeletonGrid({ variant }: SkeletonGridProps) {
  if (variant === 'home') {
    return (
      <div className="space-y-8" aria-busy="true" aria-label="Memuat tampilan" data-testid="skeleton-loader">
        <div className="glass-panel-sharp rounded-3xl p-6 sm:p-8 lg:p-10 grid lg:grid-cols-[1.3fr_0.9fr] gap-6 lg:gap-10">
          <div className="space-y-4">
            <div className="skeleton-bar h-9 w-4/5 rounded-xl" />
            <div className="skeleton-bar h-9 w-3/5 rounded-xl" />
            <div className="skeleton-bar h-4 w-full max-w-lg rounded-lg mt-2" />
            <div className="skeleton-bar h-4 w-4/6 max-w-md rounded-lg" />
            <div className="flex gap-3 pt-2">
              <div className="skeleton-bar h-12 w-36 rounded-xl" />
              <div className="skeleton-bar h-12 w-36 rounded-xl" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="glass-panel rounded-2xl p-4 min-h-[108px] flex flex-col justify-between">
                <div className="skeleton-bar w-9 h-9 rounded-xl" />
                <div className="space-y-2 mt-3">
                  <div className="skeleton-bar h-3.5 w-20 rounded-md" />
                  <div className="skeleton-bar h-2.5 w-14 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-end justify-between">
            <div className="space-y-2">
              <div className="skeleton-bar h-6 w-36 rounded-lg" />
              <div className="skeleton-bar h-3 w-48 rounded-md" />
            </div>
            <div className="skeleton-bar h-4 w-24 rounded-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="glass-panel rounded-2xl p-4 flex items-start gap-3.5 min-h-[92px]">
                <div className="skeleton-bar w-11 h-11 rounded-xl shrink-0" />
                <div className="flex-1 space-y-2.5 pt-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="skeleton-bar h-4 w-28 rounded-md" />
                    <div className="skeleton-bar h-3 w-6 rounded-md" />
                  </div>
                  <div className="skeleton-bar h-3 w-full rounded-md" />
                  <div className="skeleton-bar h-3 w-2/3 rounded-md" />
                </div>
              </div>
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

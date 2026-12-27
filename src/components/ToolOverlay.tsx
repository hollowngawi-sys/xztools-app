import { useEffect, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { ToolDefinition } from '../types';

interface ToolOverlayProps {
  tool: ToolDefinition;
  onBack: () => void;
  children: ReactNode;
}

export function ToolOverlay({ tool, onBack, children }: ToolOverlayProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/68 backdrop-blur-md p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={tool.title}
      data-testid={`tool-overlay-${tool.id}`}
    >
      {/* Click outside on desktop closes via history.back() */}
      <div className="hidden sm:block absolute inset-0" onClick={onBack} />

      <div className="relative z-10 w-full sm:max-w-2xl max-h-[100dvh] sm:max-h-[90dvh] h-[100dvh] sm:h-auto glass-panel-sharp sm:rounded-3xl flex flex-col overflow-hidden animate-xz-overlay">
        <header className="shrink-0 h-[58px] px-3 sm:px-5 flex items-center gap-3 border-b border-white/[0.08] pt-safe">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            data-testid="tool-back-btn"
            className="glass-btn-secondary min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-[#dce5f3] hover:text-white shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="font-display font-semibold text-base text-white truncate">
              {tool.title}
            </h2>
            <p className="text-[11px] text-[#8f9eb6] truncate">{tool.subtitle}</p>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[#7fb0ee] pr-1 shrink-0">
            #{String(tool.order).padStart(2, '0')}
          </span>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 pb-safe">
          {children}
        </div>
      </div>
    </div>
  );
}

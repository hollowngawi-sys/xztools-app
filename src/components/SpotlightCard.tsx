import { useCallback, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react';

interface SpotlightButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

/**
 * Interactive Neumorphic + Liquid Glass button card with pointer-tracking
 * radial spotlight glow updated via CSS variables (zero React re-renders).
 */
export function SpotlightCardButton({
  className = '',
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}: SpotlightButtonProps) {
  const handleMove = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
      el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
      el.style.setProperty('--spot-opacity', '1');
      onPointerMove?.(e);
    },
    [onPointerMove]
  );

  const handleLeave = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.style.setProperty('--spot-opacity', '0');
      onPointerLeave?.(e);
    },
    [onPointerLeave]
  );

  return (
    <button
      {...rest}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`spotlight-card ${className}`}
    >
      {children}
    </button>
  );
}

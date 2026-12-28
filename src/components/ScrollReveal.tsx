import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Optional delay in ms for elements entering the viewport together (1-by-1 stagger). */
  staggerMs?: number;
  /** Vertical slide distance in pixels before reveal. */
  offsetY?: number;
}

/**
 * Reveals children one-by-one as the user scrolls down using IntersectionObserver.
 * Compositor-only transform/opacity transition; immediately visible if prefers-reduced-motion is on.
 */
export function ScrollReveal({
  children,
  className = '',
  style,
  staggerMs = 0,
  offsetY = 22,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
    return !('IntersectionObserver' in window);
  });

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node) return;

    let timer: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            if (staggerMs > 0) {
              timer = window.setTimeout(() => setVisible(true), staggerMs);
            } else {
              setVisible(true);
            }
            observer.unobserve(entry.target);
          }
        }
      },
      {
        threshold: 0.06,
        rootMargin: '0px 0px -18px 0px',
      }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [staggerMs, visible]);

  return (
    <div
      ref={ref}
      data-revealed={visible ? 'true' : 'false'}
      className={`scroll-reveal-item ${visible ? 'is-revealed' : ''} ${className}`}
      style={{
        ...style,
        ['--reveal-y' as string]: `${offsetY}px`,
      }}
    >
      {children}
    </div>
  );
}

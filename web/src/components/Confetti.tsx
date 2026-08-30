import { useState, useEffect } from 'react';

const COLORS = ['#22C55E', '#3B82F6', '#8B5CF6', '#F59E0B', '#EF4444', '#EC4899'];
const COUNT = 40;

interface Piece {
  id: number;
  left: number;
  color: string;
  delay: number;
  size: number;
  duration: number;
  round: boolean;
}

/** One burst per mount. Rendering the component *is* the trigger — callers
 * mount it when they want confetti and unmount it when they don't, instead of
 * toggling an `active` prop.
 *
 * That is what keeps this lint-clean and correct at once: the randomized
 * pieces are built in a `useState` initializer, which React runs exactly once
 * per mount and is the one place impure work like `Math.random()` belongs. An
 * effect pushing them into state costs an extra render at the emotional peak
 * of a finished lesson, and a `useMemo` would be free to recompute (giving a
 * different burst mid-animation under StrictMode or a future React). */
export function Confetti() {
  const [pieces] = useState<Piece[]>(() =>
    Array.from({ length: COUNT }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      delay: Math.random() * 1000,
      size: 6 + Math.random() * 6,
      duration: 2000 + Math.random() * 1000,
      round: Math.random() > 0.5,
    })),
  );
  const [done, setDone] = useState(false);

  useEffect(() => {
    const maxDuration = Math.max(...pieces.map((p) => p.delay + p.duration));
    // Fires from a timer, not synchronously in the effect body — the DOM is
    // torn down once the animation has actually finished.
    const timer = setTimeout(() => setDone(true), maxDuration + 200);
    return () => clearTimeout(timer);
  }, [pieces]);

  if (done) return null;

  return (
    <>
      <style>{`
        @keyframes confetti-fall {
          from {
            transform: translateY(-10px) rotate(0deg);
            opacity: 1;
          }
          to {
            transform: translateY(100vh) rotate(720deg);
            opacity: 0;
          }
        }
      `}</style>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 9999,
          overflow: 'hidden',
        }}
      >
        {pieces.map((p) => (
          <div
            key={p.id}
            style={{
              position: 'absolute',
              top: 0,
              left: `${p.left}%`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              borderRadius: p.round ? '50%' : '2px',
              background: p.color,
              animation: `confetti-fall ${p.duration}ms ease-in ${p.delay}ms both`,
            }}
          />
        ))}
      </div>
    </>
  );
}

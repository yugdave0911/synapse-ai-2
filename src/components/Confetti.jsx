// src/components/Confetti.jsx — a lightweight, dependency-free celebration burst.
// Renders a fixed-position layer of colored pieces that fall + spin, then
// unmounts itself. Used when a patient earns a badge. Respects reduced-motion.
import { useEffect, useMemo, useState } from 'react';

const COLORS = ['#C96F5B', '#E5A08E', '#D6B985', '#B8C29E', '#D8A69A', '#CBB8A5'];

export default function Confetti({ count = 44, duration = 1700, onDone }) {
  const [show, setShow] = useState(true);

  const reduced = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => {
    const left = Math.random() * 100;
    const drift = (Math.random() * 2 - 1) * 90; // px horizontal drift
    const delay = Math.random() * 0.25;
    const dur = duration / 1000 - delay - Math.random() * 0.3;
    const rot = Math.floor(Math.random() * 360);
    const w = 6 + Math.floor(Math.random() * 6);
    const h = 8 + Math.floor(Math.random() * 8);
    return {
      key: i,
      style: {
        left: `${left}%`,
        width: w,
        height: h,
        background: COLORS[i % COLORS.length],
        borderRadius: i % 3 === 0 ? '50%' : '2px',
        '--drift': `${drift}px`,
        '--rot': `${rot}deg`,
        animationDelay: `${delay}s`,
        animationDuration: `${Math.max(0.8, dur)}s`,
      },
    };
  }), [count, duration]);

  useEffect(() => {
    if (reduced) { setShow(false); onDone?.(); return; }
    const t = setTimeout(() => { setShow(false); onDone?.(); }, duration + 300);
    return () => clearTimeout(t);
  }, [duration, reduced, onDone]);

  if (!show || reduced) return null;

  return (
    <div className="confetti-layer" aria-hidden="true">
      {pieces.map((p) => <span key={p.key} className="confetti-piece" style={p.style} />)}
    </div>
  );
}

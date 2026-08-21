// src/components/ScreenSkeleton.jsx — placeholder shown while a screen's rows
// load. Every store hook already exposes `loading`; before this, almost no
// screen used it, so each tab rendered its empty state ("0 kcal", "no entries")
// and then snapped to real data — reading as data loss rather than latency.
export default function ScreenSkeleton({ rows = 3, chart = false }) {
  return (
    <div className="sec active" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading your data…</span>
      <div className="skel skel-card" style={{ height: 78 }} />
      {chart && <div className="skel skel-card" style={{ height: 168 }} />}
      {Array.from({ length: rows }).map((_, i) => (
        <div className="skel skel-card" key={i} style={{ height: 64 }} />
      ))}
    </div>
  );
}

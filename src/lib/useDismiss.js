// src/lib/useDismiss.js — persistent tip dismissal.
// Each screen's info tip can be dismissed once; the decision persists in
// localStorage so it never comes back. The hook is intentionally simple —
// no server round-trip, no context, just a key and a boolean.
import { useState } from 'react';

const PREFIX = 'synapse:tipDismissed:';

export function useDismiss(key) {
  const storageKey = PREFIX + key;
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
  });
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(storageKey, '1'); } catch { /* ignore */ }
  };
  return [dismissed, dismiss];
}

// src/lib/coachPrefs.js
// How the patient wants their coach to talk to them — the "tune to my
// personality" layer. Explicit style controls + a free-text "about me" + a
// persistent memory list + recent feedback signals. Stored per-user in
// localStorage (no schema migration) and sent to coach.mjs with each request,
// where it's woven into the system prompt (the Safety rules always win).
//
// Habit tuning (adapting to behaviour) is computed the OTHER way — server-side
// in coach.mjs from the patient's own logs — so it needs nothing here.
import { useSyncExternalStore } from 'react';
import { getUid } from './auth';

export const DEFAULT_PREFS = { detail: 'balanced', push: 'balanced', humor: 'some', about: '', memory: [], feedback: [] };

const keyFor = () => `synapse:coachPrefs:${getUid()}`;
let cache = null;
const listeners = new Set();

function read() {
  if (!cache) {
    try {
      const raw = JSON.parse(localStorage.getItem(keyFor()) || 'null');
      cache = raw ? { ...DEFAULT_PREFS, ...raw } : { ...DEFAULT_PREFS };
    } catch { cache = { ...DEFAULT_PREFS }; }
  }
  return cache;
}
function commit(next) {
  cache = next;
  try { localStorage.setItem(keyFor(), JSON.stringify(next)); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}
function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }

export function useCoachPrefs() {
  const prefs = useSyncExternalStore(subscribe, read, () => DEFAULT_PREFS);
  return {
    prefs,
    setPref: (k, v) => commit({ ...read(), [k]: v }),
    addMemory: (text) => {
      const t = String(text || '').trim();
      if (!t) return;
      const cur = read();
      if (cur.memory.includes(t)) return;
      commit({ ...cur, memory: [...cur.memory, t].slice(-20) });
    },
    removeMemory: (text) => {
      const cur = read();
      commit({ ...cur, memory: cur.memory.filter((m) => m !== text) });
    },
    // A quick tune from a coach reply: adjust the matching style dial AND record
    // the human-readable signal so the coach can acknowledge it.
    addFeedback: (label, patch) => {
      const cur = read();
      const feedback = [...cur.feedback, label].slice(-5);
      commit({ ...cur, ...(patch || {}), feedback });
    },
  };
}

/** Non-reactive read, for fetch callers assembling a request body. */
export const currentPrefs = () => read();

// src/lib/coach.js
// Which of the 10 coaches the patient has chosen. Stored per-user in
// localStorage (a personal preference — no schema migration needed) and exposed
// through a tiny external store so every avatar on screen (tab bar, chat widget,
// Home briefing) re-renders the instant the choice changes.
import { useSyncExternalStore } from 'react';
import { getUid } from './auth';
import { DEFAULT_COACH, coachById } from '../patient/data/coaches';

const keyFor = () => `synapse:coach:${getUid()}`;
let current = null; // cached snapshot (stable string identity for useSyncExternalStore)
const listeners = new Set();

function read() {
  if (current == null) {
    try { current = localStorage.getItem(keyFor()) || DEFAULT_COACH; }
    catch { current = DEFAULT_COACH; }
  }
  return current;
}

export function setCoach(id) {
  if (id === current) return;
  current = id;
  try { localStorage.setItem(keyFor(), id); } catch { /* ignore */ }
  // Switching coach makes the cached morning briefing stale (wrong voice) — drop
  // it so it regenerates in the new coach's personality.
  try { localStorage.removeItem('synapse:coachBriefing'); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }

/** Current coach id (reactive). */
export function useCoachId() {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_COACH);
}

/** Current coach id + full record + setter. */
export function useCoach() {
  const id = useCoachId();
  return { coachId: id, coach: coachById(id), setCoach };
}

/** Non-reactive read, for fetch callers assembling a request body. */
export const currentCoachId = () => read();

/** Has the patient made an explicit choice yet? (false = show first-run intro). */
export function hasChosenCoach() {
  try { return localStorage.getItem(keyFor()) != null; } catch { return false; }
}

// src/lib/patient.js
// The patient's clinical profile + goals. Keyed by the authenticated user when
// Supabase is configured (see auth.jsx); falls back to localStorage otherwise.
//
// This is a SHARED store, not per-component state. Every caller subscribes to
// one snapshot, so editing a field in the Profile sheet immediately updates the
// Emergency tab, Home, Nutrition and Exercise behind it. (With per-hook state,
// saving an emergency phone number left the Emergency screen still reading
// "Not set" until a remount — which on that screen is a safety problem.)
//
// Writes are DEBOUNCED: the snapshot updates synchronously so typing stays
// responsive, while the Supabase round-trip is batched. Typing a DMT name used
// to fire one UPDATE per keystroke; now it fires one, after you pause. Pending
// edits flush on unmount and when the page is backgrounded, so nothing is lost
// if the app is closed mid-edit.

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase, isSupabaseConfigured } from './supabase';
import { useAuth, getUid } from './auth';

// Generic defaults (goals + weight). A real account's clinical fields come from
// the seeded patient_profile row and the Profile editor; these are just the
// initial/fallback values so the UI never shows another patient's data.
export const DEFAULT_PROFILE = {
  name: '',
  dob: '',
  condition: '',
  dmt: '',
  diagnosis_date: '',
  last_infusion: '',
  next_infusion: '',
  // Goal columns are legacy: nothing in the app scores you against a target any
  // more (calorie/macro goals went with the Nutrition redesign, the weekly
  // minutes target with Exercise). Kept only so old saved rows still load.
  cal_goal: 2000,
  carb_goal: 250,
  prot_goal: 120,
  fat_goal: 65,
  weekly_exercise_min: 150,
  weight_kg: 70, // used by the exercise calorie-burn estimate (MET formula)
  dietary_notes: '',
  // --- emergency / ER details (surfaced on the Emergency tab) ---
  // Intentionally blank by default: the Emergency screen must never show a
  // number or a diagnosis that isn't this patient's own.
  allergies: '',
  neurologist_name: '',
  neuro_phone: '',
  primary_care_phone: '',
  infusion_phone: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  nearest_er: '',
};

const LS_KEY = 'synapse:patientProfile';
const SAVE_DELAY = 700; // ms of quiet before a write goes out

function readLocalProfile() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? { ...DEFAULT_PROFILE, ...JSON.parse(raw) } : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

// ---------------------------------------------------------------------------
// Shared store
// ---------------------------------------------------------------------------
let store = {
  profile: readLocalProfile(),
  loading: isSupabaseConfigured,
  saving: 'idle', // idle | saving | saved
};
const listeners = new Set();
const getSnapshot = () => store;
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
function setStore(patch) {
  store = { ...store, ...patch };
  listeners.forEach((fn) => fn());
}

let fetchedFor = null;   // uid whose row we've already loaded
let pending = {};        // fields awaiting a write
let timer = null;
let savedTimer = null;

// Push whatever has accumulated in `pending` to Supabase.
function flush() {
  clearTimeout(timer);
  timer = null;
  const patch = pending;
  if (!isSupabaseConfigured || Object.keys(patch).length === 0) return;
  pending = {};
  const id = getUid();
  if (!id) return;

  setStore({ saving: 'saving' });
  supabase
    .from('patient_profile')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('patient_id', id)
    .then(({ error }) => {
      if (error) {
        console.warn('Profile update failed:', error.message);
        // Surface it. A silent failure here means someone types an emergency
        // contact, gets no feedback, and only finds out it never saved when
        // they actually need the number.
        setStore({ saving: 'error', saveError: error.message });
        return;
      }
      setStore({ saving: 'saved' });
      clearTimeout(savedTimer);
      savedTimer = setTimeout(() => setStore({ saving: 'idle' }), 1600);
    });
}

// Merge a partial profile (e.g. { cal_goal: 1800 }) into the shared snapshot.
function updateProfile(patch) {
  const next = { ...store.profile, ...patch };
  setStore({ profile: next });

  if (!isSupabaseConfigured) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    return;
  }
  pending = { ...pending, ...patch };
  clearTimeout(timer);
  timer = setTimeout(flush, SAVE_DELAY);
}

// Don't lose an in-flight edit when the app is backgrounded or closed — on
// mobile, switching apps is the common way to "leave" a form. Registered once,
// at module level, so it survives any individual component unmounting.
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
}

/**
 * Patient profile + goals.
 *   const { profile, update, loading, saving } = usePatientProfile();
 * `saving` is 'idle' | 'saving' | 'saved' — drive a save indicator with it.
 */
export function usePatientProfile() {
  const { user } = useAuth();
  const uid = user?.id;
  const snap = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    if (!uid) return;            // wait for auth
    if (fetchedFor === uid) return; // one fetch per account, shared by all callers
    fetchedFor = uid;

    let active = true;
    (async () => {
      const { data } = await supabase
        .from('patient_profile')
        .select('*')
        .eq('patient_id', uid)
        .maybeSingle();
      if (!active) return;
      setStore({ profile: { ...DEFAULT_PROFILE, ...(data || {}) }, loading: false });
    })();
    return () => {
      active = false;
    };
  }, [uid]);

  const update = useCallback((patch) => updateProfile(patch), []);

  return {
    profile: snap.profile,
    update,
    loading: snap.loading,
    saving: snap.saving,
    saveError: snap.saveError,
  };
}

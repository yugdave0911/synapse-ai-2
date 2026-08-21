// src/lib/auth.jsx
// Supabase email/password auth: a React context for the UI plus module-level
// getUid()/getToken() so the non-component data hooks (store.js, patient.js) and
// fetch callers can read the current user without prop-threading.
//
// Offline fallback: when Supabase isn't configured there is no auth — the app
// runs against localStorage and getUid() returns a fixed demo id.

import { createContext, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabase';

export const DEMO_UID = '00000000-0000-0000-0000-000000000001';

let _uid = isSupabaseConfigured ? null : DEMO_UID;
let _token = null;

/** Current authenticated user id (or the demo id when Supabase is unconfigured). */
export const getUid = () => _uid;
/** Current access token, for authorizing Netlify Function calls. */
export const getToken = () => _token;

/**
 * Like getToken(), but async and self-healing: asks Supabase for the current
 * session, which transparently refreshes an expired access token (using the
 * long-lived refresh token) before returning. Call this right before any
 * Netlify Function fetch so a stale tab never sends an expired JWT ("Invalid
 * session"). Falls back to the cached token if the refresh can't run.
 */
export async function getFreshToken() {
  if (!isSupabaseConfigured) return _token;
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) {
      _token = data.session.access_token;
      _uid = data.session.user?.id || _uid;
    }
  } catch { /* keep the cached token */ }
  return _token;
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return; // offline: no auth
    let active = true;

    function apply(s) {
      setSession(s);
      _uid = s?.user?.id || null;
      _token = s?.access_token || null;
      if (s?.user) loadProfile(s.user.id);
      else setProfile(null);
    }

    async function loadProfile(id) {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
      // A read error here (e.g. an RLS misconfiguration) would otherwise pass
      // silently and drop the user's role — making a physician look like a
      // patient. Surface it so it's diagnosable instead of a mystery.
      if (error) console.error('Failed to load profile — role/routing will be wrong:', error.message);
      if (active) setProfile(data || null);
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      apply(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => apply(s));

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = {
    user: session?.user || null,
    profile,
    role: profile?.role || (isSupabaseConfigured ? null : 'patient'),
    loading,
    refreshProfile: async () => {
      if (!session?.user) return;
      const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
      setProfile(data || null);
    },
    signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
    signUp: (email, password, meta) => supabase.auth.signUp({ email, password, options: { data: meta } }),
    signOut: () => supabase.auth.signOut(),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return (
    useContext(AuthContext) || {
      user: null,
      profile: null,
      role: isSupabaseConfigured ? null : 'patient',
      loading: false,
    }
  );
}

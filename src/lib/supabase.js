// src/lib/supabase.js
// Browser-side Supabase client. Uses the PUBLIC anon key only —
// it can upload files and read the document list, nothing more.
// (The service-role key lives only in Netlify Functions.)
//
// Created lazily and defensively: if the env vars aren't set yet, the
// patient-app tabs still load fine — only the Assistant's Documents view
// shows a "not configured" notice instead of crashing the whole app.

import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

if (!isSupabaseConfigured) {
  console.warn(
    'Supabase is not configured. Copy .env.example to .env and set ' +
      'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable the document library.'
  );
}

export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, {
      // Keep the session alive across reloads and refresh the access token
      // BEFORE it expires — otherwise a tab left open >1h starts sending an
      // expired JWT and every request (docs list, function calls) 401s with
      // "Invalid session". See getFreshToken() in lib/auth for the belt-and-braces.
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

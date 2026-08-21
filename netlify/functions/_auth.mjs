// netlify/functions/_auth.mjs
// Shared helper: verify the caller's Supabase session token and return their
// user id + profile. The functions use the service-role key (which bypasses
// RLS), so they must scope queries to this verified uid themselves.

import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export async function requireUser(req) {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return { error: 'Not signed in', status: 401 };

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return { error: 'Invalid session', status: 401 };

  const uid = data.user.id;
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
  return { uid, profile, user: data.user };
}

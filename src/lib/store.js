// src/lib/store.js
// Single data-access layer for all patient-app tabs.
//
// `useStore` still persists simple state to localStorage (symptoms, calendar,
// questions, education).
//
// `useDailyLog` is the per-day nutrition/exercise log. It now reads/writes
// Supabase when configured (so a server-side function — and eventually other
// devices — can see the data), and falls back to localStorage when it isn't,
// so the app still runs locally without a backend. Components don't change
// based on which backend is active.

import { useCallback, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabase';
import { getUid } from './auth';

const PREFIX = 'synapse:';

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or blocked — fail silently */
  }
}

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Persistent state, same signature as useState.
 *   const [foods, setFoods] = useStore('foods', []);
 */
export function useStore(key, initialValue) {
  const [value, setValue] = useState(() => read(key, initialValue));

  useEffect(() => {
    write(key, value);
  }, [key, value]);

  // Keep tabs in sync if the app is open in two places
  useEffect(() => {
    function onStorage(e) {
      if (e.key === PREFIX + key && e.newValue != null) {
        try { setValue(JSON.parse(e.newValue)); } catch { /* ignore */ }
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const set = useCallback((v) => setValue(v), []);
  return [value, set];
}

/**
 * Local calendar day as "YYYY-MM-DD". Uses local date parts (not toISOString)
 * so the day boundary is the user's local midnight, not UTC.
 */
export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function daysAgoKey(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return todayKey(d);
}

/**
 * Per-day log of entries, grouped by local day.
 *
 *   const { today, addToday, removeById, history, loading } =
 *     useDailyLog('foodLog', 'nutrition_logs');
 *
 * - `lsKey`  localStorage key used when Supabase isn't configured.
 * - `table`  Supabase table used when it is ('nutrition_logs'/'exercise_logs').
 *
 * Entries always carry an `id` (Supabase UUID, or a generated one offline) so
 * removal is id-based in both modes. `history` is { 'YYYY-MM-DD': entry[] }
 * over the trailing HISTORY_DAYS days — wide enough for the 30/90-day trend
 * views. (It used to fetch only 7 days, which silently made every nutrition and
 * exercise trend render almost empty no matter how much the patient had logged.)
 */
const HISTORY_DAYS = 90;

export function useDailyLog(lsKey, table) {
  const day = todayKey();
  const [byDay, setByDay] = useState({});
  const [loading, setLoading] = useState(isSupabaseConfigured);

  // ---- initial load ----
  useEffect(() => {
    let active = true;

    if (isSupabaseConfigured) {
      (async () => {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('patient_id', getUid())
          .gte('log_date', daysAgoKey(HISTORY_DAYS - 1)) // trailing window for trends
          .order('created_at', { ascending: true });
        if (!active) return;
        const map = {};
        if (!error && data) {
          for (const row of data) (map[row.log_date] ||= []).push(row);
        }
        setByDay(map);
        setLoading(false);
      })();
    } else {
      // localStorage fallback: { 'YYYY-MM-DD': entry[] } (migrate legacy array)
      const stored = read(lsKey, {});
      const map = Array.isArray(stored) ? { [day]: stored } : stored || {};
      for (const arr of Object.values(map)) {
        for (const e of arr) if (!e.id) e.id = uid(); // backfill ids on old data
      }
      setByDay(map);
      setLoading(false);
    }

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lsKey, table]);

  const today = byDay[day] || [];

  const addToday = useCallback(
    async (entry) => {
      if (isSupabaseConfigured) {
        const tempId = uid();
        const optimistic = { id: tempId, patient_id: getUid(), log_date: day, ...entry };
        setByDay((m) => ({ ...m, [day]: [...(m[day] || []), optimistic] }));
        const { data, error } = await supabase
          .from(table)
          .insert({ patient_id: getUid(), log_date: day, ...entry })
          .select()
          .single();
        if (!error && data) {
          // swap the optimistic row for the persisted one (real id)
          setByDay((m) => ({
            ...m,
            [day]: (m[day] || []).map((e) => (e.id === tempId ? data : e)),
          }));
        }
      } else {
        setByDay((m) => {
          const next = { ...m, [day]: [...(m[day] || []), { id: uid(), ...entry }] };
          write(lsKey, next);
          return next;
        });
      }
    },
    [day, lsKey, table],
  );

  const removeById = useCallback(
    async (id) => {
      setByDay((m) => {
        const next = { ...m, [day]: (m[day] || []).filter((e) => e.id !== id) };
        if (!isSupabaseConfigured) write(lsKey, next);
        return next;
      });
      if (isSupabaseConfigured) await supabase.from(table).delete().eq('id', id);
    },
    [day, lsKey, table],
  );

  return { today, history: byDay, addToday, removeById, loading };
}

/**
 * One-row-per-day time series (Sleep, Mood, Readiness). Supabase-aware with a
 * localStorage fallback. Each entry carries a local `date` ("YYYY-MM-DD"), which
 * maps to the table's `log_date` column; saving a date that already exists
 * replaces it (upsert).
 *
 *   const { rows, upsert, loading } = useDatedRows('sleepLog', 'sleep_logs');
 */
export function useDatedRows(lsKey, table) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    let active = true;
    if (isSupabaseConfigured) {
      (async () => {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('patient_id', getUid())
          .order('log_date', { ascending: true });
        if (!active) return;
        if (!error && data) setRows(data.map((r) => ({ ...r, date: r.log_date })));
        setLoading(false);
      })();
    } else {
      setRows(read(lsKey, []));
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [lsKey, table]);

  const upsert = useCallback(
    async (entry) => {
      // Optimistic: replace any same-date row, keep sorted.
      setRows((prev) => {
        const next = [...prev.filter((r) => r.date !== entry.date), entry].sort((a, b) =>
          a.date.localeCompare(b.date),
        );
        if (!isSupabaseConfigured) write(lsKey, next);
        return next;
      });
      if (isSupabaseConfigured) {
        const { date, ...rest } = entry;
        await supabase
          .from(table)
          .upsert({ patient_id: getUid(), log_date: date, ...rest }, { onConflict: 'patient_id,log_date' });
      }
    },
    [lsKey, table],
  );

  return { rows, upsert, loading };
}

/**
 * A single JSON blob per patient (e.g. roadmap progress). Supabase-aware with a
 * localStorage fallback. Same setter signature as useState (value or updater).
 *
 *   const [progress, setProgress] = useKeyValueRow('roadmapProgress', 'roadmap_progress');
 */
export function useKeyValueRow(lsKey, table, initial = {}) {
  const [value, setValue] = useState(initial);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    let active = true;
    if (isSupabaseConfigured) {
      (async () => {
        const { data, error } = await supabase
          .from(table)
          .select('progress')
          .eq('patient_id', getUid())
          .maybeSingle();
        if (!active) return;
        if (!error && data && data.progress) setValue(data.progress);
        setLoading(false);
      })();
    } else {
      setValue(read(lsKey, initial));
      setLoading(false);
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lsKey, table]);

  const set = useCallback(
    (updater) => {
      setValue((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (isSupabaseConfigured) {
          supabase
            .from(table)
            .upsert({ patient_id: getUid(), progress: next, updated_at: new Date().toISOString() }, { onConflict: 'patient_id' })
            .then(({ error }) => { if (error) console.warn('Roadmap save failed:', error.message); });
        } else {
          write(lsKey, next);
        }
        return next;
      });
    },
    [lsKey, table],
  );

  return [value, set, loading];
}

/**
 * A general list of rows with add / update / remove (Calendar events, provider
 * questions, resources). Supabase-aware with a localStorage fallback. Rows
 * always carry a stable `id`. `defaults` seed the list the first time it's
 * empty (once per browser, guarded by a flag) so the demo isn't blank.
 *
 *   const { rows, add, update, remove, loading } =
 *     useRows('events', 'events', eventsDefault);
 */
export function useRows(lsKey, table, defaults = []) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const seededKey = `seeded:${table}`;

  useEffect(() => {
    let active = true;
    if (isSupabaseConfigured) {
      (async () => {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('patient_id', getUid())
          .order('created_at', { ascending: true });
        if (!active) return;
        if (error) { setLoading(false); return; }
        if ((!data || data.length === 0) && defaults.length && !read(seededKey, false)) {
          const { data: inserted, error: insErr } = await supabase
            .from(table)
            .insert(defaults.map((d) => ({ patient_id: getUid(), ...d })))
            .select();
          if (!active) return;
          if (!insErr) {
            write(seededKey, true);
            setRows(inserted || []);
          }
        } else {
          setRows(data || []);
        }
        setLoading(false);
      })();
    } else {
      const stored = read(lsKey, defaults).map((r) => (r.id ? r : { ...r, id: uid() }));
      write(lsKey, stored);
      setRows(stored);
      setLoading(false);
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lsKey, table]);

  const persist = (next) => { if (!isSupabaseConfigured) write(lsKey, next); };

  const add = useCallback(
    async (row) => {
      const tempId = uid();
      setRows((prev) => { const next = [...prev, { id: tempId, ...row }]; persist(next); return next; });
      if (isSupabaseConfigured) {
        const { data } = await supabase.from(table).insert({ patient_id: getUid(), ...row }).select().single();
        if (data) setRows((prev) => prev.map((r) => (r.id === tempId ? data : r)));
      }
    },
    [lsKey, table],
  );

  const update = useCallback(
    async (id, patch) => {
      setRows((prev) => { const next = prev.map((r) => (r.id === id ? { ...r, ...patch } : r)); persist(next); return next; });
      if (isSupabaseConfigured) await supabase.from(table).update(patch).eq('id', id);
    },
    [lsKey, table],
  );

  const remove = useCallback(
    async (id) => {
      setRows((prev) => { const next = prev.filter((r) => r.id !== id); persist(next); return next; });
      if (isSupabaseConfigured) await supabase.from(table).delete().eq('id', id);
    },
    [lsKey, table],
  );

  return { rows, add, update, remove, loading };
}

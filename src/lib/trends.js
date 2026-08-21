// src/lib/trends.js — the shared aggregation layer behind every trend view.
//
// One place that knows how to turn raw logs into a series, so Exercise, Sleep,
// Mood, Symptoms, Nutrition and Energy all bucket dates identically. Everything
// works on LOCAL calendar days (todayKey), never UTC, so a late-night entry
// lands on the day the patient actually lived.

import { todayKey } from './store';

export const RANGES = [
  { key: 7, label: '7d' },
  { key: 30, label: '30d' },
  { key: 90, label: '90d' },
];

/** Last `n` local day-keys, oldest → newest, gaps included. */
export function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(todayKey(new Date(Date.now() - i * 86400000)));
  return out;
}

/** "Jul 21" for axis labels; short form keeps 30/90-day axes readable. */
export function shortDate(key) {
  const d = new Date(key + 'T00:00:00');
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Weekday + date, for history list headings ("Mon, Jul 4"). */
export function longDate(key) {
  const d = new Date(key + 'T00:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * Daily series over the last `days`.
 *   rows      any[]                    raw log rows
 *   dateOf    (row) => 'YYYY-MM-DD'    how to read the row's day
 *   valueOf   (row) => number          the metric
 *   agg       'sum' | 'avg' | 'count' | 'max'
 * Days with no rows come back as null (a genuine gap), NOT 0 — a day you didn't
 * log is not a day you scored zero, and plotting it as 0 would invent a crash.
 */
export function dailySeries(rows, { days = 30, dateOf, valueOf, agg = 'sum' } = {}) {
  const keys = lastDays(days);
  const buckets = new Map(keys.map((k) => [k, []]));
  for (const r of rows || []) {
    const k = dateOf ? dateOf(r) : r.date || r.log_date;
    if (buckets.has(k)) buckets.get(k).push(valueOf ? valueOf(r) : 1);
  }
  return keys.map((k) => {
    const vals = buckets.get(k).filter((v) => typeof v === 'number' && !Number.isNaN(v));
    if (!vals.length) return { key: k, value: null };
    let value;
    if (agg === 'count') value = buckets.get(k).length;
    else if (agg === 'avg') value = vals.reduce((a, b) => a + b, 0) / vals.length;
    else if (agg === 'max') value = Math.max(...vals);
    else value = vals.reduce((a, b) => a + b, 0);
    return { key: k, value };
  });
}

/** Group a daily series into fixed 7-day buckets (oldest → newest). */
export function weeklyBuckets(series, agg = 'sum') {
  const out = [];
  for (let i = 0; i < series.length; i += 7) {
    const chunk = series.slice(i, i + 7);
    const vals = chunk.map((p) => p.value).filter((v) => v != null);
    const value = !vals.length
      ? null
      : agg === 'avg'
        ? vals.reduce((a, b) => a + b, 0) / vals.length
        : vals.reduce((a, b) => a + b, 0);
    out.push({ key: chunk[0].key, endKey: chunk[chunk.length - 1].key, value });
  }
  return out;
}

/** Group into ~30-day buckets for the monthly view. */
export function monthlyBuckets(series, agg = 'sum') {
  const out = [];
  for (let i = 0; i < series.length; i += 30) {
    const chunk = series.slice(i, i + 30);
    const vals = chunk.map((p) => p.value).filter((v) => v != null);
    const value = !vals.length
      ? null
      : agg === 'avg'
        ? vals.reduce((a, b) => a + b, 0) / vals.length
        : vals.reduce((a, b) => a + b, 0);
    out.push({ key: chunk[0].key, endKey: chunk[chunk.length - 1].key, value });
  }
  return out;
}

/**
 * Direction of travel: compares the most recent half of the window with the
 * half before it. `higherIsBetter:false` flips the wording for things like
 * symptom severity, where a rise is bad news.
 * Returns { dir:'up'|'down'|'flat', pct, label, tone:'good'|'bad'|'neutral' }.
 */
export function trendIndicator(series, { higherIsBetter = true, minPct = 5 } = {}) {
  const vals = series.map((p) => p.value).filter((v) => v != null);
  if (vals.length < 4) return { dir: 'flat', pct: 0, label: 'Not enough data yet', tone: 'neutral' };
  const half = Math.floor(vals.length / 2);
  const older = vals.slice(0, half);
  const recent = vals.slice(half);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const a = mean(older);
  const b = mean(recent);
  if (a === 0) return { dir: 'flat', pct: 0, label: 'Holding steady', tone: 'neutral' };
  const pct = Math.round(((b - a) / Math.abs(a)) * 100);
  if (Math.abs(pct) < minPct) return { dir: 'flat', pct, label: 'Holding steady', tone: 'neutral' };
  const dir = pct > 0 ? 'up' : 'down';
  const good = higherIsBetter ? pct > 0 : pct < 0;
  return {
    dir,
    pct,
    label: `${pct > 0 ? 'Up' : 'Down'} ${Math.abs(pct)}% vs earlier`,
    tone: good ? 'good' : 'bad',
  };
}

/** Consecutive days ending today that satisfy `hit`. */
export function streak(dayKeys, hit) {
  let n = 0;
  const keys = lastDays(400).reverse(); // newest → oldest
  for (const k of keys) {
    if (hit(k)) n++;
    else if (k !== keys[0]) break; // today not yet logged shouldn't break the run
    else continue;
  }
  return n;
}

/** Set of day-keys that have at least one row. */
export function loggedDays(rows, dateOf) {
  const s = new Set();
  for (const r of rows || []) s.add(dateOf ? dateOf(r) : r.date || r.log_date);
  return s;
}

/** Mean of a daily series, ignoring gaps. */
export function seriesAvg(series) {
  const vals = series.map((p) => p.value).filter((v) => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/** Sum of a daily series. */
export function seriesSum(series) {
  return series.reduce((a, p) => a + (p.value || 0), 0);
}

/** Rank entries by count, highest first. `counts` is a plain object. */
export function rank(counts, limit = 5) {
  return Object.entries(counts)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

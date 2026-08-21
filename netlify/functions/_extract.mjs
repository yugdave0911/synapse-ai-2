// netlify/functions/_extract.mjs
// Pure text helpers shared by ingest.mjs: chunking, web-page fetch + SSRF guard,
// and dependency-free HTML → text. Kept separate (no Supabase import) so they
// can be unit-tested locally without a backend — see scripts/test-link-ingest.mjs.

const CHUNK_SIZE = 1200;   // characters per chunk
const CHUNK_OVERLAP = 200; // overlap so sentences aren't cut off between chunks

export function chunkText(text) {
  const clean = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + CHUNK_SIZE, clean.length);
    if (end < clean.length) {
      const slice = clean.slice(start, end);
      const breakAt = Math.max(slice.lastIndexOf('\n\n'), slice.lastIndexOf('. '));
      if (breakAt > CHUNK_SIZE * 0.5) end = start + breakAt + 1;
    }
    const piece = clean.slice(start, end).trim();
    if (piece.length > 0) chunks.push(piece);
    if (end >= clean.length) break;
    start = end - CHUNK_OVERLAP;
  }
  return chunks;
}

// Basic SSRF guard: only http(s), and refuse localhost / private / link-local
// hosts so a link can't be used to reach internal services or cloud metadata.
export function assertSafeUrl(u) {
  let url;
  try { url = new URL(u); } catch { throw new Error('Invalid URL'); }
  if (!/^https?:$/.test(url.protocol)) throw new Error('Only http(s) links are supported');
  const h = url.hostname.toLowerCase();
  const blocked =
    h === 'localhost' || h.endsWith('.local') || h === '0.0.0.0' || h === '::1' ||
    /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h);
  if (blocked) throw new Error('That host is not allowed');
  return url.href;
}

export async function fetchPage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'SynapseBot/1.0 (care-team document ingest)', Accept: 'text/html,text/plain,*/*' },
    });
    if (!res.ok) throw new Error(`Fetch failed (${res.status})`);
    const ct = res.headers.get('content-type') || '';
    const body = await res.text();
    if (body.length > 3_000_000) throw new Error('Page is too large to ingest');
    return { ct, body };
  } finally {
    clearTimeout(timer);
  }
}

export function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'").replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, hx) => String.fromCharCode(parseInt(hx, 16)));
}

// Dependency-free HTML → readable text. Not a full readability pass, but it
// drops scripts/styles/markup and keeps the prose, which is what keyword
// retrieval needs. Returns the <title> too, for the document name.
export function htmlToText(html) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<\/(p|div|section|article|h[1-6]|li|tr|header|footer|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s).replace(/[ \t\f\v]+/g, ' ').replace(/\n[ \t]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title, text: s };
}

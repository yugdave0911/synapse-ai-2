// scripts/test-link-ingest.mjs
// Local check of the web-link ingestion pipeline — fetch a real public page,
// extract readable text, and chunk it. No Supabase, no deploy.
//   node scripts/test-link-ingest.mjs [url]

import { assertSafeUrl, fetchPage, htmlToText, chunkText } from '../netlify/functions/_extract.mjs';

const url = process.argv[2] || 'https://en.wikipedia.org/wiki/Myelin';

// SSRF guard should reject internal hosts.
for (const bad of ['http://localhost/x', 'http://169.254.169.254/', 'ftp://example.com', 'http://192.168.0.1/']) {
  let rejected = false;
  try { assertSafeUrl(bad); } catch { rejected = true; }
  console.log(`  guard ${rejected ? '✓ blocks' : '✗ ALLOWED'}  ${bad}`);
}

console.log(`\nFetching: ${url}`);
const safe = assertSafeUrl(url);
const { ct, body } = await fetchPage(safe);
console.log(`  content-type: ${ct}`);
console.log(`  raw html:     ${body.length.toLocaleString()} chars`);

const { title, text } = htmlToText(body);
console.log(`  title:        ${JSON.stringify(title)}`);
console.log(`  extracted:    ${text.length.toLocaleString()} chars of text`);

const chunks = chunkText(text);
console.log(`  chunks:       ${chunks.length} (target ~1200 chars, 200 overlap)`);
console.log(`  avg chunk:    ${Math.round(chunks.reduce((a, c) => a + c.length, 0) / (chunks.length || 1))} chars`);
console.log(`\n  first chunk preview:\n    ${chunks[0]?.slice(0, 240).replace(/\n/g, ' ')}…`);
console.log(`\n${title && text.length > 500 && chunks.length ? '✓ PASS — page extracted and chunked cleanly' : '✗ CHECK — little text extracted (JS-rendered or gated page?)'}`);

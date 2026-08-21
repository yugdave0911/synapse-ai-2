// netlify/functions/ingest.mjs
// Turns a source into searchable chunks. A source is either an uploaded FILE
// (in Supabase Storage) or a web LINK (kind='link', source_url set).
// Called by the frontend right after the document row is created.
//
// Flow: get text (download+extract a file, or fetch+strip a web page) → split
// into overlapping chunks → insert into `chunks` → mark document `ready`.

import { createClient } from '@supabase/supabase-js';
import { extractText, getDocumentProxy } from 'unpdf';
import { chunkText, assertSafeUrl, fetchPage, htmlToText } from './_extract.mjs';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY // server-only key, never shipped to the browser
);

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  let documentId;
  try {
    ({ documentId } = await req.json());
    if (!documentId) throw new Error('documentId is required');

    await supabase.from('documents').update({ status: 'processing' }).eq('id', documentId);

    const { data: doc, error: docErr } = await supabase
      .from('documents').select('*').eq('id', documentId).single();
    if (docErr || !doc) throw new Error('Document not found');

    // --- Get the text: a web link, or an uploaded file ---
    let text = '';
    if (doc.kind === 'link' || doc.source_url) {
      const safe = assertSafeUrl(doc.source_url);
      const { ct, body } = await fetchPage(safe);
      if (/html/i.test(ct) || /^\s*</.test(body)) {
        const extracted = htmlToText(body);
        text = extracted.text;
        // Prefer the page's own title over the raw URL for the display name.
        if (extracted.title && (!doc.name || doc.name === doc.source_url)) {
          await supabase.from('documents').update({ name: extracted.title.slice(0, 200) }).eq('id', documentId);
        }
      } else {
        text = body;
      }
      if (!text || text.trim().length < 20) {
        throw new Error('Could not read enough text from this page (it may be login-gated or rendered by JavaScript).');
      }
    } else {
      const { data: file, error: dlErr } = await supabase
        .storage.from('sources').download(doc.storage_path);
      if (dlErr) throw new Error(`Download failed: ${dlErr.message}`);

      const buffer = new Uint8Array(await file.arrayBuffer());
      const name = doc.name.toLowerCase();
      if (name.endsWith('.pdf')) {
        const pdf = await getDocumentProxy(buffer);
        const result = await extractText(pdf, { mergePages: true });
        text = result.text;
      } else {
        text = new TextDecoder('utf-8').decode(buffer);
      }
      if (!text || text.trim().length < 20) {
        throw new Error('No readable text found in this file (scanned PDFs need OCR first).');
      }
    }

    // --- Chunk and store ---
    const pieces = chunkText(text);
    const rows = pieces.map((content, i) => ({
      document_id: documentId,
      chunk_index: i,
      content,
    }));

    // Insert in batches of 100 to stay under payload limits
    for (let i = 0; i < rows.length; i += 100) {
      const { error: insErr } = await supabase.from('chunks').insert(rows.slice(i, i + 100));
      if (insErr) throw new Error(`Chunk insert failed: ${insErr.message}`);
    }

    await supabase.from('documents')
      .update({ status: 'ready', chunk_count: pieces.length, error: null })
      .eq('id', documentId);

    return Response.json({ ok: true, chunks: pieces.length });
  } catch (err) {
    if (documentId) {
      await supabase.from('documents')
        .update({ status: 'error', error: String(err.message || err) })
        .eq('id', documentId);
    }
    return Response.json({ ok: false, error: String(err.message || err) }, { status: 500 });
  }
};

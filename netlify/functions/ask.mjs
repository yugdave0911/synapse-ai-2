// netlify/functions/ask.mjs
// Grounded question answering.
//
// 1. Retrieve the most relevant chunks from the database (full-text search).
// 2. Hand ONLY those chunks to Claude with strict grounding instructions.
// 3. If the answer isn't in the documents, Claude says so instead of guessing.
//
// The Anthropic API key lives here on the server — never in the browser.

import { createClient } from '@supabase/supabase-js';
import Anthropic from '@anthropic-ai/sdk';
import { requireUser } from './_auth.mjs';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6';
const MAX_CHUNKS = 8;
const MAX_HISTORY = 10; // last N turns sent for conversational context

const SYSTEM_PROMPT = `You are the SYNAPSE Knowledge Assistant. You answer questions ONLY using the source excerpts provided inside <sources> tags.

Strict grounding rules — these override everything else:
1. Every factual claim in your answer must come from the provided sources. Never use outside knowledge, even if you are confident it is correct.
2. If the sources do not contain the answer, reply exactly in this spirit: "I can't find that in the uploaded documents." Then suggest what kind of document might contain it. Do not guess.
3. If the sources only partially answer the question, answer the part you can and clearly say which part isn't covered.
4. When you state a fact, mention which document it came from, e.g. (Source: medication-guide.pdf).
5. Never give medical advice beyond what the documents state. If asked for advice, present what the documents say and recommend discussing it with the care team.
6. Be concise and conversational. Plain language, short paragraphs.`;

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  try {
    const auth = await requireUser(req);
    if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

    const { question, history = [] } = await req.json();
    if (!question || !question.trim()) {
      return Response.json({ error: 'Question is required' }, { status: 400 });
    }

    // Scope retrieval to the asker's physician's documents (own docs if a
    // physician). An unlinked patient sees nothing rather than everyone's docs.
    const physScope = auth.profile?.role === 'physician' ? auth.uid : auth.profile?.physician_id;
    if (!physScope) {
      return Response.json({
        answer: "Your care team hasn't shared any documents yet, so there's nothing for me to look through. Once they do, I'll answer from those.",
        sources: [],
      });
    }

    // --- 1. Retrieve relevant chunks ---
    const { data: matches, error: rpcErr } = await supabase.rpc('match_chunks', {
      query_text: question,
      match_count: MAX_CHUNKS,
      filter_physician: physScope,
    });
    if (rpcErr) throw new Error(`Retrieval failed: ${rpcErr.message}`);

    if (!matches || matches.length === 0) {
      return Response.json({
        answer:
          "I can't find anything related to that in the uploaded documents. " +
          'Try rephrasing with different keywords, or upload a document that covers this topic.',
        sources: [],
      });
    }

    // --- 2. Build the grounded context block ---
    const sourcesBlock = matches
      .map(
        (m, i) =>
          `<source index="${i + 1}" document="${m.document_name}">\n${m.content}\n</source>`
      )
      .join('\n\n');

    const userContent = `<sources>\n${sourcesBlock}\n</sources>\n\nQuestion: ${question}`;

    // --- 3. Ask Claude (with short conversation history for follow-ups) ---
    const messages = [
      ...history.slice(-MAX_HISTORY).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userContent },
    ];

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages,
    });

    const answer = response.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n');

    // Deduplicate source documents for the citation chips in the UI
    const seen = new Set();
    const sources = matches
      .filter((m) => (seen.has(m.document_id) ? false : seen.add(m.document_id)))
      .map((m) => ({ documentId: m.document_id, name: m.document_name }));

    return Response.json({ answer, sources });
  } catch (err) {
    console.error(err);
    return Response.json({ error: String(err.message || err) }, { status: 500 });
  }
};

// netlify/functions/document-url.mjs
// Returns a short-lived signed URL for a care-team document, after checking the
// caller is allowed to see it: the physician who owns it, or a patient linked to
// that physician. The `sources` storage bucket is private and physician-only at
// the RLS level, so patients can't read it directly — this function (service
// role) mints the URL for them once access is verified.

import { createClient } from '@supabase/supabase-js';
import { requireUser } from './_auth.mjs';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  try {
    const auth = await requireUser(req);
    if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

    // `download: true` forces a save (Content-Disposition attachment); otherwise
    // the URL opens inline so a PDF renders in the browser's viewer.
    const { documentId, download = false } = await req.json();
    if (!documentId) return Response.json({ error: 'documentId required' }, { status: 400 });

    const { data: doc } = await supabase
      .from('documents').select('id, storage_path, physician_id, name').eq('id', documentId).maybeSingle();
    if (!doc) return Response.json({ error: 'Not found' }, { status: 404 });
    if (!doc.storage_path) return Response.json({ error: 'This item is a link, not a file.' }, { status: 400 });

    // Allowed if the caller owns the document, or is a patient of its physician.
    const isOwner = doc.physician_id === auth.uid;
    const isPatient = auth.profile?.physician_id && auth.profile.physician_id === doc.physician_id;
    if (!isOwner && !isPatient) return Response.json({ error: 'Not allowed' }, { status: 403 });

    const { data: signed, error } = await supabase.storage
      .from('sources').createSignedUrl(doc.storage_path, 300, download ? { download: doc.name } : {});
    if (error) return Response.json({ error: error.message }, { status: 500 });

    return Response.json({ url: signed.signedUrl, name: doc.name });
  } catch (err) {
    console.error('document-url error:', err);
    return Response.json({ error: String(err.message || err) }, { status: 500 });
  }
};

// src/components/SourceLibrary.jsx
// The centralized document library.
// - Drag & drop or pick files → uploaded to Supabase Storage
// - A row is created in `documents`, then the ingest function processes it
// - Supabase Realtime keeps the list live on EVERY open device:
//   upload a file on your laptop, watch it appear on your phone.

import { useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth, getUid, getToken } from '../lib/auth';

const ACCEPTED = '.pdf,.txt,.md,.csv';

const STATUS_META = {
  uploaded:   { label: 'Queued',     cls: 'queued' },
  processing: { label: 'Processing', cls: 'processing' },
  ready:      { label: 'Ready',      cls: 'ready' },
  error:      { label: 'Failed',     cls: 'error' },
};

function prettySize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function SourceLibrary() {
  const { role } = useAuth();
  const canEdit = role === 'physician'; // only physicians publish documents
  const [docs, setDocs] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const inputRef = useRef(null);

  // Initial load + realtime subscription
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    async function load() {
      const { data } = await supabase
        .from('documents')
        .select('*')
        .order('created_at', { ascending: false });
      if (active && data) setDocs(data);
    }
    load();

    const channel = supabase
      .channel('documents-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'documents' },
        (payload) => {
          setDocs((prev) => {
            if (payload.eventType === 'INSERT') {
              if (prev.some((d) => d.id === payload.new.id)) return prev;
              return [payload.new, ...prev];
            }
            if (payload.eventType === 'UPDATE') {
              return prev.map((d) => (d.id === payload.new.id ? payload.new : d));
            }
            if (payload.eventType === 'DELETE') {
              return prev.filter((d) => d.id !== payload.old.id);
            }
            return prev;
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusy(true);

    for (const file of files) {
      try {
        const path = `${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

        const { error: upErr } = await supabase.storage.from('sources').upload(path, file);
        if (upErr) throw upErr;

        const { data: doc, error: insErr } = await supabase
          .from('documents')
          .insert({
            name: file.name,
            storage_path: path,
            mime_type: file.type,
            size_bytes: file.size,
            status: 'uploaded',
            physician_id: getUid(),
          })
          .select()
          .single();
        if (insErr) throw insErr;

        // Kick off server-side processing (don't await per-file UI updates;
        // realtime will move the status to processing → ready)
        fetch('/.netlify/functions/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ documentId: doc.id }),
        });
      } catch (err) {
        alert(`Upload failed for ${file.name}: ${err.message || err}`);
      }
    }
    setBusy(false);
    if (inputRef.current) inputRef.current.value = '';
  }

  // Add a web page as a source: create a link-kind document row (no storage
  // file), then let the ingest function fetch + chunk it. Realtime moves it
  // uploaded → processing → ready, and rewrites the name to the page title.
  async function addLink() {
    const raw = linkUrl.trim();
    if (!raw) return;
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      if (!/^https?:$/.test(url.protocol)) throw new Error();
    } catch {
      alert('Please enter a valid web address (http/https).');
      return;
    }
    setBusy(true);
    try {
      const { data: doc, error } = await supabase
        .from('documents')
        .insert({ name: url.href, source_url: url.href, kind: 'link', status: 'uploaded', physician_id: getUid() })
        .select().single();
      if (error) throw error;
      setLinkUrl('');
      fetch('/.netlify/functions/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId: doc.id }),
      });
    } catch (err) {
      alert(`Could not add link: ${err.message || err}`);
    } finally {
      setBusy(false);
    }
  }

  async function removeDoc(doc) {
    if (!confirm(`Remove "${doc.name}" from the library?`)) return;
    if (doc.storage_path) await supabase.storage.from('sources').remove([doc.storage_path]);
    await supabase.from('documents').delete().eq('id', doc.id);
    setDocs((prev) => prev.filter((d) => d.id !== doc.id));
  }

  // The `sources` bucket is private, so we ask the server for a short-lived
  // signed URL (it checks the caller may see this document) and open that.
  async function openDoc(doc) {
    // A link opens its URL directly; a file needs a signed storage URL.
    if (doc.source_url) { window.open(doc.source_url, '_blank', 'noopener'); return; }
    try {
      const res = await fetch('/.netlify/functions/document-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ documentId: doc.id }),
      });
      const json = await res.json();
      if (res.ok && json.url) window.open(json.url, '_blank', 'noopener');
      else alert(json.error || 'Could not open this file.');
    } catch {
      alert('Could not open this file.');
    }
  }

  return (
    <div className="card library">
      <div className="library-head">
        <span className="eyebrow">Materials</span>
        <h2>Documents</h2>
        <p className="library-sub">
          {canEdit
            ? 'Upload handouts, care plans and guides. Your patients can open them in Learn, and the assistant can answer from them.'
            : 'Files shared by your care team — open any to read it. The assistant answers from these too.'}
        </p>
      </div>

      {!isSupabaseConfigured && (
        <div className="tip warn">
          <i className="ti ti-plug-connected" />The document library isn't connected yet. Set the Supabase keys in your environment (see the README) to enable uploads.
        </div>
      )}

      {canEdit ? (
        <div
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
        >
          <strong>{busy ? 'Uploading…' : 'Drop files or click to upload'}</strong>
          <span>PDF · TXT · MD · CSV</span>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED}
            multiple
            hidden
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>
      ) : null}

      {canEdit && (
        <div className="link-add">
          <span className="link-add-or">or add a web link</span>
          <div className="link-add-row">
            <input
              type="url"
              inputMode="url"
              placeholder="https://…"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addLink()}
            />
            <button className="bp2 link-add-btn" onClick={addLink} disabled={busy || !linkUrl.trim()}>
              <i className="ti ti-link" />Add link
            </button>
          </div>
        </div>
      )}

      {!canEdit && (
        <div className="tip" style={{ marginBottom: 14 }}>
          <i className="ti ti-info-circle" />These documents are shared by your care team. Ask the assistant a question and it answers only from them.
        </div>
      )}

      <ul className="doc-list">
        {docs.length === 0 && (
          <li className="doc-empty">
            {canEdit
              ? 'No documents yet. Upload a care plan, medication guide, or clinic handout to give the assistant something to work from.'
              : 'Your care team hasn’t shared any documents yet.'}
          </li>
        )}
        {docs.map((doc) => {
          const meta = STATUS_META[doc.status] || STATUS_META.uploaded;
          const isLink = doc.kind === 'link' || !!doc.source_url;
          return (
            <li key={doc.id} className="doc-item">
              <span className={`status-node ${meta.cls}`} title={meta.label} />
              <div className="doc-info">
                <span className="doc-name">
                  {isLink && <i className="ti ti-link doc-kind" />}{doc.name}
                </span>
                <span className="doc-meta">
                  {isLink ? 'Web link' : meta.label}
                  {isLink && doc.status !== 'ready' && ` · ${meta.label.toLowerCase()}`}
                  {doc.status === 'ready' && doc.chunk_count > 0 && ` · ${doc.chunk_count} sections`}
                  {doc.size_bytes ? ` · ${prettySize(doc.size_bytes)}` : ''}
                </span>
                {doc.status === 'error' && <span className="doc-error">{doc.error}</span>}
              </div>
              <button className="doc-open" onClick={() => openDoc(doc)} aria-label={`Open ${doc.name}`}>
                <i className="ti ti-external-link" />Open
              </button>
              {canEdit && (
                <button className="doc-remove" onClick={() => removeDoc(doc)} aria-label={`Remove ${doc.name}`}>
                  ×
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// src/patient/Library.jsx — the Learn hub's unified Library.
// Merges what used to be two separate tiles ("My documents" + "Resources") into
// one place: the files your care team has shared (view inline or download), the
// web links they've added, and your own saved resources — all filterable by
// topic. Physicians publish/manage documents from their own dashboard
// (SourceLibrary); here patients read + download them and curate personal links.
import { useEffect, useMemo, useState } from 'react';
import { useRows } from '../lib/store';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getFreshToken } from '../lib/auth';
import { eduTagLabels, eduTagClasses, eduTypeIcon, eduTypeClass, eduResourcesDefault } from './data/medical';

const FILTER_TAGS = ['all', 'ms', 'mogad', 'nmo', 'ae', 'diet', 'ex', 'gen'];

const RES_DEFAULTS = eduResourcesDefault.map((r) => ({
  title: r.title, type: r.type, tag: r.tag, author: r.author, url: r.url || '', lang: r.lang || null,
}));

// Documents have no topic column, so infer one from the file name for filtering.
function inferTag(name = '') {
  const s = name.toLowerCase();
  if (/nmosd|neuromyelitis/.test(s)) return 'nmo';
  if (/mog/.test(s)) return 'mogad';
  if (/encephalitis|\bae\b/.test(s)) return 'ae';
  if (/multiple sclerosis|ninds_ms|(^|[^a-z])ms([^a-z]|$)/.test(s)) return 'ms';
  if (/diet|nutrition/.test(s)) return 'diet';
  if (/exercise|physical activity/.test(s)) return 'ex';
  return 'gen';
}

function prettySize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const STATUS_LABEL = { uploaded: 'Queued', processing: 'Processing', ready: null, error: 'Unavailable' };

export default function Library() {
  const { rows: resources, add: addResource, remove: removeResource } =
    useRows('eduResources', 'resources', RES_DEFAULTS);
  const [docs, setDocs] = useState([]);
  const [filter, setFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ title: '', url: '', type: 'pdf', tag: 'gen', author: '' });
  const [opening, setOpening] = useState(null); // `${id}:${mode}` while a signed URL is fetched
  const [loadErr, setLoadErr] = useState('');

  // Care-team documents (files + web links). RLS scopes these to the patient's
  // physician; the signed-URL function gates the actual file bytes.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    (async () => {
      // Refresh the session first so an expired tab doesn't 401 the read.
      await getFreshToken();
      const { data, error } = await supabase.from('documents').select('*').order('created_at', { ascending: false });
      if (!active) return;
      if (error) { setLoadErr(error.message || 'Could not load your library.'); return; }
      setLoadErr('');
      setDocs(data || []);
    })();
    const ch = supabase
      .channel('library-docs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'documents' }, (p) => {
        setDocs((prev) => {
          if (p.eventType === 'INSERT') return prev.some((d) => d.id === p.new.id) ? prev : [p.new, ...prev];
          if (p.eventType === 'UPDATE') return prev.map((d) => (d.id === p.new.id ? p.new : d));
          if (p.eventType === 'DELETE') return prev.filter((d) => d.id !== p.old.id);
          return prev;
        });
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(ch); };
  }, []);

  // Normalize the three sources into one shape.
  const items = useMemo(() => {
    const fileItems = docs
      .filter((d) => d.kind !== 'link' && d.storage_path)
      .map((d) => ({ kind: 'file', id: `doc-${d.id}`, doc: d, title: d.name, tag: inferTag(d.name), size: d.size_bytes, status: d.status }));
    const linkItems = docs
      .filter((d) => d.kind === 'link' || (!d.storage_path && d.source_url))
      .filter((d) => d.status === 'ready')
      .map((d) => ({ kind: 'link', id: `doc-${d.id}`, title: d.name, url: d.source_url, tag: 'gen', author: 'Care team' }));
    const resItems = resources.map((r) => ({
      kind: 'resource', id: r.id, title: r.title, url: r.url, type: r.type, tag: r.tag, author: r.author, lang: r.lang,
    }));
    return { care: [...fileItems, ...linkItems], mine: resItems };
  }, [docs, resources]);

  const matchTag = (it) => filter === 'all' || it.tag === filter;
  const care = items.care.filter(matchTag);
  const mine = items.mine.filter(matchTag);
  const nothing = items.care.length === 0 && items.mine.length === 0;

  async function openDoc(doc, download) {
    const key = `${doc.id}:${download ? 'dl' : 'view'}`;
    setOpening(key);
    try {
      const token = await getFreshToken();
      const res = await fetch('/.netlify/functions/document-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ documentId: doc.id, download }),
      });
      const json = await res.json();
      if (res.ok && json.url) window.open(json.url, '_blank', 'noopener');
      else alert(json.error || 'Could not open this file.');
    } catch {
      alert('Could not open this file. The document service needs the app running with the API set.');
    } finally {
      setOpening(null);
    }
  }

  function addPersonalResource() {
    if (!form.title.trim()) return;
    addResource({
      title: form.title.trim(), url: form.url.trim(), type: form.type, tag: form.tag,
      author: form.author.trim() || 'Me', lang: null,
    });
    setForm({ title: '', url: '', type: 'pdf', tag: 'gen', author: '' });
    setFormOpen(false);
  }

  const Card = ({ it }) => {
    const isFile = it.kind === 'file';
    const type = isFile ? 'pdf' : it.type || 'link';
    const statusLbl = isFile ? STATUS_LABEL[it.status] : null;
    return (
      <div className="edu-card">
        <div className={`edu-icon ${eduTypeClass[type] || 'link'}`}><i className={`ti ${eduTypeIcon[type] || 'ti-link'}`} /></div>
        <div className="edu-info">
          <div className="edu-title">{it.title}{it.lang === 'es' && <span className="lang-badge">ES</span>}</div>
          <div className="edu-meta">
            {isFile
              ? `${prettySize(it.size)}${statusLbl ? ` · ${statusLbl}` : ''}`
              : it.author || 'Link'}
          </div>
          <span className={`edu-tag ${eduTagClasses[it.tag] || 'etag-gen'}`}>{eduTagLabels[it.tag] || it.tag}</span>
        </div>
        <div className="edu-actions lib-actions">
          {isFile ? (
            <>
              <button className="lib-btn" onClick={() => openDoc(it.doc, false)} disabled={opening === `${it.doc.id}:view` || it.status !== 'ready'}>
                <i className="ti ti-eye" />View
              </button>
              <button className="lib-btn lib-btn-ghost" onClick={() => openDoc(it.doc, true)} disabled={opening === `${it.doc.id}:dl` || it.status !== 'ready'} aria-label={`Download ${it.title}`}>
                <i className="ti ti-download" />
              </button>
            </>
          ) : it.url ? (
            <a className="lib-btn" href={it.url} target="_blank" rel="noreferrer"><i className="ti ti-external-link" />Open</a>
          ) : null}
          {it.kind === 'resource' && (
            <button className="lib-btn-x" onClick={() => removeResource(it.id)} aria-label={`Remove ${it.title}`}><i className="ti ti-trash" /></button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="tip">
        <i className="ti ti-info-circle" />Everything your care team has shared, plus your own saved links. Open a document to read it, or download it to keep.
      </div>

      {loadErr && (
        <div className="tip danger" role="alert">
          <i className="ti ti-alert-triangle" />
          <span>Your session may have expired — please reload the app or sign out and back in. ({loadErr})</span>
        </div>
      )}
      {!loadErr && isSupabaseConfigured && items.care.length === 0 && (
        <div className="tip">
          <i className="ti ti-user-heart" />No care-team documents yet. If you made your own account, add your physician's email in <b>Profile → Care team</b> to see what they've shared.
        </div>
      )}

      <div className="tr">
        {FILTER_TAGS.map((t) => (
          <button key={t} className={`tab-pill ${filter === t ? 'active' : ''}`} onClick={() => setFilter(t)}>
            {t === 'all' ? 'All' : eduTagLabels[t]}
          </button>
        ))}
      </div>

      {nothing ? (
        <div className="empty-state">
          <i className="ti ti-books" />
          <div className="empty-h">Your library is empty</div>
          <p>Nothing has been shared with you yet. Add a handout, article, or link below to start building your library.</p>
        </div>
      ) : (
        <>
          {items.care.length > 0 && (
            <div className="lib-group">
              <div className="lib-group-h"><i className="ti ti-stethoscope" />From your care team</div>
              {care.length === 0 ? <div className="em">Nothing in this topic.</div> : care.map((it) => <Card key={it.id} it={it} />)}
            </div>
          )}

          <div className="lib-group">
            <div className="lib-group-h"><i className="ti ti-bookmark" />Your saved resources</div>
            {mine.length === 0
              ? <div className="em">{items.mine.length === 0 ? 'Save your own articles and links here.' : 'Nothing in this topic.'}</div>
              : mine.map((it) => <Card key={it.id} it={it} />)}
          </div>
        </>
      )}

      <button className="bs" onClick={() => setFormOpen((o) => !o)} style={{ marginTop: 4, marginBottom: 8 }}>
        <i className="ti ti-plus" /> Add a resource
      </button>
      {formOpen && (
        <div className="edu-add" style={{ display: 'flex' }}>
          <div style={{ fontSize: 'var(--fs-2)', fontWeight: 600, color: 'var(--text2)' }}>Save a link to your library</div>
          <input type="text" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input type="text" placeholder="URL (https://…)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="link">Website / other</option>
            <option value="art">Scientific article</option>
            <option value="vid">Video</option>
            <option value="pdf">Handout (PDF link)</option>
          </select>
          <select value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })}>
            <option value="gen">General</option>
            <option value="ms">Multiple sclerosis</option>
            <option value="mogad">MOGAD</option>
            <option value="nmo">NMOSD</option>
            <option value="ae">Autoimmune encephalitis</option>
            <option value="diet">Nutrition / diet</option>
            <option value="ex">Exercise</option>
          </select>
          <input type="text" placeholder="Author / source (optional)" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
          <button className="bp2" onClick={addPersonalResource}><i className="ti ti-check" /> Save resource</button>
        </div>
      )}
    </div>
  );
}

// src/patient/Resources.jsx — care-team resource links (filterable, add/delete).
// (Formerly the body of the Education tab; now a section of the Learn hub.)
import { useEffect, useState } from 'react';
import { useRows } from '../lib/store';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  eduResourcesDefault, eduTagLabels, eduTagClasses, eduTypeIcon, eduTypeClass,
} from './data/medical';

const FILTER_TAGS = ['all', 'ms', 'mogad', 'nmo', 'ae', 'diet', 'ex', 'gen'];

// Project the defaults onto the resources table's columns (drops the vestigial
// pdfKey from the original single-file app).
const RES_DEFAULTS = eduResourcesDefault.map((r) => ({
  title: r.title, type: r.type, tag: r.tag, author: r.author, url: r.url || '', lang: r.lang || null,
}));

export default function Resources() {
  const { rows: resources, add: addResource, remove: removeResource } =
    useRows('eduResources', 'resources', RES_DEFAULTS);
  const [filter, setFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ title: '', url: '', type: 'pdf', tag: 'gen', author: '' });

  // Web links the care team added in the document library show up here too, as
  // read-only openable cards (the same link is also a searchable source). RLS
  // scopes these to the patient's own physician's documents.
  const [webLinks, setWebLinks] = useState([]);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    (async () => {
      const { data } = await supabase
        .from('documents').select('id, name, source_url, status')
        .eq('kind', 'link').eq('status', 'ready').order('created_at', { ascending: false });
      if (active && data) {
        setWebLinks(data.map((d) => ({
          id: `doc-${d.id}`, title: d.name, url: d.source_url, type: 'link',
          tag: 'gen', author: 'Care team', lang: null, readOnly: true,
        })));
      }
    })();
    return () => { active = false; };
  }, []);

  const all = [...webLinks, ...resources];
  const filtered = all.filter((r) => filter === 'all' || r.tag === filter);

  function add() {
    if (!form.title.trim()) return;
    addResource({
      title: form.title.trim(), url: form.url.trim(), type: form.type, tag: form.tag,
      author: form.author.trim() || 'Care team', lang: null,
    });
    setForm({ title: '', url: '', type: 'pdf', tag: 'gen', author: '' });
    setFormOpen(false);
  }

  return (
    <div>
      <div className="tip">
        <i className="ti ti-info-circle" />Resources from your care team. Open a handout or article, or filter by topic.
      </div>
      <div className="tr">
        {FILTER_TAGS.map((t) => (
          <button key={t} className={`tab-pill ${filter === t ? 'active' : ''}`} onClick={() => setFilter(t)}>
            {t === 'all' ? 'All' : eduTagLabels[t]}
          </button>
        ))}
      </div>

      <div id="edu-list">
        {all.length === 0 ? (
          <div className="empty-state">
            <i className="ti ti-books" />
            <div className="empty-h">No resources yet</div>
            <p>Nothing has been shared with you yet. Add a handout, article or video below to start your library.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="em">No resources in this category yet.</div>
        ) : (
          filtered.map((r) => {
            return (
              <div key={r.id} className="edu-card">
                <div className={`edu-icon ${eduTypeClass[r.type]}`}>
                  <i className={`ti ${eduTypeIcon[r.type]}`} />
                </div>
                <div className="edu-info">
                  <div className="edu-title">
                    {r.title}
                    {r.lang === 'es' && <span className="lang-badge">ES</span>}
                  </div>
                  <div className="edu-meta">{r.author}</div>
                  <span className={`edu-tag ${eduTagClasses[r.tag] || 'etag-gen'}`}>
                    {eduTagLabels[r.tag] || r.tag}
                  </span>
                </div>
                <div className="edu-actions">
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)', fontSize: 'var(--fs-5)', display: 'flex', alignItems: 'center' }}>
                      <i className="ti ti-external-link" />
                    </a>
                  ) : null}
                  {!r.readOnly && (
                    <i className="ti ti-trash" onClick={() => removeResource(r.id)} style={{ fontSize: 'var(--fs-5)', color: 'var(--text3)', cursor: 'pointer' }} />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <button className="bs" onClick={() => setFormOpen((o) => !o)} style={{ marginBottom: 8 }}>
        <i className="ti ti-plus" /> Add resource
      </button>
      {formOpen && (
        <div className="edu-add" style={{ display: 'flex' }}>
          <div style={{ fontSize: 'var(--fs-2)', fontWeight: 600, color: 'var(--text2)' }}>Add new resource</div>
          <input type="text" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input type="text" placeholder="URL or file link" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="pdf">Patient handout (PDF)</option>
            <option value="art">Scientific article</option>
            <option value="vid">Video</option>
            <option value="link">Website / other</option>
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
          <button className="bp2" onClick={add}><i className="ti ti-check" /> Add resource</button>
        </div>
      )}
    </div>
  );
}

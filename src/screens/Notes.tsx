import { useState } from 'react';
import { useStore } from '../lib/store';
import { Card, DeleteBtn, Field } from '../components/ui';

export default function Notes() {
  const { notes, put, patch, del, say, backend } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const list = notes.slice().sort((a, b) => b.at - a.at);

  const add = () => {
    if (!title.trim()) return;
    put('notes', { title: title.trim(), body: body.trim(), at: Date.now() }, `added a note: ${title.trim()}`);
    setTitle(''); setBody(''); say(backend.mode === 'cloud' ? 'Saved. You both can see it.' : 'Saved.');
  };

  return (
    <>
      <section className="card list">
        {list.map((n) => (
          <div key={n.id} className="block">
            <div className="listrow">
              <button className="rowbtn" aria-expanded={open === n.id} onClick={() => { setOpen(open === n.id ? null : n.id); setEditing(null); }}>
                <span className="strong">{n.title}</span>
              </button>
              <span className="muted-ink">{open === n.id ? '▾' : '▸'}</span>
            </div>
            {open === n.id && (editing === n.id ? (
              <div className="col gap pb">
                <label className="fieldwrap"><span className="sr">Note</span><textarea className="field" rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
                <div className="row end">
                  <button className="link" onClick={() => setEditing(null)}>Cancel</button>
                  <button className="primary sm" onClick={() => { patch('notes', n.id, { body: draft, at: Date.now() }, `updated ${n.title}`); setEditing(null); }}>Save</button>
                </div>
              </div>
            ) : (
              <div className="col gap pb">
                <p className="notebody">{n.body || 'Empty note.'}</p>
                <div className="row end">
                  <DeleteBtn label={`Delete ${n.title}`} onClick={() => del('notes', n.id)} />
                  <button className="link" onClick={() => { setEditing(n.id); setDraft(n.body); }}>Edit</button>
                </div>
              </div>
            ))}
          </div>
        ))}
        {!list.length && <p className="muted pad">No notes yet. Wi-Fi details, gift ideas and important numbers are good ones to start with.</p>}
      </section>
      <Card>
        <h3>New shared note</h3>
        <Field label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
        <label className="fieldwrap"><span className="sr">Note</span><textarea className="field" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Anything you both need to remember" /></label>
        <button className="primary end-self" onClick={add}>Save note</button>
      </Card>
    </>
  );
}

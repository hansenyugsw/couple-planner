import { useState } from 'react';
import { useStore } from '../lib/store';
import { nextDue, relDue, short, today } from '../lib/dates';
import type { Owner, Repeat, Todo } from '../lib/types';
import { Card, Check, cycle, DeleteBtn, Field, OwnerPills, OwnerTag, Pills, Segmented } from '../components/ui';

const REPEAT_LABEL: Record<Repeat, string> = { none: '', daily: 'repeats daily', weekly: 'repeats weekly', monthly: 'repeats monthly' };

export default function Todos() {
  const { todos, me, partner, name, put, patch, del, say } = useStore();
  const [filter, setFilter] = useState<'all' | 'a' | 'b'>('all');
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<Owner>(me);
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [due, setDue] = useState(today());

  const view = todos
    .filter((t) => filter === 'all' || t.owner === filter || t.owner === 'both')
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due || '9').localeCompare(b.due || '9'));

  const add = () => {
    if (!title.trim()) return;
    put('todos', { title: title.trim(), owner, due, repeat, done: false }, owner === me ? undefined : `gave ${name(owner === 'both' ? 'both' : owner)} a to-do: ${title.trim()}`);
    setTitle('');
    if (owner !== me) say(`${owner === 'both' ? 'Shared' : 'Sent to ' + name(owner)}. It shows in their activity.`);
  };

  const toggle = (t: Todo) => {
    if (!t.done && t.repeat !== 'none') {
      const n = nextDue(t.due, t.repeat);
      patch('todos', t.id, { due: n }, `finished ${t.title}`);
      say(`Done. It comes back on ${short(n)}.`);
    } else patch('todos', t.id, { done: !t.done }, t.done ? undefined : `finished ${t.title}`);
  };

  const hand = (t: Todo) => {
    const o = cycle(t.owner, me, partner);
    patch('todos', t.id, { owner: o }, o === partner ? `handed ${name(partner)}: ${t.title}` : undefined);
  };

  return (
    <>
      <Segmented label="Show to-dos for" value={filter} onChange={setFilter}
        options={[{ v: 'all', label: 'Everyone' }, { v: me, label: name(me) }, { v: partner, label: name(partner) }]} />
      <section className="card list">
        {view.map((t) => {
          const overdue = !t.done && t.due && t.due < today();
          return (
            <div key={t.id} className="listrow">
              <Check on={t.done} label={(t.done ? 'Mark not done: ' : 'Mark done: ') + t.title} onClick={() => toggle(t)} />
              <div className="grow col">
                <span className={t.done ? 'struck' : ''}>{t.title}</span>
                <span className="small" style={{ color: overdue || (!t.done && t.due === today()) ? '#C4260B' : '#6C6C70' }}>
                  {[t.done ? 'Done' : relDue(t.due), REPEAT_LABEL[t.repeat]].filter(Boolean).join(' · ')}
                </span>
              </div>
              <OwnerTag owner={t.owner} label="Change who does this" onClick={() => hand(t)} />
              <DeleteBtn label={`Delete ${t.title}`} onClick={() => del('todos', t.id)} />
            </div>
          );
        })}
        {!view.length && <p className="muted pad">All clear here.</p>}
      </section>
      <p className="hint">Tap a name tag to hand a task over. Repeating chores come back by themselves when you check them off.</p>

      <Card>
        <Field label="New to-do" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="New to-do" />
        <div className="row wrap"><span className="lbl">Who</span><OwnerPills value={owner} onChange={setOwner} /></div>
        <div className="row wrap"><span className="lbl">Repeat</span>
          <Pills value={repeat} onChange={setRepeat} label="Repeat" options={[{ v: 'none', label: 'Once' }, { v: 'daily', label: 'Daily' }, { v: 'weekly', label: 'Weekly' }, { v: 'monthly', label: 'Monthly' }]} />
        </div>
        <div className="row"><span className="lbl">Due</span>
          <label className="fieldwrap"><span className="sr">Due date</span><input className="field" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <button className="primary" onClick={add}>Add</button>
        </div>
      </Card>
    </>
  );
}

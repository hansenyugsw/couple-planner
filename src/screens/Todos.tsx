import { useState } from 'react';
import { todoWho, useStore } from '../lib/store';
import { nextDue, relDue, short, today } from '../lib/dates';
import type { Repeat, Todo, Who } from '../lib/types';
import { Card, Check, DeleteBtn, Field, OwnerTag, Pills, Segmented } from '../components/ui';

const REPEAT_LABEL: Record<Repeat, string> = { none: '', daily: 'repeats daily', weekly: 'repeats weekly', monthly: 'repeats monthly' };

export default function Todos() {
  const { todos, me, partner, name, put, patch, del, say, meta } = useStore();
  const pet = meta.names.pet;
  const choices: Who[] = pet ? [me, partner, 'both', 'pet'] : [me, partner, 'both'];
  const [picked, setFilter] = useState<'all' | Exclude<Who, 'both'>>('all');
  const filter = picked === 'pet' && !pet ? 'all' : picked;
  const [title, setTitle] = useState('');
  const [chosen, setWho] = useState<Who>(me);
  const who = chosen === 'pet' && !pet ? me : chosen;
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [due, setDue] = useState(today());

  const view = todos
    .filter((t) => filter === 'all' || todoWho(t, pet) === filter || (filter !== 'pet' && todoWho(t, pet) === 'both'))
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due || '9').localeCompare(b.due || '9'));

  const saved = (w: Who) => (w === 'pet' ? { owner: 'both' as const, pet: true } : { owner: w, pet: false });

  const add = () => {
    if (!title.trim()) return;
    put('todos', { title: title.trim(), ...saved(who), due, repeat, done: false }, who === me ? undefined : `gave ${name(who)} a to-do: ${title.trim()}`);
    setTitle('');
    if (who === 'pet') say(`Added for ${name(who)}.`);
    else if (who !== me) say(`${who === 'both' ? 'Shared' : 'Sent to ' + name(who)}. It shows in their activity.`);
  };

  const toggle = (t: Todo) => {
    if (!t.done && t.repeat !== 'none') {
      const n = nextDue(t.due, t.repeat);
      patch('todos', t.id, { due: n }, `finished ${t.title}`);
      say(`Done. It comes back on ${short(n)}.`);
    } else patch('todos', t.id, { done: !t.done }, t.done ? undefined : `finished ${t.title}`);
  };

  const hand = (t: Todo) => {
    const o = choices[(choices.indexOf(todoWho(t, pet)) + 1) % choices.length];
    patch('todos', t.id, saved(o), o === partner ? `handed ${name(partner)}: ${t.title}` : undefined);
  };

  return (
    <>
      <Segmented label="Show to-dos for" value={filter} onChange={setFilter}
        options={[{ v: 'all', label: 'Everyone' }, { v: me, label: name(me) }, { v: partner, label: name(partner) }, ...(pet ? [{ v: 'pet' as const, label: pet }] : [])]} />
      <section className="card list">
        {view.map((t) => {
          const overdue = !t.done && t.due && t.due < today();
          return (
            <div key={t.id} className="listrow">
              <Check on={t.done} label={(t.done ? 'Mark not done: ' : 'Mark done: ') + t.title} onClick={() => toggle(t)} />
              <div className="grow col">
                <span className={t.done ? 'struck' : ''}>{t.title}</span>
                <span className="small" style={{ color: overdue || (!t.done && t.due === today()) ? 'var(--danger)' : 'var(--muted)' }}>
                  {[t.done ? 'Done' : relDue(t.due), REPEAT_LABEL[t.repeat]].filter(Boolean).join(' · ')}
                </span>
              </div>
              <OwnerTag owner={todoWho(t, pet)} label="Change who does this" onClick={() => hand(t)} />
              <DeleteBtn label={`Delete ${t.title}`} onClick={() => del('todos', t.id)} />
            </div>
          );
        })}
        {!view.length && <p className="muted pad">All clear here.</p>}
      </section>
      <p className="hint">Tap a name tag to hand a task over. Repeating chores come back by themselves when you check them off.</p>

      <Card>
        <Field label="New to-do" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="New to-do" />
        <div className="row wrap"><span className="lbl">Who</span><Pills value={who} onChange={setWho} label="Who" options={choices.map((v) => ({ v, label: name(v), tone: v }))} /></div>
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

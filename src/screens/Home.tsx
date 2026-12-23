import { useStore, todoWho } from '../lib/store';
import { addDays, DOW, dow, fmtTime, today } from '../lib/dates';
import { byTime, occurrences } from '../lib/repeat';
import { mealTitle } from '../lib/cuisines';
import type { Who } from '../lib/types';
import { Card, OwnerTag } from '../components/ui';
import { money, monthTotal } from './Expenses';

export type Go = (tab: string, sub?: string) => void;

export default function Home({ go }: { go: Go }) {
  const { events, todos, shop, meals, expenses, notes, me, partner, name, meta, tones } = useStore();
  const t = today();
  const todays = occurrences(events, t, t).sort(byTime);
  const end = addDays(t, 7);
  const upNext = occurrences(events, addDays(t, 1), end).sort(byTime).slice(0, 5);
  const open = todos.filter((x) => !x.done);
  const openFor = (p: Who) => open.filter((x) => { const w = todoWho(x, meta.names.pet); return w === p || (p !== 'pet' && w === 'both'); }).length;
  const dueToday = open.filter((x) => x.due && x.due <= t).length;
  const tonight = mealTitle(meals.find((m) => m.date === t));

  const tiles = [
    { label: 'Tonight', value: tonight || 'Plan dinner', mark: 'M', tint: 'var(--accent-soft)', ink: 'var(--accent-dark)', tab: 'meals' },
    { label: 'Spent this month', value: money(monthTotal(expenses)), mark: '$', tint: 'var(--amber-soft)', ink: 'var(--amber)', tab: 'more', sub: 'expenses' },
    { label: 'Notes', value: `${notes.length} shared`, mark: 'N', tint: 'var(--violet-soft)', ink: 'var(--violet)', tab: 'more', sub: 'notes' }
  ];

  return (
    <>
      <Card>
        <div className="row between"><h2>Today together</h2><button className="link" onClick={() => go('cal')}>Calendar</button></div>
        {todays.map((e) => (
          <div key={e.id} className="listrow">
            <span className="stripe" style={{ background: tones[e.owner].dot }} />
            <div className="grow col"><span className="strong">{e.title}</span><span className="small muted-ink">{fmtTime(e.time)}</span></div>
            <OwnerTag owner={e.owner} />
          </div>
        ))}
        {!todays.length && <p className="muted">Nothing planned today.</p>}
      </Card>

      <section className="grid2">
        <button className="card tile" onClick={() => go('todo')}>
          <span className="small muted-ink strong">Open to-dos</span>
          <span className="big">{open.length}</span>
          <span className="small" style={{ color: tones[me].ink }}>{name(me)}: {openFor(me)}</span>
          <span className="small" style={{ color: tones[partner].ink }}>{name(partner)}: {openFor(partner)}</span>
          {meta.names.pet && <span className="small" style={{ color: tones.pet.ink }}>{name('pet')}: {openFor('pet')}</span>}
          {dueToday > 0 && <span className="small" style={{ color: 'var(--danger)' }}>{dueToday} due today</span>}
        </button>
        <button className="card tile" onClick={() => go('shop')}>
          <span className="small muted-ink strong">Shopping list</span>
          <span className="big">{shop.filter((x) => !x.done).length}</span>
          <span className="small muted-ink">items to buy</span>
          <span className="small" style={{ color: 'var(--accent)' }}>Open list</span>
        </button>
      </section>

      <Card>
        <h2>Up next this week</h2>
        {upNext.map((e) => (
          <div key={e.id + e.date} className="row upnext">
            <span className="daylbl">{DOW[dow(e.date)]}</span>
            <i className={`dot ${e.owner}`} style={{ background: tones[e.owner].dot }} />
            <span className="grow">{e.title}</span>
            <span className="small muted-ink">{fmtTime(e.time)}</span>
          </div>
        ))}
        {!upNext.length && <p className="muted">Nothing else this week yet.</p>}
      </Card>

      <h4 className="caps section">Shortcuts</h4>
      <section className="grid3" aria-label="Shortcuts">
        {tiles.map((x) => (
          <button key={x.label} className="shortcut" onClick={() => go(x.tab, x.sub)}>
            <span className="mark" style={{ background: x.tint, color: x.ink }}>{x.mark}</span>
            <span className="small muted-ink strong">{x.label}</span>
            <span className="strong">{x.value}</span>
          </button>
        ))}
      </section>
    </>
  );
}

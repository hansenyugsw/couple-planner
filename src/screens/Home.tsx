import { useStore, COLORS } from '../lib/store';
import { addDays, DOW, dow, fmtTime, today } from '../lib/dates';
import { Card, OwnerTag } from '../components/ui';
import { money, monthTotal } from './Expenses';

export type Go = (tab: string, sub?: string) => void;

export default function Home({ go }: { go: Go }) {
  const { events, todos, shop, meals, expenses, notes, me, partner, name } = useStore();
  const t = today();
  const todays = events.filter((e) => e.date === t).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const end = addDays(t, 7);
  const upNext = events.filter((e) => e.date > t && e.date <= end).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '')).slice(0, 5);
  const open = todos.filter((x) => !x.done);
  const dueToday = open.filter((x) => x.due && x.due <= t).length;
  const tonight = meals.find((m) => m.date === t)?.name;

  const tiles = [
    { label: 'Tonight', value: tonight || 'Plan dinner', mark: 'M', tint: '#E3F2EE', ink: '#0A5C4C', sub: 'meals' },
    { label: 'Spent this month', value: money(monthTotal(expenses)), mark: '$', tint: '#FFF4D6', ink: '#7A5600', sub: 'expenses' },
    { label: 'Notes', value: `${notes.length} shared`, mark: 'N', tint: '#ECE9F7', ink: '#4B3E99', sub: 'notes' }
  ];

  return (
    <>
      <Card>
        <div className="row between"><h2>Today together</h2><button className="link" onClick={() => go('cal')}>Calendar</button></div>
        {todays.map((e) => (
          <div key={e.id} className="listrow">
            <span className="stripe" style={{ background: COLORS[e.owner].dot }} />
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
          <span className="small" style={{ color: COLORS[me].fg }}>{name(me)}: {open.filter((x) => x.owner !== partner).length}</span>
          <span className="small" style={{ color: COLORS[partner].fg }}>{name(partner)}: {open.filter((x) => x.owner !== me).length}</span>
          {dueToday > 0 && <span className="small" style={{ color: '#C4260B' }}>{dueToday} due today</span>}
        </button>
        <button className="card tile" onClick={() => go('shop')}>
          <span className="small muted-ink strong">Shopping list</span>
          <span className="big">{shop.filter((x) => !x.done).length}</span>
          <span className="small muted-ink">items to buy</span>
          <span className="small" style={{ color: '#0E7C66' }}>Open list</span>
        </button>
      </section>

      <Card>
        <h2>Up next this week</h2>
        {upNext.map((e) => (
          <div key={e.id} className="row upnext">
            <span className="daylbl">{DOW[dow(e.date)]}</span>
            <i className="dot" style={{ background: COLORS[e.owner].dot }} />
            <span className="grow">{e.title}</span>
            <span className="small muted-ink">{fmtTime(e.time)}</span>
          </div>
        ))}
        {!upNext.length && <p className="muted">Nothing else this week yet.</p>}
      </Card>

      <h4 className="caps section">Shortcuts</h4>
      <section className="grid3" aria-label="Shortcuts">
        {tiles.map((x) => (
          <button key={x.sub} className="shortcut" onClick={() => go('more', x.sub)}>
            <span className="mark" style={{ background: x.tint, color: x.ink }}>{x.mark}</span>
            <span className="small muted-ink strong">{x.label}</span>
            <span className="strong">{x.value}</span>
          </button>
        ))}
      </section>
    </>
  );
}

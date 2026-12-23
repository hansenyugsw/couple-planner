import { useEffect, useState } from 'react';
import { useStore, type Fields, type Scope } from '../lib/store';
import { byTime, occurrences, repeatLabel, rrule, type Rule } from '../lib/repeat';
import { addDays, addMonths, dow, DOW, fmtTime, iso, longDay, MONTHS, parse, short, today, weekStart } from '../lib/dates';
import { isImported } from '../lib/paste';
import type { CalEvent, EventRepeat, Owner } from '../lib/types';
import { Card, cycle, DeleteBtn, Field, OwnerPills, OwnerTag, Segmented } from '../components/ui';

// A tiny .ics file lets Safari offer "Add to Calendar", which puts the event in Apple Calendar.
function icsFor(e: CalEvent) {
  const d = e.date.replace(/-/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Couple Planner//EN', 'BEGIN:VEVENT', `UID:${e.id}@couple-planner`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`];
  if (e.time) {
    const t = e.time.replace(':', '') + '00'; const [h, m] = e.time.split(':').map(Number);
    const end = `${String(Math.min(h + 1, 23)).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
    lines.push(`DTSTART:${d}T${t}`, `DTEND:${d}T${end}`);
  } else {
    const n = addDays(e.date, 1).replace(/-/g, '');
    lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${n}`);
  }
  lines.push(...rrule(e));
  lines.push(`SUMMARY:${e.title.replace(/[,;\\]/g, (c) => '\\' + c)}`, 'END:VEVENT', 'END:VCALENDAR');
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.join('\r\n'));
}

// A row for the second day of a trip still edits the whole event, from its first day.
const base = (e: CalEvent): Fields => ({
  title: e.title, date: e.apple?.date || e.date, time: e.apple ? e.apple.time : e.time, owner: e.owner,
  repeat: e.repeat || null, every: e.every || null, until: e.until || null
});

const REPEATS: { repeat: EventRepeat; every: number }[] = [
  { repeat: 'daily', every: 1 }, { repeat: 'weekly', every: 1 }, { repeat: 'weekly', every: 2 },
  { repeat: 'monthly', every: 1 }, { repeat: 'yearly', every: 1 }
];
function RepeatFields({ value, from, onChange }: { value: Rule; from: string; onChange: (r: Rule) => void }) {
  const key = (r: Rule) => (r.repeat ? `${r.repeat} ${r.every || 1}` : '');
  // An imported event can have a rule that isn't in the list, such as every 3 weeks.
  const list = value.repeat && !REPEATS.some((r) => key(r) === key(value)) ? [...REPEATS, { repeat: value.repeat, every: value.every || 1 }] : REPEATS;
  return (<>
    <div className="row">
      <span className="lbl">Repeat</span>
      <select className="field select" aria-label="Repeat" value={key(value)} onChange={(x) => {
        const r = list.find((y) => key(y) === x.target.value);
        onChange(r ? { ...r, until: value.until || null } : { repeat: null, every: null, until: null });
      }}>
        <option value="">Never</option>
        {list.map((r) => <option key={key(r)} value={key(r)}>{repeatLabel(r)}</option>)}
      </select>
    </div>
    {value.repeat && <div className="row">
        <span className="lbl">Last day</span>
        <label className="fieldwrap"><span className="sr">Last day, empty to keep repeating</span>
          <input className="field" type="date" min={from} value={value.until || ''} onChange={(x) => onChange({ ...value, until: x.target.value || null })} /></label>
        {value.until ? <button className="link" onClick={() => onChange({ ...value, until: null })}>No end</button> : <span className="small muted-ink">No end</span>}
    </div>}
  </>);
}
const endsEarly = (f: Rule, date: string) => !!f.repeat && !!f.until && f.until < date;

function EditEvent({ e, save, cancel }: { e: CalEvent; save: (f: Fields, scope?: Scope) => void; cancel: () => void }) {
  const [f, setF] = useState(() => base(e));
  const early = endsEarly(f, f.date);
  const off = !f.title.trim() || !f.date || early;
  const done = (scope?: Scope) => save({ ...f, title: f.title.trim() }, scope);
  // One day can't have its own repeat, so a changed rule applies to the days after it as well.
  const sameRule = f.repeat === (e.repeat || null) && (f.every || 1) === (e.every || 1) && f.until === (e.until || null);
  return (
    <div className="editev">
      <Field label="Event name" value={f.title} onChange={(x) => setF({ ...f, title: x.target.value })} />
      <div className="row">
        <Field label="Date" type="date" value={f.date} onChange={(x) => setF({ ...f, date: x.target.value })} />
        <Field label="Time, empty for all day" type="time" value={f.time} onChange={(x) => setF({ ...f, time: x.target.value })} />
        {f.time && <button className="link" onClick={() => setF({ ...f, time: '' })}>All day</button>}
      </div>
      {!e.apple && <RepeatFields value={f} from={f.date} onChange={(r) => setF({ ...f, ...r })} />}
      <div className="row wrap"><span className="lbl">For</span><OwnerPills value={f.owner} onChange={(owner) => setF({ ...f, owner })} /></div>
      {early && <p className="error small">The last day is before the event starts.</p>}
      <div className="row between"><button className="link" onClick={cancel}>Cancel</button>
        {e.repeat ? <span className="row">
          {sameRule && <button className="primary soft" disabled={off} onClick={() => done('one')}>Only this day</button>}
          <button className="primary" disabled={off} onClick={() => done('later')}>This and later</button>
        </span> : <button className="primary" disabled={off} onClick={() => done()}>Save</button>}</div>
    </div>
  );
}

export default function Calendar() {
  const { events, apple, me, partner, addEvent, editEvent, removeEvent, moveToApple, say, tones } = useStore();
  const [editing, setEditing] = useState('');
  const [removing, setRemoving] = useState(''); // a repeating event, while asking which days to delete
  const [view, setView] = useState<'week' | 'month'>('week');
  const [day, setDay] = useState(today());
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('18:00');
  const [owner, setOwner] = useState<Owner>('both');
  const [rule, setRule] = useState<Rule>({});
  const t = today();
  useEffect(() => { apple.look(day); setEditing(''); setRemoving(''); }, [day, apple.on]); // eslint-disable-line react-hooks/exhaustive-deps

  const ws = weekStart(day);
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i));

  const first = iso(new Date(parse(day).getFullYear(), parse(day).getMonth(), 1));
  const daysInMonth = new Date(parse(first).getFullYear(), parse(first).getMonth() + 1, 0).getDate();
  const lead = dow(first);
  const cells = Array.from({ length: Math.ceil((lead + daysInMonth) / 7) * 7 }, (_, i) => {
    const n = i - lead + 1; return n >= 1 && n <= daysInMonth ? addDays(first, n - 1) : '';
  });

  const shown = view === 'week' ? week : cells.filter(Boolean);
  const visible = occurrences(events, shown[0], shown[shown.length - 1]);
  const dayEvents = visible.filter((e) => e.date === day).sort(byTime);

  const add = () => {
    if (!title.trim() || endsEarly(rule, day)) return;
    addEvent({ title: title.trim(), date: day, time, owner, ...rule }, `added ${title.trim()} on ${short(day)}${rule.repeat ? `, ${repeatLabel(rule).toLowerCase()}` : ''}`);
    setTitle(''); setRule({}); say(apple.on && !rule.repeat ? 'Added. It will show in Apple Calendar too.' : 'Added to the calendar.');
  };

  const dayBtn = (d: string) => {
    const sel = d === day; const has = visible.filter((e) => e.date === d);
    const owners = (['a', 'b', 'both'] as Owner[]).filter((o) => has.some((e) => e.owner === o));
    return { sel, owners, style: { background: sel ? 'var(--fill)' : 'transparent', color: sel ? '#fff' : d === t ? 'var(--accent)' : 'var(--ink)' } };
  };

  return (
    <>
      <Segmented label="Calendar view" value={view} onChange={setView} options={[{ v: 'week', label: 'Week' }, { v: 'month', label: 'Month' }]} />
      {view === 'week' ? (
        <section className="card weekstrip">
          <button className="navbtn" aria-label="Previous week" onClick={() => setDay(addDays(day, -7))}>‹</button>
          <div className="grid7">
            {week.map((d, i) => { const b = dayBtn(d); return (
              <button key={d} className="daycell" aria-label={longDay(d)} aria-pressed={b.sel} onClick={() => setDay(d)}>
                <span className="small muted-ink">{DOW[i]}</span>
                <span className="daynum" style={b.style}>{parse(d).getDate()}</span>
                <span className="dots">{b.owners.map((o) => <i key={o} className={o} style={{ background: tones[o].dot }} />)}</span>
              </button>); })}
          </div>
          <button className="navbtn" aria-label="Next week" onClick={() => setDay(addDays(day, 7))}>›</button>
        </section>
      ) : (
        <Card>
          <div className="row between">
            <button className="navbtn" aria-label="Previous month" onClick={() => setDay(addMonths(first, -1))}>‹</button>
            <h2>{MONTHS[parse(first).getMonth()]} {parse(first).getFullYear()}</h2>
            <button className="navbtn" aria-label="Next month" onClick={() => setDay(addMonths(first, 1))}>›</button>
          </div>
          <div className="grid7">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => <span key={i} className="small muted-ink center">{l}</span>)}</div>
          <div className="grid7">
            {cells.map((d, i) => { if (!d) return <span key={i} />; const b = dayBtn(d); return (
              <button key={d} className="daycell month" aria-label={longDay(d)} aria-pressed={b.sel} onClick={() => setDay(d)}>
                <span className="daynum sm" style={b.style}>{parse(d).getDate()}</span>
                <span className="dots">{b.owners.map((o) => <i key={o} className={o} style={{ background: tones[o].dot }} />)}</span>
              </button>); })}
          </div>
        </Card>
      )}

      <Card>
        <div className="row between"><h2>{longDay(day)}</h2>{day !== t && <button className="link" onClick={() => setDay(t)}>Today</button>}</div>
        {dayEvents.map((e) => (editing === e.id ? (
          <EditEvent key={e.id} e={e} cancel={() => setEditing('')} save={(f, scope) => {
            editEvent(e, f, `changed ${f.title}`, scope); setEditing(''); say('Saved.');
          }} />
        ) : removing === e.id ? (
          <div key={e.id} className="editev">
            <p className="small">Delete {e.title}? It repeats.</p>
            <div className="row between"><button className="link" onClick={() => setRemoving('')}>Cancel</button><span className="row">
              {(['one', 'later'] as Scope[]).map((scope) => <button key={scope} className="primary danger" onClick={() => {
                removeEvent(e, `removed ${e.title}${scope === 'one' ? ` on ${short(e.date)}` : ''}`, scope); setRemoving('');
              }}>{scope === 'one' ? 'Only this day' : 'This and later'}</button>)}</span></div>
          </div>
        ) : (
          <div key={e.id} className="listrow">
            <span className="time">{fmtTime(e.time)}</span>
            {e.apple?.locked
              ? <span className="grow col"><span>{e.title}</span><span className="small muted-ink">{e.apple.locked === 'repeats' ? 'Repeats' : 'Invitation'}. Change it in Apple Calendar.</span></span>
              : <button className="grow evbtn" aria-label={`Edit ${e.title}`} onClick={() => setEditing(e.id)}>
                  <span>{e.title}</span>{e.apple?.pending && <span className="small muted-ink">Waiting to sync</span>}
                  {e.repeat && <span className="small muted-ink">{repeatLabel(e)}</span>}
                </button>}
            {!e.apple && !isImported(e) && !(apple.on && e.repeat) && (apple.on
              ? <button className="mini" aria-label={`Move ${e.title} to Apple Calendar`} onClick={() => moveToApple([e])}>Move</button>
              : <a className="mini" href={icsFor(events.find((x) => x.id === e.id) || e)} download={`${e.title}.ics`} aria-label={`Add ${e.title} to Apple Calendar`}>+Cal</a>)}
            {e.apple?.locked ? <OwnerTag owner={e.owner} /> : <>
              <OwnerTag owner={e.owner} label="Change who this is for" onClick={() => (e.repeat ? setEditing(e.id) : editEvent(e, { ...base(e), owner: cycle(e.owner, me, partner) }))} />
              <DeleteBtn label={`Delete ${e.title}`} onClick={() => (e.repeat ? setRemoving(e.id) : removeEvent(e, `removed ${e.title}`))} />
            </>}
          </div>
        )))}
        {!dayEvents.length && <p className="muted">Nothing planned.</p>}
      </Card>

      <Card>
        <h3>Add to {short(day)}</h3>
        <div className="row">
          <Field label="Event name" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="e.g. Dinner with friends" />
          <label className="fieldwrap narrow"><span className="sr">Time</span><input className="field" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <RepeatFields value={rule} from={day} onChange={setRule} />
        {endsEarly(rule, day) && <p className="error small">The last day is before the event starts.</p>}
        <div className="row wrap"><span className="lbl">For</span><OwnerPills value={owner} onChange={setOwner} /><button className="primary push" onClick={add}>Add</button></div>
        <p className="hint">{apple.on ? 'New events go into your Apple calendar. Tap an event to change it.' : 'Tap an event to change it, or +Cal to also put it in Apple Calendar.'}</p>
        {apple.problem && <p className="error small">{apple.problem} You're seeing the last saved copy.</p>}
      </Card>
    </>
  );
}

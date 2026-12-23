import { useState } from 'react';
import { useStore } from '../lib/store';
import { addDays, DOW, short, today, weekStart } from '../lib/dates';
import { cuisineOf, cuisineOfDish, mealTitle, randomCuisine, same } from '../lib/cuisines';
import type { Meal, MealHow } from '../lib/types';
import { Card, Field } from '../components/ui';

const HOW: { v: MealHow; label: string; short: string }[] = [
  { v: 'cooked', label: 'Cooked', short: 'Cooked' }, { v: 'takeout', label: 'Takeout or delivery', short: 'Takeout' }
];
// The small line under a dinner. It leaves out what the title already says.
const details = (m: Meal) => [m.name && cuisineOf(m), (m.name || m.cuisine) && HOW.find((h) => h.v === m.how)?.short].filter(Boolean).join(' · ');

export default function Meals() {
  const { meals, meta, put, patch, del, say } = useStore();
  const [start, setStart] = useState(weekStart(today()));
  const [open, setOpen] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const mealOn = (d: string) => meals.find((m) => m.date === d);

  const pick = (d: string, nm: string) => {
    const m = mealOn(d);
    // A dish typed on a Thai night stays Thai, unless its cuisine is known.
    const kept = m?.cuisine && m.cuisine !== cuisineOfDish(m.name) ? m.cuisine : '';
    const cuisine = cuisineOfDish(nm) || kept;
    if (m) patch('meals', m.id, { name: nm, cuisine }); else put('meals', { id: d, date: d, name: nm }, `planned ${nm} for ${short(d)}`);
    if (m?.how) setOpen(null); // otherwise stay open, so they can say cooked or takeout
    setCustom('');
  };

  const cuisines = [...(meta.names.cuisines || [])].sort((a, b) => a.localeCompare(b));
  const setCuisine = (d: string, c: string, log: string) => {
    const m = mealOn(d);
    if (m) patch('meals', m.id, { cuisine: c }, log); else put('meals', { id: d, date: d, name: '', cuisine: c }, log);
  };
  const tapCuisine = (d: string, c: string) => {
    const m = mealOn(d);
    if (!m || !same(cuisineOf(m), c)) setCuisine(d, c, `planned ${c} for ${short(d)}`);
    else if (m.name || m.how) patch('meals', m.id, { cuisine: '' });
    else del('meals', m.id);
  };
  const tapHow = (d: string, how: MealHow) => {
    const m = mealOn(d);
    if (!m) put('meals', { id: d, date: d, name: '', how });
    else if (m.how !== how) patch('meals', m.id, { how });
    else if (m.name || m.cuisine) patch('meals', m.id, { how: '' });
    else del('meals', m.id);
  };
  const beside = (d: string) => [cuisineOf(mealOn(addDays(d, -1))), cuisineOf(mealOn(addDays(d, 1)))];
  // Random only fills in a cuisine. A dinner they chose is never replaced.
  const canRoll = (d: string) => { const m = mealOn(d); return !m?.name || m.name === 'Eating out'; };
  const roll = (d: string) => {
    const c = randomCuisine(cuisines, [...beside(d), cuisineOf(mealOn(d))]);
    if (c) setCuisine(d, c, `got ${c} at random for ${short(d)}`);
    else say('No other cuisine fits between the days next to it. Add more to your cuisines.');
  };
  const empty = days.filter((d) => d >= today() && !mealOn(d));
  const fillWeek = () => {
    let before = ''; let n = 0;
    empty.forEach((d) => {
      const [prev, next] = beside(d);
      const c = randomCuisine(cuisines, [mealOn(addDays(d, -1)) ? prev : before, next]);
      before = c;
      if (c) { n++; put('meals', { id: d, date: d, name: '', cuisine: c }); }
    });
    say(n === empty.length ? `Picked ${n} ${n === 1 ? 'cuisine' : 'cuisines'}.` : `Picked ${n} of ${empty.length}. Add more cuisines to fill the rest.`);
  };

  return (
    <>
      <CuisineEditor cuisines={cuisines} />
      <div className="row between">
        <button className="navbtn" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}>‹</button>
        <span className="small muted-ink">Week of {short(start)}</span>
        <button className="navbtn" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}>›</button>
      </div>
      {cuisines.length > 0 && <>
        <button className="primary soft dicebtn" onClick={fillWeek} disabled={!empty.length}>
          <Dice /> {empty.length ? `Randomize ${empty.length} empty ${empty.length === 1 ? 'day' : 'days'}` : 'No empty days to randomize'}
        </button>
        <p className="hint">Random picks can repeat in a week, but never two days in a row. Dinners you planned stay as they are.</p>
      </>}
      <section className="card list">
        {days.map((d, i) => {
          const m = mealOn(d); const isOpen = open === d;
          return (
            <div key={d} className="block">
              <div className="listrow">
                <button className="rowbtn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : d)}>
                  <span className="daylbl">{DOW[i]}</span>
                  <span className="grow col">
                    <span className={m ? '' : 'muted-ink'}>{mealTitle(m) || 'Choose a dinner'}</span>
                    {m && details(m) && <span className="small muted-ink">{details(m)}</span>}
                  </span>
                </button>
                {cuisines.length > 0 && canRoll(d) && <button className="dice" aria-label={`Random cuisine for ${short(d)}`} onClick={() => roll(d)}><Dice /></button>}
              </div>
              {isOpen && (
                <div className="chips indent">
                  {cuisines.length > 0 && <h4 className="caps full">Cuisine</h4>}
                  {cuisines.map((c) => <button key={c} className="chip" aria-pressed={same(cuisineOf(m), c)} onClick={() => tapCuisine(d, c)}>{c}</button>)}
                  {cuisines.length > 0 && <h4 className="caps full">Dinner</h4>}
                  <div className="row full">
                    <label className="fieldwrap"><span className="sr">Type a dinner</span><input className="field sm" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && custom.trim() && pick(d, custom.trim())} placeholder="Type a dinner" /></label>
                    <button className="primary sm" onClick={() => custom.trim() && pick(d, custom.trim())}>Set</button>
                    {m && <button className="link" onClick={() => { del('meals', m.id); setOpen(null); }}>Clear</button>}
                  </div>
                  <h4 className="caps full">Cooked or takeout?</h4>
                  {HOW.map((h) => <button key={h.v} className="chip" aria-pressed={m?.how === h.v} onClick={() => tapHow(d, h.v)}>{h.label}</button>)}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}

const Dice = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <rect x="2.5" y="2.5" width="15" height="15" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    {[[6.5, 6.5], [13.5, 6.5], [10, 10], [6.5, 13.5], [13.5, 13.5]].map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r="1.4" fill="currentColor" />)}
  </svg>
);

function CuisineEditor({ cuisines }: { cuisines: string[] }) {
  const { backend, say } = useStore();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const add = () => {
    const n = text.trim(); if (!n) return;
    if (cuisines.some((c) => same(c, n))) say(`${n} is already in your cuisines.`);
    else void backend.addTo('cuisines', n);
    setText('');
  };
  return (
    <Card>
      <div className="row between">
        <h2>Your cuisines</h2>
        <button className="link" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : cuisines.length ? 'Edit' : 'Add'}</button>
      </div>
      {editing ? <>
        {!cuisines.length && <p className="muted">Add the cuisines you two cook. The dice picks from these.</p>}
        {cuisines.length > 0 && <div className="chips">
          {cuisines.map((c) => <button key={c} className="chip" aria-label={`Remove ${c}`} onClick={() => void backend.removeFrom('cuisines', c)}>{c} <span className="muted-ink" aria-hidden="true">✕</span></button>)}
        </div>}
        <div className="row">
          <Field label="Add a cuisine" value={text} maxLength={30} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Add a cuisine" />
          <button className="primary" onClick={add}>Add</button>
        </div>
        {cuisines.length > 0 && <p className="hint">Tap one to remove it. You both share this list.</p>}
      </> : <p className="muted">{cuisines.join(', ') || 'Add the ones you cook, then pick dinners at random.'}</p>}
    </Card>
  );
}

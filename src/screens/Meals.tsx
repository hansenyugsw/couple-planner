import { useState } from 'react';
import { useStore } from '../lib/store';
import { addDays, DOW, short, today, weekStart } from '../lib/dates';
import type { Owner } from '../lib/types';
import { cuisineOf, cuisineOfDish, mealTitle, randomCuisine, same } from '../lib/cuisines';
import { Card, Field, OwnerTag } from '../components/ui';
import { useAddShop } from './Shopping';

export const RECIPES: Record<string, string[]> = {
  'Chicken stir-fry': ['Chicken thighs', 'Broccoli', 'Soy sauce', 'Rice'],
  'Pasta primavera': ['Pasta', 'Zucchini', 'Cherry tomatoes', 'Parmesan'],
  'Tacos': ['Tortillas', 'Ground beef', 'Salsa', 'Avocados'],
  'Salmon and rice': ['Salmon', 'Rice', 'Green beans', 'Lemons'],
  'Homemade pizza': ['Pizza dough', 'Mozzarella', 'Tomato sauce', 'Basil'],
  'Chili': ['Ground beef', 'Kidney beans', 'Canned tomatoes', 'Onions'],
  'Leftovers': [], 'Eating out': []
};

export default function Meals() {
  const { meals, meta, me, partner, name, put, patch, del, say } = useStore();
  const nextCook = (c: Owner | ''): Owner | '' => (c === '' ? me : c === me ? partner : c === partner ? 'both' : '');
  const cookLabel = (c: Owner) => (c === 'both' ? 'Cooking together' : `${name(c)} cooks`);
  const addShop = useAddShop();
  const [start, setStart] = useState(weekStart(today()));
  const [open, setOpen] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const mealOn = (d: string) => meals.find((m) => m.date === d);

  const pick = (d: string, nm: string) => {
    const m = mealOn(d);
    // A dish typed on a Thai night stays Thai; a suggested dish brings its own cuisine.
    const kept = m?.cuisine && m.cuisine !== cuisineOfDish(m.name) ? m.cuisine : '';
    const cuisine = cuisineOfDish(nm) || kept;
    if (m) patch('meals', m.id, { name: nm, cuisine }); else put('meals', { id: d, date: d, name: nm, cook: '' as Owner | '' }, `planned ${nm} for ${short(d)}`);
    setOpen(null); setCustom('');
  };

  const cuisines = [...(meta.names.cuisines || [])].sort((a, b) => a.localeCompare(b));
  const setCuisine = (d: string, c: string, log: string) => {
    const m = mealOn(d);
    if (m) patch('meals', m.id, { cuisine: c }, log); else put('meals', { id: d, date: d, name: '', cook: '', cuisine: c }, log);
  };
  const tapCuisine = (d: string, c: string) => {
    const m = mealOn(d);
    if (!m || !same(cuisineOf(m), c)) setCuisine(d, c, `planned ${c} for ${short(d)}`);
    else if (m.name) patch('meals', m.id, { cuisine: '' });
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
      if (c) { n++; put('meals', { id: d, date: d, name: '', cook: '', cuisine: c }); }
    });
    say(n === empty.length ? `Picked ${n} ${n === 1 ? 'cuisine' : 'cuisines'}.` : `Picked ${n} of ${empty.length}. Add more cuisines to fill the rest.`);
  };

  const needed = Array.from(new Set(days.flatMap((d) => RECIPES[mealOn(d)?.name || ''] || [])));
  const toList = () => {
    let n = 0; needed.forEach((i) => { if (addShop(i, 'Grocery', true)) n++; });
    say(n ? `Added ${n} ingredients to Shopping.` : 'Everything is already on the list.');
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
                    {m?.name && cuisineOf(m) && <span className="small muted-ink">{cuisineOf(m)}</span>}
                  </span>
                </button>
                {cuisines.length > 0 && canRoll(d) && <button className="dice" aria-label={`Random cuisine for ${short(d)}`} onClick={() => roll(d)}><Dice /></button>}
                {m && <OwnerTag owner={m.cook || 'both'} text={m.cook ? cookLabel(m.cook) : 'Who cooks?'} label="Change who cooks"
                  onClick={() => patch('meals', m.id, { cook: nextCook(m.cook) })} />}
              </div>
              {isOpen && (
                <div className="chips indent">
                  {cuisines.length > 0 && <h4 className="caps full">Cuisine</h4>}
                  {cuisines.map((c) => <button key={c} className="chip" aria-pressed={same(cuisineOf(m), c)} onClick={() => tapCuisine(d, c)}>{c}</button>)}
                  {cuisines.length > 0 && <h4 className="caps full">Dinner</h4>}
                  {Object.keys(RECIPES).map((r) => <button key={r} className="chip" aria-pressed={m?.name === r} onClick={() => pick(d, r)}>{r}</button>)}
                  <div className="row full">
                    <label className="fieldwrap"><span className="sr">Something else</span><input className="field sm" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Something else" /></label>
                    <button className="primary sm" onClick={() => custom.trim() && pick(d, custom.trim())}>Set</button>
                    {m && <button className="link" onClick={() => { del('meals', m.id); setOpen(null); }}>Clear</button>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <button className="primary" onClick={toList} disabled={!needed.length}>Add {needed.length} ingredients to Shopping</button>
      <p className="hint">Ingredients come from the dishes in the list above. Dinners you type yourself don't add any.</p>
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

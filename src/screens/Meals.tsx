import { useState } from 'react';
import { useStore } from '../lib/store';
import { addDays, DOW, short, today, weekStart } from '../lib/dates';
import type { Owner } from '../lib/types';
import { OwnerTag } from '../components/ui';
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
  const { meals, me, partner, name, put, patch, del, say } = useStore();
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
    if (m) patch('meals', m.id, { name: nm }); else put('meals', { id: d, date: d, name: nm, cook: '' as Owner | '' }, `planned ${nm} for ${short(d)}`);
    setOpen(null); setCustom('');
  };

  const needed = Array.from(new Set(days.flatMap((d) => RECIPES[mealOn(d)?.name || ''] || [])));
  const toList = () => {
    let n = 0; needed.forEach((i) => { if (addShop(i, 'Grocery', true)) n++; });
    say(n ? `Added ${n} ingredients to Shopping.` : 'Everything is already on the list.');
  };

  return (
    <>
      <div className="row between">
        <button className="navbtn" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}>‹</button>
        <span className="small muted-ink">Week of {short(start)}</span>
        <button className="navbtn" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}>›</button>
      </div>
      <section className="card list">
        {days.map((d, i) => {
          const m = mealOn(d); const isOpen = open === d;
          return (
            <div key={d} className="block">
              <div className="listrow">
                <button className="rowbtn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : d)}>
                  <span className="daylbl">{DOW[i]}</span>
                  <span className={m ? '' : 'muted-ink'}>{m?.name || 'Choose a dinner'}</span>
                </button>
                {m && <OwnerTag owner={m.cook || 'both'} text={m.cook ? cookLabel(m.cook) : 'Who cooks?'} label="Change who cooks"
                  onClick={() => patch('meals', m.id, { cook: nextCook(m.cook) })} />}
              </div>
              {isOpen && (
                <div className="chips indent">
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

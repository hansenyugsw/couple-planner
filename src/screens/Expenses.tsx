import { useState } from 'react';
import { COLORS, useStore } from '../lib/store';
import { addMonths, MONTHS, monthKey, parse, short, today } from '../lib/dates';
import type { Person } from '../lib/types';
import { Card, DeleteBtn, Field, Pills } from '../components/ui';

export const CATS = ['Groceries', 'Dining', 'Home', 'Transport', 'Fun', 'Other'];
export const money = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function monthTotal(expenses: { amount: number; date: string }[], key = monthKey(today())) {
  return expenses.filter((x) => monthKey(x.date) === key).reduce((a, x) => a + x.amount, 0);
}

export default function Expenses() {
  const { expenses, me, partner, name, put, patch, del, say } = useStore();
  const [month, setMonth] = useState(today().slice(0, 7) + '-01');
  const [form, setForm] = useState(false);
  const [what, setWhat] = useState('');
  const [amt, setAmt] = useState('');
  const [cat, setCat] = useState('Groceries');
  const [by, setBy] = useState<Person>(me);
  const [shared, setShared] = useState<'yes' | 'no'>('yes');
  const [date, setDate] = useState(today());

  const key = monthKey(month);
  const list = expenses.filter((x) => monthKey(x.date) === key).sort((a, b) => b.date.localeCompare(a.date));
  const total = list.reduce((a, x) => a + x.amount, 0);
  const cats = CATS.map((c) => ({ c, n: list.filter((x) => x.cat === c).reduce((a, x) => a + x.amount, 0) })).filter((c) => c.n > 0).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...cats.map((c) => c.n));
  const paid = (p: Person) => list.filter((x) => x.by === p).reduce((a, x) => a + x.amount, 0);

  const save = () => {
    const amount = parseFloat(amt);
    if (!amount) { say('Add an amount first.'); return; }
    const w = what.trim() || cat;
    put('expenses', { what: w, amount: Math.round(amount * 100) / 100, cat, by, shared: shared === 'yes', date }, `logged ${w}, ${money(amount)}`);
    setForm(false); setWhat(''); setAmt(''); setDate(today());
  };

  return (
    <>
      <div className="row between">
        <button className="navbtn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
        <span className="small muted-ink">{MONTHS[parse(month).getMonth()]} {parse(month).getFullYear()}</span>
        <button className="navbtn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>›</button>
      </div>
      <Card>
        <div className="row between"><span className="small muted-ink strong">Spent</span><span className="small muted-ink">{list.length} {list.length === 1 ? 'expense' : 'expenses'}</span></div>
        <span className="big">{money(total)}</span>
        {cats.map((c) => (
          <div key={c.c} className="row bar">
            <span className="barlbl">{c.c}</span>
            <div className="track"><div style={{ width: `${Math.round((c.n / max) * 100)}%` }} /></div>
            <span className="barval">{money(c.n)}</span>
          </div>
        ))}
        <div className="row between small"><span style={{ color: COLORS[me].ink, fontWeight: 600 }}>{name(me)} paid</span><span>{money(paid(me))}</span></div>
        <div className="row between small"><span style={{ color: COLORS[partner].ink, fontWeight: 600 }}>{name(partner)} paid</span><span>{money(paid(partner))}</span></div>
      </Card>

      {form ? (
        <Card>
          <h3>New expense</h3>
          <div className="row">
            <Field label="What was it" value={what} onChange={(e) => setWhat(e.target.value)} placeholder="What was it?" />
            <label className="fieldwrap narrow"><span className="sr">Amount</span><input className="field" type="number" inputMode="decimal" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="$" /></label>
          </div>
          <Pills value={cat} onChange={setCat} label="Category" options={CATS.map((c) => ({ v: c, label: c }))} />
          <div className="row wrap"><span className="lbl">Paid by</span>
            <Pills value={by} onChange={setBy} label="Paid by" options={[{ v: me, label: name(me), tone: me }, { v: partner, label: name(partner), tone: partner }]} /></div>
          <div className="row wrap"><span className="lbl">For</span>
            <Pills value={shared} onChange={setShared} label="Shared or personal" options={[{ v: 'yes', label: 'Shared' }, { v: 'no', label: 'Personal' }]} /></div>
          <div className="row"><span className="lbl">Date</span>
            <label className="fieldwrap"><span className="sr">Date</span><input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label></div>
          <div className="row end"><button className="link" onClick={() => setForm(false)}>Cancel</button><button className="primary" onClick={save}>Save</button></div>
        </Card>
      ) : <button className="primary" onClick={() => setForm(true)}>+ Add an expense</button>}

      <section className="card list">
        {list.map((x) => (
          <div key={x.id} className="listrow">
            <div className="grow col">
              <span>{x.what}</span>
              <span className="small muted-ink">{short(x.date)} · {x.cat} · {name(x.by)} paid</span>
            </div>
            <div className="col right">
              <span className="strong">{money(x.amount)}</span>
              <button className="tag" aria-label="Switch shared or personal" onClick={() => patch('expenses', x.id, { shared: !x.shared })}
                style={x.shared ? { background: 'var(--violet-soft)', color: 'var(--violet)' } : { background: 'var(--gray-soft)', color: 'var(--ink2)' }}>{x.shared ? 'Shared' : 'Personal'}</button>
            </div>
            <DeleteBtn label={`Delete ${x.what}`} onClick={() => del('expenses', x.id)} />
          </div>
        ))}
        {!list.length && <p className="muted pad">No expenses this month.</p>}
      </section>
    </>
  );
}

import { useState } from 'react';
import { useStore } from '../lib/store';
import { Card, Check, DeleteBtn, Field, Pills } from '../components/ui';

export const STORES = ['Grocery', 'Home goods', 'Pharmacy', 'Other'];
const USUALS: [string, string][] = [['Milk', 'Grocery'], ['Eggs', 'Grocery'], ['Bread', 'Grocery'], ['Bananas', 'Grocery'], ['Coffee', 'Grocery'], ['Paper towels', 'Home goods'], ['Dish soap', 'Home goods'], ['Toilet paper', 'Home goods']];

export function useAddShop() {
  const { shop, me, put, say } = useStore();
  return (name: string, store: string, quiet = false) => {
    if (shop.some((x) => !x.done && x.name.toLowerCase() === name.toLowerCase())) { if (!quiet) say(`${name} is already on the list.`); return false; }
    put('shop', { name, store, by: me, done: false, at: Date.now() }, quiet ? undefined : `added ${name} to the shopping list`);
    return true;
  };
}

export default function Shopping() {
  const { shop, name, patch, del, say } = useStore();
  const addShop = useAddShop();
  const [text, setText] = useState('');
  const [store, setStore] = useState('Grocery');

  const add = () => { const n = text.trim(); if (n && addShop(n, store)) setText(''); };
  const groups = STORES.map((s) => ({ s, items: shop.filter((x) => (x.store || 'Other') === s).sort((a, b) => Number(a.done) - Number(b.done) || b.at - a.at) })).filter((g) => g.items.length);
  const bought = shop.filter((x) => x.done);
  const usuals = USUALS.filter(([n]) => !shop.some((x) => !x.done && x.name === n));

  return (
    <>
      <Card>
        <div className="row">
          <Field label="Add an item" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Add an item" />
          <button className="primary" onClick={add}>Add</button>
        </div>
        <div className="row wrap"><span className="lbl">Store</span><Pills value={store} onChange={setStore} label="Store" options={STORES.map((s) => ({ v: s, label: s }))} /></div>
        {usuals.length > 0 && <>
          <span className="small muted-ink">Usuals, tap to add</span>
          <div className="chips">{usuals.map(([n, s]) => <button key={n} className="chip" onClick={() => addShop(n, s) && say(`${n} added.`)}>+ {n}</button>)}</div>
        </>}
      </Card>
      {groups.map((g) => (
        <section key={g.s} className="card list">
          <h4 className="caps">{g.s} · {g.items.filter((x) => !x.done).length} left</h4>
          {g.items.map((x) => (
            <div key={x.id} className="listrow">
              <Check on={x.done} label={(x.done ? 'Put back: ' : 'Got it: ') + x.name} onClick={() => patch('shop', x.id, { done: !x.done })} />
              <span className={'grow ' + (x.done ? 'struck' : '')}>{x.name}</span>
              <span className="small muted-ink">{name(x.by)}</span>
              <DeleteBtn label={`Remove ${x.name}`} onClick={() => del('shop', x.id)} />
            </div>
          ))}
        </section>
      ))}
      {!shop.length && <p className="muted center">The list is empty.</p>}
      {bought.length > 0 && <button className="link center" onClick={() => bought.forEach((x) => del('shop', x.id))}>Clear {bought.length} bought</button>}
    </>
  );
}

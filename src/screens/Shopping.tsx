import { useState } from 'react';
import { useStore } from '../lib/store';
import { when } from '../lib/dates';
import type { ShopItem } from '../lib/types';
import { Card, Check, DeleteBtn, Field, OwnerTag, Pills } from '../components/ui';

const READY_MADE = ['Grocery', 'Target', 'Costco', 'Asian market', 'Pharmacy'];
const OTHER = 'Other'; // always offered, so an item can be added with every store removed
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function useAddShop() {
  const { shop, me, put, say } = useStore();
  return (name: string, store: string) => {
    if (shop.some((x) => !x.done && same(x.name, name))) { say(`${name} is already on the list.`); return false; }
    put('shop', { name, store, by: me, done: false, at: Date.now(), boughtBy: null, boughtAt: null }, `added ${name} to the shopping list (${store})`);
    return true;
  };
}

export default function Shopping() {
  const { shop, meta, backend, me, name, patch, del, say } = useStore();
  const addShop = useAddShop();
  const [text, setText] = useState('');
  const [picked, setStore] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const hidden = meta.names.hiddenStores || [];
  const removable = [...READY_MADE.filter((s) => !hidden.includes(s)), ...(meta.names.stores || [])];
  const stores = [...removable, OTHER];
  const store = stores.includes(picked) ? picked : stores[0]; // either phone may have removed it
  const storeOf = (x: ShopItem) => x.store || OTHER;
  // Items can name a store that is no longer offered. They keep their own heading.
  const headings = Array.from(new Set([...stores, ...shop.map(storeOf)]));

  const left = shop.filter((x) => !x.done);
  const groups = headings.map((s) => ({ s, items: left.filter((x) => storeOf(x) === s).sort((a, b) => b.at - a.at) })).filter((g) => g.items.length);
  const bought = shop.filter((x) => x.done).sort((a, b) => (b.boughtAt || 0) - (a.boughtAt || 0) || b.at - a.at);

  const add = () => { const n = text.trim(); if (n && addShop(n, store)) setText(''); };
  const buy = (x: ShopItem) => { patch('shop', x.id, { done: true, boughtBy: me, boughtAt: Date.now() }); setOpen(null); };
  const putBack = (x: ShopItem) => patch('shop', x.id, { done: false, boughtBy: null, boughtAt: null });
  const addStore = (n: string) => {
    const ready = READY_MADE.find((s) => same(s, n));
    if (ready) { if (hidden.includes(ready)) void backend.removeFrom('hiddenStores', ready); return ready; }
    const known = headings.find((s) => same(s, n));
    if (known && stores.includes(known)) return known;
    void backend.addTo('stores', known || n);
    return known || n;
  };
  const removeStore = (s: string) => {
    if (READY_MADE.includes(s)) void backend.addTo('hiddenStores', s); else void backend.removeFrom('stores', s);
    if (removable.length === 1) setEditing(false);
    say(left.some((x) => storeOf(x) === s) ? `${s} removed. Its items stay on your list.` : `${s} removed.`);
  };

  return (
    <>
      <Card>
        <div className="row">
          <Field label="Add an item" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Add an item" />
          <button className="primary" onClick={add}>Add</button>
        </div>
        <div className="row between">
          <span className="small muted-ink">{editing ? 'Your stores' : 'Where to buy it'}</span>
          {(editing || removable.length > 0) && <button className="link" aria-label={editing ? 'Done editing stores' : 'Edit stores'} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button>}
        </div>
        {editing ? <>
          <div className="pills">
            {removable.map((s) => <button key={s} className="pill" aria-label={`Remove ${s}`} onClick={() => removeStore(s)}>{s} <span className="muted-ink" aria-hidden="true">✕</span></button>)}
          </div>
          <p className="hint">Tap one to remove it for both of you. Items already on your list stay. To bring a store back, add it again by name.</p>
        </> : <StorePicker value={store} stores={stores} onPick={setStore} addStore={addStore} />}
      </Card>

      {groups.map((g) => (
        <section key={g.s} className="card list" aria-label={g.s}>
          <h4 className="caps">{g.s} · {g.items.length} left</h4>
          {g.items.map((x) => (
            <div key={x.id} className="block">
              <div className="listrow">
                <Check on={false} label={`Got it: ${x.name}`} onClick={() => buy(x)} />
                <button className="rowbtn" aria-expanded={open === x.id} aria-label={`${x.name}, change store`} onClick={() => setOpen(open === x.id ? null : x.id)}>
                  <span className="grow">{x.name}</span><span className="small muted-ink">Added by {name(x.by)}</span>
                </button>
                <DeleteBtn label={`Remove ${x.name}`} onClick={() => del('shop', x.id)} />
              </div>
              {open === x.id && (
                <div className="editshop">
                  <span className="small muted-ink">Move to another store</span>
                  <StorePicker value={g.s} stores={stores} addStore={addStore} onPick={(s) => { if (s !== g.s) patch('shop', x.id, { store: s }); setOpen(null); }} />
                </div>
              )}
            </div>
          ))}
        </section>
      ))}
      {left.length > 0 && <p className="hint">Tap an item's name to change its store.</p>}
      {!shop.length && <p className="muted center">The list is empty.</p>}

      {bought.length > 0 && <>
        <section className="card list" aria-label="Bought">
          <h4 className="caps">Bought · {bought.length}</h4>
          {bought.map((x) => {
            const who = x.boughtBy;
            return (
              <div key={x.id} className="listrow">
                <Check on label={`Put back: ${x.name}`} onClick={() => putBack(x)} />
                <div className="grow col">
                  <span className="struck">{x.name}</span>
                  <span className="small muted-ink">{storeOf(x)}{x.boughtAt ? `, ${when(x.boughtAt)}` : ''}</span>
                </div>
                <OwnerTag owner={who || undefined} text={who ? undefined : 'Who bought it?'} label={`${x.name}: ${who ? `bought by ${name(who)}, change` : 'who bought it?'}`}
                  onClick={() => patch('shop', x.id, { boughtBy: who ? (who === 'a' ? 'b' : 'a') : me })} />
                <DeleteBtn label={`Remove ${x.name}`} onClick={() => del('shop', x.id)} />
              </div>
            );
          })}
        </section>
        <p className="hint">Tap a name tag if the other person bought it.</p>
        <button className="link center" onClick={() => bought.forEach((x) => del('shop', x.id))}>Clear {bought.length} bought</button>
      </>}
    </>
  );
}

function StorePicker({ value, stores, onPick, addStore }: { value: string; stores: string[]; onPick: (s: string) => void; addStore: (n: string) => string }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const save = () => {
    const n = text.trim();
    if (n) onPick(addStore(n));
    setText(''); setAdding(false);
  };
  return (
    <>
      <Pills value={value} onChange={onPick} label="Store" options={stores.map((s) => ({ v: s, label: s }))} />
      {adding ? (
        <div className="row">
          <Field label="New store" value={text} autoFocus maxLength={30} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="New store" />
          <button className="primary" onClick={save}>Save</button>
        </div>
      ) : <button className="pill add left" onClick={() => setAdding(true)}>+ Add a store</button>}
    </>
  );
}

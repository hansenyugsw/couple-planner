import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Backend, Session } from './backend';
import { newId } from './backend';
import type { Activity, CalEvent, Collections, ColName, Expense, Meal, Meta, Note, Owner, Person, ShopItem, Todo } from './types';

export const COLORS = {
  a: { bg: '#E3ECFB', fg: '#1D4FB0', dot: '#2F6FDE' },
  b: { bg: '#FCE7D9', fg: '#A4440C', dot: '#C2530F' },
  both: { bg: '#ECE9F7', fg: '#4B3E99', dot: '#6A5BD1' }
};

interface Data {
  events: CalEvent[]; todos: Todo[]; shop: ShopItem[]; meals: Meal[]; expenses: Expense[]; notes: Note[]; activity: Activity[];
}
interface Store extends Data {
  backend: Backend; session: Session; meta: Meta; me: Person; partner: Person;
  name: (o: Owner) => string;
  put: <K extends ColName>(col: K, doc: Omit<Collections[K], 'id'> & { id?: string }, log?: string) => void;
  patch: <K extends ColName>(col: K, id: string, p: Partial<Collections[K]>, log?: string) => void;
  del: (col: ColName, id: string, log?: string) => void;
  toast: string; say: (msg: string) => void;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => { const s = useContext(Ctx); if (!s) throw new Error('no store'); return s; };

const EMPTY: Data = { events: [], todos: [], shop: [], meals: [], expenses: [], notes: [], activity: [] };

export function StoreProvider({ backend, session, children }: { backend: Backend; session: Session; children: ReactNode }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [meta, setMeta] = useState<Meta>({ names: { a: 'Me', b: 'Partner' } });
  const [toast, setToast] = useState('');

  useEffect(() => {
    const cols = Object.keys(EMPTY) as ColName[];
    const offs = cols.map((c) => backend.subscribe(c, (docs) => setData((d) => ({ ...d, [c]: docs }))));
    offs.push(backend.subscribeMeta(setMeta));
    return () => offs.forEach((o) => o());
  }, [backend]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t); }, [toast]);

  const store = useMemo<Store>(() => {
    const me = session.me; const partner: Person = me === 'a' ? 'b' : 'a';
    const name = (o: Owner) => (o === 'both' ? 'Both' : meta.names[o] || (o === 'a' ? 'Person 1' : 'Person 2'));
    const log = (text?: string) => {
      if (!text || backend.mode !== 'cloud') return;
      const a: Activity = { id: newId(), by: me, text: `${name(me)} ${text}`, at: Date.now() };
      void backend.set('activity', a);
      // keep the feed short
      data.activity.slice().sort((x, y) => y.at - x.at).slice(40).forEach((old) => void backend.remove('activity', old.id));
    };
    return {
      ...data, backend, session, meta, me, partner, name, toast, say: setToast,
      put: (col, doc, l) => { void backend.set(col, { ...doc, id: doc.id || newId() } as never); log(l); },
      patch: (col, id, p, l) => { void backend.update(col, id, p); log(l); },
      del: (col, id, l) => { void backend.remove(col, id); log(l); }
    };
  }, [data, meta, toast, backend, session]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

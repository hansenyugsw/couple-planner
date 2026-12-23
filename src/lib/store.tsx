import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Backend, Session } from './backend';
import { newId } from './backend';
import { useApple, type AppleState } from './apple';
import type { Fields as AppleFields } from './ics';
import { addDays } from './dates';
import { shiftSkips } from './repeat';
import { isImported } from './paste';
import type { Activity, CalEvent, Collections, ColName, Color, Colors, Expense, Meal, Meta, Note, Owner, Person, ShopItem, Todo, Who } from './types';

export type Fields = AppleFields & Pick<CalEvent, 'repeat' | 'every' | 'until'>;
// For a repeating event: only the day tapped, or that day and every one after it.
export type Scope = 'one' | 'later';

// Everyone's color, by CSS variables in styles.css, once for light and once for dark.
// dot: dots and stripes. bg: name tags. fg: text on bg. ink: a name written on a card.
export const PALETTE: { v: Color; label: string }[] = [
  { v: 'orange', label: 'Orange' }, { v: 'blue', label: 'Blue' }, { v: 'aqua', label: 'Aqua' }, { v: 'yellow', label: 'Yellow' }, { v: 'black', label: 'Black, or white in dark mode' }
];
const USUAL: Colors = { a: 'orange', b: 'blue', both: 'black', pet: 'yellow' };
export function colorsOf(saved?: Partial<Colors>): Colors {
  const c = { ...USUAL, ...saved }; const all = Object.values(c);
  // Never trust a mix that leaves two of them alike or names a color this version doesn't have.
  return new Set(all).size === all.length && all.every((v) => PALETTE.some((p) => p.v === v)) ? c : USUAL;
}
// Takes the color; whoever had it gets the old one, so no two are ever alike.
export function pickColor(now: Colors, who: Who, v: Color): Colors {
  const had = (Object.keys(now) as Who[]).find((w) => now[w] === v);
  return { ...now, ...(had && { [had]: now[who] }), [who]: v };
}
const toned = (c: Color) => ({ dot: `var(--c-${c})`, bg: `var(--c-${c}-tag)`, fg: `var(--c-${c}-fg)`, ink: `var(--c-${c}-ink)` });
export type Tones = Record<Who, ReturnType<typeof toned>>;

// Who a to-do is for. Once the pet's name is removed, its to-dos belong to both people.
export const todoWho = (t: Todo, pet?: string): Who => (pet && t.pet && t.owner === 'both' ? 'pet' : t.owner);

interface Data {
  events: CalEvent[]; todos: Todo[]; shop: ShopItem[]; meals: Meal[]; expenses: Expense[]; notes: Note[]; activity: Activity[];
}
interface Store extends Data {
  backend: Backend; session: Session; meta: Meta; me: Person; partner: Person;
  name: (o: Who) => string; tones: Tones;
  put: <K extends ColName>(col: K, doc: Omit<Collections[K], 'id'> & { id?: string }, log?: string) => void;
  patch: <K extends ColName>(col: K, id: string, p: Partial<Collections[K]>, log?: string) => void;
  del: (col: ColName, id: string, log?: string) => void;
  // events holds both kinds; plannerEvents only those not in Apple Calendar.
  plannerEvents: CalEvent[]; apple: AppleState & { refresh: () => void; discard: () => void; look: (day: string) => void };
  addEvent: (f: Fields, log?: string) => void;
  // e is the row that was tapped, so for a repeating event its date is that day, not the first one.
  editEvent: (e: CalEvent, f: Fields, log?: string, scope?: Scope) => void;
  removeEvent: (e: CalEvent, log?: string, scope?: Scope) => void;
  importEvents: (list: CalEvent[]) => Promise<void>;
  moveToApple: (list: CalEvent[]) => void;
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

  const hooks = useRef({
    token: () => backend.token(), say: setToast, moved: (id: string) => { void backend.remove('events', id); }
  });
  const { sync, state: apple } = useApple(backend.mode === 'cloud' ? meta.names.helper || '' : '', hooks.current);

  const store = useMemo<Store>(() => {
    const me = session.me; const partner: Person = me === 'a' ? 'b' : 'a';
    const name = (o: Who) => (o === 'both' ? 'Both' : o === 'pet' ? meta.names.pet || 'Pet' : meta.names[o] || (o === 'a' ? 'Person 1' : 'Person 2'));
    const c = colorsOf(meta.names.colors);
    const tones: Tones = { a: toned(c.a), b: toned(c.b), both: toned(c.both), pet: toned(c.pet) };
    const log = (text?: string) => {
      if (!text || backend.mode !== 'cloud') return;
      const a: Activity = { id: newId(), by: me, text: `${name(me)} ${text}`, at: Date.now() };
      void backend.set('activity', a);
      // keep the feed short
      data.activity.slice().sort((x, y) => y.at - x.at).slice(40).forEach((old) => void backend.remove('activity', old.id));
    };
    const withRule = (f: Fields) => ({ ...f, repeat: f.repeat || null, every: (f.repeat && f.every) || null, until: (f.repeat && f.until) || null });
    const create = (f: Fields, skip: string[] = []) => {
      const { repeat, every, until, ...basics } = withRule(f);
      const rule = repeat ? { repeat, every: every || 1, ...(until && { until }), ...(skip.length && { skip }) } : {};
      void backend.set('events', { ...basics, ...rule, id: newId() });
    };
    const shown = data.events.filter((e) => !e.gone);
    return {
      ...data, events: apple.on ? [...shown, ...apple.events] : shown, plannerEvents: shown,
      apple: { ...apple, refresh: () => void sync?.sync(), discard: () => void sync?.discard(), look: (d) => sync?.look(d) },
      addEvent: (f, l) => { if (sync && !f.repeat) void sync.add(f); else create(f); log(l); },
      editEvent: (e, f, l, scope = 'later') => {
        const all = data.events.find((x) => x.id === e.id);
        if (e.apple) void sync?.edit(e, f);
        else if (!all?.repeat) void backend.update('events', e.id, withRule(f));
        else if (scope === 'one') {
          void backend.update('events', e.id, { skip: [...(all.skip || []), e.date] });
          create({ ...f, repeat: null });
        } else {
          const skip = shiftSkips(all.skip, e.date, f.date);
          if (e.date === all.date) void backend.update('events', e.id, { ...withRule(f), skip });
          else { // the days before stay as they were
            void backend.update('events', e.id, { until: addDays(e.date, -1) });
            create(f, skip);
          }
        }
        log(l);
      },
      removeEvent: (e, l, scope = 'later') => {
        const all = data.events.find((x) => x.id === e.id);
        if (e.apple) void sync?.remove(e);
        else if (!all?.repeat || (scope === 'later' && e.date === all.date)) {
          if (isImported(e)) void backend.update('events', e.id, { gone: true, title: '' });
          else void backend.remove('events', e.id);
        } else void backend.update('events', e.id, scope === 'one' ? { skip: [...(all.skip || []), e.date] } : { until: addDays(e.date, -1) });
        log(l);
      },
      importEvents: async (list) => { await backend.addEvents(list); log(`brought in ${list.length} ${list.length === 1 ? 'event' : 'events'} from Apple Calendar`); },
      // Repeating events stay in the planner; the Apple Calendar helper can't change those.
      moveToApple: (list) => list.filter((e) => !e.repeat).forEach((e) => void sync?.add({ title: e.title, date: e.date, time: e.time, owner: e.owner }, e.id)),
      backend, session, meta, me, partner, name, tones, toast, say: setToast,
      put: (col, doc, l) => { void backend.set(col, { ...doc, id: doc.id || newId() } as never); log(l); },
      patch: (col, id, p, l) => { void backend.update(col, id, p); log(l); },
      del: (col, id, l) => { void backend.remove(col, id); log(l); }
    };
  }, [data, meta, toast, backend, session, apple, sync]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

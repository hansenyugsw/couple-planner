import { useEffect, useState } from 'react';
import { loadSession, openBackend, saveSession, type Backend, type Session } from './lib/backend';
import { COLORS, StoreProvider, useStore } from './lib/store';
import { longDay, today } from './lib/dates';
import Setup from './screens/Setup';
import Home from './screens/Home';
import Calendar from './screens/Calendar';
import Todos from './screens/Todos';
import Shopping from './screens/Shopping';
import Meals from './screens/Meals';
import Expenses from './screens/Expenses';
import Notes from './screens/Notes';
import Import from './screens/Import';
import Settings from './screens/Settings';
import { Icon } from './components/icons';

export default function App() {
  const [session, setSession] = useState<Session | null>(loadSession());
  const [backend, setBackend] = useState<Backend | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!session) return;
    let live = true;
    openBackend(session).then((b) => live && setBackend(b)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [session]);

  if (!session) {
    return <Setup done={async (s, names) => {
      saveSession(s);
      if (s.mode === 'local' && names) { const b = await openBackend(s); await b.setMeta({ names }); }
      setSession(s);
    }} />;
  }
  if (failed) return <div className="setup"><p className="error">Couldn't open your planner. Check your connection and reopen the app.</p></div>;
  if (!backend) return <div className="setup"><p className="muted center">Opening…</p></div>;
  return <StoreProvider backend={backend} session={session}><Shell /></StoreProvider>;
}

const TABS = [
  { id: 'home', label: 'Home', title: 'Our week' }, { id: 'cal', label: 'Calendar', title: 'Calendar' },
  { id: 'todo', label: 'To-dos', title: 'To-dos' }, { id: 'shop', label: 'Shopping', title: 'Shopping' },
  { id: 'more', label: 'More', title: 'More' }
];
const SUBS: Record<string, { title: string; mark: string; tint: string; ink: string; sub: string }> = {
  meals: { title: 'Meal plan', mark: 'M', tint: 'var(--accent-soft)', ink: 'var(--accent-dark)', sub: 'Dinners for the week, or a random cuisine' },
  expenses: { title: 'Expenses', mark: '$', tint: 'var(--amber-soft)', ink: 'var(--amber)', sub: 'What you spend, by category and person' },
  notes: { title: 'Shared notes', mark: 'N', tint: 'var(--violet-soft)', ink: 'var(--violet)', sub: 'Wi-Fi, gift ideas, important numbers' },
  import: { title: 'Bring in Apple Calendar', mark: 'C', tint: 'var(--blue-soft)', ink: 'var(--blue)', sub: 'Copy your upcoming events into the planner' },
  settings: { title: 'Sharing and settings', mark: 'i', tint: 'var(--gray-soft)', ink: 'var(--ink2)', sub: 'Names, dark mode, invite your partner' }
};

function Shell() {
  const { me, name, activity, toast, backend } = useStore();
  const [tab, setTab] = useState('home');
  const [sub, setSub] = useState<string | null>(null);
  const [from, setFrom] = useState('more');
  const [bell, setBell] = useState(false);
  const [seen, setSeen] = useState(() => Number(localStorage.getItem('cp.seen') || 0));
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    addEventListener('online', up); addEventListener('offline', down);
    return () => { removeEventListener('online', up); removeEventListener('offline', down); };
  }, []);

  const go = (t: string, s?: string) => { setFrom(tab === 'home' && s ? 'home' : 'more'); setTab(t); setSub(s || null); window.scrollTo(0, 0); };
  const feed = activity.filter((a) => a.by !== me).sort((a, b) => b.at - a.at);
  const unread = feed.filter((a) => a.at > seen).length;
  const openBell = () => { setBell(true); const n = Date.now(); setSeen(n); localStorage.setItem('cp.seen', String(n)); };
  const title = sub ? SUBS[sub].title : TABS.find((x) => x.id === tab)!.title;

  return (
    <div className="app">
      <header className="top">
        <div className="col">
          {sub ? <button className="back" onClick={() => { setSub(null); setTab(from === 'home' ? 'home' : 'more'); }}>‹ {from === 'home' ? 'Home' : 'More'}</button>
            : <span className="date">{longDay(today())}</span>}
          <h1>{title}</h1>
        </div>
        <div className="row">
          {!online && <span className="offline" role="status">Offline</span>}
          {backend.mode === 'cloud' && (
            <button className="bell" onClick={openBell} aria-label={`Activity, ${unread} new`}>
              <Icon name="bell" />{unread > 0 && <span className="badge">{unread}</span>}
            </button>
          )}
          <span className="avatar" style={{ background: COLORS[me].bg, color: COLORS[me].fg }} aria-label={`You are ${name(me)}`}>{name(me).charAt(0).toUpperCase()}</span>
        </div>
      </header>

      <main>
        {tab === 'home' && <Home go={go} />}
        {tab === 'cal' && <Calendar />}
        {tab === 'todo' && <Todos />}
        {tab === 'shop' && <Shopping />}
        {tab === 'more' && !sub && (
          <section className="card list">
            {Object.entries(SUBS).map(([k, v]) => (
              <button key={k} className="morerow" onClick={() => go('more', k)}>
                <span className="mark" style={{ background: v.tint, color: v.ink }}>{v.mark}</span>
                <span className="grow col left"><span>{v.title}</span><span className="small muted-ink">{v.sub}</span></span>
                <span className="muted-ink">›</span>
              </button>
            ))}
          </section>
        )}
        {sub === 'meals' && <Meals />}
        {sub === 'expenses' && <Expenses />}
        {sub === 'notes' && <Notes />}
        {sub === 'import' && <Import />}
        {sub === 'settings' && <Settings />}
      </main>

      {toast && <div className="toast" role="status">{toast}</div>}

      {bell && (
        <div className="sheetwrap">
          <button className="scrim" aria-label="Close activity" onClick={() => setBell(false)} />
          <section className="sheet">
            <div className="row between"><h2>Activity</h2><button className="link" onClick={() => setBell(false)}>Done</button></div>
            <div className="sheetlist">
              {feed.slice(0, 30).map((a) => (
                <div key={a.id} className="card act"><span>{a.text}</span><span className="small muted-ink">{new Date(a.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span></div>
              ))}
              {!feed.length && <p className="muted">Nothing new from your partner yet.</p>}
            </div>
          </section>
        </div>
      )}

      <nav className="tabs">
        {TABS.map((x) => (
          <button key={x.id} className="tab" aria-current={tab === x.id ? 'page' : undefined} onClick={() => go(x.id)}>
            <Icon name={x.id} /><span>{x.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

import type { CalEvent, ColName, Collections, Meta, Person, SharedList } from './types';
import { firebaseConfig, hasCloud } from './config';

type Docs<K extends ColName> = Collections[K][];
type Listener = () => void;

export interface Session { mode: 'local' | 'cloud'; household?: string; me: Person }

export interface Backend {
  mode: 'local' | 'cloud';
  household?: string;
  subscribe<K extends ColName>(col: K, cb: (docs: Docs<K>) => void): () => void;
  set<K extends ColName>(col: K, doc: Collections[K]): Promise<void>;
  update<K extends ColName>(col: K, id: string, patch: Partial<Collections[K]>): Promise<void>;
  eventIds(): Promise<Set<string>>; // every stored event, hidden ones too; fails when offline and shared
  addEvents(list: CalEvent[]): Promise<void>;
  remove(col: ColName, id: string): Promise<void>;
  subscribeMeta(cb: (m: Meta) => void): () => void;
  setMeta(m: Meta): Promise<void>;
  addTo(list: SharedList, s: string): Promise<void>;
  removeFrom(list: SharedList, s: string): Promise<void>;
  token(): Promise<string>; // proves to the calendar helper who is asking
}

const SESSION_KEY = 'cp.session';
export const loadSession = (): Session | null => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
};
export const saveSession = (s: Session | null) => {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY);
};
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));

/* ---------- Local: everything stays on this phone ---------- */
class LocalBackend implements Backend {
  mode = 'local' as const;
  private listeners = new Map<string, Set<Listener>>();
  private read(key: string) { try { return JSON.parse(localStorage.getItem('cp.' + key) || 'null'); } catch { return null; } }
  private write(key: string, v: unknown) { localStorage.setItem('cp.' + key, JSON.stringify(v)); this.listeners.get(key)?.forEach((l) => l()); }
  private on(key: string, l: Listener) {
    if (!this.listeners.has(key)) this.listeners.set(key, new Set());
    this.listeners.get(key)!.add(l); l();
    return () => { this.listeners.get(key)!.delete(l); };
  }
  subscribe<K extends ColName>(col: K, cb: (docs: Docs<K>) => void) { return this.on(col, () => cb(Object.values(this.read(col) || {}))); }
  async set<K extends ColName>(col: K, doc: Collections[K]) { const all = this.read(col) || {}; all[doc.id] = doc; this.write(col, all); }
  async update<K extends ColName>(col: K, id: string, patch: Partial<Collections[K]>) {
    const all = this.read(col) || {}; if (!all[id]) return; all[id] = { ...all[id], ...patch }; this.write(col, all);
  }
  async eventIds() { return new Set(Object.keys(this.read('events') || {})); }
  async addEvents(list: CalEvent[]) { const all = this.read('events') || {}; list.forEach((e) => { all[e.id] ??= e; }); this.write('events', all); }
  async remove(col: ColName, id: string) { const all = this.read(col) || {}; delete all[id]; this.write(col, all); }
  subscribeMeta(cb: (m: Meta) => void) { return this.on('meta', () => cb(this.read('meta') || { names: { a: 'Me', b: 'Partner' } })); }
  async setMeta(m: Meta) { this.write('meta', m); }
  private editList(key: SharedList, change: (list: string[]) => string[]) {
    const m: Meta = this.read('meta') || { names: { a: 'Me', b: 'Partner' } };
    this.write('meta', { ...m, names: { ...m.names, [key]: change(m.names[key] || []) } });
  }
  async addTo(list: SharedList, s: string) { this.editList(list, (l) => (l.includes(s) ? l : [...l, s])); }
  async removeFrom(list: SharedList, s: string) { this.editList(list, (l) => l.filter((x) => x !== s)); }
  async token() { return ''; }
}

/* ---------- Cloud: Firebase, with an offline copy on each phone ---------- */
// Firebase is loaded only when it is configured, so the local-only app stays small.
async function fb() {
  const [{ initializeApp, getApps }, auth, fs] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/firestore')
  ]);
  const app = getApps()[0] || initializeApp(firebaseConfig);
  let db;
  try {
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch { db = fs.getFirestore(app); }
  const a = auth.getAuth(app);
  await auth.setPersistence(a, auth.indexedDBLocalPersistence).catch(() => undefined);
  if (!a.currentUser) {
    await new Promise<void>((res) => { const off = auth.onAuthStateChanged(a, () => { off(); res(); }); });
  }
  if (!a.currentUser) await auth.signInAnonymously(a);
  return { fs, db, uid: a.currentUser!.uid, user: () => a.currentUser! };
}

class CloudBackend implements Backend {
  mode = 'cloud' as const;
  constructor(public household: string, private f: Awaited<ReturnType<typeof fb>>) {}
  private col(name: string) { return this.f.fs.collection(this.f.db, 'households', this.household, name); }
  subscribe<K extends ColName>(col: K, cb: (docs: Docs<K>) => void) {
    return this.f.fs.onSnapshot(this.col(col), (snap) => cb(snap.docs.map((d) => d.data() as Collections[K])), () => cb([]));
  }
  async set<K extends ColName>(col: K, doc: Collections[K]) { void this.f.fs.setDoc(this.f.fs.doc(this.col(col), doc.id), doc); }
  async update<K extends ColName>(col: K, id: string, patch: Partial<Collections[K]>) {
    void this.f.fs.updateDoc(this.f.fs.doc(this.col(col), id), patch as Record<string, unknown>);
  }
  // Asks the server, because this phone's copy may be missing the partner's or its own older changes.
  async eventIds() { return new Set((await this.f.fs.getDocsFromServer(this.col('events'))).docs.map((d) => d.id)); }
  async addEvents(list: CalEvent[]) {
    const known = await this.eventIds(); const fresh = list.filter((e) => !known.has(e.id));
    for (let i = 0; i < fresh.length; i += 400) {
      const batch = this.f.fs.writeBatch(this.f.db);
      fresh.slice(i, i + 400).forEach((e) => batch.set(this.f.fs.doc(this.col('events'), e.id), e));
      await batch.commit();
    }
  }
  async remove(col: ColName, id: string) { void this.f.fs.deleteDoc(this.f.fs.doc(this.col(col), id)); }
  subscribeMeta(cb: (m: Meta) => void) {
    return this.f.fs.onSnapshot(this.f.fs.doc(this.f.db, 'households', this.household), (d) => {
      const data = d.data(); cb({ names: data?.names || { a: 'Me', b: 'Partner' } });
    });
  }
  async setMeta(m: Meta) { void this.f.fs.updateDoc(this.f.fs.doc(this.f.db, 'households', this.household), { names: m.names }); }
  // One entry at a time, so both phones can add some while offline without overwriting each other.
  async addTo(list: SharedList, s: string) { void this.f.fs.updateDoc(this.f.fs.doc(this.f.db, 'households', this.household), { [`names.${list}`]: this.f.fs.arrayUnion(s) }); }
  async removeFrom(list: SharedList, s: string) { void this.f.fs.updateDoc(this.f.fs.doc(this.f.db, 'households', this.household), { [`names.${list}`]: this.f.fs.arrayRemove(s) }); }
  async token() { return this.f.user().getIdToken(); }
}

// Invite codes: 10 characters without look-alikes (no 0/O, 1/I/L).
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => ALPHA[n % ALPHA.length]).join('');
export const cleanCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function createHousehold(names: Meta['names']): Promise<string> {
  const f = await fb(); const code = makeCode();
  await f.fs.setDoc(f.fs.doc(f.db, 'households', code), { names, members: [f.uid], createdAt: Date.now() });
  return code;
}
export async function joinHousehold(code: string): Promise<void> {
  const f = await fb();
  await f.fs.updateDoc(f.fs.doc(f.db, 'households', cleanCode(code)), { members: f.fs.arrayUnion(f.uid) });
}

export async function openBackend(s: Session): Promise<Backend> {
  if (s.mode === 'cloud' && s.household && hasCloud()) return new CloudBackend(s.household, await fb());
  return new LocalBackend();
}

import { useEffect, useMemo, useState } from 'react';
import { addDays, today } from './dates';
import { newId } from './backend';
import type { Fields, Item } from './ics';
import type { CalEvent } from './types';

// Keeps a copy of the Apple calendar on this phone, and a list of changes waiting to be sent.
// Reads and writes go through the helper (see /helper), which holds the Apple password.

type Op =
  | { kind: 'create'; href: string; uid: string; ics: string; from?: string } // from: planner event being moved
  | { kind: 'update'; href: string; etag: string; ics: string }
  | { kind: 'delete'; href: string; etag: string };

export interface AppleState { on: boolean; events: CalEvent[]; problem: string; waiting: number; checked: number }
interface Saved { url: string; items: Item[]; ops: Op[]; from: string; to: string; checked: number }
interface Hooks { token: () => Promise<string>; say: (m: string) => void; moved: (plannerId: string) => void }

const KEY = 'cp.apple';
const range = () => ({ from: addDays(today(), -62), to: addDays(today(), 366) });
const fresh = (url: string): Saved => ({ url, items: [], ops: [], ...range(), checked: 0 });

export function helperUrl(raw: string): string {
  try { const u = new URL(/^https?:\/\//.test(raw.trim()) ? raw.trim() : 'https://' + raw.trim());
    return u.protocol === 'https:' || u.hostname === 'localhost' ? u.origin : ''; } catch { return ''; }
}

class Refused extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

export class AppleSync {
  private s: Saved;
  private problem = '';
  private running: Promise<void> | null = null;
  private again = false;
  private sending = ''; // the event being sent right now
  private stopped = false;
  private ics: typeof import('./ics') | null = null;
  private listeners = new Set<() => void>();

  constructor(url: string, private hooks: Hooks) {
    let s: Saved | null = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* start clean */ }
    this.s = s && s.url === url ? s : fresh(url);
    this.s = { ...this.s, ...range() };
    void this.lib().then(() => this.emit());
  }
  private async lib() { return (this.ics ??= await import('./ics')); }
  subscribe(l: () => void) { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
  stop() { this.stopped = true; this.listeners.clear(); }
  private emit() { this.listeners.forEach((l) => l()); }
  private save() {
    if (this.stopped) return;
    try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch {
      // Too big to keep offline: keep at least the changes that still have to be sent.
      try { localStorage.setItem(KEY, JSON.stringify({ ...this.s, items: [] })); } catch { /* storage is full */ }
    }
    this.emit();
  }

  state(): AppleState {
    const { items, ops } = this.s;
    let events: CalEvent[] = [];
    if (this.ics) {
      const byHref = new Map(items.map((i) => [i.href, i]));
      for (const o of ops) {
        if (o.kind === 'delete') byHref.delete(o.href);
        else byHref.set(o.href, { href: o.href, etag: o.kind === 'update' ? o.etag : '', ics: o.ics });
      }
      events = this.ics.expand([...byHref.values()], this.s.from, this.s.to, new Set(ops.map((o) => o.href)));
    }
    return { on: true, events, problem: this.problem, waiting: ops.length, checked: this.s.checked };
  }

  /** Makes sure the month around this day is loaded. */
  look(day: string) {
    const from = addDays(day, -45), to = addDays(day, 45);
    if (from >= this.s.from && to <= this.s.to) return;
    this.s = { ...this.s, from: from < this.s.from ? from : this.s.from, to: to > this.s.to ? to : this.s.to };
    this.emit(); void this.sync();
  }

  async add(f: Fields, plannerId?: string) {
    const lib = await this.lib();
    // Moving reuses the planner's id, so two phones moving the same event make one copy.
    const uid = plannerId || newId();
    if (this.s.ops.some((o) => o.kind === 'create' && o.uid === uid)) return;
    await this.change('', (ops) => [...ops, { kind: 'create', href: `new:${uid}`, uid, ics: lib.build(uid, f), from: plannerId }]);
  }
  async edit(e: CalEvent, f: Fields) {
    const lib = await this.lib(); const href = e.apple!.href;
    await this.change(href, (ops) => {
      const op = ops.find((o) => o.href === href);
      if (op && op.kind !== 'delete') return ops.map((o) => (o === op ? { ...op, ics: lib.edit(op.ics, f) } : o));
      const it = this.s.items.find((i) => i.href === href);
      if (!it?.etag) { this.hooks.say('That event is still syncing. Please try again in a moment.'); return ops; }
      return [...ops, { kind: 'update', href, etag: it.etag, ics: lib.edit(it.ics, f) }];
    });
  }
  async remove(e: CalEvent) {
    const href = e.apple!.href;
    await this.change(href, (ops) => {
      const op = ops.find((o) => o.href === href); const rest = ops.filter((o) => o !== op);
      if (op?.kind === 'create') return rest; // never reached Apple Calendar
      const it = this.s.items.find((i) => i.href === href);
      if (!it?.etag) { this.hooks.say('That event is still syncing. Please try again in a moment.'); return ops; }
      return [...rest, { kind: 'delete', href, etag: op && op.kind === 'update' ? op.etag : it.etag }];
    });
  }
  async discard() { while (this.running) await this.running; await this.change('', () => []); }

  // An event is never edited while it is being sent; everything else is applied at once.
  private async change(href: string, fn: (ops: Op[]) => Op[]) {
    while (href && this.sending === href && this.running) await this.running;
    this.s = { ...this.s, ops: fn(this.s.ops) }; this.save();
    void this.sync();
  }

  sync(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again && !this.stopped) { this.again = false; void this.sync(); }
    });
    return this.running;
  }

  private async run() {
    if (this.stopped) return;
    if (!navigator.onLine) { this.problem = ''; this.emit(); return; }
    try {
      const lib = await this.lib();
      while (this.s.ops.length) {
        const op = this.s.ops[0];
        this.sending = op.href;
        const done = await this.send(op);
        if (this.stopped) return;
        // Show the result until the fresh list arrives. An empty etag marks it as not confirmed yet.
        let items = this.s.items;
        if (done) {
          items = items.filter((i) => i.href !== op.href);
          if (op.kind !== 'delete') items = [...items, { href: op.href, etag: '', ics: op.ics }];
        }
        this.s = { ...this.s, items, ops: this.s.ops.filter((o) => o !== op) };
        this.sending = '';
        this.save();
      }
      const { from, to } = this.s; const c = (d: string) => d.replace(/-/g, '');
      const r = await this.call('GET', `from=${c(addDays(from, -1))}&to=${c(addDays(to, 2))}`);
      const items = lib.readList(await r.text());
      if (this.stopped) return;
      this.s = { ...this.s, items, checked: Date.now() }; this.problem = ''; this.save();
    } catch (e) {
      this.sending = '';
      if (this.stopped) return;
      this.problem = e instanceof Refused ? e.message : 'The calendar helper can\'t be reached right now.';
      this.emit();
    }
  }

  private async send(op: Op): Promise<boolean> {
    try {
      if (op.kind === 'create') {
        await this.call('PUT', `new=${encodeURIComponent(op.uid)}`, op.ics);
      } else {
        await this.call(op.kind === 'update' ? 'PUT' : 'DELETE', `href=${encodeURIComponent(op.href)}`, op.kind === 'update' ? op.ics : undefined, op.etag);
      }
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      if (op.kind === 'create' && e.status === 412) { /* it already arrived earlier */ }
      else if (op.kind === 'delete' && e.status === 404) { /* already gone */ }
      else if ([400, 404, 412, 422].includes(e.status)) {
        this.hooks.say(e.status === 412 ? 'That event was just changed in Apple Calendar, so your change wasn\'t saved. Please try again.' : e.message);
        return false; // a moved event keeps its planner copy
      } else throw e; // sign-in, setup or connection trouble: keep the change and try later
    }
    if (op.kind === 'create' && op.from) this.hooks.moved(op.from);
    return true;
  }

  private async call(method: string, query: string, body?: string, etag?: string) {
    const r = await fetch(`${this.s.url}/events?${query}`, {
      method, body, cache: 'no-store', signal: AbortSignal.timeout(25000),
      headers: { Authorization: `Bearer ${await this.hooks.token()}`, ...(body ? { 'Content-Type': 'text/calendar' } : {}), ...(etag ? { 'If-Match': etag } : {}) }
    });
    if (r.ok) return r;
    const j = await r.json().catch(() => null) as { code?: string; message?: string } | null;
    if (!j?.code) throw new Error('helper');
    throw new Refused(r.status, j.code, j.message || 'The calendar helper had a problem.');
  }
}

export const forgetApple = () => localStorage.removeItem(KEY);

const OFF: AppleState = { on: false, events: [], problem: '', waiting: 0, checked: 0 };

/** Connects while the household has a helper address, and refreshes while the app is open. */
export function useApple(url: string, hooks: Hooks): { sync: AppleSync | null; state: AppleState } {
  const [sync, setSync] = useState<AppleSync | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) { setSync(null); return; }
    const s = new AppleSync(url, hooks); setSync(s);
    const off = s.subscribe(() => setTick((n) => n + 1));
    const go = () => { if (document.visibilityState === 'visible') void s.sync(); };
    go();
    const timer = setInterval(go, 120000);
    document.addEventListener('visibilitychange', go); addEventListener('online', go);
    return () => { off(); s.stop(); clearInterval(timer); document.removeEventListener('visibilitychange', go); removeEventListener('online', go); };
    // hooks are stable for the life of the store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  const state = useMemo(() => (sync ? sync.state() : OFF), [sync, tick]);
  return { sync, state };
}

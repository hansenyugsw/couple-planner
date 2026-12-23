// Reads and writes calendar files (.ics). Loaded only when Apple Calendar is connected.
import ICAL from 'ical.js';
import { addDays, iso, pad, parse } from './dates';
import type { AppleInfo, CalEvent, Owner } from './types';

export interface Item { href: string; etag: string; ics: string }
export interface Fields { title: string; date: string; time: string; owner: Owner }

const OWNER = 'x-couple-planner-for';
const MAX_SPAN = 60; // days shown for one very long event

// iCloud answers with XML: one <response> per event, holding its address, version and calendar file.
export function readList(xml: string): Item[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.getElementsByTagNameNS('DAV:', 'multistatus').length) throw new Error('Unreadable calendar answer');
  const text = (el: Element, ns: string, name: string) => el.getElementsByTagNameNS(ns, name)[0]?.textContent?.trim() || '';
  return Array.from(doc.getElementsByTagNameNS('DAV:', 'response')).map((r) => ({
    href: new URL(text(r, 'DAV:', 'href'), 'https://caldav.icloud.com').pathname,
    etag: text(r, 'DAV:', 'getetag'),
    ics: text(r, 'urn:ietf:params:xml:ns:caldav', 'calendar-data')
  })).filter((x) => x.ics);
}

const vevents = (ics: string) => {
  const root = new ICAL.Component(ICAL.parse(ics));
  return { root, list: root.getAllSubcomponents('vevent') };
};
const dayOf = (t: ICAL.Time) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;
export const startOf = (t: ICAL.Time) => {
  if (t.isDate) return { date: dayOf(t), time: '' };
  const d = t.toJSDate(); return { date: iso(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};
// Last day an event touches. Ends are exclusive, so one that ends at midnight stops the day before.
export const lastDay = (start: ICAL.Time, end: ICAL.Time) => {
  const first = startOf(start).date;
  if (end.isDate) { const d = addDays(dayOf(end), -1); return d < first ? first : d; }
  const d = iso(new Date(end.toJSDate().getTime() - 1)); return d < first ? first : d;
};

/** Every day-row to show for these events between two days (inclusive). */
export function expand(items: Item[], from: string, to: string, pending: Set<string>): CalEvent[] {
  const out: CalEvent[] = [];
  for (const it of items) { try { expandOne(it, from, to, pending.has(it.href), out); } catch { /* skip an event we can't read */ } }
  return out;
}

function expandOne(it: Item, from: string, to: string, pending: boolean, out: CalEvent[]) {
  const { list } = vevents(it.ics);
  const masters = list.filter((v) => !v.hasProperty('recurrence-id'));
  const changed = list.filter((v) => v.hasProperty('recurrence-id'));
  const master = masters[0];
  const repeats = !!master && (master.hasProperty('rrule') || master.hasProperty('rdate')) || changed.length > 0;
  const invite = list.some((v) => v.hasProperty('attendee'));

  const emit = (v: ICAL.Component, start: ICAL.Time, end: ICAL.Time) => {
    if (String(v.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED') return;
    const s = startOf(start); const last = lastDay(start, end);
    if (last < from || s.date > to) return;
    const o = String(v.getFirstPropertyValue(OWNER) || '');
    const apple: AppleInfo = { href: it.href, etag: it.etag, date: s.date, time: s.time, pending, locked: repeats ? 'repeats' : invite ? 'invite' : undefined };
    const title = String(v.getFirstPropertyValue('summary') || '') || 'Untitled';
    for (let d = s.date < from ? from : s.date, n = 0; d <= last && d <= to && n < MAX_SPAN; d = addDays(d, 1), n++) {
      out.push({ id: `${it.href}|${start.toString()}|${d}`, title, date: d, time: d === s.date ? s.time : '', owner: o === 'a' || o === 'b' ? o : 'both', apple });
    }
  };

  if (!master) { // an invitation to only some dates of a series
    for (const v of changed) { const e = new ICAL.Event(v); emit(v, e.startDate, e.endDate); }
    return;
  }
  const ev = new ICAL.Event(master, { exceptions: changed, strictExceptions: true });
  if (!repeats) { emit(master, ev.startDate, ev.endDate); return; }
  // Changed dates are listed on their own: one may have moved into view from a date outside it.
  const moved = new Set(changed.map((v) => (v.getFirstPropertyValue('recurrence-id') as ICAL.Time).toUnixTime()));
  for (const v of changed) { const e = new ICAL.Event(v); emit(v, e.startDate, e.endDate); }
  const it2 = ev.iterator(); const length = ev.duration;
  for (let n = 0, t = it2.next(); t && n < 20000; n++, t = it2.next()) {
    if (startOf(t).date > to) break;
    if (moved.has(t.toUnixTime())) continue;
    const end = t.clone(); end.addDuration(length); emit(master, t, end);
  }
}

/* ---------- Writing ---------- */

const stamp = () => ICAL.Time.fromJSDate(new Date(), true);
const when = (date: string, time: string) => {
  if (!time) return ICAL.Time.fromDateString(date);
  const d = parse(date); const [h, m] = time.split(':').map(Number); d.setHours(h, m, 0, 0);
  return ICAL.Time.fromJSDate(d, true); // saved in UTC; Apple Calendar shows it in local time
};
const put = (v: ICAL.Component, name: string, t: ICAL.Time) => {
  v.removeAllProperties(name);
  const p = new ICAL.Property(name, v);
  if (t.isDate) p.resetType('date');
  p.setValue(t); v.addProperty(p);
};
const setTimes = (v: ICAL.Component, f: Fields, seconds: number) => {
  const s = when(f.date, f.time); const e = s.clone();
  if (f.time) e.addDuration(ICAL.Duration.fromSeconds(seconds)); else e.adjust(Math.max(1, Math.round(seconds / 86400)), 0, 0, 0);
  v.removeAllProperties('duration'); put(v, 'dtstart', s); put(v, 'dtend', e);
};

export function build(uid: string, f: Fields): string {
  const root = new ICAL.Component('vcalendar');
  root.updatePropertyWithValue('version', '2.0');
  root.updatePropertyWithValue('prodid', '-//Couple Planner//EN');
  const v = new ICAL.Component('vevent');
  v.updatePropertyWithValue('uid', uid);
  v.updatePropertyWithValue('dtstamp', stamp());
  setTimes(v, f, f.time ? 3600 : 86400);
  v.updatePropertyWithValue('summary', f.title);
  v.updatePropertyWithValue(OWNER, f.owner);
  root.addSubcomponent(v);
  return root.toString() + '\r\n';
}

/** Changes only what the planner edits, so notes, places and alerts set in Apple Calendar stay. */
export function edit(ics: string, f: Fields): string {
  const { root, list } = vevents(ics); const v = list[0]; const ev = new ICAL.Event(v);
  const was = startOf(ev.startDate);
  if (was.date !== f.date || was.time !== f.time) {
    const kind = !!was.time === !!f.time;
    setTimes(v, f, kind ? ev.duration.toSeconds() : f.time ? 3600 : 86400);
  }
  v.updatePropertyWithValue('summary', f.title);
  v.updatePropertyWithValue(OWNER, f.owner);
  v.updatePropertyWithValue('sequence', (Number(v.getFirstPropertyValue('sequence')) || 0) + 1);
  v.updatePropertyWithValue('dtstamp', stamp());
  v.updatePropertyWithValue('last-modified', stamp());
  return root.toString() + '\r\n';
}

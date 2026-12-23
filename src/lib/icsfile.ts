// Reads a whole calendar file (.ics) for the import screen. Loaded only when a file is chosen.
import ICAL from 'ical.js';
import { addDays, dow, iso } from './dates';
import { lastDay, startOf } from './ics';
import { datedId, seriesId, type Pasted } from './paste';
import { occurrences, type Rule } from './repeat';
import type { EventRepeat, Person } from './types';

const MAX_SPAN = 60; // days added for one very long event
const AHEAD = 365;   // how far to copy repeating events the planner can't store as a rule
const CHECKED = 800; // how far a rule must give the same days as the file before it is trusted
const UNIT: Record<string, EventRepeat> = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' };
const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** Everything in the file from this day on. bad counts the events that couldn't be read. */
export function readFile(text: string, me: Person, from: string): { events: Pasted[]; bad: number } {
  const roots = ([] as unknown[]).concat(ICAL.parse(text)) as unknown[];
  // A file may hold one calendar or several, one after another.
  const cals = (typeof roots[0] === 'string' ? [roots] : roots).map((r) => new ICAL.Component(r as never));
  if (!cals.some((c) => c.name === 'vcalendar')) throw new Error('not a calendar');
  const out = new Map<string, Pasted>(); let bad = 0;
  for (const cal of cals) {
    const byUid = new Map<string, ICAL.Component[]>();
    cal.getAllSubcomponents('vevent').forEach((v, i) => {
      const uid = String(v.getFirstPropertyValue('uid') || `none-${i}`);
      byUid.set(uid, [...(byUid.get(uid) || []), v]);
    });
    for (const list of byUid.values()) {
      try { for (const e of readOne(list, me, from)) out.set(e.id, e); } catch { bad++; }
    }
  }
  return { events: [...out.values()], bad };
}

function readOne(list: ICAL.Component[], me: Person, from: string): Pasted[] {
  const out: Pasted[] = [];
  const title = (v: ICAL.Component) => String(v.getFirstPropertyValue('summary') || '').trim() || 'Untitled';
  const cancelled = (v: ICAL.Component) => String(v.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED';
  const dated = (v: ICAL.Component, start: ICAL.Time, end: ICAL.Time) => {
    if (cancelled(v)) return;
    const s = startOf(start); const last = lastDay(start, end); const name = title(v);
    for (let d = s.date, n = 0; d <= last && n < MAX_SPAN; d = addDays(d, 1), n++) {
      const time = n === 0 ? s.time : '';
      if (d >= from) out.push({ id: datedId(me, d, time, name), title: name, date: d, time });
    }
  };

  const changed = list.filter((v) => v.hasProperty('recurrence-id'));
  for (const v of changed) { const e = new ICAL.Event(v); dated(v, e.startDate, e.endDate); }
  for (const v of list) {
    if (v.hasProperty('recurrence-id')) continue;
    const ev = new ICAL.Event(v, { exceptions: [], strictExceptions: true });
    if (!v.hasProperty('rrule') && !v.hasProperty('rdate')) { dated(v, ev.startDate, ev.endDate); continue; }
    if (cancelled(v)) continue;

    // The days it falls on. Days changed or removed in Apple Calendar are left out.
    const moved = new Set(changed.map((c) => (c.getFirstPropertyValue('recurrence-id') as ICAL.Time).toUnixTime()));
    const left = new Set([...moved].map((u) => iso(new Date(u * 1000))));
    changed.forEach((c) => left.add(startOf(c.getFirstPropertyValue('recurrence-id') as ICAL.Time).date));
    v.getAllProperties('exdate').forEach((p) => p.getValues().forEach((t) => left.add(startOf(t as ICAL.Time).date)));
    const rules = v.getAllProperties('rrule').map((p) => p.getFirstValue() as ICAL.Recur);
    const ends = rules.length > 0 && rules.every((r) => r.count || r.until);
    const to = addDays(from, CHECKED);
    const times: ICAL.Time[] = []; let final = '';
    const it = ev.iterator();
    for (let n = 0, t = it.next(); t && n < 20000; n++, t = it.next()) {
      const d = startOf(t).date;
      if (d > to && !ends) break;
      if (moved.has(t.toUnixTime())) continue;
      if (d > final) final = d;
      if (d <= to) times.push(t.clone());
    }
    if (!times.length) continue;
    const first = startOf(ev.startDate);
    const oneDay = lastDay(ev.startDate, ev.endDate) === first.date;
    const sameTime = times.every((t) => startOf(t).time === first.time);
    const series = oneDay && sameTime && !v.hasProperty('rdate') && rules.length === 1
      ? asSeries(rules[0], first.date, ends ? final : null, new Set(times.map((t) => startOf(t).date)), left, from, to) : null;
    if (series) {
      const name = title(v);
      for (const s of series) out.push({ id: seriesId(me, s.date, first.time, name, s.rule), title: name, date: s.date, time: first.time, ...s.rule });
      continue;
    }
    const until = addDays(from, AHEAD);
    for (const t of times) { if (startOf(t).date > until) break; const end = t.clone(); end.addDuration(ev.duration); dated(v, t, end); }
  }
  return out;
}

/** The same days as planner repeats, or null when the planner's rules can't give exactly those days. */
function asSeries(r: ICAL.Recur, first: string, until: string | null, days: Set<string>, left: Set<string>, from: string, to: string) {
  const repeat = UNIT[r.freq]; if (!repeat) return null;
  if (until && until < from) return [];
  const every = r.interval || 1;
  // Monday and Wednesday every week is two weekly events in the planner.
  const starts = new Set([first]);
  const on = (r.parts as Record<string, unknown>).BYDAY as string[] | undefined;
  if (repeat === 'weekly' && on && on.length > 1) {
    starts.clear();
    const monday = addDays(first, -dow(first));
    for (const d of on) {
      const i = DAYS.indexOf(d); if (i < 0) return null;
      const day = addDays(monday, i); starts.add(day < first ? addDays(day, every * 7) : day);
    }
  }
  const out: { date: string; rule: Rule }[] = [];
  for (const date of [...starts].sort()) {
    if (until && date > until) continue;
    const rule: Rule = { repeat, every, until };
    const got = occurrences([{ id: '', title: '', time: '', owner: 'both', date, ...rule }], from, to).map((e) => e.date);
    const skip = got.filter((d) => !days.has(d));
    if (skip.some((d) => !left.has(d))) return null;
    out.push({ date, rule: skip.length ? { ...rule, skip } : rule });
  }
  const covered = new Set(out.flatMap((s) => occurrences([{ id: '', title: '', time: '', owner: 'both', date: s.date, ...s.rule }], from, to).map((e) => e.date)));
  for (const d of days) if (d >= from && !covered.has(d)) return null;
  return covered.size ? out : [];
}

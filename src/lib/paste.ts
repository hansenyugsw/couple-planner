// Reads the events copied by the iPhone shortcut, one per line: "start; end; title".
// Also holds the ids that keep an event from being brought in twice, by shortcut or by calendar file.
import { addDays, iso, MONTHS, pad } from './dates';
import { occurrences, type Rule } from './repeat';
import type { CalEvent, EventRepeat, Person } from './types';

export interface Pasted extends Rule { id: string; title: string; date: string; time: string }
interface Moment { date: string; time: string }

const MAX_SPAN = 60; // days added for one very long event

const moment = (y: number, mo: number, d: number, h: number, mi: number): Moment | null => {
  const x = new Date(y, mo - 1, d);
  if (x.getMonth() !== mo - 1 || x.getDate() !== d || h > 23 || mi > 59) return null;
  return { date: iso(x), time: `${pad(h)}:${pad(mi)}` };
};

/** Understands "Dec 23, 2026 at 6:00 PM", "23 Dec 2026 at 18:00" and ISO 8601. Not 12/11/2026, which is ambiguous. */
export function readMoment(raw: string): Moment | null {
  const s = raw.replace(/\s+/g, ' ').trim(); // \s covers the narrow space iPhones put before PM
  if (/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(s)) {
    const d = new Date(s.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
    return isNaN(+d) ? null : { date: iso(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
  const clock = '(?:(?:,| at|T)? ?(\\d{1,2}):(\\d\\d)(?::\\d\\d)?(?: ?([ap])\\.? ?m\\.?)?)?$';
  let y = 0, mo = 0, d = 0; let m = s.match(new RegExp('^(\\d{4})-(\\d\\d)-(\\d\\d)' + clock, 'i'));
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else {
    const month = (w: string) => MONTHS.findIndex((x) => x.slice(0, 3).toLowerCase() === w.slice(0, 3).toLowerCase()) + 1;
    if ((m = s.match(new RegExp('^([a-z]{3,9})\\.? (\\d{1,2}),? (\\d{4})' + clock, 'i')))) [y, mo, d] = [+m[3], month(m[1]), +m[2]];
    else if ((m = s.match(new RegExp('^(\\d{1,2}) ([a-z]{3,9})\\.?,? (\\d{4})' + clock, 'i')))) [y, mo, d] = [+m[3], month(m[2]), +m[1]];
    else return null;
  }
  let h = Number(m[4] || 0); const half = m[6]?.toLowerCase();
  if (half) h = (h % 12) + (half === 'p' ? 12 : 0);
  return mo ? moment(y, mo, d, h, Number(m[5] || 0)) : null;
}

const hash = (s: string) => {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};

// The id comes from the event as it was in Apple Calendar, so pasting it again finds the same event,
// even after it was changed or deleted in the planner.
const PREFIX = 'ap-';
export const isImported = (e: Pick<CalEvent, 'id'>) => e.id.startsWith(PREFIX);

const tail = (time: string, title: string) => `${time.replace(':', '')}-${hash(title)}`;
export const datedId = (me: Person, date: string, time: string, title: string) => `${PREFIX}${me}-${date}-${tail(time, title)}`;
// A repeating event's id also holds its rule, so its separate dates are still recognised after it was changed or deleted here.
export const seriesId = (me: Person, date: string, time: string, title: string, r: Rule) =>
  `${PREFIX}${me}-r~${date}~${tail(time, title)}~${r.repeat}~${r.every || 1}~${r.until || ''}`;

/** The ids of every separate date the stored repeating events stand for, between two days. */
export function seriesDates(ids: Iterable<string>, from: string, to: string): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    const m = id.match(/^(ap-[ab]-)r~([\d-]+)~([^~]*)~(\w+)~(\d+)~([\d-]*)$/); if (!m) continue;
    const e: CalEvent = { id, title: '', time: '', owner: 'both', date: m[2], repeat: m[4] as EventRepeat, every: Number(m[5]), until: m[6] || null };
    for (const o of occurrences([e], from, to)) out.add(`${m[1]}${o.date}-${m[3]}`);
  }
  return out;
}

export function readPaste(text: string, me: Person): { events: Pasted[]; bad: string[] } {
  const events = new Map<string, Pasted>(); const bad: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^([^;]*);([^;]*);(.*)$/);
    const start = m && readMoment(m[1]); const end = m && readMoment(m[2]);
    if (!m || !start || !end) { bad.push(line.trim()); continue; }
    const title = m[3].trim() || 'Untitled';
    const midnight = start.time === '00:00';
    const allDay = midnight && (end.time === '23:59' || end.time === '00:00') && `${end.date}${end.time}` !== `${start.date}${start.time}`;
    // An end at midnight belongs to the day before.
    const last = end.time === '00:00' && end.date > start.date ? addDays(end.date, -1) : end.date;
    for (let d = start.date, n = 0; n === 0 || (d <= last && n < MAX_SPAN); d = addDays(d, 1), n++) {
      const time = n === 0 && !allDay ? start.time : '';
      const id = datedId(me, d, time, title);
      events.set(id, { id, title, date: d, time });
    }
  }
  return { events: [...events.values()], bad };
}

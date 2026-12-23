// Repeating events are stored once, with a rule. This works out the days they fall on.
// The alert helper (see /alerts) uses this file too, so keep it free of anything browser-only.
import { addDays, addMonths, parse, short } from './dates';
import type { CalEvent } from './types';

export type Rule = Pick<CalEvent, 'repeat' | 'every' | 'until' | 'skip'>;

const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);

/** One row per day the events fall on, between two days (inclusive). Each row keeps its event's id. */
export function occurrences(events: CalEvent[], from: string, to: string): CalEvent[] {
  const out: CalEvent[] = [];
  for (const e of events) {
    if (!e.repeat) { if (e.date >= from && e.date <= to) out.push(e); continue; }
    const every = Math.max(1, Math.floor(e.every || 1));
    const last = e.until && e.until < to ? e.until : to;
    const step = e.repeat === 'daily' ? every : e.repeat === 'weekly' ? every * 7 : 0;
    const months = e.repeat === 'yearly' ? every * 12 : every;
    // Counted from the first day each time, so the 31st comes back after a shorter month.
    const day = (n: number) => (step ? addDays(e.date, n * step) : addMonths(e.date, n * months));
    let n = Math.max(0, Math.floor(daysBetween(e.date, from) / (step || months * 31)));
    for (let d = day(n); d <= last; d = day(++n)) {
      if (d >= from && !e.skip?.includes(d)) out.push(d === e.date ? e : { ...e, date: d });
    }
  }
  return out;
}

export const byTime = (a: CalEvent, b: CalEvent) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');

const UNIT = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
export function repeatLabel(r: Rule): string {
  if (!r.repeat) return '';
  const n = r.every || 1;
  return `Every ${n > 1 ? `${n} ${UNIT[r.repeat]}s` : UNIT[r.repeat]}${r.until ? ` until ${short(r.until)}` : ''}`;
}

/** Moves the left-out days along when a series moves to another day. */
export const shiftSkips = (skip: string[] | null | undefined, from: string, to: string) =>
  (skip || []).filter((d) => d >= from).map((d) => addDays(d, daysBetween(from, to)));

/** The same rule in the form calendar files use. */
export function rrule(e: CalEvent): string[] {
  if (!e.repeat) return [];
  const compact = (d: string) => d.replace(/-/g, ''); const at = e.time ? `T${e.time.replace(':', '')}00` : '';
  const parts = [`FREQ=${e.repeat.toUpperCase()}`, `INTERVAL=${e.every || 1}`];
  const [, m, d] = e.date.split('-').map(Number);
  // Calendars skip months without a 31st; the planner uses the last day instead.
  const days = Array.from({ length: d - 27 }, (_, i) => 28 + i).join(',');
  if (e.repeat === 'monthly' && d > 28) parts.push(`BYMONTHDAY=${days}`, 'BYSETPOS=-1');
  if (e.repeat === 'yearly' && m === 2 && d === 29) parts.push('BYMONTH=2', `BYMONTHDAY=${days}`, 'BYSETPOS=-1');
  if (e.until) parts.push(`UNTIL=${compact(e.until)}${e.time ? 'T235959' : ''}`);
  const type = e.time ? '' : ';VALUE=DATE';
  return [`RRULE:${parts.join(';')}`, ...(e.skip || []).map((s) => `EXDATE${type}:${compact(s)}${at}`)];
}

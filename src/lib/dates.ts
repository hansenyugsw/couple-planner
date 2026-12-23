// All dates are local calendar days written as YYYY-MM-DD.
export const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => iso(new Date());
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const addMonths = (s: string, n: number) => {
  const d = parse(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return iso(d);
};
// Monday-first index, 0..6
export const dow = (s: string) => (parse(s).getDay() + 6) % 7;
export const weekStart = (s: string) => addDays(s, -dow(s));
export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const short = (s: string) => { const d = parse(s); return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`; };
export const longDay = (s: string) => `${LONG[dow(s)]}, ${short(s)}`;
export const fmtTime = (t: string) => {
  if (!t) return 'All day';
  const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};
// When something happened: "today at 6:40 PM", "yesterday at 6:40 PM", "Dec 12 at 6:40 PM"
export const when = (at: number) => {
  const d = new Date(at); const day = iso(d); const t = today();
  const label = day === t ? 'today' : day === addDays(t, -1) ? 'yesterday' : short(day);
  return `${label} at ${fmtTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`)}`;
};
export const relDue = (s: string) => {
  if (!s) return '';
  const t = today(); if (s < t) return 'Overdue, ' + short(s);
  if (s === t) return 'Due today'; if (s === addDays(t, 1)) return 'Due tomorrow'; return 'Due ' + short(s);
};
export const nextDue = (s: string, r: string) => {
  const base = s || today();
  let n = r === 'daily' ? addDays(base, 1) : r === 'weekly' ? addDays(base, 7) : addMonths(base, 1);
  // if it was overdue, skip forward until it is in the future
  while (n <= today() && r !== 'none') n = r === 'daily' ? addDays(n, 1) : r === 'weekly' ? addDays(n, 7) : addMonths(n, 1);
  return n;
};
export const monthKey = (s: string) => s.slice(0, 7);

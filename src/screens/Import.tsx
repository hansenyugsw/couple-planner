import { useMemo, useState, type ChangeEvent } from 'react';
import { useStore } from '../lib/store';
import { addDays, fmtTime, short, today } from '../lib/dates';
import { occurrences, repeatLabel } from '../lib/repeat';
import { datedId, readPaste, seriesDates, type Pasted } from '../lib/paste';
import type { CalEvent, Owner } from '../lib/types';
import { Card, Check, OwnerPills } from '../components/ui';

interface Group { key: string; title: string; same: boolean; list: Pasted[] }
interface Found { groups: Group[]; known: number; bad: string[]; unread: number }

const count = (n: number) => `${n} ${n === 1 ? 'event' : 'events'}`;

export default function Import() {
  const { events, apple, me, backend, importEvents, say } = useStore();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [owner, setOwner] = useState<Owner>(me);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const chosen = useMemo(() => (found ? found.groups.filter((g) => !off.has(g.key)).flatMap((g) => g.list) : []), [found, off]);

  const loadFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0]; ev.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    setProblem(''); setFound(null); setText(''); setBusy(true);
    try {
      const { readFile } = await import('../lib/icsfile');
      const r = readFile(await file.text(), me, today());
      if (r.events.length) await compare(r.events, [], r.bad);
      else setProblem(r.bad ? 'The events in that file couldn\'t be read.' : 'That file has no events from today on.');
    } catch { setProblem('That doesn\'t look like a calendar file. Its name should end in .ics.'); }
    setBusy(false);
  };

  const read = async (raw: string) => {
    setProblem(''); setFound(null);
    const { events: list, bad } = readPaste(raw, me);
    if (!list.length) { setProblem('No events found in that text. Run the shortcut again, then paste here.'); setFound(bad.length ? { groups: [], known: 0, bad, unread: 0 } : null); return; }
    setBusy(true); await compare(list, bad, 0); setBusy(false);
  };

  // Sorts out what is new, what came in before, and what looks like something already here.
  const compare = async (list: Pasted[], bad: string[], unread: number) => {
    try {
      const ids = await backend.eventIds();
      // Every day of a repeating event counts, so its copies from Apple Calendar start unticked.
      const from = today(); const dates = list.map((e) => e.date).sort();
      const to = [addDays(from, 400), dates[dates.length - 1]].sort()[1];
      const start = dates[0] < from ? dates[0] : from;
      const here = new Set(occurrences(events, start, to).map((e) => `${e.date}|${e.time}|${e.title.trim().toLowerCase()}`));
      const inSeries = seriesDates(ids, start, to);
      const groups = new Map<string, Group>(); let known = 0;
      for (const e of list) {
        if (ids.has(e.id) || (!e.repeat && inSeries.has(e.id))) { known++; continue; }
        // A repeating event looks familiar if any of its coming dates is here, or was brought in on its own.
        const days = e.repeat ? occurrences([{ ...e, owner: me } as CalEvent], from, to) : [e];
        const same = days.some((d) => here.has(`${d.date}|${d.time}|${e.title.toLowerCase()}`) || (!!e.repeat && ids.has(datedId(me, d.date, d.time, e.title))));
        const key = `${same ? 1 : 0}${e.repeat ? e.id : e.title}`;
        if (!groups.has(key)) groups.set(key, { key, title: e.title, same, list: [] });
        groups.get(key)!.list.push(e);
      }
      const all = [...groups.values()];
      all.forEach((g) => g.list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)));
      all.sort((a, b) => a.list[0].date.localeCompare(b.list[0].date));
      setOff(new Set(all.filter((g) => g.same).map((g) => g.key)));
      setFound({ groups: all, known, bad, unread });
    } catch { setProblem('Connect to the internet to bring events in, so nothing you changed is overwritten.'); }
  };

  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); setText(t); await read(t); }
    catch { say('Touch and hold the box below, then tap Paste.'); }
  };

  const save = async () => {
    setBusy(true); setProblem('');
    try {
      await importEvents(chosen.map((e) => ({ ...e, owner })));
      say(`${count(chosen.length)} added to the planner.`); setFound(null); setText('');
    } catch { setProblem('Connect to the internet to bring events in, so nothing you changed is overwritten.'); }
    setBusy(false);
  };

  if (apple.on) return <Card><p className="small">Your Apple calendar is already connected through the calendar helper, so there is nothing to bring in here.</p></Card>;

  return (
    <>
      <Card>
        <h3>Load a calendar file</h3>
        <p className="small">Choose a calendar file (.ics). It brings in everything from today on, and repeating events keep repeating. Nothing changes in Apple Calendar.</p>
        <label className={'primary filebtn' + (busy ? ' busy' : '')}>Choose file
          <input className="sr" type="file" accept=".ics,text/calendar" disabled={busy} onChange={loadFile} /></label>
        {problem && !text && <p className="error" role="alert">{problem}</p>}
        {found && found.unread > 0 && <p className="small">{count(found.unread)} in the file couldn't be read.</p>}
      </Card>

      <Card>
        <h3>Or paste from a shortcut</h3>
        <p className="small">Run the shortcut on your iPhone first. It copies your upcoming events. Nothing changes in Apple Calendar.</p>
        <button className="primary" disabled={busy} onClick={paste}>Paste from shortcut</button>
        <label className="fieldwrap"><span className="sr">Copied events</span>
          <textarea className="field" rows={3} value={text} placeholder="Or paste here" onChange={(e) => { setText(e.target.value); setFound(null); setProblem(''); }} /></label>
        {text.trim() && !found && <button className="link left" disabled={busy} onClick={() => read(text)}>Show these events</button>}
        {problem && text && <p className="error" role="alert">{problem}</p>}
        {found && found.bad.length > 0 && <p className="small">
          {found.bad.length === 1 ? 'One line' : `${found.bad.length} lines`} couldn't be read, starting with "{found.bad[0].slice(0, 80)}".
          If the dates look unusual, open the shortcut's Text step, tap each date, and set Date Format to ISO 8601 with the time included.</p>}
      </Card>

      {found && (found.groups.length > 0 || found.known > 0) && (
        <Card>
          <h3>{found.groups.length ? 'New events' : 'Nothing new'}</h3>
          {found.known > 0 && <p className="hint">{count(found.known)} skipped because you brought {found.known === 1 ? 'it' : 'them'} in before. Your changes and deletions stay as they are.</p>}
          {found.groups.map((g) => {
            const on = !off.has(g.key); const f = g.list[0];
            return (
              <div key={g.key} className="listrow">
                <Check on={on} label={`Bring in ${g.title}`} onClick={() => setOff((o) => { const n = new Set(o); if (on) n.add(g.key); else n.delete(g.key); return n; })} />
                <span className="grow col"><span>{g.title}</span>
                  <span className="small muted-ink">{f.repeat ? `${repeatLabel(f)}${f.date > today() ? `, from ${short(f.date)}` : ''}, ${fmtTime(f.time)}` : g.list.length > 1 ? `${g.list.length} dates, from ${short(f.date)}` : `${short(f.date)}, ${fmtTime(f.time)}`}{g.same && '. Looks like one already in the planner'}</span></span>
              </div>
            );
          })}
          {found.groups.length > 0 && <>
            <div className="row wrap"><span className="lbl">For</span><OwnerPills value={owner} onChange={setOwner} /></div>
            <button className="primary" disabled={busy || !chosen.length} onClick={save}>{chosen.length ? `Add ${count(chosen.length)}` : 'Choose events to add'}</button>
          </>}
        </Card>
      )}

      <Card>
        <h3>Get a calendar file from iCloud</h3>
        <ol className="steps">
          <li>In the <b>Calendar</b> app, tap <b>Calendars</b>, then <b>ⓘ</b> next to your iCloud calendar.</li>
          <li>Turn on <b>Public Calendar</b>, tap <b>Share Link</b>, then <b>Copy</b>.</li>
          <li>In Safari, paste the link in the address bar, change <b>webcal</b> at the start to <b>https</b>, and open it. Tap <b>Download</b> if asked.</li>
          <li><b>Turn Public Calendar off again.</b> Until you do, anyone with that link can see the calendar.</li>
          <li>Tap <b>Choose file</b> above. The file is in <b>Downloads</b>.</li>
        </ol>
        <p className="hint">Each calendar has its own file. To avoid a public link, ask Apple for a copy of your data at privacy.apple.com. That can take up to 7 days.</p>
      </Card>

      <Card>
        <h3>Make the shortcut (one time)</h3>
        <ol className="steps">
          <li>Open the <b>Shortcuts</b> app and tap <b>+</b>.</li>
          <li>Search for <b>Find Calendar Events</b> and add it. If it has no filter, tap <b>Add Filter</b>. Set it to <b>Start Date</b>, <b>is in the next</b>, <b>180 days</b>. Leave <b>Limit</b> off.</li>
          <li>Add <b>Repeat with Each</b>. It should say <b>Calendar Events</b>.</li>
          <li>Add <b>Text</b> and drag it inside the repeat, above <b>End Repeat</b>. In it, insert <b>Repeat Item</b> three times, with a semicolon after the first and second: <span className="code-line">Repeat Item; Repeat Item; Repeat Item</span></li>
          <li>Tap the first <b>Repeat Item</b> and choose <b>Start Date</b>. Tap the second and choose <b>End Date</b>. Tap the third and choose <b>Title</b>.</li>
          <li>Below <b>End Repeat</b>, add <b>Combine Text</b>. It should combine <b>Repeat Results</b> with <b>New Lines</b>.</li>
          <li>Add <b>Copy to Clipboard</b>. It should say <b>Combined Text</b>.</li>
          <li>Name it <b>Copy my events</b>, tap the play button, and allow access to your calendar.</li>
        </ol>
        <p className="hint">Repeating events come in as separate dates for those 180 days. Run it again later to add more.</p>
      </Card>
    </>
  );
}

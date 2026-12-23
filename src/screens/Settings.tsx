import { useState } from 'react';
import { colorsOf, PALETTE, pickColor, useStore } from '../lib/store';
import type { Who } from '../lib/types';
import { saveSession } from '../lib/backend';
import { hasCloud } from '../lib/config';
import { forgetApple, helperUrl } from '../lib/apple';
import { isImported } from '../lib/paste';
import { loadTheme, saveTheme, type Theme } from '../lib/theme';
import { Card, Field, Segmented } from '../components/ui';

export default function Settings() {
  const { meta, backend, session, me, name, say } = useStore();
  const [a, setA] = useState(meta.names.a);
  const [b, setB] = useState(meta.names.b);
  const [pet, setPet] = useState(meta.names.pet || '');
  const [theme, setTheme] = useState(loadTheme);
  const code = backend.household;

  const share = async () => {
    const text = `Join our Couple Planner. Open ${location.href.split('#')[0]} on your iPhone, tap Share, then Add to Home Screen. Open it, choose "Join with a code" and enter: ${code}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled */ } }
    await navigator.clipboard?.writeText(text); say('Invite copied. Paste it in a message to your partner.');
  };

  const saveNames = () => {
    const { pet: _, ...rest } = meta.names;
    void backend.setMeta({ names: { ...rest, a: a.trim() || 'Person 1', b: b.trim() || 'Person 2', ...(pet.trim() && { pet: pet.trim() }) } });
    say('Names saved.');
  };

  return (
    <>
      <Card>
        <h3>Your names</h3>
        <Field label="Person 1" value={a} onChange={(e) => setA(e.target.value)} placeholder="Person 1" />
        <Field label="Person 2" value={b} onChange={(e) => setB(e.target.value)} placeholder="Person 2" />
        <Field label="Pet" value={pet} onChange={(e) => setPet(e.target.value)} placeholder="Pet (optional)" />
        <p className="hint">Add a pet's name to give it to-dos. On this phone you are {name(me)}.</p>
        <button className="primary" onClick={saveNames}>Save names</button>
      </Card>

      <ColorsCard />

      <Card>
        <h3>Appearance</h3>
        <Segmented<Theme> label="Appearance" value={theme} onChange={(t) => { setTheme(t); saveTheme(t); }}
          options={[{ v: 'auto', label: 'Match iPhone' }, { v: 'light', label: 'Light' }, { v: 'dark', label: 'Dark' }]} />
        <p className="hint">Only changes this phone.</p>
      </Card>

      {backend.mode === 'cloud' ? (
        <Card>
          <h3>Shared with your partner</h3>
          <p className="small">Invite code: <span className="code">{code}</span></p>
          <button className="primary" onClick={share}>Invite your partner</button>
          <p className="hint">Everything works offline. Changes sync between your phones as soon as each phone is back online.</p>
        </Card>
      ) : (
        <Card>
          <h3>Syncing is off</h3>
          <p className="small">{hasCloud()
            ? 'This phone keeps everything to itself. Start a shared household so your partner sees the same lists.'
            : 'Everything stays on this phone for now. Syncing with your partner turns on once the app is connected to its free Firebase database.'}</p>
          {hasCloud() && <button className="primary" onClick={() => { saveSession(null); location.reload(); }}>Set up sharing</button>}
        </Card>
      )}

      {backend.mode === 'cloud' && <AppleCard />}

      <Card>
        <h3>On this phone</h3>
        <button className="link left" onClick={() => {
          if (confirmLeave(session.mode)) { forgetApple(); saveSession(null); location.reload(); }
        }}>{session.mode === 'cloud' ? 'Leave this household on this phone' : 'Start over'}</button>
      </Card>
    </>
  );
}

function ColorsCard() {
  const { meta, backend, me, partner, name, say } = useStore();
  const now = colorsOf(meta.names.colors);
  const people: Who[] = meta.names.pet ? [me, partner, 'both', 'pet'] : [me, partner, 'both'];
  return (
    <Card>
      <h3>Colors</h3>
      {people.map((who) => (
        <div key={who} className="row between" role="group" aria-label={`Color for ${name(who)}`}>
          <span>{name(who)}</span>
          <span className="colors">{PALETTE.map((p) => (
            <button key={p.v} className="swatch" aria-label={p.label} aria-pressed={now[who] === p.v} onClick={() => {
              if (now[who] === p.v) return;
              const had = people.find((w) => now[w] === p.v);
              void backend.setMeta({ names: { ...meta.names, colors: pickColor(now, who, p.v) } });
              if (had) say(`${name(who)} and ${name(had)} swapped colors.`);
            }}><i style={{ background: `var(--c-${p.v})` }} /></button>
          ))}</span>
        </div>
      ))}
      <p className="hint">Both phones use these. Picking a color someone has swaps the two.</p>
    </Card>
  );
}

function AppleCard() {
  const { meta, backend, apple, plannerEvents: all, moveToApple, say } = useStore();
  // Repeating events stay in the planner, and imported ones came from Apple Calendar already.
  const plannerEvents = all.filter((e) => !e.repeat && !isImported(e));
  const [url, setUrl] = useState('');
  const connect = () => {
    const u = helperUrl(url);
    if (!u) { say('That doesn\'t look like a web address.'); return; }
    void backend.setMeta({ names: { ...meta.names, helper: u } }); setUrl('');
  };
  const disconnect = () => {
    if (!window.confirm('Both phones will stop showing the Apple calendar here. Nothing is deleted from Apple Calendar.')) return;
    const { helper: _, ...names } = meta.names; void backend.setMeta({ names }); forgetApple();
  };

  if (!apple.on) return (
    <Card>
      <h3>Apple Calendar</h3>
      <p className="small">See and change an iCloud calendar here. It needs the free calendar helper to be set up first.</p>
      <Field label="Helper address" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Helper address" inputMode="url" autoCapitalize="none" autoCorrect="off" />
      <button className="primary" disabled={!url.trim()} onClick={connect}>Connect</button>
    </Card>
  );
  return (
    <Card>
      <h3>Apple Calendar</h3>
      {apple.problem ? <p className="error small">{apple.problem}</p>
        : <p className="small">{apple.checked ? `Connected. Last updated ${new Date(apple.checked).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.` : 'Connecting…'}</p>}
      {apple.waiting > 0 && <div className="row between"><span className="small">{apple.waiting} {apple.waiting === 1 ? 'change' : 'changes'} waiting to sync</span>
        <button className="link" onClick={() => { if (window.confirm('Forget the changes that haven\'t reached Apple Calendar?')) apple.discard(); }}>Discard</button></div>}
      <button className="primary" onClick={apple.refresh}>Update now</button>
      {plannerEvents.length > 0 && !apple.problem && <button className="link left" onClick={() => {
        if (window.confirm(`Move ${plannerEvents.length} planner events into the connected Apple calendar?`)) moveToApple(plannerEvents);
      }}>Move {plannerEvents.length} planner-only {plannerEvents.length === 1 ? 'event' : 'events'} to Apple Calendar</button>}
      <button className="link left" onClick={disconnect}>Disconnect</button>
    </Card>
  );
}

function confirmLeave(mode: string) {
  return window.confirm(mode === 'cloud'
    ? 'This phone will stop showing your shared lists. You can join again with the invite code.'
    : 'This clears the setup on this phone. Your lists stay saved.');
}

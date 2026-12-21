import { useState } from 'react';
import { cleanCode, createHousehold, joinHousehold, type Session } from '../lib/backend';
import { hasCloud } from '../lib/config';

export default function Setup({ done }: { done: (s: Session, names?: { a: string; b: string }) => void }) {
  const [step, setStep] = useState<'start' | 'join'>('start');
  const [mine, setMine] = useState('');
  const [theirs, setTheirs] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cloud = hasCloud();
  const names = { a: mine.trim() || 'Me', b: theirs.trim() || 'Partner' };

  const create = async () => {
    setBusy(true); setErr('');
    try { const h = await createHousehold(names); done({ mode: 'cloud', household: h, me: 'a' }); }
    catch { setErr('Couldn\u2019t reach the internet. Setting up needs a connection once. After that it works offline.'); }
    setBusy(false);
  };
  const join = async () => {
    setBusy(true); setErr('');
    try { await joinHousehold(code); done({ mode: 'cloud', household: cleanCode(code), me: 'b' }); }
    catch { setErr('That code didn\u2019t work. Check it with your partner, and make sure you\u2019re online.'); }
    setBusy(false);
  };

  return (
    <div className="setup">
      <img src="apple-touch-icon.png" alt="" width="72" height="72" className="logo" />
      <h1>Couple Planner</h1>
      <p className="lead">One calendar, to-do list and shopping list for the two of you.</p>

      {step === 'start' ? (
        <section className="card">
          <label className="fieldwrap col"><span className="small strong">Your name</span><input className="field" value={mine} onChange={(e) => setMine(e.target.value)} autoComplete="given-name" /></label>
          <label className="fieldwrap col"><span className="small strong">Your partner's name</span><input className="field" value={theirs} onChange={(e) => setTheirs(e.target.value)} /></label>
          {cloud ? <>
            <button className="primary" disabled={busy} onClick={create}>{busy ? 'Setting up…' : 'Start our shared planner'}</button>
            <button className="link" onClick={() => setStep('join')}>My partner already set it up. Join with a code</button>
          </> : <button className="primary" onClick={() => done({ mode: 'local', me: 'a' }, names)}>Get started</button>}
          {cloud && <button className="link small" onClick={() => done({ mode: 'local', me: 'a' }, names)}>Use on this phone only</button>}
        </section>
      ) : (
        <section className="card">
          <label className="fieldwrap col"><span className="small strong">Invite code from your partner</span>
            <input className="field code" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" autoCorrect="off" spellCheck={false} /></label>
          <button className="primary" disabled={busy || cleanCode(code).length < 6} onClick={join}>{busy ? 'Joining…' : 'Join'}</button>
          <button className="link" onClick={() => setStep('start')}>Back</button>
        </section>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      <p className="hint center">Tip: in Safari, tap Share, then Add to Home Screen, so it opens like an app.</p>
    </div>
  );
}

import { useState } from 'react';
import { useStore } from '../lib/store';
import { saveSession } from '../lib/backend';
import { hasCloud } from '../lib/config';
import { Card, Field } from '../components/ui';

export default function Settings() {
  const { meta, backend, session, me, name, say } = useStore();
  const [a, setA] = useState(meta.names.a);
  const [b, setB] = useState(meta.names.b);
  const code = backend.household;

  const share = async () => {
    const text = `Join our Couple Planner. Open ${location.href.split('#')[0]} on your iPhone, tap Share, then Add to Home Screen. Open it, choose "Join with a code" and enter: ${code}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled */ } }
    await navigator.clipboard?.writeText(text); say('Invite copied. Paste it in a message to your partner.');
  };

  return (
    <>
      <Card>
        <h3>Your names</h3>
        <Field label="Person 1" value={a} onChange={(e) => setA(e.target.value)} placeholder="Person 1" />
        <Field label="Person 2" value={b} onChange={(e) => setB(e.target.value)} placeholder="Person 2" />
        <p className="hint">On this phone you are {name(me)}.</p>
        <button className="primary" onClick={() => { void backend.setMeta({ names: { a: a.trim() || 'Person 1', b: b.trim() || 'Person 2' } }); say('Names saved.'); }}>Save names</button>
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

      <Card>
        <h3>On this phone</h3>
        <button className="link left" onClick={() => {
          if (confirmLeave(session.mode)) { saveSession(null); location.reload(); }
        }}>{session.mode === 'cloud' ? 'Leave this household on this phone' : 'Start over'}</button>
      </Card>
    </>
  );
}

function confirmLeave(mode: string) {
  return window.confirm(mode === 'cloud'
    ? 'This phone will stop showing your shared lists. You can join again with the invite code.'
    : 'This clears the setup on this phone. Your lists stay saved.');
}

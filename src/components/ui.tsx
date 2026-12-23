import type { ReactNode } from 'react';
import { useStore } from '../lib/store';
import type { Owner, Who } from '../lib/types';

export function Check({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button className={'check' + (on ? ' on' : '')} aria-label={label} aria-pressed={on} onClick={onClick}>
      {on && <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
  );
}

export function OwnerTag({ owner, onClick, label, text }: { owner?: Who; onClick?: () => void; label?: string; text?: string }) {
  const { name, tones } = useStore(); const c = owner ? tones[owner] : { bg: 'var(--gray-soft)', fg: 'var(--ink2)' };
  const style = { background: c.bg, color: c.fg };
  return onClick
    ? <button className="tag" style={style} onClick={onClick} aria-label={label}>{text || (owner && name(owner))}</button>
    : <span className="tag" style={style}>{text || (owner && name(owner))}</span>;
}

export function Pills<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; label: string; tone?: Who }[]; onChange: (v: T) => void; label?: string;
}) {
  const { tones } = useStore();
  return (
    <div className="pills" role="group" aria-label={label}>
      {options.map((o) => {
        const on = o.v === value; const c = o.tone ? { ...tones[o.tone], line: tones[o.tone].dot } : { bg: 'var(--accent-soft)', fg: 'var(--accent-dark)', line: 'var(--accent)' };
        return (
          <button key={o.v} className="pill" aria-pressed={on} onClick={() => onChange(o.v)}
            style={on ? { background: c.bg, color: c.fg, borderColor: c.line } : undefined}>{o.label}</button>
        );
      })}
    </div>
  );
}

export function OwnerPills({ value, onChange, both = true }: { value: Owner; onChange: (o: Owner) => void; both?: boolean }) {
  const { name, me, partner } = useStore();
  const opts: { v: Owner; label: string; tone: Owner }[] = [
    { v: me, label: name(me), tone: me }, { v: partner, label: name(partner), tone: partner }
  ];
  if (both) opts.push({ v: 'both', label: 'Both', tone: 'both' });
  return <Pills value={value} options={opts} onChange={onChange} label="Who" />;
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => <button key={o.v} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.label}</button>)}
    </div>
  );
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <section className={'card ' + className}>{children}</section>;
export const Muted = ({ children }: { children: ReactNode }) => <p className="muted">{children}</p>;

export function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return <label className="fieldwrap"><span className="sr">{label}</span><input className="field" {...rest} /></label>;
}

export function DeleteBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="xbtn" aria-label={label} onClick={onClick}>
      <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    </button>
  );
}

export const cycle = (o: Owner, me: Owner, partner: Owner): Owner => (o === me ? partner : o === partner ? 'both' : me);

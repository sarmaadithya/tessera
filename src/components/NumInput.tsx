// A number field that can be typed in normally. It keeps what is being typed to itself: an empty field, a lone minus
// sign or a number outside min–max is not passed on (the last good value stays in use), and leaving the field shows the
// value that is used. With `late`, a typed number is passed on only on Return or when the field is left, for settings
// where a half-typed number would do harm (25 begins as 2). With a placeholder, an empty field is passed on as ''.
import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'> & { value: number | string; late?: boolean; onChange: (e: { target: { value: string } }) => void };

export default function NumInput({ value, late, onChange, min, max, onBlur, onKeyDown, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const sent = useRef<string>(String(value));
  useEffect(() => { sent.current = String(value); }, [value]);
  const lo = min === undefined ? -Infinity : Number(min), hi = max === undefined ? Infinity : Number(max);
  const send = (t: string) => { if (t !== sent.current) { sent.current = t; onChange({ target: { value: t } }); } };
  const finish = () => {
    if (draft === null) return;
    const t = draft.trim();
    if (t === '') { if (rest.placeholder) send(''); } else if (Number.isFinite(Number(t))) send(String(Math.min(hi, Math.max(lo, Number(t)))));
    setDraft(null);
  };
  return (
    <input {...rest} type="number" min={min} max={max} value={draft ?? value}
      onChange={(e) => {
        const t = e.target.value; setDraft(t);
        // the arrows of the field change it without typing: pass those on at once
        const typed = !!(e.nativeEvent as InputEvent).inputType;
        if (late && typed) return;
        if (t.trim() === '') { if (rest.placeholder && !e.target.validity.badInput) send(''); return; }
        const v = Number(t); if (Number.isFinite(v) && v >= lo && v <= hi) send(t);
      }}
      onBlur={(e) => { finish(); onBlur?.(e); }}
      onKeyDown={(e) => { if (e.key === 'Enter') finish(); else if (e.key === 'Escape') setDraft(null); onKeyDown?.(e); }} />
  );
}

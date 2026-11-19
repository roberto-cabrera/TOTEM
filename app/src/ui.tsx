import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Languages } from 'lucide-react';
import { ANIMAL_SVG } from './lib/animals';
import { useT } from './lib/i18n';
import { setState } from './lib/store';

/** Cambia toda la app entre español e inglés. */
export function LangButton() {
  const t = useT();
  return (
    <button type="button" className="lang-btn" aria-label={t.langSwitch.aria}
      onClick={() => setState((x) => ({ ...x, settings: { ...x.settings, lang: x.settings.lang === 'es' ? 'en' : 'es' } }))}>
      <Languages size={16} /> {t.langSwitch.label}
    </button>
  );
}

export function Animal({ id, className, title }: { id: string; className?: string; title?: string }) {
  const a = ANIMAL_SVG[id];
  if (!a) return null;
  return (
    <svg className={className} viewBox={`0 0 ${a.size} ${a.size}`} role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true} aria-label={title} dangerouslySetInnerHTML={{ __html: a.body }} />
  );
}

export function Slider({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <input className="slider" type="range" min={0} max={100} step={1} aria-label={label}
      value={Math.round(value * 100)} style={{ ['--fill' as string]: `${value * 100}%` }}
      onChange={(e) => onChange(Number(e.target.value) / 100)} />
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Sheet({ children, onClose, label }: { children: ReactNode; onClose?: () => void; label: string }) {
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

/** Botón que solo se activa tras mantenerlo pulsado (detener en Modo Estricto). */
export function HoldButton({ ms, onDone, children, className }: { ms: number; onDone: () => void; children: ReactNode; className?: string }) {
  const [p, setP] = useState(0);
  const raf = useRef<number | null>(null);
  const start = useRef(0);
  const cancel = () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = null; setP(0); };
  const begin = () => {
    start.current = performance.now();
    const step = () => {
      const v = Math.min(1, (performance.now() - start.current) / ms);
      setP(v);
      if (v >= 1) { raf.current = null; setP(0); onDone(); return; }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  return (
    <button type="button" className={`btn hold ${className ?? ''}`} style={{ ['--hold' as string]: p }}
      onPointerDown={begin} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !raf.current) begin(); }}
      onKeyUp={cancel}>
      <span>{children}</span>
    </button>
  );
}

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

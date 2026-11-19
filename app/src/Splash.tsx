import { useEffect, useState } from 'react';
import { useT } from './lib/i18n';

/**
 * Pantalla de carga: el logo (el mismo que muestra Android al abrir la app), TOTEM en grande y el
 * eslogan en el idioma guardado. Siempre con la paleta oscura de la marca, para enlazar sin salto
 * con la pantalla de arranque nativa.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const a = setTimeout(() => setLeaving(true), reduce ? 700 : 1500);
    const b = setTimeout(onDone, reduce ? 750 : 1950);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className="splash" data-leaving={leaving} aria-hidden={leaving} role="status" aria-label="TOTEM">
      <img className="splash-logo" src="./logo.png" alt="" width={132} height={132} />
      <div className="splash-word">TOTEM</div>
      <p className="splash-slogan">{t.slogan}</p>
    </div>
  );
}

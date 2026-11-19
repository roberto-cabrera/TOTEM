import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { recoverOnBoot } from './lib/actions';
import { resumePack } from './lib/pack'; // registra el aviso a la sala al terminar una sesión
import { applyTheme } from './lib/theme';
import { FEATURES } from './config';
import { getState, setState } from './lib/store';

// El audio necesita un gesto del usuario para arrancar. Tras abrir la app, la mezcla
// empieza en silencio y se conserva solo el volumen de cada sonido.
if (!getState().active) setState((x) => ({ ...x, mixer: { ...x.mixer, on: {} } }));
document.documentElement.lang = getState().settings.lang;
applyTheme(getState().settings.theme); // antes del primer pintado: sin destello del otro tema
recoverOnBoot();
if (FEATURES.pack) resumePack();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

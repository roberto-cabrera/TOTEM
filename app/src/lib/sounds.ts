export type SoundGroup = 'noise' | 'nature' | 'custom';

export interface SoundDef {
  id: string;
  name: string;
  group: SoundGroup;
  url: string;
  fallbackUrl?: string;   // si el reproductor no decodifica el archivo principal
  note?: string;
  defaultVolume: number;
}

export const SOUNDS: SoundDef[] = [
  { id: 'pomodoro-ruido-azul', group: 'noise', name: 'Pomodoro ruido azul', url: 'sounds/pomodoro-ruido-azul.mp4', fallbackUrl: 'sounds/pomodoro-ruido-azul-aac.mp4',
    note: 'Réplica del vídeo: grave y apagado, corte en 650 Hz', defaultVolume: 0.7 },
  { id: 'ruido-rojo-profundo', group: 'noise', name: 'Ruido rojo profundo', url: 'sounds/ruido-rojo-profundo.mp4',
    note: 'Marrón con graves aún más hondos', defaultVolume: 0.7 },
  { id: 'ruido-marron', group: 'noise', name: 'Ruido marrón', url: 'sounds/ruido-marron.mp4',
    note: '−6 dB por octava, como un rumor lejano', defaultVolume: 0.7 },
  { id: 'ruido-rosa', group: 'noise', name: 'Ruido rosa', url: 'sounds/ruido-rosa.mp4',
    note: '−3 dB por octava, equilibrado', defaultVolume: 0.6 },
  { id: 'ruido-blanco', group: 'noise', name: 'Ruido blanco', url: 'sounds/ruido-blanco.mp4',
    note: 'Plano en todas las frecuencias', defaultVolume: 0.5 },

  { id: 'pajaros', group: 'nature', name: 'Pájaros', url: 'sounds/pajaros.mp4', defaultVolume: 0.6 },
  { id: 'fuego', group: 'nature', name: 'Fuego', url: 'sounds/fuego.mp4', defaultVolume: 0.6 },
  { id: 'agua', group: 'nature', name: 'Agua', url: 'sounds/agua.mp4', defaultVolume: 0.6 },
  { id: 'lluvia', group: 'nature', name: 'Lluvia', url: 'sounds/lluvia.mp4', defaultVolume: 0.6 },
  { id: 'olas', group: 'nature', name: 'Olas', url: 'sounds/olas.mp4', defaultVolume: 0.6 },
  { id: 'viento', group: 'nature', name: 'Viento', url: 'sounds/viento.mp4', defaultVolume: 0.5 },
  { id: 'grillos', group: 'nature', name: 'Grillos', url: 'sounds/grillos.mp4', defaultVolume: 0.5 },
];

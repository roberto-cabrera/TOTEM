import { useSyncExternalStore } from 'react';
import type { AppState, Template } from './types';

const KEY = 'totem.state.v1';

export const POMODORO_TEMPLATE: Template = {
  id: 'pomodoro-azul',
  name: 'Pomodoro ruido azul',
  blocks: [
    { type: 'STUDY', seconds: 1500 }, { type: 'BREAK', seconds: 300 },
    { type: 'STUDY', seconds: 1500 }, { type: 'BREAK', seconds: 300 },
    { type: 'STUDY', seconds: 1500 }, { type: 'BREAK', seconds: 300 },
    { type: 'STUDY', seconds: 1500 }, { type: 'BREAK', seconds: 300 },
  ],
  soundIds: ['pomodoro-ruido-azul'],
};

export const TEMPLATES: Template[] = [
  POMODORO_TEMPLATE,
  { id: '45-10-45', name: '45 · 10 · 45', blocks: [
    { type: 'STUDY', seconds: 2700 }, { type: 'BREAK', seconds: 600 }, { type: 'STUDY', seconds: 2700 },
  ] },
  { id: '50-10x3', name: '50 + 10, tres veces', blocks: [
    { type: 'STUDY', seconds: 3000 }, { type: 'BREAK', seconds: 600 },
    { type: 'STUDY', seconds: 3000 }, { type: 'BREAK', seconds: 600 },
    { type: 'STUDY', seconds: 3000 },
  ] },
];

export const GENERAL_SUBJECT = 'general';

function initial(): AppState {
  return {
    subjects: [{ id: GENERAL_SUBJECT, name: '' }],
    sessions: [],
    active: null,
    pack: null,
    settings: {
      lang: 'en', // inglés por defecto; el cambio de idioma queda guardado
      theme: 'dark',
      localId: uid(),
      packName: '',
      presenceMinutes: 50,
      blocklist: [],
      chimeVolume: 0.7,
      breakBehavior: 'CONTINUE',
      last: { mode: 'TIMERS', subjectId: GENERAL_SUBJECT, strict: false, blocks: POMODORO_TEMPLATE.blocks, templateId: POMODORO_TEMPLATE.id },
    },
    mixer: { master: 0.8, volumes: {}, on: {} },
    celebratedLevel: 1,
    summaryId: null,
  };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initial();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const base = initial();
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...parsed.settings, last: { ...base.settings.last, ...parsed.settings?.last } },
      mixer: { ...base.mixer, ...parsed.mixer },
    };
  } catch {
    return initial();
  }
}

let state: AppState = load();
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(update: (s: AppState) => AppState) {
  state = update(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* almacenamiento lleno o bloqueado: el estado sigue en memoria */
  }
  listeners.forEach((l) => l());
}

export function useStore<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => select(state),
  );
}

export function uid(): string {
  return (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
}

/** Identificador de este proceso. Sobrevive a una recarga de la vista, no a un cierre forzado. */
export const INSTANCE_ID: string = (() => {
  try {
    const k = 'totem.instance';
    const existing = sessionStorage.getItem(k);
    if (existing) return existing;
    const id = uid();
    sessionStorage.setItem(k, id);
    return id;
  } catch {
    return uid();
  }
})();

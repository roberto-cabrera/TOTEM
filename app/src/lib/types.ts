export type BlockType = 'STUDY' | 'BREAK';
export interface Block { type: BlockType; seconds: number }

export type Mode = 'STOPWATCH' | 'TIMERS';
export type FinalStatus = 'COMPLETED' | 'STOPPED' | 'INVALIDATED';

export type ViolationCode =
  | 'V_APP_KILLED'
  | 'V_PERMISSION_REVOKED'
  | 'V_CLOCK_TAMPER';

export interface Subject { id: string; name: string; archived?: boolean }

export interface BlockedApp { id: string; label: string }

export interface Interval { start: number; end: number }

export interface ActiveSession {
  id: string;
  subjectId: string;
  mode: Mode;
  strict: boolean;
  blocks: Block[];            // vacío en cronómetro
  startedAt: number;          // ms, reloj de pared
  instanceId: string;         // proceso que la inició (detección de cierre forzado)
  lastWall: number;           // último instante visto (detección de reloj manipulado)
  lastPresenceOk: number;     // último control de presencia superado (cronómetro)
  distractions: Interval[];
  soundIds: string[];
  packCode?: string;          // sesión de Manada
}

export interface BlockResult { type: BlockType; planned: number; actual: number; completed: boolean }

export interface SessionRecord {
  id: string;
  subjectId: string;
  mode: Mode;
  strict: boolean;
  startedAt: number;
  endedAt: number;
  status: FinalStatus;
  invalidReason?: ViolationCode;
  effectiveSeconds: number;
  distractionCount: number;
  distractionSeconds: number;
  blocks?: BlockResult[];
  packCode?: string;
  packVerdict?: 'PENDING' | 'SURVIVED' | 'BROKEN';
  bonusSeconds?: number;      // solo cuenta para el tótem, no para las estadísticas
  bonusCapped?: boolean;
}

export type BreakBehavior = 'CONTINUE' | 'DUCK' | 'STOP';

export interface Template { id: string; name: string; blocks: Block[]; soundIds?: string[] }

export type Lang = 'es' | 'en';

export type MemberState = 'JOINED' | 'READY' | 'RUNNING' | 'FINISHED' | 'BROKE' | 'LEFT';

export interface PackRoom {
  v: 1;
  code: string;
  hostId: string;
  blocks: Block[];
  multiplier: number;
  status: 'LOBBY' | 'RUNNING' | 'CLOSED';
  startAt?: number;   // reloj del anfitrión
  hostNow?: number;   // reloj del anfitrión al publicar (para corregir el desfase)
  roster?: string[];  // quiénes empezaron
}

export interface PackMember { id: string; name: string; state: MemberState; effective?: number; ts: number }

export interface PackState {
  code: string;
  role: 'host' | 'member';
  subjectId: string;
  room: PackRoom | null;
  members: Record<string, PackMember>;
  online: Record<string, boolean>;
  localStart?: number;     // inicio en el reloj local
  sessionId?: string;      // registro de mi sesión en esta manada
  verdict?: 'SURVIVED' | 'BROKEN';
}

export interface Settings {
  lang: Lang;
  theme: 'dark' | 'light';
  localId: string;
  packName: string;
  presenceMinutes: number;
  blocklist: BlockedApp[];
  chimeVolume: number;
  breakBehavior: BreakBehavior;
  last: { mode: Mode; subjectId: string; strict: boolean; blocks: Block[]; templateId: string | null };
}

export interface Mixer { master: number; volumes: Record<string, number>; on: Record<string, boolean> }

export interface AppState {
  subjects: Subject[];
  sessions: SessionRecord[];
  active: ActiveSession | null;
  settings: Settings;
  mixer: Mixer;
  celebratedLevel: number;
  summaryId: string | null;
  pack: PackState | null;
}

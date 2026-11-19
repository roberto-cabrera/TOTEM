import { SOUNDS } from './sounds';
import { getCustom } from './customSounds';
import type { Block, BreakBehavior } from './types';

type Chime = 'study_end' | 'break_end' | 'session_end';

// gen: cada play/stop lo incrementa; una carga que termina con otra generación se descarta,
// así nunca queda un reproductor huérfano sonando sin control.
interface Channel { gain: GainNode; source: AudioBufferSourceNode | null; loading: boolean; gen: number }

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private ambientBus!: GainNode;   // ambiente: aquí se aplica el comportamiento en pausas
  private chimeBus!: GainNode;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private channels = new Map<string, Channel>();
  private chimeNodes: AudioScheduledSourceNode[] = [];
  private live = new Set<AudioBufferSourceNode>();

  /** Reproductores de ambiente vivos (para detectar huérfanos). */
  liveSources(): number { return this.live.size; }

  /** Debe llamarse desde un gesto del usuario la primera vez. */
  ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'playback' });
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.ambientBus = this.ctx.createGain();
      this.ambientBus.connect(this.master);
      this.chimeBus = this.ctx.createGain();
      this.chimeBus.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private load(id: string): Promise<AudioBuffer> {
    let p = this.buffers.get(id);
    if (!p) {
      p = (async () => {
        const ctx = this.ensure();
        let data: ArrayBuffer;
        const def = SOUNDS.find((s) => s.id === id);
        if (def) {
          data = await (await fetch(def.url)).arrayBuffer();
          try {
            return await ctx.decodeAudioData(data);
          } catch (e) {
            if (!def.fallbackUrl) throw e;
            data = await (await fetch(def.fallbackUrl)).arrayBuffer();
          }
        } else {
          const c = await getCustom(id);
          if (!c) throw new Error('Sonido no encontrado');
          data = await c.blob.arrayBuffer();
        }
        return ctx.decodeAudioData(data);
      })();
      p.catch(() => this.buffers.delete(id));
      this.buffers.set(id, p);
    }
    return p;
  }

  async play(id: string, volume: number): Promise<void> {
    const ctx = this.ensure();
    let ch = this.channels.get(id);
    if (ch?.source || ch?.loading) { this.setVolume(id, volume); return; }
    if (!ch) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.ambientBus);
      ch = { gain, source: null, loading: false, gen: 0 };
      this.channels.set(id, ch);
    }
    const gen = ++ch.gen;
    ch.loading = true;
    try {
      const buf = await this.load(id);
      if (gen !== ch.gen) return; // se detuvo o se volvió a pedir mientras cargaba
      if (ch.source) { try { ch.source.stop(); } catch { /* ya parado */ } }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(ch.gain);
      // empezar en un punto aleatorio para que dos sesiones no suenen idénticas
      src.start(0, Math.random() * buf.duration);
      this.live.add(src);
      src.onended = () => this.live.delete(src);
      ch.source = src;
      ch.gain.gain.cancelScheduledValues(ctx.currentTime);
      ch.gain.gain.setValueAtTime(0, ctx.currentTime);
      ch.gain.gain.linearRampToValueAtTime(curve(volume), ctx.currentTime + 1.5);
    } finally {
      if (gen === ch.gen) ch.loading = false;
    }
  }

  /** Detiene con un fundido todos los sonidos de ambiente. */
  stopAll() {
    for (const id of this.channels.keys()) this.stop(id);
  }

  stop(id: string) {
    const ch = this.channels.get(id);
    if (!ch || !this.ctx) return;
    ch.gen++;
    ch.loading = false;
    const src = ch.source;
    ch.source = null;
    if (!src) return;
    if (this.ctx.state !== 'running') {
      // con el contexto en pausa el reloj de audio no avanza: un stop programado nunca llegaría
      try { src.stop(); } catch { /* ya parado */ }
      this.live.delete(src);
      return;
    }
    const t = this.ctx.currentTime;
    ch.gain.gain.cancelScheduledValues(t);
    ch.gain.gain.setValueAtTime(ch.gain.gain.value, t);
    ch.gain.gain.linearRampToValueAtTime(0, t + 0.6);
    src.stop(t + 0.65);
  }

  setVolume(id: string, volume: number) {
    const ch = this.channels.get(id);
    if (!ch || !this.ctx) return;
    ch.gain.gain.setTargetAtTime(curve(volume), this.ctx.currentTime, 0.05);
  }

  setMaster(volume: number) {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(curve(volume), this.ctx.currentTime, 0.05);
  }

  isPlaying(id: string) {
    const ch = this.channels.get(id);
    return !!(ch && (ch.source || ch.loading));
  }

  forget(id: string) {
    this.stop(id);
    this.buffers.delete(id);
  }

  /**
   * Programa en la línea de tiempo de audio los avisos de cambio de bloque y el
   * comportamiento del ambiente en pausas. Al ir por el hilo de audio, suenan a su
   * hora aunque la interfaz esté en segundo plano.
   */
  scheduleSession(startedAt: number, blocks: Block[], behavior: BreakBehavior, chimeVolume: number) {
    const ctx = this.ensure();
    this.clearSchedule();
    this.chimeBus.gain.value = curve(chimeVolume);
    const offset = ctx.currentTime - (Date.now() - startedAt) / 1000; // ctx-time del inicio
    const g = this.ambientBus.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(this.levelFor(blocks[currentIndex(blocks, startedAt)]?.type, behavior), ctx.currentTime);

    let t = offset;
    blocks.forEach((b, i) => {
      t += b.seconds;
      if (t <= ctx.currentTime) return;
      const isLast = i === blocks.length - 1;
      const kind: Chime = isLast ? 'session_end' : b.type === 'STUDY' ? 'study_end' : 'break_end';
      this.chime(kind, t);
      const next = blocks[i + 1];
      if (next) {
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(this.levelFor(next.type, behavior), t + 2);
      }
    });
  }

  clearSchedule() {
    if (!this.ctx) return;
    this.chimeNodes.forEach((n) => { try { n.stop(); } catch { /* ya parado */ } });
    this.chimeNodes = [];
    const g = this.ambientBus.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(1, this.ctx.currentTime, 0.3);
  }

  previewChime(kind: Chime, volume: number) {
    const ctx = this.ensure();
    this.chimeBus.gain.value = curve(volume);
    this.chime(kind, ctx.currentTime + 0.05);
  }

  private levelFor(type: Block['type'] | undefined, behavior: BreakBehavior): number {
    if (type !== 'BREAK') return 1;
    return behavior === 'STOP' ? 0 : behavior === 'DUCK' ? 0.25 : 1;
  }

  /** Avisos sintetizados: tono de ~1,6 kHz como en el vídeo de referencia. */
  private chime(kind: Chime, at: number) {
    const ctx = this.ensure();
    const spec = {
      study_end: { pulses: [1600, 1600], len: 0.75, gap: 1.0 },
      break_end: { pulses: [1350, 1600, 1900], len: 1.1, gap: 1.6 },
      session_end: { pulses: [1200], len: 3.0, gap: 0 },
    }[kind];
    spec.pulses.forEach((f, i) => {
      const t0 = at + i * spec.gap;
      for (const [mult, amp] of [[1, 0.5], [2.01, 0.12], [3.02, 0.05]] as const) {
        const o = ctx.createOscillator();
        const env = ctx.createGain();
        o.frequency.value = f * mult;
        env.gain.setValueAtTime(0, t0);
        env.gain.linearRampToValueAtTime(amp, t0 + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0008, t0 + spec.len);
        o.connect(env).connect(this.chimeBus);
        o.start(t0);
        o.stop(t0 + spec.len + 0.05);
        this.chimeNodes.push(o);
      }
    });
  }
}

function currentIndex(blocks: Block[], startedAt: number): number {
  let t = (Date.now() - startedAt) / 1000;
  for (let i = 0; i < blocks.length; i++) {
    if (t < blocks[i].seconds) return i;
    t -= blocks[i].seconds;
  }
  return blocks.length - 1;
}

/** El oído percibe el volumen de forma logarítmica: el control lineal se curva. */
function curve(v: number): number {
  return Math.max(0, Math.min(1, v)) ** 2;
}

export const audio = new AudioEngine();
if (import.meta.env.DEV) (window as unknown as { __audio: AudioEngine }).__audio = audio;

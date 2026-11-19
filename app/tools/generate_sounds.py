"""Genera los bucles de sonido de TOTEM como archivos .mp4 (AAC) sin cortes.

Todo se sintetiza en el dominio de la frecuencia sobre una longitud fija N, así que
cada señal es periódica: el final empalma exactamente con el principio. Los eventos
(gotas, chasquidos, cantos) se colocan con desbordamiento circular por el mismo motivo.

Uso:  python -I tools/generate_sounds.py <carpeta_salida> <ffmpeg.exe> [nombre ...]
      (sin nombres genera todos; cada sonido usa su propia semilla, así que regenerar uno no cambia los demás)
"""
import sys, os, wave, subprocess, json, zlib
import numpy as np

SR = 44100
rng = np.random.default_rng(20261116)


# ---------- utilidades ----------
def spectral_noise(n, shape):
    """Ruido gaussiano de longitud n cuyo espectro de amplitud es shape(f)."""
    f = np.fft.rfftfreq(n, 1 / SR)
    spec = (rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f)))
    mag = shape(np.maximum(f, 1e-3))
    mag[0] = 0
    return np.fft.irfft(spec * mag, n)


def lp(fc, order=4):
    return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order))


def hp(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (fc / f) ** (2 * order))


def mul(*shapes):
    def s(f):
        out = np.ones_like(f)
        for sh in shapes:
            out = out * sh(f)
        return out
    return s


def filt(x, shape):
    """Filtra x (circularmente) con la respuesta de amplitud shape(f)."""
    n = x.shape[-1]
    f = np.fft.rfftfreq(n, 1 / SR)
    X = np.fft.rfft(x, axis=-1) * shape(np.maximum(f, 1e-3))
    return np.fft.irfft(X, n, axis=-1)


def slow_lfo(n, max_hz, lo=0.0, hi=1.0):
    """Modulación lenta, periódica, normalizada a [lo, hi]."""
    m = spectral_noise(n, lambda f: (f < max_hz).astype(float))
    m = (m - m.min()) / (m.max() - m.min())
    return lo + (hi - lo) * m


def add_circ(buf, ev, pos):
    """Suma el evento ev (mono o (k,2)) en buf con envoltura circular."""
    n = buf.shape[0]
    idx = (pos + np.arange(ev.shape[0])) % n
    np.add.at(buf, idx, ev)


def pan(mono, p):
    """p en [-1, 1] -> estéreo con ley de potencia constante."""
    a = (p + 1) * np.pi / 4
    return np.stack([mono * np.cos(a), mono * np.sin(a)], axis=1)


def stereo_pair(gen):
    return np.stack([gen(), gen()], axis=1)


def norm_rms(x, dbfs):
    rms = np.sqrt(np.mean(x ** 2))
    return x * (10 ** (dbfs / 20) / rms)


def write(path_noext, x, ffmpeg, enc_args=()):
    # limitador suave: deja intacto lo que está por debajo de -6 dBFS y redondea los picos,
    # con margen para el sobreimpulso del códec AAC
    knee = 0.5
    over = np.abs(x) > knee
    x = np.where(over, np.sign(x) * (knee + 0.35 * np.tanh((np.abs(x) - knee) / 0.35)), x)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    pcm = (x * 32767).astype('<i2')
    wav = path_noext + '.wav'
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    subprocess.run([ffmpeg, '-v', 'error', '-y', '-i', wav, '-c:a', 'aac', '-b:a', '112k', *enc_args,
                    '-movflags', '+faststart', path_noext + '.mp4'], check=True)
    os.remove(wav)
    print('ok', os.path.basename(path_noext) + '.mp4', f'{x.shape[0] / SR:.0f}s')


# ---------- ruidos ----------
def noise_loop(shape, secs=60, dbfs=-20):
    n = SR * secs
    x = stereo_pair(lambda: spectral_noise(n, shape))
    return norm_rms(x, dbfs)


def gen_noises(out, ff):
    sub = hp(18, 2)
    write(f'{out}/ruido-blanco', noise_loop(sub, dbfs=-24), ff)
    write(f'{out}/ruido-rosa', noise_loop(mul(sub, lambda f: f ** -0.5)), ff)
    write(f'{out}/ruido-marron', noise_loop(mul(sub, lambda f: 1 / f)), ff)
    write(f'{out}/ruido-rojo-profundo', noise_loop(mul(sub, lambda f: 1 / f, lp(220, 3))), ff)


# ---------- naturaleza ----------
def gen_rain(secs=60):
    n = SR * secs
    bed = stereo_pair(lambda: spectral_noise(n, mul(hp(300, 2), lp(9000, 2), lambda f: f ** -0.3)))
    bed = norm_rms(bed, -26) * slow_lfo(n, 0.15, 0.8, 1.0)[:, None]
    drops = np.zeros((n, 2))
    count = int(secs * 140)
    for pos in rng.integers(0, n, count):
        L = int(SR * rng.uniform(0.004, 0.02))
        t = np.arange(L) / SR
        f0 = rng.uniform(1800, 6500)
        ev = np.sin(2 * np.pi * f0 * t * (1 + 0.6 * t / t[-1])) * np.exp(-t / (L / SR / 4))
        amp = rng.pareto(3.0) * 0.012 + 0.002
        add_circ(drops, pan(ev * amp, rng.uniform(-0.9, 0.9)), pos)
    return norm_rms(bed + filt(drops.T, hp(900)).T, -21)


def gen_water(secs=60):
    n = SR * secs
    bed = stereo_pair(lambda: spectral_noise(n, mul(hp(150, 2), lp(2600, 2), lambda f: f ** -0.4)))
    bed = norm_rms(bed, -27) * slow_lfo(n, 0.4, 0.75, 1.0)[:, None]
    bub = np.zeros((n, 2))
    for pos in rng.integers(0, n, int(secs * 45)):
        r = rng.uniform(0.0008, 0.006)            # radio de burbuja (m) -> frecuencia de Minnaert
        f0 = 3.26 / r
        L = int(SR * rng.uniform(0.02, 0.07))
        t = np.arange(L) / SR
        f = f0 * (1 + 2.2 * t / t[-1])             # las burbujas que suben agudizan el tono
        ph = 2 * np.pi * np.cumsum(f) / SR
        ev = np.sin(ph) * np.exp(-t / (L / SR / 3.5)) * np.minimum(1, t / 0.002)
        add_circ(bub, pan(ev * rng.uniform(0.004, 0.02), rng.uniform(-0.7, 0.7)), pos)
    return norm_rms(bed + filt(bub.T, lp(5000)).T, -21)


def stft_noise(n, mags, nfft=2048, hop=512):
    """Ruido con espectro variable en el tiempo: mags(t_frames, f) -> (frames, bins) de amplitud.
    Fases aleatorias y solape-suma circular (ventana Hann al 75 %), así que el resultado es un bucle."""
    frames = n // hop
    t = np.arange(frames) * hop / SR
    f = np.fft.rfftfreq(nfft, 1 / SR)
    win = np.hanning(nfft + 1)[:-1]
    out = np.zeros(n)
    chunk = 512
    for a in range(0, frames, chunk):
        b = min(frames, a + chunk)
        M = mags(t[a:b], f)
        ph = rng.uniform(0, 2 * np.pi, M.shape)
        seg = np.fft.irfft(M * np.exp(1j * ph), nfft, axis=1) * win
        for k in range(b - a):
            idx = ((a + k) * hop + np.arange(nfft)) % n
            out[idx] += seg[k]
    return out / 2.0


def gen_waves(secs=96):
    """Olas en una orilla: crecida grave, rompiente, espuma que chisporrotea y se apaga, y resaca."""
    n = SR * secs
    T = secs
    events = []
    t0 = rng.uniform(0, 3)
    while t0 < T:
        events.append((t0, rng.uniform(0.65, 1.0), rng.uniform(-0.55, 0.55)))
        t0 += rng.uniform(7.0, 11.5)
    # el último hueco debe cerrar el bucle con una separación natural
    if T - events[-1][0] + events[0][0] < 6.5:
        events.pop()

    def circ(t, tc):
        return (t - tc + T / 2) % T - T / 2

    def shape_low(f):
        return (np.maximum(f, 20) / 60) ** -0.35 * lp(420, 2)(f) * hp(28, 2)(np.maximum(f, 1))

    def shape_crash(f):
        return (np.maximum(f, 40) / 200) ** -0.45 * lp(9000, 2)(f) * hp(70, 2)(np.maximum(f, 1))

    def shape_back(f):
        return (np.maximum(f, 40) / 300) ** -0.5 * lp(1300, 2)(f) * hp(140, 2)(np.maximum(f, 1))

    def mags_for(ch):
        def m(t, f):
            P = np.zeros((len(t), len(f)))
            # fondo: rompientes lejanas, siempre presentes
            bed = (0.8 + 0.2 * np.sin(2 * np.pi * t / T * 3 + ch)) ** 2
            P += 0.06 * bed[:, None] * ((np.maximum(f, 20) / 80) ** -0.9 * lp(700, 2)(f))[None, :] ** 2
            for tc, a, pn in events:
                g = np.cos((pn + 1) * np.pi / 4) if ch == 0 else np.sin((pn + 1) * np.pi / 4)
                g = 0.45 + 0.55 * g * np.sqrt(2)   # estéreo amplio sin vaciar ningún lado
                d = circ(t, tc)
                swell = np.where(d < 0, np.clip((d + 4.5) / 4.5, 0, 1) ** 2.2, np.exp(-d / 1.6))
                crash = np.where(d < 0, np.clip((d + 0.14) / 0.14, 0, 1), np.exp(-d / 0.8))
                fizz = np.where(d < 0.15, 0, (1 - np.exp(-(d - 0.15) / 0.35)) * np.exp(-(d - 0.15) / 2.8))
                back = np.exp(-((d - 3.6) / 1.4) ** 2)
                fc = 1600 + 8000 * np.exp(-np.clip(d, 0, None) / 3.0)   # la espuma se oscurece al retirarse
                fz = (hp(1100, 2)(np.maximum(f, 1))[None, :]
                      / np.sqrt(1 + (f[None, :] / fc[:, None]) ** 6)
                      * (np.maximum(f, 200)[None, :] / 2000) ** -0.25)
                P += (a * g) ** 2 * (
                    (0.55 * swell)[:, None] ** 2 * shape_low(f)[None, :] ** 2
                    + (0.9 * crash)[:, None] ** 2 * shape_crash(f)[None, :] ** 2
                    + (0.5 * fizz)[:, None] ** 2 * fz ** 2
                    + (0.32 * back)[:, None] ** 2 * shape_back(f)[None, :] ** 2)
            return np.sqrt(P)
        return m

    x = np.stack([stft_noise(n, mags_for(0)), stft_noise(n, mags_for(1))], axis=1)

    # chisporroteo de burbujas en la espuma: clics diminutos, más densos justo tras la rompiente
    foam = np.zeros((n, 2))
    for tc, a, pn in events:
        dts = rng.exponential(1.6, int(rng.uniform(900, 1400) * a)) + 0.2
        for dt in dts[dts < 6]:
            pos = int(((tc + dt) % T) * SR)
            L = int(SR * rng.uniform(0.0004, 0.0018))
            ev = rng.standard_normal(L) * np.exp(-np.arange(L) / (L / 3))
            amp = 0.012 * a * np.exp(-dt / 2.2) * rng.uniform(0.3, 1)
            add_circ(foam, pan(ev * amp, float(np.clip(pn + rng.normal(0, 0.35), -1, 1))), pos)
    foam = filt(foam.T, mul(hp(2500, 2), lp(11000, 2))).T
    return norm_rms(norm_rms(x, -22) + foam, -21)


def gen_blue_reference(secs=67):
    """Réplica del ruido del vídeo «POMODORO RUIDO AZUL»: mismo espectro (perfil medido a 1/24 de
    octava), misma coherencia entre canales y mismo nivel. Ver tools/ref_blue_noise_profile.json."""
    prof = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ref_blue_noise_profile.json')))
    p = np.array(prof['profile'])
    c, dbL, dbR, coh = p[:, 0], p[:, 1], p[:, 2], p[:, 3]
    n = SR * secs
    f = np.fft.rfftfreq(n, 1 / SR)
    lf = np.log(np.clip(f, c[0], c[-1]))
    magL = 10 ** (np.interp(lf, np.log(c), dbL) / 20)
    magR = 10 ** (np.interp(lf, np.log(c), dbR) / 20)
    k = np.clip(np.interp(lf, np.log(c), coh), 0, 0.95)
    z1 = rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f))
    z2 = rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f))
    XL = magL * z1
    XR = magR * (k * z1 + np.sqrt(1 - k ** 2) * z2)
    XL[0] = XR[0] = 0
    L = np.fft.irfft(XL, n)
    R = np.fft.irfft(XR, n)
    L *= prof['rmsL'] / np.sqrt(np.mean(L ** 2))
    R *= prof['rmsR'] / np.sqrt(np.mean(R ** 2))
    return np.stack([L, R], axis=1)


def gen_wind(secs=90):
    n = SR * secs
    out = np.zeros((n, 2))
    for lo, hi, g in [(60, 350, 1.0), (300, 1200, 0.8), (900, 3200, 0.45)]:
        band = stereo_pair(lambda: spectral_noise(n, mul(hp(lo, 3), lp(hi, 3), lambda f: f ** -0.5)))
        mod = slow_lfo(n, 0.18, 0.15, 1.0) ** 1.8
        out += norm_rms(band, -24) * (g * mod)[:, None]
    return norm_rms(out, -23)


def gen_fire(secs=60):
    n = SR * secs
    rumble = stereo_pair(lambda: spectral_noise(n, mul(hp(30, 2), lp(260, 3), lambda f: 1 / f)))
    rumble = norm_rms(rumble, -27) * slow_lfo(n, 0.6, 0.6, 1.0)[:, None]
    hiss = norm_rms(stereo_pair(lambda: spectral_noise(n, mul(hp(2500, 2), lp(9000, 2)))), -42)
    crk = np.zeros((n, 2))
    # chasquidos en ráfagas: la densidad varía lentamente
    density = slow_lfo(n, 0.3, 0.2, 1.0)
    cands = rng.integers(0, n, int(secs * 70))
    for pos in cands:
        if rng.random() > density[pos]:
            continue
        L = int(SR * rng.uniform(0.0006, 0.004))
        ev = rng.standard_normal(L) * np.exp(-np.arange(L) / (L / 3))
        add_circ(crk, pan(ev * (min(rng.pareto(2.2), 3.0) * 0.03 + 0.01), rng.uniform(-0.6, 0.6)), pos)
    for pos in rng.integers(0, n, int(secs * 1.2)):   # estallidos de resina
        L = int(SR * rng.uniform(0.008, 0.02))
        t = np.arange(L) / SR
        ev = (rng.standard_normal(L) * 0.6 + np.sin(2 * np.pi * rng.uniform(900, 2600) * t)) * np.exp(-t / (L / SR / 4))
        add_circ(crk, pan(ev * rng.uniform(0.08, 0.2), rng.uniform(-0.5, 0.5)), pos)
    crk = filt(crk.T, hp(700, 2)).T
    return norm_rms(rumble + hiss + crk, -21)


def bird_syllable(kind):
    if kind == 'trill':
        L = rng.uniform(0.018, 0.03); f0 = rng.uniform(3800, 5200); sweep = rng.uniform(-900, 300)
    elif kind == 'whistle':
        L = rng.uniform(0.22, 0.45); f0 = rng.uniform(2200, 3400); sweep = rng.uniform(-500, 700)
    else:  # chirp
        L = rng.uniform(0.05, 0.11); f0 = rng.uniform(3000, 6000); sweep = rng.uniform(-2200, -600)
    m = int(L * SR)
    t = np.arange(m) / SR
    vib = (40 if kind != 'whistle' else 6) * np.sin(2 * np.pi * rng.uniform(25, 70) * t)
    f = f0 + sweep * t / L + vib
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.sin(np.pi * t / L) ** 1.5
    return (np.sin(ph) + 0.18 * np.sin(2 * ph)) * env


def bird_call():
    kind = rng.choice(['trill', 'whistle', 'chirp'], p=[0.35, 0.25, 0.4])
    reps = {'trill': rng.integers(8, 22), 'whistle': rng.integers(1, 4), 'chirp': rng.integers(2, 7)}[kind]
    gap = {'trill': 0.045, 'whistle': 0.12, 'chirp': 0.09}[kind]
    parts = []
    for i in range(reps):
        s = bird_syllable(kind) * (1 - 0.3 * i / max(reps, 1))
        parts.append(s)
        parts.append(np.zeros(int(SR * gap * rng.uniform(0.7, 1.3))))
    call = np.concatenate(parts)
    # distancia: algo de eco temprano y pérdida de agudos
    dist = rng.uniform(0.2, 1.0)
    out = call.copy()
    for d, g in [(0.031, 0.35), (0.067, 0.22), (0.11, 0.12)]:
        k = int(d * SR)
        out = np.concatenate([out, np.zeros(k)])
        out[k:] += np.concatenate([call, np.zeros(len(out) - k - len(call))]) * g * dist
    return out * (0.06 + 0.12 * (1 - dist))


def gen_birds(secs=90):
    n = SR * secs
    bed = stereo_pair(lambda: spectral_noise(n, mul(hp(80, 2), lp(900, 2), lambda f: f ** -0.5)))
    x = norm_rms(bed, -36) * slow_lfo(n, 0.1, 0.6, 1.0)[:, None]
    calls = np.zeros((n, 2))
    pos = 0
    while pos < n:
        c = bird_call()
        add_circ(calls, pan(c, rng.uniform(-0.85, 0.85)), pos)
        pos += int(SR * rng.uniform(0.6, 2.4))
    return norm_rms(x + filt(calls.T, lp(8500, 2)).T, -24)


def gen_crickets(secs=60):
    n = SR * secs
    bed = stereo_pair(lambda: spectral_noise(n, mul(hp(60, 2), lp(600, 2), lambda f: f ** -0.6)))
    x = norm_rms(bed, -34)
    t_all = np.arange(n) / SR
    for _ in range(5):
        fc = rng.uniform(4200, 5200)
        period = rng.uniform(0.45, 0.9)
        pulses = rng.integers(3, 5)
        p = rng.uniform(-0.9, 0.9)
        amp = rng.uniform(0.01, 0.03)
        # envolvente: grupos de pulsos (chirrido) que se repiten con periodo fijo y entero en el bucle
        reps = int(round(secs / period)); period = secs / reps
        ph = (t_all % period)
        env = np.zeros(n)
        for k in range(pulses):
            c = 0.03 + k * 0.034
            env += np.exp(-((ph - c) / 0.008) ** 2)
        tone = np.sin(2 * np.pi * fc * t_all + 2 * np.sin(2 * np.pi * 30 * t_all))
        x += pan(tone * env * amp, p)
    return norm_rms(x, -26)


GENERATORS = {
    'pomodoro-ruido-azul': gen_blue_reference,
    'lluvia': gen_rain, 'agua': gen_water, 'olas': gen_waves, 'viento': gen_wind,
    'fuego': gen_fire, 'pajaros': gen_birds, 'grillos': gen_crickets,
}
NOISES = {'ruido-blanco', 'ruido-rosa', 'ruido-marron', 'ruido-rojo-profundo'}
# El ruido de referencia cae en vertical a partir de ~700 Hz. El codificador AAC añade ruido de
# cuantización justo en esa caída (+5 dB a 1 kHz, +13 dB por encima), así que este sonido va en
# FLAC sin pérdidas dentro del .mp4: coincide con el original en todo el espectro (2,2 MB).
ENCODER_ARGS = {'pomodoro-ruido-azul': ('-c:a', 'flac', '-compression_level', '12', '-strict', '-2')}


def main():
    global rng
    out, ff = sys.argv[1], sys.argv[2]
    only = set(sys.argv[3:])
    os.makedirs(out, exist_ok=True)
    if not only or only & NOISES:
        rng = np.random.default_rng(20261116)
        gen_noises(out, ff)
    for name, gen in GENERATORS.items():
        if only and name not in only:
            continue
        rng = np.random.default_rng(zlib.crc32(name.encode()))
        x = gen()
        write(f'{out}/{name}', x, ff, ENCODER_ARGS.get(name, ()))
        if name in ENCODER_ARGS:
            # copia AAC por si un reproductor antiguo no decodifica FLAC dentro de MP4
            write(f'{out}/{name}-aac', x, ff)


if __name__ == '__main__':
    main()

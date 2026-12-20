"""Build the first-person reload foley bank (public/assets/audio/foley/reload/).

Usage: python3 tools/reload_foley.py <FreeFirearmsSFXLibrary/Master Tracks> <rpg_sound_pack inventory dir> [out_dir]

Sources: The Free Firearm Sound Library master tracks (CC0) for every mechanical event, and the cloth takes of
artisticdude's "RPG Sound Pack" (OpenGameArt, CC0) for the magazine pouch. Each take is cut so its main transient
(magazine seat, bolt slam, slide drop, ...) lands exactly PRE[event] seconds into the file: the game schedules a
cue at <visual event> - PRE (src/game/weapons/ReloadCues.js). Processing: rumble high-pass, low body and 3 kHz
presence lift, 450 Hz cut, parallel tanh saturation, a pitch-dropping sine "thunk" and a short modal ring on the
heavy impacts, then a look-ahead limiter that levels every take to a target 50 ms RMS under a -1.5 dBFS ceiling.
Writes mono 48 kHz Vorbis q5 and manifest.json (hit offset, peak and 50 ms RMS of each file).
Needs numpy, scipy and ffmpeg.
"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, lfilter
from scipy.ndimage import minimum_filter1d

SR = 48000
FF, CLOTH = sys.argv[1], sys.argv[2]
OUT = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), '../public/assets/audio/foley/reload')

# Seconds from the start of each file to its main transient. Mirror of PRE in src/game/weapons/ReloadCues.js.
PRE = {'out': 0.20, 'pouch': 0.10, 'tap': 0.03, 'seat': 0.09, 'rack_back': 0.16, 'rack_fwd': 0.03, 'release': 0.06,
       'slide': 0.04, 'shell': 0.10, 'pump_back': 0.12, 'pump_fwd': 0.06, 'bolt_up': 0.04, 'bolt_back': 0.10,
       'bolt_fwd': 0.10, 'bolt_down': 0.03}
# Pistol magazines drop on a single click, early in a short reload: their files start closer to it.
PRE_FAM = {'pistol': {'out': 0.06}, 'm1911': {'out': 0.06}}
# Length after the transient, target 50 ms RMS (dBFS) and the heavy-impact layers (thunk, ring) per event.
POST = {'out': .32, 'pouch': .30, 'tap': .12, 'seat': .30, 'rack_back': .16, 'rack_fwd': .30, 'release': .32,
        'slide': .28, 'shell': .22, 'pump_back': .22, 'pump_fwd': .30, 'bolt_up': .14, 'bolt_back': .18,
        'bolt_fwd': .26, 'bolt_down': .16}
RMS = {'out': -13.5, 'pouch': -17, 'tap': -15, 'seat': -11.5, 'rack_back': -13.5, 'rack_fwd': -11.5, 'release': -11.5,
       'slide': -12, 'shell': -13.5, 'pump_back': -13, 'pump_fwd': -11.5, 'bolt_up': -15, 'bolt_back': -13.5,
       'bolt_fwd': -12, 'bolt_down': -14}
HEAVY = {'seat': (1.0, 1.0), 'rack_fwd': (1.0, 0.8), 'release': (1.0, 0.8), 'slide': (0.75, 0.9), 'pump_fwd': (0.9, 0.6),
         'bolt_fwd': (0.8, 0.7), 'out': (0.35, 0.3), 'tap': (0.3, 0.4), 'pump_back': (0.45, 0.3), 'rack_back': (0.4, 0.3),
         'shell': (0.25, 0.4), 'bolt_down': (0.4, 0.5), 'bolt_back': (0.35, 0.3)}

AR, AK, PPQ, M1911 = 'AR-15', 'AK-47', 'Walther PPQ', '1911'
NOVA, TIK, SAV, CG, SKS = 'Nova', 'Tikka', 'Savage 10 .300 Blackout', 'Carl Gustav M45_Swedish K', 'SKS'
# (take, time of its main transient in the master track). One take may serve several variants at different pitches.
SRC = {
    'ar_out': [(AR + '/D_5', 1.396), (AR + '/D_3', 1.622), (AR + '/D_3', 4.006)],
    'ar_tap': [(AR + '/D_4', 0.958), (AR + '/D_2', 1.983), (AR + '/D_2', 7.826)],
    'ar_seat': [(AR + '/D_4', 1.288), (AR + '/D_2', 2.055), (AR + '/D_2', 8.085)],
    'ar_release': [(AR + '/D_11', 0.425), (AR + '/D_13', 0.391), (AR + '/D_13', 1.243)],
    'ak_out': [(AK + '/C_11', 0.301)] * 3,
    'ak_tap': [(AK + '/C_10', 0.223)] * 3,
    'ak_seat': [(AK + '/C_10', 0.309)] * 3,
    'ak_rack_back': [(AK + '/C_12', 0.362), (AK + '/C_12', 1.055), (AK + '/C_14', 0.374)],
    'ak_rack_fwd': [(AK + '/C_13', 0.217), (AK + '/C_14', 0.567), (AK + '/C_14', 1.513)],
    'scar_rack_back': [(SKS + '/U_3', 0.601), (AR + '/D_9', 0.536), (SKS + '/U_5', 1.191)],
    'scar_rack_fwd': [(SKS + '/U_4', 1.774), (AR + '/D_8', 0.778), (SKS + '/U_5', 1.323)],
    'smg_out': [(CG + '/G_9', 0.470), (CG + '/G_9', 1.218), (CG + '/G_9', 0.470)],
    'smg_tap': [(CG + '/G_8', 0.379), (CG + '/G_8', 1.751), (CG + '/G_8', 0.379)],
    'smg_seat': [(CG + '/G_8', 0.526), (CG + '/G_8', 1.893), (CG + '/G_8', 0.526)],
    'smg_rack_back': [(CG + '/G_10', 0.286), (CG + '/G_10', 1.046), (CG + '/G_2', 0.942)],
    'smg_rack_fwd': [(SKS + '/U_2', 0.818), (SKS + '/U_2', 3.324), (SKS + '/U_4', 1.774)],
    'bolt_out': [(TIK + '/W_5', 1.092), (TIK + '/W_3', 0.929), (TIK + '/W_5', 1.092)],
    'bolt_tap': [(TIK + '/W_4', 1.024), (TIK + '/W_2', 0.977), (TIK + '/W_4', 1.024)],
    'bolt_seat': [(TIK + '/W_4', 1.217), (TIK + '/W_2', 1.082), (TIK + '/W_4', 1.217)],
    'bolt_bolt_up': [(TIK + '/W_6', 1.050), (TIK + '/W_6', 4.356), (TIK + '/W_16', 0.431)],
    'bolt_bolt_back': [(TIK + '/W_9', 0.439), (TIK + '/W_9', 2.210), (TIK + '/W_16', 0.709)],
    'bolt_bolt_fwd': [(TIK + '/W_12', 0.661), (TIK + '/W_12', 2.571), (TIK + '/W_16', 1.001)],
    'bolt_bolt_down': [(SAV + '/T_6', 0.914), (SAV + '/T_6', 2.771), (TIK + '/W_16', 1.180)],
    'awm_bolt_up': [(SAV + '/T_1', 0.800), (SAV + '/T_1', 0.800), (TIK + '/W_6', 4.356)],
    'awm_bolt_back': [(SAV + '/T_3', 0.806), (SAV + '/T_2', 1.765), (SAV + '/T_2', 3.143)],
    'awm_bolt_fwd': [(SAV + '/T_5', 0.625), (SAV + '/T_4', 0.546), (SAV + '/T_5', 0.625)],
    'awm_bolt_down': [(SAV + '/T_6', 0.914), (SAV + '/T_6', 2.771), (SAV + '/T_6', 0.914)],
    'pistol_out': [(PPQ + '/X_5', 1.367), (PPQ + '/X_5', 3.638), (PPQ + '/X_3', 0.825)],
    'pistol_seat': [(PPQ + '/X_4', 0.930), (PPQ + '/X_4', 3.048), (PPQ + '/X_2', 0.763)],
    'pistol_slide': [(PPQ + '/X_16', 0.922), (PPQ + '/X_17', 1.174), (PPQ + '/X_15', 0.681)],
    'm1911_out': [(M1911 + '/A_5', 0.206), (M1911 + '/A_3', 1.155), (M1911 + '/A_5', 0.206)],
    'm1911_seat': [(M1911 + '/A_4', 0.934), (M1911 + '/A_4', 2.996), (M1911 + '/A_2', 0.978)],
    'm1911_slide': [(M1911 + '/A_15', 0.987), (M1911 + '/A_17', 0.928), (M1911 + '/A_16', 0.858)],
    'sg_shell': [(NOVA + '/O_3', 1.552), (NOVA + '/O_3', 6.978), (NOVA + '/O_3', 11.780)],
    'sg_pump_back': [(NOVA + '/O_4', 1.129), (NOVA + '/O_0', 1.465), (NOVA + '/O_0', 3.880)],
    'sg_pump_fwd': [(NOVA + '/O_5', 1.208), (NOVA + '/O_1', 1.583), (NOVA + '/O_5', 1.208)],
}
# Families built from another family's takes: (source family, pitch, low-end gain, presence gain dB).
DERIVED = {'scar': ('ar', 0.95, 1.25, -1.5), 'rpk': ('ak', 0.88, 1.5, -1.0), 'vss': ('ak', 1.07, 0.8, 0.5),
           'awm': ('bolt', 0.93, 1.3, -1.0)}
DERIVED_EVENTS = {'scar': ['out', 'tap', 'seat'], 'rpk': ['out', 'tap', 'seat', 'rack_back', 'rack_fwd'],
                  'vss': ['out', 'tap', 'seat'], 'awm': ['out', 'tap', 'seat']}
# Per-family tone: (thunk start / end Hz, modal ring frequencies Hz, presence gain dB).
TONE = {'ar': (130, 52, (1450, 2650, 4100), 3.0), 'ak': (115, 48, (1150, 2150, 3500), 2.5),
        'scar': (120, 50, (1300, 2450, 3900), 2.0), 'rpk': (100, 42, (1000, 1900, 3100), 2.0),
        'vss': (135, 55, (1500, 2800, 4300), 3.0), 'smg': (140, 58, (1650, 2900, 4500), 3.0),
        'bolt': (110, 46, (1100, 2050, 3400), 2.5), 'awm': (95, 40, (950, 1800, 3000), 2.0),
        'pistol': (150, 60, (1900, 3300, 5200), 3.5), 'm1911': (135, 55, (1600, 2900, 4600), 3.0),
        'sg': (105, 45, (1050, 2000, 3300), 2.5)}
VAR_PITCH = (1.0, 0.965, 1.035)  # a take reused for several variants is re-pitched


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


_cache = {}
def master(name):
    if name not in _cache: _cache[name] = load(os.path.join(FF, name + '.wav'))
    return _cache[name]


def resample(x, rate):
    """Play x back `rate` times faster (pitch up), linear interpolation."""
    if abs(rate - 1) < 1e-6: return x
    n = int(len(x) / rate)
    return np.interp(np.arange(n) * rate, np.arange(len(x)), x)


def peq(x, f, g_db, q):
    a = 10 ** (g_db / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q)
    b = [1 + al * a, -2 * np.cos(w), 1 - al * a]; d = [1 + al / a, -2 * np.cos(w), 1 - al / a]
    return lfilter(np.array(b) / d[0], np.array(d) / d[0], x)


def shelf(x, f, g_db, high=True):
    a = 10 ** (g_db / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / 2 * np.sqrt(2); c = np.cos(w); s = 2 * np.sqrt(a) * al
    if high:
        b = [a * ((a + 1) + (a - 1) * c + s), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - s)]
        d = [(a + 1) - (a - 1) * c + s, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - s]
    else:
        b = [a * ((a + 1) - (a - 1) * c + s), 2 * a * ((a - 1) - (a + 1) * c), a * ((a + 1) - (a - 1) * c - s)]
        d = [(a + 1) + (a - 1) * c + s, -2 * ((a - 1) + (a + 1) * c), (a + 1) + (a - 1) * c - s]
    return lfilter(np.array(b) / d[0], np.array(d) / d[0], x)


def thunk(n, at, f0, f1, amp):
    t = np.arange(n - at) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.025)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.032) * (1 - np.exp(-t / 0.0007))
    # A short low-passed noise knock gives the sine its contact.
    k = sosfilt(butter(2, 320, 'low', fs=SR, output='sos'), np.random.default_rng(at).standard_normal(len(t))) * np.exp(-t / 0.008)
    out = np.zeros(n); out[at:] = amp * (s + 0.6 * k / (np.abs(k).max() + 1e-9))
    return out


def ring(x, at, freqs, amp):
    """Modal ring excited by the first 4 ms of the transient: a little metallic body under the click."""
    exc = x[max(0, at - 24):at + 192].copy()
    t = np.arange(int(0.12 * SR)) / SR
    ir = sum(np.sin(2 * np.pi * f * t) * np.exp(-t / (0.035 * 1200 / f)) for f in freqs)
    y = np.convolve(exc, ir)[:len(x) - max(0, at - 24)]
    out = np.zeros(len(x)); out[max(0, at - 24):max(0, at - 24) + len(y)] = y
    return amp * out / (np.abs(out).max() + 1e-9)


def limit(x, ceiling):
    g = np.minimum(1, ceiling / np.maximum(np.abs(x), 1e-12))
    g = minimum_filter1d(g, size=int(0.003 * SR) | 1)  # 1.5 ms look-ahead
    rel = np.exp(-1 / (0.05 * SR)); out = np.empty_like(g); v = 1.0
    for i, gi in enumerate(g):
        v = gi if gi < v else gi + (v - gi) * rel
        out[i] = v
    return np.clip(x * out, -ceiling, ceiling)


def rms50(x):
    p = np.convolve(x * x, np.ones(int(0.05 * SR)) / int(0.05 * SR), 'valid')
    return 10 * np.log10(p.max() + 1e-12)


def build(fam, event, src, idx, pitch=1.0, low=1.0, pres=0.0):
    take, hit = src
    pre, post = pre_of(fam, event), POST[event]
    x = master(take)
    a = int((hit - (pre + 0.002) * pitch) * SR); b = int((hit + post * pitch) * SR)
    seg = x[max(0, a):b]
    if a < 0: seg = np.concatenate([np.zeros(-a), seg])
    seg = resample(seg, pitch)
    at = int(pre * SR)
    # Exact hit: the envelope peak of the transient near `at`.
    e = np.abs(seg[at - int(0.003 * SR):at + int(0.004 * SR)])
    at = at - int(0.003 * SR) + int(np.argmax(e))
    shift = at - int(pre * SR)
    if shift > 0: seg = seg[shift:]
    elif shift < 0: seg = np.concatenate([np.zeros(-shift), seg])
    at = int(pre * SR)
    f0, f1, modes, presence = TONE[fam]
    y = sosfilt(butter(2, 45, 'high', fs=SR, output='sos'), seg)
    y = shelf(y, 150, 3.0 * low, high=False)
    y = peq(y, 450, -3.0, 1.2)
    y = peq(y, 3200, presence + pres, 0.8)
    y = shelf(y, 9000, 1.5, high=True)
    pk = np.abs(y).max() + 1e-12
    y = y / pk
    y = y + 0.45 * np.tanh(4 * y) / np.tanh(4)  # parallel crunch
    th, rg = HEAVY.get(event, (0, 0))
    if th: y = y + thunk(len(y), max(0, at - int(0.001 * SR)), f0 / pitch ** 0.5, f1, 0.5 * th * low)
    if rg: y = y + ring(y, at, modes, 0.12 * rg)
    # Fades: 2 ms in, the last 30 % out.
    fi = int(0.002 * SR); y[:fi] *= np.linspace(0, 1, fi)
    fo = int(len(y) * 0.3); y[-fo:] *= np.linspace(1, 0, fo) ** 1.5
    # Level: push towards the target RMS without more than 8 dB of limiting.
    ceiling = 10 ** (-1.5 / 20)
    y = y / np.abs(y).max() * ceiling
    for _ in range(12):
        r = rms50(limit(y, ceiling))
        if r >= RMS[event] - 0.2: break
        gain = min(10 ** ((RMS[event] - r) / 20), 1.6)
        if np.abs(y).max() * gain > ceiling * 10 ** (8 / 20): gain = ceiling * 10 ** (8 / 20) / np.abs(y).max()
        if gain <= 1.001: break
        y = y * gain
    y = limit(y, ceiling)
    if rms50(y) > RMS[event] + 0.2: y *= 10 ** ((RMS[event] - rms50(y)) / 20)
    return align(y, pre)


def pre_of(fam, event):
    return PRE_FAM.get(fam, {}).get(event, PRE[event])


def hit_of(y, pre):
    """The main transient: the largest 0.5 ms envelope peak within 20 ms of the nominal hit."""
    w = int(0.0005 * SR); e = np.convolve(np.abs(y), np.ones(w) / w, 'same')
    at = int(pre * SR); lo = max(0, at - int(0.02 * SR)); hi = at + int(0.02 * SR)
    return lo + int(np.argmax(e[lo:hi]))


def align(y, pre):
    """Shift so the measured transient sits exactly `pre` seconds in."""
    d = hit_of(y, pre) - int(pre * SR)
    if d > 0: y = np.concatenate([y[d:], np.zeros(d)])
    elif d < 0: y = np.concatenate([np.zeros(-d), y[:d]])
    fi = int(0.002 * SR); y[:fi] *= np.linspace(0, 1, fi)
    return y


def cloth_bank():
    out = []
    for f, start in (('cloth.wav', 0.02), ('cloth-heavy.wav', 0.03), ('cloth.wav', 0.11)):
        x = load(os.path.join(CLOTH, f))
        a = int(start * SR); seg = x[a:a + int(0.42 * SR)]
        seg = np.concatenate([np.zeros(int(0.002 * SR)), seg])
        y = sosfilt(butter(2, 120, 'high', fs=SR, output='sos'), seg)
        y = sosfilt(butter(2, 7000, 'low', fs=SR, output='sos'), y)
        y = shelf(y, 300, 2.0, high=False)
        y = y / (np.abs(y).max() + 1e-9)
        y = np.tanh(1.5 * y) / np.tanh(1.5)
        e = np.abs(y[:int(0.25 * SR)]); hit = int(np.argmax(np.convolve(e, np.ones(48) / 48, 'same')))
        pre = int(PRE['pouch'] * SR)
        y = np.concatenate([np.zeros(max(0, pre - hit)), y[max(0, hit - pre):]])[:int((PRE['pouch'] + POST['pouch']) * SR)]
        fo = int(len(y) * 0.3); y[-fo:] *= np.linspace(1, 0, fo) ** 1.5
        fi = int(0.004 * SR); y[:fi] *= np.linspace(0, 1, fi)
        y = y / np.abs(y).max() * 10 ** (-1.5 / 20)
        y *= min(1, 10 ** ((RMS['pouch'] - rms50(y)) / 20))
        out.append(align(y, PRE['pouch']))
    return out


def write(path, y):
    # Vorbis can overshoot the sample ceiling: re-encode quieter until the decoded file peaks at or under -1 dBFS.
    for _ in range(6):
        encode(path, y)
        pk = np.abs(load(path)).max()
        if pk <= 10 ** (-1 / 20): return
        y = y * 10 ** (-1 / 20) / pk * 0.98


def encode(path, y):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f64le', '-ac', '1', '-ar', str(SR), '-i', '-', '-c:a', 'libvorbis',
                    '-q:a', '5', path], input=y.astype(np.float64).tobytes(), check=True)


def decoded(path):
    return load(path)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    manifest = {'pre': PRE, 'preFamily': PRE_FAM, 'files': {}}
    jobs = []
    for key, takes in SRC.items():
        fam, event = key.split('_', 1)
        for i, src in enumerate(takes):
            pitch = VAR_PITCH[i] if takes.count(src) > 1 and takes.index(src) != i else 1.0
            jobs.append((fam, event, src, i, pitch, 1.0, 0.0))
            if fam in [s for s, *_ in DERIVED.values()]:
                for d, (base, p, low, pres) in DERIVED.items():
                    if base == fam and event in DERIVED_EVENTS[d]:
                        jobs.append((d, event, src, i, pitch * p * (1 + 0.02 * (i - 1)), low, pres))
    for fam, event, src, i, pitch, low, pres in jobs:
        y = build(fam, event, src, i, pitch, low, pres)
        name = f'{fam}_{event}_{i}'
        write(os.path.join(OUT, name + '.ogg'), y)
    for i, y in enumerate(cloth_bank()):
        write(os.path.join(OUT, f'pouch_{i}.ogg'), y)
    # Measure what the game will decode.
    for f in sorted(os.listdir(OUT)):
        if not f.endswith('.ogg'): continue
        y = decoded(os.path.join(OUT, f))
        fam, event = ('', 'pouch') if f.startswith('pouch') else f[:-6].split('_', 1)
        manifest['files'][f[:-4]] = {'dur': round(len(y) / SR, 4), 'peak': round(20 * np.log10(np.abs(y).max()), 2),
                                     'rms50': round(rms50(y), 2), 'hit': round(hit_of(y, pre_of(fam, event)) / SR, 4)}
        print(f, manifest['files'][f[:-4]])
    with open(os.path.join(OUT, 'manifest.json'), 'w') as fh:
        json.dump(manifest, fh, indent=1, sort_keys=True)

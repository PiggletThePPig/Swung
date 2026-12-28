// Synthesized sound effects & subtle crossfading realm music – no external files needed.
import { createMusicEngine } from './music.js';

let ctx = null, master = null, noiseBuf = null, velvetBuf = null;
let windNodes = null;
let musicEngine = null;
const activeHonks = new Map();
let lastWindSpeed = 0, surgeEnv = 0;
let volume = 0.7, musicVol = 0.55;

// Build a long, seamless 6-second STEREO pink-velvet air buffer (natural -3.5 dB/oct open-sky breeze, zero static hiss!)
export function buildVelvetAirBuffer(audioCtx) {
  const sr = audioCtx.sampleRate;
  const len = Math.floor(sr * 6);
  const xfade = Math.floor(sr * 0.5);
  const buf = audioCtx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(len + xfade);
    // Paul Kellet pink noise + tiny gentle high-smoothing so it sounds like real silky rushing air
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, smooth = 0;
    let peak = 1e-4;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.14;
      b6 = w * 0.115926;
      // Gentle one-pole silk filter tames gritty ultra-highs while preserving crisp, fresh open-sky air
      smooth = smooth * 0.52 + pink * 0.48;
      raw[i] = smooth;
      const a = Math.abs(smooth);
      if (a > peak) peak = a;
    }
    const out = buf.getChannelData(ch);
    const norm = 0.86 / peak;
    for (let i = 0; i < len; i++) out[i] = raw[i] * norm;
    // Equal-power crossfade tail into head so loop wrap is 100% seamless & click-free
    for (let i = 0; i < xfade; i++) {
      const u = i / xfade;
      out[i] = out[i] * Math.sin(u * Math.PI * 0.5) + raw[len + i] * norm * Math.cos(u * Math.PI * 0.5);
    }
  }
  return buf;
}

export function buildWindGraph(audioCtx, dest, sharedAirBuf = null) {
  const airBuf = sharedAirBuf || buildVelvetAirBuffer(audioCtx);
  const airSrc = audioCtx.createBufferSource();
  airSrc.buffer = airBuf;
  airSrc.loop = true;

  // Clean high-pass cuts muddy sub-bass rumble so headphones/phones stay crisp & breathable
  const hp = audioCtx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 95;
  hp.Q.value = 0.55;
  airSrc.connect(hp);

  // Layer 1: Wide, silky open-sky airflow (gentle lowpass sweeps 240 Hz -> 1,080 Hz with speed)
  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 240;
  lp.Q.value = 0.55;

  // Subtle breathing air body modulation (gentle organic movement so air feels alive, never flat)
  const body = audioCtx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 420;
  body.Q.value = 0.65;
  body.gain.value = 3.2;

  const breathLfo = audioCtx.createOscillator();
  const breathDepth = audioCtx.createGain();
  breathLfo.type = 'sine';
  breathLfo.frequency.value = 0.29;
  breathDepth.gain.value = 75;
  breathLfo.connect(breathDepth);
  breathDepth.connect(body.frequency);

  const airGain = audioCtx.createGain();
  airGain.gain.value = 0;

  hp.connect(lp);
  lp.connect(body);
  body.connect(airGain);
  airGain.connect(dest);

  // Layer 2: Silky swing-whip gust (soft warm mid-air rush that blooms on fast acceleration arcs!)
  const gustFilter = audioCtx.createBiquadFilter();
  gustFilter.type = 'bandpass';
  gustFilter.frequency.value = 460;
  gustFilter.Q.value = 0.62;
  const gustGain = audioCtx.createGain();
  gustGain.gain.value = 0;
  hp.connect(gustFilter);
  gustFilter.connect(gustGain);
  gustGain.connect(dest);

  // Layer 3: Ultra-delicate sunlit "wind-harp" harmonic sheen buried gently inside the air at high speed
  // (never an organ drone — just a whisper-soft uplifting sparkle above 42 m/s!)
  const sheenFilter = audioCtx.createBiquadFilter();
  sheenFilter.type = 'bandpass';
  sheenFilter.frequency.value = 560;
  sheenFilter.Q.value = 1.2;
  const sheenGain = audioCtx.createGain();
  sheenGain.gain.value = 0;
  sheenFilter.connect(sheenGain);
  sheenGain.connect(dest);

  const sheenFreqs = [392.0, 587.33]; // gentle open fifth (G4 + D5), whisper-soft
  const sheenPans = [-0.45, 0.45];
  const sheenOscs = sheenFreqs.map((fq, i) => {
    const o = audioCtx.createOscillator();
    o.type = 'sine';
    o.frequency.value = fq;
    const vg = audioCtx.createGain();
    vg.gain.value = i === 0 ? 0.55 : 0.45;
    if (audioCtx.createStereoPanner) {
      const p = audioCtx.createStereoPanner();
      p.pan.value = sheenPans[i];
      o.connect(vg); vg.connect(p); p.connect(sheenFilter);
    } else {
      o.connect(vg); vg.connect(sheenFilter);
    }
    o.start();
    return { osc: o, base: fq };
  });

  airSrc.start();
  breathLfo.start();

  return { lp, body, airGain, gustFilter, gustGain, sheenFilter, sheenGain, sheenOscs };
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  // Crisp short white noise buffer for snappy impact/splat/explosion transients only
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  velvetBuf = buildVelvetAirBuffer(ctx);
  windNodes = buildWindGraph(ctx, master, velvetBuf);
  musicEngine = createMusicEngine(ctx, master);
  musicEngine.setLevel(musicVol);
}

// Synthesizes a realistic, silky stereo Doppler flyby swoosh ("fshh-WHOOO-ooowwsh")
// Exported so audio preview tests can render & listen-verify it offline too!
export function playDopplerSwoosh(audioCtx, dest, airBuf, {
  relSpeed = 48, panStart = -0.75, panEnd = 0.75, closeness = 0.85, vol = 1, startTime = null,
} = {}) {
  if (!audioCtx || !dest || !airBuf) return;
  const t0 = startTime !== null ? startTime : audioCtx.currentTime;
  const sp = Math.max(0, Math.min(1, (relSpeed - 18) / 68));
  const cl = Math.max(0.15, Math.min(1, closeness));
  const dur = 0.84 - sp * 0.26; // 0.84s moderate flyby -> 0.58s supersonic whip-by
  const tPass = t0 + dur * 0.44;
  const tEnd = t0 + dur;

  // Stereo directional sweep from approach side -> exit side
  let bus = dest;
  if (audioCtx.createStereoPanner) {
    const pan = audioCtx.createStereoPanner();
    const p0 = Math.max(-0.92, Math.min(0.92, panStart));
    const p1 = Math.max(-0.92, Math.min(0.92, panEnd));
    pan.pan.setValueAtTime(p0, t0);
    pan.pan.linearRampToValueAtTime(p1, tEnd);
    pan.connect(dest);
    bus = pan;
  }

  // Layer 1: Silky rushing pink-velvet air with classic high -> low Doppler filter sweep
  const src = audioCtx.createBufferSource();
  src.buffer = airBuf;
  src.loop = true;

  const hp = audioCtx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 115;

  const bp = audioCtx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.45;
  const fHigh = 860 + sp * 680;
  const fMid = 440 + sp * 210;
  const fLow = 155 + sp * 65;
  bp.frequency.setValueAtTime(fHigh, t0);
  bp.frequency.exponentialRampToValueAtTime(fMid, tPass);
  bp.frequency.exponentialRampToValueAtTime(fLow, tEnd);

  const airG = audioCtx.createGain();
  const airPeak = Math.max(0.01, (0.30 + sp * 0.36) * cl * vol);
  airG.gain.setValueAtTime(0.0001, t0);
  airG.gain.exponentialRampToValueAtTime(airPeak, tPass);
  airG.gain.exponentialRampToValueAtTime(0.0001, tEnd);

  src.connect(hp); hp.connect(bp); bp.connect(airG); airG.connect(bus);
  src.start(t0, Math.random() * 4.5);
  src.stop(tEnd + 0.06);

  // Layer 2: Soft hollow aerodynamic Doppler pitch glide (gentle wind-whistle drop right across tPass!)
  const osc = audioCtx.createOscillator();
  osc.type = 'triangle';
  const f0 = 285 + sp * 215;
  const fPass = f0 * 0.84;
  const fTail = Math.max(75, f0 * (0.55 - sp * 0.08));
  osc.frequency.setValueAtTime(f0, t0);
  osc.frequency.exponentialRampToValueAtTime(fPass, tPass);
  osc.frequency.exponentialRampToValueAtTime(fTail, tEnd);

  const oLP = audioCtx.createBiquadFilter();
  oLP.type = 'lowpass';
  oLP.frequency.setValueAtTime(920, t0);
  oLP.frequency.exponentialRampToValueAtTime(360, tEnd);

  const oG = audioCtx.createGain();
  const oPeak = Math.max(0.004, (0.048 + sp * 0.062) * cl * vol);
  oG.gain.setValueAtTime(0.0001, t0);
  oG.gain.exponentialRampToValueAtTime(oPeak, tPass);
  oG.gain.exponentialRampToValueAtTime(0.0001, tEnd);

  osc.connect(oLP); oLP.connect(oG); oG.connect(bus);
  osc.start(t0);
  osc.stop(tEnd + 0.06);
}

// Warm rising rocket launch countdown tick (3 -> 2 -> 1) + subtle turbine swell
export function playRocketCountdown(audioCtx, dest, airBuf, num = 3, vol = 1, startTime = null) {
  if (!audioCtx || !dest) return;
  const t = startTime !== null ? startTime : audioCtx.currentTime;
  const freqs = { 3: 440.0, 2: 554.37, 1: 659.25 };
  const f = freqs[num] || 440;

  // Crisp bright countdown chime (sine + soft triangle octave overtone)
  const o1 = audioCtx.createOscillator(), g1 = audioCtx.createGain();
  o1.type = 'triangle';
  o1.frequency.setValueAtTime(f, t);
  o1.frequency.exponentialRampToValueAtTime(f * 1.015, t + 0.16);
  g1.gain.setValueAtTime(0.0001, t);
  g1.gain.exponentialRampToValueAtTime(0.22 * vol, t + 0.014);
  g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
  o1.connect(g1); g1.connect(dest);
  o1.start(t); o1.stop(t + 0.28);

  const o2 = audioCtx.createOscillator(), g2 = audioCtx.createGain();
  o2.type = 'sine';
  o2.frequency.setValueAtTime(f * 2, t);
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(0.08 * vol, t + 0.01);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  o2.connect(g2); g2.connect(dest);
  o2.start(t); o2.stop(t + 0.18);

  // Subtle low engine turbine rev swell building toward blastoff
  const rev = audioCtx.createOscillator(), rf = audioCtx.createBiquadFilter(), rg = audioCtx.createGain();
  rev.type = 'sawtooth';
  const baseR = num === 1 ? 135 : (num === 2 ? 110 : 88);
  rev.frequency.setValueAtTime(baseR, t);
  rev.frequency.exponentialRampToValueAtTime(baseR * 1.45, t + 0.30);
  rf.type = 'lowpass';
  rf.frequency.value = 340;
  rg.gain.setValueAtTime(0.0001, t);
  rg.gain.exponentialRampToValueAtTime(0.11 * vol, t + 0.04);
  rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  rev.connect(rf); rf.connect(rg); rg.connect(dest);
  rev.start(t); rev.stop(t + 0.38);

  if (airBuf) {
    const src = audioCtx.createBufferSource();
    src.buffer = airBuf;
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'bandpass'; lp.frequency.value = 320 + (4 - num) * 90; lp.Q.value = 0.8;
    const ag = audioCtx.createGain();
    ag.gain.setValueAtTime(0.0001, t);
    ag.gain.exponentialRampToValueAtTime(0.14 * vol, t + 0.05);
    ag.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    src.connect(lp); lp.connect(ag); ag.connect(dest);
    src.start(t, Math.random() * 4.5); src.stop(t + 0.40);
  }
}

export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
export function setMusicVolume(v) {
  musicVol = Math.max(0, Math.min(1, Number(v) || 0));
  if (musicEngine) musicEngine.setLevel(musicVol);
}
export function updateMusic(z, dt, duck = 1.0, mode = 'endless') {
  if (!ctx || !musicEngine || ctx.state !== 'running') return;
  musicEngine.update(z, dt, { duck, mode });
}

export function applyWindParams(nodes, speed, t, surge = 0) {
  const s = Math.min(1, Math.max(0, (speed - 14) / 76));
  const smooth = s * s * (3 - 2 * s); // silky S-curve ramp

  // Layer 1: Fresh, lush open-sky airflow (opens smoothly 240 Hz -> 1,080 Hz, zero harsh static)
  nodes.airGain.gain.setTargetAtTime(smooth * 0.30 + surge * 0.07, t, 0.13);
  nodes.lp.frequency.setTargetAtTime(240 + smooth * 840 + surge * 220, t, 0.14);
  nodes.body.frequency.setTargetAtTime(340 + smooth * 340 + surge * 120, t, 0.16);

  // Layer 2: Soft swing-whip acceleration gust (adds gratifying silk swoosh when whipping through an arc!)
  nodes.gustGain.gain.setTargetAtTime(surge * (0.09 + smooth * 0.105), t, 0.10);
  nodes.gustFilter.frequency.setTargetAtTime(420 + smooth * 380 + surge * 220, t, 0.12);

  // Layer 3: Whisper-soft sunlit air sheen only when truly flying forward (>42 m/s -> peaks at 90 m/s)
  const f = Math.min(1, Math.max(0, (speed - 42) / 48));
  const fSmooth = f * f * (3 - 2 * f);
  nodes.sheenGain.gain.setTargetAtTime(fSmooth * 0.012 + surge * f * 0.006, t, 0.24);
  nodes.sheenFilter.frequency.setTargetAtTime(480 + fSmooth * 320, t, 0.22);
  const ratio = Math.pow(2, (fSmooth * 2.0) / 12);
  for (let i = 0; i < nodes.sheenOscs.length; i++) {
    nodes.sheenOscs[i].osc.frequency.setTargetAtTime(nodes.sheenOscs[i].base * ratio, t, 0.25);
  }
}

export function setWind(speed, dt = 0.016) {
  if (!ctx || !windNodes) return;
  const spd = Math.max(0, speed || 0);
  if (spd <= 0.5) {
    surgeEnv = 0;
    lastWindSpeed = 0;
  } else {
    const accel = dt > 1e-4 ? (spd - lastWindSpeed) / dt : 0;
    const targetSurge = accel > 14 ? Math.min(1, (accel - 14) / 42) : 0;
    surgeEnv += (targetSurge - surgeEnv) * Math.min(1, dt * (targetSurge > surgeEnv ? 7.5 : 3.4));
    lastWindSpeed = spd;
  }
  applyWindParams(windNodes, spd, ctx.currentTime, surgeEnv);
}

function tone(f0, f1, dur, type = 'sine', vol = 0.3, delay = 0, vol3d = 1) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol * vol3d, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}

function noise(dur, freq = 1000, vol = 0.3, delay = 0, q = 1, vol3d = 1) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol * vol3d, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

export const sfx = {
  // Elastic stretchy arm shooting out
  shoot(v = 1) {
    tone(240, 680, 0.11, 'sine', 0.16, 0, v);
    tone(520, 260, 0.09, 'triangle', 0.09, 0.02, v);
    noise(0.07, 1600, 0.11, 0, 1.4, v);
  },
  // Stretchy hand smacking / splatting onto a surface
  attach(v = 1) {
    tone(190, 58, 0.13, 'sine', 0.38, 0, v);
    tone(320, 140, 0.07, 'triangle', 0.16, 0, v);
    noise(0.07, 900, 0.28, 0, 1.8, v);
  },
  // Arm popping loose & snapping back
  release(v = 1) {
    tone(420, 180, 0.08, 'sine', 0.14, 0, v);
    tone(190, 360, 0.07, 'triangle', 0.08, 0.04, v);
  },
  miss(v = 1) { tone(440, 180, 0.14, 'triangle', 0.09, 0, v); },
  yoink(v = 1) { tone(300, 1500, 0.32, 'sine', 0.28, 0, v); tone(310, 1520, 0.32, 'triangle', 0.1, 0, v); },
  yoinked(v = 1) { tone(1500, 260, 0.45, 'sine', 0.3, 0, v); },
  bonk(v = 1) { tone(260, 90, 0.18, 'triangle', 0.45, 0, v); tone(520, 180, 0.1, 'square', 0.08, 0, v); noise(0.06, 900, 0.25, 0, 1, v); },
  boing(v = 1) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.35);
    lfo.frequency.value = 22; lg.gain.value = 40; lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.35 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g); g.connect(master); o.start(t); lfo.start(t); o.stop(t + 0.55); lfo.stop(t + 0.55);
  },
  honk(pitch = 1, v = 1) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; f.Q.value = 6;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 * v, t + 0.02);
    g.gain.setValueAtTime(0.25 * v, t + 0.22); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    f.connect(g); g.connect(master);
    for (const det of [0, 7, -5]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(330 * pitch + det, t); o.frequency.linearRampToValueAtTime(300 * pitch + det, t + 0.3);
      o.connect(f); o.start(t); o.stop(t + 0.35);
    }
  },
  // Holdable horn: sustains the bright brassy beginning note (330*pitch) while held, then droops & releases cleanly!
  honkStart(id = 'me', pitch = 1, v = 1) {
    if (!ctx) return;
    this.honkStop(id, true);
    const t = ctx.currentTime;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 1400; f.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.25 * v), t + 0.022);
    f.connect(g); g.connect(master);
    const oscs = [];
    for (const det of [0, 7, -5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(330 * pitch + det, t);
      o.connect(f);
      o.start(t);
      oscs.push({ o, det });
    }
    const safety = setTimeout(() => this.honkStop(id), 10000);
    activeHonks.set(id, { oscs, f, g, pitch, startT: t, safety });
  },
  honkSetVol(id, v) {
    const h = activeHonks.get(id);
    if (!h || !ctx) return;
    h.g.gain.setTargetAtTime(Math.max(0.001, 0.25 * v), ctx.currentTime, 0.06);
  },
  honkStop(id = 'me', immediate = false) {
    const h = activeHonks.get(id);
    if (!h) return;
    activeHonks.delete(id);
    clearTimeout(h.safety);
    if (!ctx) return;
    const now = ctx.currentTime;
    const relStart = immediate ? now : Math.max(now, h.startT + 0.14);
    const relDur = immediate ? 0.03 : 0.11;
    try {
      h.g.gain.cancelScheduledValues(relStart);
      h.g.gain.setValueAtTime(Math.max(0.001, h.g.gain.value || 0.2), relStart);
      h.g.gain.exponentialRampToValueAtTime(0.0001, relStart + relDur);
      for (const { o, det } of h.oscs) {
        o.frequency.cancelScheduledValues(relStart);
        o.frequency.setValueAtTime(330 * h.pitch + det, relStart);
        if (!immediate) o.frequency.linearRampToValueAtTime(300 * h.pitch + det, relStart + relDur);
        o.stop(relStart + relDur + 0.04);
      }
    } catch (e) { /* ignore already-stopped oscs */ }
  },
  stopAllHonks() {
    for (const id of [...activeHonks.keys()]) this.honkStop(id, true);
  },
  sadTrombone(v = 1) {
    const notes = [[392, 0.22], [370, 0.22], [349, 0.22], [330, 0.65]];
    let d = 0;
    for (const [fq, len] of notes) {
      if (!ctx) return;
      const t = ctx.currentTime + d;
      const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 900;
      o.frequency.setValueAtTime(fq * 0.6, t);
      if (len > 0.4) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 6; lg.gain.value = 6; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + len); }
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.03); g.gain.setValueAtTime(0.16 * v, t + len - 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + len + 0.05);
      d += len;
    }
  },
  milestone() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.16, i * 0.065)); },
  newBest() { [523, 659, 784, 1047, 1318].forEach((f, i) => tone(f, f * 1.01, 0.22, 'triangle', 0.18, i * 0.075)); },
  go() { tone(880, 880, 0.32, 'sine', 0.16); tone(1320, 1320, 0.32, 'triangle', 0.12); },
  join() { tone(600, 900, 0.12, 'triangle', 0.15); tone(900, 1200, 0.12, 'triangle', 0.15, 0.1); },
  leave() { tone(900, 600, 0.12, 'triangle', 0.15); tone(600, 400, 0.15, 'triangle', 0.15, 0.1); },
  click() { tone(760, 560, 0.05, 'sine', 0.08); },
  jump(v = 1) { tone(240, 560, 0.12, 'sine', 0.18, 0, v); },
  land(v = 1) { noise(0.08, 340, 0.25 * v, 0, 1); tone(140, 65, 0.09, 'sine', 0.18 * v); },
  rocketRev(v = 1) {
    tone(95, 220, 0.26, 'sawtooth', 0.16, 0, v);
    noise(0.24, 420, 0.24, 0, 0.9, v);
  },
  rocketCountdown(num = 3, v = 1) {
    if (!ctx || !master) return;
    playRocketCountdown(ctx, master, velvetBuf, num, v);
  },
  dopplerSwoosh(relSpeed, panStart = -0.7, panEnd = 0.7, closeness = 0.85, v = 1) {
    if (!ctx || !master || !velvetBuf) return;
    playDopplerSwoosh(ctx, master, velvetBuf, { relSpeed, panStart, panEnd, closeness, vol: v });
  },
  rocketLaunch(v = 1) {
    tone(75, 420, 0.55, 'sawtooth', 0.24, 0, v);
    tone(140, 680, 0.48, 'triangle', 0.18, 0.04, v);
    noise(0.85, 320, 0.42, 0, 0.6, v);
    noise(0.65, 1150, 0.26, 0.06, 1.0, v);
  },
  rocketWarn(pitch = 1, v = 1) {
    tone(660 * pitch, 820 * pitch, 0.09, 'square', 0.11, 0, v);
  },
  rocketExplode(v = 1) {
    tone(145, 28, 0.62, 'sawtooth', 0.34, 0, v);
    tone(92, 22, 0.72, 'sine', 0.38, 0, v);
    noise(0.75, 240, 0.52, 0, 0.5, v);
    noise(0.42, 950, 0.34, 0.03, 0.9, v);
  },
  hazardBounce(v = 1) {
    tone(320, 150, 0.10, 'sawtooth', 0.14, 0, v);
    noise(0.06, 1500, 0.14, 0, 1.8, v);
  },
  hazardHit(v = 1) {
    tone(260, 72, 0.24, 'sawtooth', 0.26, 0, v);
    tone(180, 52, 0.26, 'square', 0.12, 0.02, v);
    noise(0.18, 650, 0.30, 0, 0.9, v);
  },
  checkpoint(v = 1) {
    [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => tone(f, f * 1.01, 0.18, 'triangle', 0.16, i * 0.055, v));
  },
  challengeWin(v = 1) {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => tone(f, f * 1.01, 0.28, 'triangle', 0.19, i * 0.075, v));
  },
  tagSwap(iAmIt = false, v = 1) {
    if (iAmIt) {
      tone(520, 310, 0.16, 'sawtooth', 0.20, 0, v);
      tone(440, 260, 0.22, 'sawtooth', 0.22, 0.13, v);
    } else {
      tone(520, 880, 0.14, 'triangle', 0.20, 0, v);
      tone(780, 1180, 0.18, 'sine', 0.18, 0.10, v);
    }
  },
  hnsCrystal(v = 1) {
    [440, 554.37, 659.25, 880].forEach((f, i) => tone(f, f * 1.01, 0.24, 'sine', 0.16, i * 0.05, v));
  },
  hnsSeekStart(v = 1) {
    tone(185, 110, 0.45, 'sawtooth', 0.22, 0, v);
    tone(370, 220, 0.42, 'triangle', 0.16, 0.06, v);
  },
  hnsCaught(v = 1) {
    tone(660, 240, 0.28, 'sawtooth', 0.24, 0, v);
    tone(330, 165, 0.34, 'triangle', 0.22, 0.12, v);
    noise(0.14, 720, 0.26, 0, 1.1, v);
  },
  achievementUnlock(v = 1) {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      tone(f, f * 1.015, 0.24, 'triangle', 0.18, i * 0.06, v);
      tone(f * 2, f * 2.01, 0.16, 'sine', 0.07, i * 0.06 + 0.02, v);
    });
  },
  locked(v = 1) {
    tone(210, 145, 0.09, 'triangle', 0.14, 0, v);
    tone(155, 115, 0.10, 'sine', 0.12, 0.055, v);
  },
  armBreak(v = 1) {
    // Crunchy comical rubber-snap + crisp pop when rocket yanks an island arm clean off!
    noise(0.065, 2200, 0.32, 0, 2.2, v);
    tone(520, 140, 0.11, 'sawtooth', 0.22, 0, v);
    tone(980, 320, 0.08, 'square', 0.14, 0.025, v);
    tone(240, 88, 0.15, 'triangle', 0.20, 0.05, v);
  },
  portalWarp(v = 1) {
    // Mystical resonant temple gong + shimmering ascending golden-pentatonic portal warp!
    tone(146.83, 144.5, 1.35, 'triangle', 0.28, 0, v);
    tone(293.66, 291.0, 1.10, 'sine', 0.18, 0.02, v);
    [440, 523.25, 659.25, 880, 1046.5, 1318.5].forEach((f, i) => {
      tone(f, f * 1.03, 0.42, 'sine', 0.14, 0.04 + i * 0.048, v);
    });
    noise(0.32, 1600, 0.16, 0.03, 1.4, v);
  },
};

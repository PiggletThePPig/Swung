import { BIOMES, getBiomeIndexForZ } from './biomes.js';

// =========================================================================
// Subtle, Atmospheric 7-Realm Background Music Engine with Seamless
// Spatial + Temporal Equal-Power Crossfading (zero external audio files!)
// =========================================================================

// Helper: MIDI note number -> frequency in Hz (69 = A4 = 440 Hz)
function mtof(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

// Generate a silky, warm 2.8-second stereo algorithmic hall reverb impulse response
function createReverbIR(audioCtx) {
  const sr = audioCtx.sampleRate;
  const dur = 2.8;
  const len = Math.floor(sr * dur);
  const buf = audioCtx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // Soft pre-delay swell (first 18ms) + smooth exponential hall decay
      const attack = Math.min(1, i / (sr * 0.018));
      const decay = Math.pow(1 - t, 2.75);
      const w = (Math.random() * 2 - 1) * attack * decay;
      // Progressive high-frequency damping so reverb tail stays dark, warm, and velvet-smooth
      const damp = 0.22 + (1 - t) * 0.42;
      lp += (w - lp) * damp;
      out[i] = lp * 0.68;
    }
  }
  return buf;
}

// Short shared noise buffer for gentle brushed shaker & distant storm rain texture
function createSoftNoiseBuf(audioCtx) {
  const sr = audioCtx.sampleRate;
  const len = Math.floor(sr * 2.5);
  const buf = audioCtx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + w * 0.06;
      b1 = 0.975 * b1 + w * 0.14;
      b2 = 0.880 * b2 + w * 0.28;
      out[i] = (b0 + b1 + b2) * 0.45;
    }
  }
  return buf;
}

// 7 Harmonically-linked subtle realm scores (adjacent realms share tones so crossfades sound musical!)
const REALM_CONFIGS = [
  // 0: I · Sunlit Canyon (C Major / F Lydian — warm marimba, sunlit pad, playful open breeze)
  {
    stepDur: 60 / 92 / 2, // 8th note at 92 BPM (~0.326s)
    chords: [
      [48, 55, 60, 64, 67], // Cmaj
      [53, 57, 60, 64, 69], // Fmaj7
      [45, 52, 60, 64, 67], // Am7
      [43, 50, 59, 62, 67], // G6
    ],
    melody: [72, -1, 76, -1, 79, -1, 76, 74,  72, -1, 69, -1, 72, -1, 74, -1,
             76, -1, 79, -1, 81, -1, 79, 76,  74, -1, 72, -1, 67, -1, -1, -1],
    bass: [36, 41, 45, 43],
  },
  // 1: II · Neon Twilight (A Minor — lush warm dusk synthwave pad, soft muted arp, velvet sub pulse)
  {
    stepDur: 60 / 104 / 2, // 8th note at 104 BPM (~0.288s)
    chords: [
      [45, 52, 57, 60, 64], // Am
      [41, 48, 53, 57, 60], // Fmaj
      [48, 55, 60, 64, 67], // Cmaj
      [40, 47, 52, 55, 59], // Em
    ],
    arp: [0, 2, 3, 4, 3, 2, 1, 2],
    bass: [33, 29, 36, 28],
  },
  // 2: III · The City (D Dorian — mellow Rhodes electric piano chords, soft brushed pulse, jazzy droplets)
  {
    stepDur: 60 / 96 / 2, // 8th note at 96 BPM (~0.3125s)
    chords: [
      [50, 53, 57, 60, 64], // Dm9
      [43, 53, 57, 59, 64], // G13
      [48, 52, 55, 59, 62], // Cmaj9
      [45, 52, 55, 60, 62], // Am11
    ],
    melody: [69, -1, -1, 72, -1, 74, -1, -1,  71, -1, 69, -1, 67, -1, -1, -1,
             64, -1, 67, -1, 71, -1, 74, -1,  72, -1, 69, -1, -1, -1, -1, -1],
    bass: [38, 43, 36, 45],
  },
  // 3: IV · The Storm (D Minor — warm deep cello drone, crystalline raindrop celesta, soft distant thunder bed)
  {
    stepDur: 60 / 76 / 2, // 8th note at 76 BPM (~0.395s)
    chords: [
      [38, 45, 50, 53, 57], // Dm
      [34, 41, 46, 50, 53], // Bbmaj
      [43, 46, 50, 55, 58], // Gm7
      [45, 50, 52, 57, 60], // Asus4/Am
    ],
    drops: [74, -1, -1, 77, -1, -1, 81, -1,  79, -1, 77, -1, -1, -1, 74, -1,
            70, -1, -1, 74, -1, 77, -1, -1,  76, -1, -1, 72, -1, -1, -1, -1],
    bass: [38, 34, 31, 33],
  },
  // 4: V · The Temples (D Major Pentatonic — serene koto/guzheng plucks, airy bamboo flute, warm temple bell)
  {
    stepDur: 60 / 72 / 2, // 8th note at 72 BPM (~0.417s)
    chords: [
      [50, 57, 62, 66], // D5/D
      [47, 54, 59, 62], // Bm7
      [43, 50, 55, 59], // Gmaj
      [45, 52, 57, 62], // Asus4
    ],
    koto: [62, -1, 66, 69, -1, 74, -1, 71,  69, -1, 66, -1, 64, -1, -1, -1,
           62, -1, 64, 66, -1, 69, -1, 71,  74, -1, 69, -1, 66, -1, -1, -1],
    flute: [74, 71, 69, 66],
    bass: [38, 47, 43, 45],
  },
  // 5: VI · Beyond (G Lydian — weightless ethereal choir-pad, sparkling starlight glass chimes)
  {
    stepDur: 60 / 66 / 2, // 8th note at 66 BPM (~0.455s)
    chords: [
      [43, 50, 55, 59, 66], // Gmaj7
      [47, 54, 59, 61, 66], // Bm9
      [45, 52, 57, 61, 64], // A6/9
      [50, 57, 62, 66, 69], // Dmaj
    ],
    stars: [78, -1, 83, -1, 86, -1, -1, 83,  81, -1, -1, 78, -1, 83, -1, -1,
            85, -1, 83, -1, 78, -1, 74, -1,  78, -1, -1, 81, -1, -1, -1, -1],
    bass: [43, 47, 45, 38],
  },
  // 6: VII · The Void (E Hollow Fifths — deep hypnotic sub-drone, sparse cavernous crystalline pings)
  {
    stepDur: 60 / 54 / 2, // slow pulse at 54 BPM (~0.556s)
    chords: [
      [28, 35, 40, 47], // E1 + B1 + E2 + B2
      [28, 35, 40, 43], // Em hollow
      [29, 36, 41, 48], // Fmaj hollow (Phrygian drift)
      [28, 35, 40, 47], // E hollow
    ],
    pings: [64, -1, -1, -1, -1, -1, 71, -1,  -1, -1, -1, 67, -1, -1, -1, -1,
            65, -1, -1, -1, -1, -1, -1, 64,  -1, -1, -1, -1, 59, -1, -1, -1],
    bass: [28, 28, 29, 28],
  },
  // 7: MODE · TAG (G Major / Mixolydian — lively 118 BPM bouncy playground marimba & funk-walk chase groove!)
  {
    stepDur: 60 / 118 / 2, // crisp 8th note at 118 BPM (~0.254s)
    chords: [
      [55, 59, 62, 67], // Gmaj
      [53, 57, 60, 65], // Fmaj (Mixolydian bounce!)
      [52, 55, 60, 64], // C/E
      [50, 57, 60, 66], // D7
    ],
    melody: [79, -1, 81, 83, -1, 79, -1, 74,  77, -1, 79, 81, -1, 77, -1, 72,
             76, -1, 79, 83, -1, 86, 83, 79,  81, -1, 78, -1, 74, -1, 79, -1],
    bass: [43, 41, 36, 38],
  },
  // 8: MODE · CHALLENGE (D Minor / Dorian — focused 114 BPM precision clockwork synth-arp & heroic fifth pulse!)
  {
    stepDur: 60 / 114 / 2, // tight 8th note at 114 BPM (~0.263s)
    chords: [
      [50, 53, 57, 62], // Dm
      [48, 52, 55, 60], // C
      [46, 50, 53, 58], // Bb
      [45, 52, 57, 61], // A (leading tension!)
    ],
    arp: [0, 2, 3, 2, 1, 3, 2, 0],
    lead: [74, -1, -1, 77, -1, 81, -1, -1,  79, -1, -1, 76, -1, 72, -1, -1,
           70, -1, -1, 74, -1, 77, -1, -1,  76, -1, 79, -1, 81, -1, -1, -1],
    bass: [38, 36, 34, 33],
  },
  // 9: MODE · HIDE & SEEK (F# Phrygian Suspense — stealthy 68 BPM pitch-black heartbeat pulse & eerie glass pings!)
  {
    stepDur: 60 / 68 / 2, // slow tense pulse at 68 BPM (~0.441s)
    chords: [
      [30, 37, 42, 45], // F#m hollow
      [31, 38, 43, 47], // Gmaj Phrygian dark lift
      [30, 37, 42, 45], // F#m hollow
      [28, 35, 40, 44], // Em shadow
    ],
    eerie: [66, -1, -1, -1, 67, -1, -1, -1,  -1, -1, 73, -1, -1, -1, 69, -1,
            66, -1, -1, -1, -1, -1, 71, -1,  -1, 67, -1, -1, 66, -1, -1, -1],
    bass: [30, 31, 30, 28],
  },
];

// Spatial equal-power weights across all 7 realms with a lush 240m transition zone centered on every boundary!
export function computeRealmWeights(z, outWeights) {
  outWeights.fill(0);
  const idx = getBiomeIndexForZ(z);
  const cur = BIOMES[idx];
  const next = BIOMES[idx + 1];
  const prev = BIOMES[idx - 1];
  const BLEND = 240; // ~120m before & ~120m after each boundary!

  if (next && z > cur.endZ - BLEND * 0.5) {
    let t = Math.max(0, Math.min(1, (z - (cur.endZ - BLEND * 0.5)) / BLEND));
    t = t * t * (3 - 2 * t);
    outWeights[idx] = 1 - t;
    outWeights[idx + 1] = t;
  } else if (prev && z < cur.startZ + BLEND * 0.5) {
    let t = Math.max(0, Math.min(1, (z - (cur.startZ - BLEND * 0.5)) / BLEND));
    t = t * t * (3 - 2 * t);
    outWeights[idx - 1] = 1 - t;
    outWeights[idx] = t;
  } else {
    outWeights[idx] = 1;
  }
  return outWeights;
}

export function createMusicEngine(audioCtx, dest) {
  const musicMaster = audioCtx.createGain();
  musicMaster.gain.value = 0.55 * 1.65;

  // Warm analog glue lowpass so background music always stays soft, round, and non-fatiguing
  const glueLP = audioCtx.createBiquadFilter();
  glueLP.type = 'lowpass';
  glueLP.frequency.value = 3400;
  glueLP.Q.value = 0.5;
  glueLP.connect(musicMaster);
  musicMaster.connect(dest);

  // Shared 2.8s stereo hall reverb bus (gives gorgeous ambient space with tiny CPU cost!)
  const reverb = audioCtx.createConvolver();
  reverb.buffer = createReverbIR(audioCtx);
  const reverbGain = audioCtx.createGain();
  reverbGain.gain.value = 0.52;
  reverb.connect(reverbGain);
  reverbGain.connect(glueLP);

  const dryBus = audioCtx.createGain();
  dryBus.gain.value = 0.62;
  dryBus.connect(glueLP);

  const softNoiseBuf = createSoftNoiseBuf(audioCtx);

  // 7 independent realm gain buses for buttery equal-power crossfading!
  const buses = REALM_CONFIGS.map(() => {
    const g = audioCtx.createGain();
    g.gain.value = 0;
    g.connect(dryBus);
    g.connect(reverb);
    return g;
  });

  // Subtle ambient rain texture routed specifically into The Storm bus (realm 3)
  const stormRainSrc = audioCtx.createBufferSource();
  stormRainSrc.buffer = softNoiseBuf;
  stormRainSrc.loop = true;
  const stormRainFilter = audioCtx.createBiquadFilter();
  stormRainFilter.type = 'bandpass';
  stormRainFilter.frequency.value = 620;
  stormRainFilter.Q.value = 0.45;
  const stormRainGain = audioCtx.createGain();
  stormRainGain.gain.value = 0.032;
  stormRainSrc.connect(stormRainFilter);
  stormRainFilter.connect(stormRainGain);
  stormRainGain.connect(buses[3]);
  stormRainSrc.start();

  // Per-realm musical clocks
  const state = REALM_CONFIGS.map((cfg, i) => ({
    stepIdx: 0,
    nextTime: 0,
    started: false,
    stepDur: cfg.stepDur,
  }));

  const targetW = new Float32Array(REALM_CONFIGS.length);
  const smoothW = new Float32Array(REALM_CONFIGS.length);
  smoothW[0] = 1; // start gently primed on Sunlit Canyon

  // ---------- Clean, zero-click warm instrument voices ----------
  function connectPan(node, panVal, bus) {
    if (audioCtx.createStereoPanner) {
      const p = audioCtx.createStereoPanner();
      p.pan.value = panVal;
      node.connect(p);
      p.connect(bus);
    } else {
      node.connect(bus);
    }
  }

  // Warm breathing pad voice (2 slightly detuned filtered oscillators)
  function playPad(bus, midi, t, dur, vol, type = 'triangle', cutoff = 950, pan = 0, attack = 0.65) {
    const freq = mtof(midi);
    const f = audioCtx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff * 0.72, t);
    f.frequency.linearRampToValueAtTime(cutoff, t + Math.min(dur * 0.45, attack + 0.5));
    f.frequency.linearRampToValueAtTime(cutoff * 0.78, t + dur);
    f.Q.value = 0.65;

    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.45));
    g.gain.setValueAtTime(vol * 0.92, t + Math.max(attack, dur * 0.62));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    for (const det of [-5, 5]) {
      const o = audioCtx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.08);
    }
    f.connect(g);
    connectPan(g, pan, bus);
  }

  // Warm wooden marimba / kalimba pluck (Sunlit Canyon!)
  function playMarimba(bus, midi, t, vol, pan = 0) {
    const freq = mtof(midi);
    const dur = 0.68;
    const o1 = audioCtx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq;
    const g1 = audioCtx.createGain();
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(vol, t + 0.008);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(g1);
    connectPan(g1, pan, bus);
    o1.start(t); o1.stop(t + dur + 0.05);

    // Woody 4th harmonic mallet tap (decays super fast for authentic marimba warmth!)
    const o2 = audioCtx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 4;
    const g2 = audioCtx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(vol * 0.18, t + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    o2.connect(g2);
    connectPan(g2, pan, bus);
    o2.start(t); o2.stop(t + 0.09);
  }

  // Soft muted synthwave pluck (Neon Twilight!)
  function playSoftArp(bus, midi, t, vol, pan = 0) {
    const freq = mtof(midi);
    const dur = 0.34;
    const o = audioCtx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = audioCtx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1450, t);
    f.frequency.exponentialRampToValueAtTime(340, t + dur);
    f.Q.value = 1.1;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g);
    connectPan(g, pan, bus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // Mellow Rhodes electric piano note (The City!)
  function playRhodes(bus, midi, t, dur, vol, pan = 0) {
    const freq = mtof(midi);
    const o1 = audioCtx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq;
    const g1 = audioCtx.createGain();
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(vol, t + 0.014);
    g1.gain.exponentialRampToValueAtTime(vol * 0.42, t + Math.min(0.45, dur * 0.4));
    g1.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(g1); connectPan(g1, pan, bus);
    o1.start(t); o1.stop(t + dur + 0.06);

    // Glassy Rhodes bell tine overtone (2x / 3x subtle chime)
    const o2 = audioCtx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = freq * 2;
    const g2 = audioCtx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(vol * 0.22, t + 0.008);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o2.connect(g2); connectPan(g2, pan, bus);
    o2.start(t); o2.stop(t + 0.28);
  }

  // Soft brushed clockwork tick (The City!)
  function playBrushTick(bus, t, vol, accent = false) {
    const s = audioCtx.createBufferSource();
    s.buffer = softNoiseBuf;
    const f = audioCtx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = accent ? 2600 : 1900;
    f.Q.value = 1.6;
    const g = audioCtx.createGain();
    const dur = accent ? 0.055 : 0.036;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g);
    connectPan(g, accent ? 0.18 : -0.18, bus);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
  }

  // Serene pentatonic koto / guzheng pluck (The Temples!)
  function playKoto(bus, midi, t, vol, pan = 0) {
    const freq = mtof(midi);
    const dur = 1.15;
    const o = audioCtx.createOscillator();
    o.type = 'triangle';
    // Tiny subtle pitch settle like a plucked silk string
    o.frequency.setValueAtTime(freq * 1.009, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.045);
    const f = audioCtx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(480, t + dur);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g);
    connectPan(g, pan, bus);
    o.start(t); o.stop(t + dur + 0.06);
  }

  // Soft breathy bamboo flute sigh (The Temples!)
  function playBambooFlute(bus, midi, t, dur, vol, pan = 0) {
    const freq = mtof(midi);
    const o = audioCtx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const vib = audioCtx.createOscillator();
    const vibG = audioCtx.createGain();
    vib.frequency.value = 4.6;
    vibG.gain.value = freq * 0.008;
    vib.connect(vibG); vibG.connect(o.frequency);

    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.32);
    g.gain.linearRampToValueAtTime(vol * 0.85, t + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); connectPan(g, pan, bus);
    o.start(t); vib.start(t);
    o.stop(t + dur + 0.06); vib.stop(t + dur + 0.06);
  }

  // Crystalline bell / celesta / starlight chime (Storm, Temples, Beyond, Void!)
  function playChime(bus, midi, t, dur, vol, pan = 0, softAttack = 0.012, shimmerRatio = 2.0) {
    const freq = mtof(midi);
    const o1 = audioCtx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq;
    const g1 = audioCtx.createGain();
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(vol, t + softAttack);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(g1); connectPan(g1, pan, bus);
    o1.start(t); o1.stop(t + dur + 0.08);

    const o2 = audioCtx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * shimmerRatio;
    const g2 = audioCtx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(vol * 0.24, t + softAttack);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.58);
    o2.connect(g2); connectPan(g2, -pan * 0.6, bus);
    o2.start(t); o2.stop(t + dur * 0.62 + 0.06);
  }

  // ---------- Per-realm musical step arranger ----------
  function scheduleRealmStep(realmIdx, step, t) {
    const cfg = REALM_CONFIGS[realmIdx];
    const bus = buses[realmIdx];
    const sd = cfg.stepDur;
    const bar = Math.floor(step / 8) % cfg.chords.length;
    const inBar = step % 8;
    const chord = cfg.chords[bar];

    if (realmIdx === 0) {
      // I · SUNLIT CANYON: warm floating pad + playful wooden marimba droplets
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 8.4, 0.022, 'triangle', 760, (i - 2) * 0.22, 0.55);
        }
        playPad(bus, cfg.bass[bar], t, sd * 7.5, 0.055, 'sine', 260, 0, 0.14);
      }
      const mNote = cfg.melody[step % cfg.melody.length];
      if (mNote > 0) {
        playMarimba(bus, mNote, t, 0.068, Math.sin(step * 1.1) * 0.42);
      } else if (inBar === 4) {
        // Gentle mid-bar offbeat marimba chord resonance
        playMarimba(bus, chord[3], t, 0.036, -0.28);
      }
    } else if (realmIdx === 1) {
      // II · NEON TWILIGHT: lush dusk synthwave pad + silky muted arp + gentle sub pulse
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 8.3, 0.020, 'sawtooth', 580, (i - 2) * 0.26, 0.65);
        }
      }
      if (inBar % 2 === 0) {
        playPad(bus, cfg.bass[bar], t, sd * 2.1, 0.052, 'triangle', 220, 0, 0.04);
      }
      const arpNote = chord[cfg.arp[inBar] % chord.length] + 12;
      playSoftArp(bus, arpNote, t, inBar % 2 === 0 ? 0.042 : 0.028, Math.sin(step * 0.85) * 0.45);
    } else if (realmIdx === 2) {
      // III · THE CITY: chill Rhodes electric piano chords + delicate brushed clockwork pulse
      if (inBar === 0) {
        // Warm gently rolled Rhodes chord!
        for (let i = 0; i < chord.length; i++) {
          playRhodes(bus, chord[i], t + i * 0.024, sd * 7.8, 0.030, (i - 2) * 0.22);
        }
        playPad(bus, cfg.bass[bar], t, sd * 7.6, 0.048, 'sine', 240, 0, 0.08);
      } else if (inBar === 5) {
        playRhodes(bus, chord[2], t, sd * 2.6, 0.022, 0.25);
        playRhodes(bus, chord[4], t + 0.02, sd * 2.6, 0.020, -0.25);
      }
      if (inBar % 2 === 0) {
        playBrushTick(bus, t, inBar === 4 ? 0.032 : 0.018, inBar === 4);
      }
      const mNote = cfg.melody[step % cfg.melody.length];
      if (mNote > 0) {
        playRhodes(bus, mNote, t, sd * 2.4, 0.046, Math.cos(step * 0.9) * 0.36);
      }
    } else if (realmIdx === 3) {
      // IV · THE STORM: deep warm cello drone + crystalline raindrop celesta
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 8.8, 0.022, 'sawtooth', 390, (i - 2) * 0.24, 0.95);
        }
        playPad(bus, cfg.bass[bar] - 12, t, sd * 8.6, 0.064, 'triangle', 175, 0, 0.75);
      }
      const dNote = cfg.drops[step % cfg.drops.length];
      if (dNote > 0) {
        playChime(bus, dNote, t, 1.35, 0.044, Math.sin(step * 1.7) * 0.55, 0.008, 2.0);
      }
    } else if (realmIdx === 4) {
      // V · THE TEMPLES: golden autumn koto plucks, breathy bamboo flute & warm bronze temple bell
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 8.8, 0.020, 'sine', 640, (i - 1.5) * 0.28, 0.90);
        }
        if (bar % 2 === 0) {
          // Distant warm bronze temple bell on alternating bars
          playChime(bus, chord[0] + 12, t, 3.2, 0.036, 0.22, 0.015, 2.756);
        }
      }
      if (inBar === 2) {
        playBambooFlute(bus, cfg.flute[bar], t, sd * 5.2, 0.036, -0.32);
      }
      const kNote = cfg.koto[step % cfg.koto.length];
      if (kNote > 0) {
        playKoto(bus, kNote, t, 0.054, Math.sin(step * 1.25) * 0.45);
      }
    } else if (realmIdx === 5) {
      // VI · BEYOND: weightless shimmering choir pad + twinkling starlight glass harp
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 9.0, 0.022, 'triangle', 1100, (i - 2) * 0.30, 1.15);
        }
        playPad(bus, cfg.bass[bar], t, sd * 8.8, 0.044, 'sine', 240, 0, 0.90);
      }
      const sNote = cfg.stars[step % cfg.stars.length];
      if (sNote > 0) {
        playChime(bus, sNote, t, 2.1, 0.038, Math.sin(step * 1.9) * 0.62, 0.025, 2.0);
      }
    } else if (realmIdx === 6) {
      // VII · THE VOID: deep velvet abyssal sub-drone + lonely cavernous reversed-feel chimes
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 9.4, i < 2 ? 0.046 : 0.018, 'sine', 190, (i - 1.5) * 0.28, 1.65);
        }
      }
      const pNote = cfg.pings[step % cfg.pings.length];
      if (pNote > 0) {
        playChime(bus, pNote, t, 3.6, 0.034, Math.sin(step * 2.3) * 0.68, 0.24, 1.5);
      }
    } else if (realmIdx === 7) {
      // MODE · TAG: upbeat bouncy marimba melody + syncopated chase bass + crisp offbeat groove!
      if (inBar === 0 || inBar === 4) {
        for (let i = 0; i < chord.length; i++) {
          playRhodes(bus, chord[i], t, sd * 3.4, inBar === 0 ? 0.026 : 0.018, (i - 1.5) * 0.24);
        }
      }
      if (inBar === 0 || inBar === 3 || inBar === 6) {
        const bMidi = cfg.bass[bar] + (inBar === 6 ? 7 : 0);
        playPad(bus, bMidi, t, sd * 1.9, 0.062, 'triangle', 290, 0, 0.02);
      }
      if (inBar % 2 === 1) {
        playBrushTick(bus, t, 0.030, inBar === 3 || inBar === 7);
      }
      const mNote = cfg.melody[step % cfg.melody.length];
      if (mNote > 0) {
        playMarimba(bus, mNote, t, 0.072, Math.sin(step * 1.3) * 0.44);
      }
    } else if (realmIdx === 8) {
      // MODE · CHALLENGE: driving precision clockwork synth-arp + crisp sub pulse + celesta focus lead!
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 8.2, 0.019, 'sawtooth', 520, (i - 1.5) * 0.28, 0.35);
        }
      }
      if (inBar % 2 === 0) {
        playPad(bus, cfg.bass[bar], t, sd * 1.8, 0.058, 'triangle', 240, 0, 0.02);
        playBrushTick(bus, t, inBar === 0 || inBar === 4 ? 0.034 : 0.020, inBar === 4);
      }
      const aNote = chord[cfg.arp[inBar] % chord.length] + 12;
      playSoftArp(bus, aNote, t, inBar % 2 === 0 ? 0.044 : 0.028, Math.sin(step * 0.9) * 0.42);
      const lNote = cfg.lead[step % cfg.lead.length];
      if (lNote > 0) {
        playChime(bus, lNote, t, 0.85, 0.042, Math.cos(step * 0.7) * 0.35, 0.010, 2.0);
      }
    } else if (realmIdx === 9) {
      // MODE · HIDE & SEEK: stealthy pitch-black Void suspense + low double-heartbeat + eerie glass chimes!
      if (inBar === 0) {
        for (let i = 0; i < chord.length; i++) {
          playPad(bus, chord[i], t, sd * 9.0, i < 2 ? 0.048 : 0.017, 'sine', 210, (i - 1.5) * 0.30, 1.35);
        }
      }
      // Subtle low heartbeat pulse ("lub-dub ... lub-dub ...")!
      if (inBar === 0 || inBar === 4) {
        playPad(bus, cfg.bass[bar], t, 0.24, 0.075, 'sine', 120, 0, 0.02);
        playPad(bus, cfg.bass[bar] - 2, t + 0.19, 0.20, 0.052, 'sine', 105, 0, 0.02);
      }
      const eNote = cfg.eerie[step % cfg.eerie.length];
      if (eNote > 0) {
        playChime(bus, eNote, t, 2.9, 0.038, Math.sin(step * 2.1) * 0.65, 0.03, 2.756);
      }
    }
  }

  // Called once per frame (live) OR stepped in OfflineAudioContext (offline verification!)
  function update(z, dt, opts = {}) {
    const now = opts.time !== undefined ? opts.time : audioCtx.currentTime;
    const duck = opts.duck !== undefined ? opts.duck : 1.0; // e.g., 0.62 on menu/pause, 1.0 in play
    const lookahead = opts.lookahead !== undefined ? opts.lookahead : 0.16;

    const mode = opts.mode || 'endless';
    if (mode === 'tag') {
      targetW.fill(0); targetW[7] = 1;
    } else if (mode === 'challenge') {
      targetW.fill(0); targetW[8] = 1;
    } else if (mode === 'hideseek') {
      targetW.fill(0); targetW[9] = 1;
    } else {
      computeRealmWeights(z, targetW);
    }

    // Smooth temporal crossfade (tau = 1.65s) layered on top of 240m spatial blend
    // -> guarantees zero abrupt cuts even on Secret Rocket (90 m/s) or instant death resets!
    const alpha = opts.instant ? 1 : (1 - Math.exp(-Math.max(0, dt) / 1.65));
    let sum = 0;
    for (let i = 0; i < smoothW.length; i++) {
      smoothW[i] += (targetW[i] - smoothW[i]) * alpha;
      if (smoothW[i] < 0.0005 && targetW[i] === 0) smoothW[i] = 0;
      sum += smoothW[i];
    }
    const norm = sum > 1e-4 ? 1 / sum : 1;

    for (let i = 0; i < buses.length; i++) {
      const w = smoothW[i] * norm;
      // Equal-power curve keeps perceived loudness perfectly constant across every realm fade!
      const gainVal = Math.sqrt(Math.max(0, w)) * duck;
      buses[i].gain.setTargetAtTime(gainVal, now, opts.instant ? 0.02 : 0.09);

      const st = state[i];
      if (w > 0.006) {
        if (!st.started || st.nextTime < now - 0.5) {
          st.started = true;
          st.nextTime = now + 0.03;
        }
        while (st.nextTime < now + lookahead) {
          scheduleRealmStep(i, st.stepIdx, st.nextTime);
          st.stepIdx++;
          st.nextTime += st.stepDur;
        }
      } else {
        st.started = false;
      }
    }
  }

  function setLevel(v) {
    const clamped = Math.max(0, Math.min(1, Number(v) || 0));
    musicMaster.gain.setTargetAtTime(clamped * 1.65, audioCtx.currentTime, 0.08);
  }

  return { update, setLevel, musicMaster, buses, smoothW };
}

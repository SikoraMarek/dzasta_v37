/* muzyka.js — zapętlona muzyka 8-bit (Web Audio), bez przycisku wyłączania.
   Melodia z pliku 8bit-loop-120bpm.json, zapisana tu w skróconej formie.
   Dźwięk ruszy przy pierwszym dotknięciu/klawiszu (wymóg przeglądarek). */
(function () {
  'use strict';

  /* ---------- DANE UTWORU ---------- */
  const BPM = 120, STEPS = 16, ORDER = [0, 1, 2, 3, 4, 5], MASTER = 0.8;
  // kanały: 0 pulse 50%, 1 pulse 25%, 2 trójkąt, 3 (tabela, brak nut), 4 szum
  const INST = [
    { duty: 0.5, dec: 0.28, gate: 0.9, v: 0.22 },
    { duty: 0.25, dec: 0.22, gate: 0.85, v: 0.22 },
    { wave: 'triangle', dec: 0.4, gate: 0.95, v: 0.5 },
    null,
    { noise: 1, dec: 0.12, gate: 0.9, v: 0.18 }
  ];
  // miks: głośność, panorama, wysyłka na pogłos (kanały 0-4 + perkusja)
  const MIX = [
    { vol: 0.8, pan: -0.15, send: 0.22 }, { vol: 0.7, pan: 0.2, send: 0.35 },
    { vol: 0.85, pan: 0, send: 0.05 }, { vol: 0.6, pan: -0.3, send: 0.3 },
    { vol: 0.5, pan: 0.35, send: 0.25 }, { vol: 0.9, pan: 0, send: 0.08 }
  ];
  // perkusja: 4 ścieżki, znak = siła uderzenia w danym kroku (16 kroków)
  const DRUMS = ['0002000200020002', '0000000000000000', '2020202020202020', '0000000000000000'];
  // nuty: [krok, dźwięk MIDI], każda trwa 2 kroki
  const NZ = [[0, 67], [2, 67], [5, 67], [8, 67], [10, 67], [13, 67]];
  const A = [[2, 54], [4, 54], [6, 57], [8, 61], [10, 66], [12, 66]];
  const B1 = [[2, 66], [4, 66], [6, 65], [8, 65], [10, 66]];
  const B2 = [[0, 66], [2, 69], [4, 69], [6, 68], [8, 68], [10, 69], [11, 68], [12, 66]];
  const C = [[2, 64], [4, 64], [6, 64], [8, 64], [10, 66], [12, 61]];
  const D = [[0, 61], [2, 61], [4, 61], [6, 59], [8, 57], [10, 54]];
  const P = [
    [[], [], A, [], NZ], [[], B1, B2, [], NZ], [[], [], C, [], NZ],
    [[], [], D, [], NZ], [[], [], C, [], NZ], [[], [], D, [], NZ]
  ];

  /* ---------- SILNIK ---------- */
  let ac, out, rev, noiseBuf, strips = [];
  const waves = {};

  function pulse(d) {
    if (waves[d]) return waves[d];
    const N = 48, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
    for (let n = 1; n <= N; n++) {
      const a = 2 / (n * Math.PI) * Math.sin(n * Math.PI * d);
      re[n] = a * Math.cos(n * Math.PI * d);
      im[n] = a * Math.sin(n * Math.PI * d);
    }
    return (waves[d] = ac.createPeriodicWave(re, im));
  }

  function build() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createGain();
    out.gain.value = 0.5 * MASTER;
    out.connect(ac.destination);

    const len = Math.floor(ac.sampleRate * 1.4), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    rev = ac.createConvolver(); rev.buffer = ir;
    const rg = ac.createGain(); rg.gain.value = 0.6;
    rev.connect(rg); rg.connect(out);

    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    strips = MIX.map(m => {
      const g = ac.createGain(); g.gain.value = m.vol;
      let last = g;
      if (ac.createStereoPanner) {
        const p = ac.createStereoPanner(); p.pan.value = m.pan;
        g.connect(p); last = p;
      }
      last.connect(out);
      const s = ac.createGain(); s.gain.value = m.send;
      last.connect(s); s.connect(rev);
      return g;
    });
  }

  function env(g, t, v, dec, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.004);
    g.gain.setTargetAtTime(v * 0.2, t + 0.004, dec / 3);
    g.gain.setTargetAtTime(0, t + dur, 0.012);
  }

  function tone(ch, midi, t, dur) {
    const I = INST[ch]; if (!I) return;
    const g = ac.createGain(); let src;
    if (I.noise) {
      src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000;
      src.connect(hp); hp.connect(g);
    } else {
      src = ac.createOscillator();
      if (I.duty) src.setPeriodicWave(pulse(I.duty)); else src.type = I.wave;
      src.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      src.connect(g);
    }
    env(g, t, I.v, I.dec, dur * I.gate);
    g.connect(strips[ch]);
    src.start(t); src.stop(t + dur * I.gate + 0.1);
  }

  function nz(t, d, type, f, v) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f;
    const g = ac.createGain();
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(fl); fl.connect(g); g.connect(strips[5]);
    s.start(t); s.stop(t + d + 0.02);
  }
  function sw(t, d, f0, f1, v, type) {
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
    const g = ac.createGain();
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(strips[5]);
    o.start(t); o.stop(t + d + 0.02);
  }
  // ścieżki perkusji: 0 stopa, 1 werbel, 2 hi-hat, 3 tom
  const DR = [
    (t, v) => sw(t, 0.16, 150, 45, v * 1.2, 'sine'),
    (t, v) => { nz(t, 0.14, 'bandpass', 1800, v * 0.7); sw(t, 0.08, 220, 160, v * 0.4, 'triangle'); },
    (t, v) => nz(t, 0.05, 'highpass', 7000, v * 0.5),
    (t, v) => sw(t, 0.12, 220, 110, v, 'sine')
  ];

  function run() {
    const sd = 60 / BPM / 4;
    let i = 0, next = ac.currentTime + 0.15;
    const tick = () => {
      while (next < ac.currentTime + 0.5) {
        const s = i % STEPS, pat = P[ORDER[Math.floor(i / STEPS) % ORDER.length]];
        pat.forEach((notes, ch) => notes.forEach(n => { if (n[0] === s) tone(ch, n[1], next, 2 * sd); }));
        DRUMS.forEach((row, l) => { const c = +row[s]; if (c) DR[l](next, 0.18 * c); });
        next += sd; i++;
      }
    };
    tick(); setInterval(tick, 120);
  }

  function ensure() {
    try {
      if (!ac) { build(); run(); }
      return ac.resume();
    } catch (e) { return Promise.resolve(); }
  }
  window.startMusic = ensure;

  /* ---------- START ---------- */
  // próba od razu po załadowaniu; przeglądarka zwykle poczeka na pierwszy gest
  ensure();
  const evs = ['pointerdown', 'touchend', 'click', 'keydown'];
  const first = () => {
    const p = ensure();
    (p || Promise.resolve()).then(() => {
      if (ac && ac.state === 'running') evs.forEach(e => removeEventListener(e, first, true));
    });
  };
  evs.forEach(e => addEventListener(e, first, true));
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    document.hidden ? ac.suspend() : ac.resume();
  });
})();
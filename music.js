/* muzyka.js — zapętlona muzyka 8-bit (Web Audio), bez przycisku wyłączania.
   Dwa utwory: 'main' (z pliku 8bit-loop-120bpm.json) i 'wish' (Happy Birthday, gra raz i wraca do 'main').
   Przełączanie: setMusic('wish') / setMusic('main').
   Dźwięk ruszy przy pierwszym dotknięciu/klawiszu (wymóg przeglądarek). */
(function () {
  'use strict';
  const STEPS = 16, MASTER = 0.8;

  /* ---------- WSPÓLNE: instrumenty i miks ---------- */
  const INST = [
    { duty: 0.5, dec: 0.28, gate: 0.9, v: 0.22 },
    { duty: 0.25, dec: 0.22, gate: 0.85, v: 0.22 },
    { wave: 'triangle', dec: 0.4, gate: 0.95, v: 0.5 },
    null,
    { noise: 1, dec: 0.12, gate: 0.9, v: 0.18 }
  ];
  const MIX = [
    { vol: 0.8, pan: -0.15, send: 0.22 }, { vol: 0.7, pan: 0.2, send: 0.35 },
    { vol: 0.85, pan: 0, send: 0.05 }, { vol: 0.6, pan: -0.3, send: 0.3 },
    { vol: 0.5, pan: 0.35, send: 0.25 }, { vol: 0.9, pan: 0, send: 0.08 }
  ];

  /* ---------- UTWÓR 1: main (Twoja melodia) ---------- */
  const NZ = [[0, 67], [2, 67], [5, 67], [8, 67], [10, 67], [13, 67]];
  const A = [[2, 54], [4, 54], [6, 57], [8, 61], [10, 66], [12, 66]];
  const B1 = [[2, 66], [4, 66], [6, 65], [8, 65], [10, 66]];
  const B2 = [[0, 66], [2, 69], [4, 69], [6, 68], [8, 68], [10, 69], [11, 68], [12, 66]];
  const C = [[2, 64], [4, 64], [6, 64], [8, 64], [10, 66], [12, 61]];
  const D = [[0, 61], [2, 61], [4, 61], [6, 59], [8, 57], [10, 54]];
  const MAIN = {
    bpm: 120, order: [0, 1, 2, 3, 4, 5],
    drums: ['0002000200020002', '0000000000000000', '2020202020202020', '0000000000000000'],
    P: [
      [[], [], A, [], NZ], [[], B1, B2, [], NZ], [[], [], C, [], NZ],
      [[], [], D, [], NZ], [[], [], C, [], NZ], [[], [], D, [], NZ]
    ]
  };

  /* ---------- UTWÓR 2: wish — "Happy Birthday to You" (gra raz, potem wraca 'main') ----------
     takt 3/4 = 12 kroków (szesnastek); nuta: [krok, MIDI, długość w krokach] */
  const Cm = [64, 67], Gm = [59, 62];
  const bar = (lead, bass, c) => [
    lead, [[4, c[0], 2], [4, c[1], 2], [8, c[0], 2], [8, c[1], 2]], [[0, bass, 3]], [], []
  ];
  const WISH = {
    bpm: 112, steps: 12, start: 8, once: true, next: 'main',
    order: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    drums: ['000000000000', '000000000000', '000000000000', '000000000000'],
    P: [
      [[[8, 67, 3], [11, 67, 1]], [], [], [], []],                                   // zaśpiew: Hap-py
      bar([[0, 69, 4], [4, 67, 4], [8, 72, 4]], 48, Cm),                             // birth-day to
      bar([[0, 71, 8], [8, 67, 3], [11, 67, 1]], 43, Gm),                            // you / Hap-py
      bar([[0, 69, 4], [4, 67, 4], [8, 74, 4]], 43, Gm),                             // birth-day to
      bar([[0, 72, 8], [8, 67, 3], [11, 67, 1]], 48, Cm),                            // you / Hap-py
      bar([[0, 79, 4], [4, 76, 4], [8, 72, 4]], 48, Cm),                             // birth-day dear
      bar([[0, 71, 4], [4, 69, 4], [8, 77, 3], [11, 77, 1]], 43, Gm),                // Name / Hap-py
      bar([[0, 76, 4], [4, 72, 4], [8, 74, 4]], 43, Gm),                             // birth-day to
      bar([[0, 72, 12]], 48, Cm)                                                     // you
    ]
  };
  const SONGS = { main: MAIN, wish: WISH };

  /* ---------- SILNIK ---------- */
  let ac, out, rev, noiseBuf, strips = [], cur = 'main', want = 'main', pos = 0;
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
    let next = ac.currentTime + 0.15;
    const tick = () => {
      while (next < ac.currentTime + 0.5) {
        if (want !== cur) { cur = want; pos = SONGS[cur].start || 0; }   // zmiana utworu od nowa
        let song = SONGS[cur], len = song.steps || STEPS;
        if (song.once && pos >= song.order.length * len) {                // koniec utworu jednorazowego
          cur = want = song.next || 'main'; song = SONGS[cur]; pos = song.start || 0; len = song.steps || STEPS;
        }
        const sd = 60 / song.bpm / 4;
        const s = pos % len, pat = song.P[song.order[Math.floor(pos / len) % song.order.length]];
        pat.forEach((notes, ch) => notes.forEach(n => { if (n[0] === s) tone(ch, n[1], next, (n[2] || 2) * sd); }));
        song.drums.forEach((row, l) => { const c = +row[s]; if (c) DR[l](next, 0.18 * c); });
        next += sd; pos++;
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
  window.setMusic = k => { if (SONGS[k]) want = k; };

  /* ---------- START ---------- */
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

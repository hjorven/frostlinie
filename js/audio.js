// Kleine prozedurale Klänge. Keine Audiodateien, kein CDN.
let ctx = null;
let master = null;
let enabled = true;

function ensure() {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function unlockAudio() {
  ensure();
}

export function setAudioEnabled(on) {
  enabled = Boolean(on);
  if (!enabled && ctx) {
    try { ctx.suspend(); } catch { /* egal */ }
  }
  if (enabled) ensure();
}

function tone({ freq = 440, to = null, dur = 0.12, type = 'sine', gain = 0.08, delay = 0 }) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.12, gain = 0.08, freq = 900, q = 0.7, type = 'bandpass', delay = 0 }) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

export function play(name) {
  if (!enabled) return;
  switch (name) {
    case 'click':
      tone({ freq: 520, dur: 0.04, type: 'square', gain: 0.03 });
      break;
    case 'select':
      tone({ freq: 620, to: 880, dur: 0.07, type: 'sine', gain: 0.05 });
      break;
    case 'step':
      tone({ freq: 170, to: 130, dur: 0.035, type: 'triangle', gain: 0.025 });
      break;
    case 'shot':
      noise({ dur: 0.09, gain: 0.12, freq: 1400, q: 0.6 });
      tone({ freq: 240, to: 70, dur: 0.1, type: 'sawtooth', gain: 0.06 });
      break;
    case 'hit':
      tone({ freq: 110, to: 60, dur: 0.14, type: 'square', gain: 0.09 });
      noise({ dur: 0.06, gain: 0.06, freq: 500 });
      break;
    case 'miss':
      noise({ dur: 0.08, gain: 0.04, freq: 2400, q: 1.2 });
      break;
    case 'mark':
      tone({ freq: 880, dur: 0.06, type: 'sine', gain: 0.05 });
      tone({ freq: 1320, dur: 0.08, type: 'sine', gain: 0.04, delay: 0.07 });
      break;
    case 'emp':
      tone({ freq: 420, to: 55, dur: 0.28, type: 'sawtooth', gain: 0.07 });
      noise({ dur: 0.2, gain: 0.05, freq: 700, q: 0.4 });
      break;
    case 'death':
      noise({ dur: 0.25, gain: 0.08, freq: 300, q: 0.5 });
      tone({ freq: 90, to: 40, dur: 0.3, type: 'triangle', gain: 0.08 });
      break;
    case 'spawn':
      tone({ freq: 70, to: 140, dur: 0.18, type: 'square', gain: 0.05 });
      break;
    case 'phase':
      tone({ freq: 130, dur: 0.18, type: 'triangle', gain: 0.06 });
      tone({ freq: 98, dur: 0.24, type: 'triangle', gain: 0.05, delay: 0.1 });
      break;
    case 'win':
      [440, 554, 659, 880].forEach((f, i) => tone({ freq: f, dur: 0.22, type: 'sine', gain: 0.07, delay: i * 0.13 }));
      break;
    case 'lose':
      [220, 174, 130].forEach((f, i) => tone({ freq: f, dur: 0.3, type: 'triangle', gain: 0.07, delay: i * 0.16 }));
      break;
    default:
      break;
  }
}

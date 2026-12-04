// Synthesised sound for DRIFTWARDEN — no audio files, everything is built
// from oscillators and filtered noise after the first user gesture:
// thrust rumble, the scan ping, the two-note discovery chime, the storm
// alarm and the docking clunk. M toggles mute.
import { mulberry32 } from './random.js';

export function createAudio() {
  const noiseRng = mulberry32(20261204);
  let ctx = null;
  let master = null;
  let muted = false;
  let thrustNodes = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, { freq = 800, gain = 0.2, type = 'lowpass', delay = 0 } = {}) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (noiseRng() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(master);
    src.start(t0);
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
    click() {
      tone(660, 0.06, { type: 'triangle', gain: 0.12 });
    },
    thrustStart() {
      if (!ensure() || thrustNodes) return;
      const len = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i += 1) {
        const white = noiseRng() * 2 - 1;
        last = (last + 0.04 * white) / 1.04;
        data[i] = last * 3.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.25);
      src.connect(filter).connect(g).connect(master);
      src.start();
      thrustNodes = { src, g };
    },
    thrustStop() {
      if (!thrustNodes || !ctx) return;
      const { src, g } = thrustNodes;
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
      src.stop(ctx.currentTime + 0.35);
      thrustNodes = null;
    },
    scanPing() {
      tone(520, 0.7, { slideTo: 1480, gain: 0.14 });
      tone(1040, 0.7, { slideTo: 2960, gain: 0.05 });
    },
    discoveryChime() {
      tone(784, 0.5, { type: 'sine', gain: 0.22 });
      tone(1175, 0.8, { type: 'sine', gain: 0.2, delay: 0.14 });
      tone(1568, 0.9, { type: 'sine', gain: 0.08, delay: 0.28 });
    },
    alarm() {
      tone(196, 0.28, { type: 'sawtooth', gain: 0.16 });
      tone(147, 0.34, { type: 'sawtooth', gain: 0.16, delay: 0.16 });
      noiseBurst(0.4, { freq: 900, gain: 0.12 });
    },
    dockClunk() {
      noiseBurst(0.18, { freq: 320, gain: 0.4 });
      tone(98, 0.35, { type: 'sine', gain: 0.3 });
      tone(523, 0.3, { type: 'triangle', gain: 0.12, delay: 0.12 });
    },
    denied() {
      tone(220, 0.16, { type: 'square', gain: 0.08 });
      tone(185, 0.2, { type: 'square', gain: 0.08, delay: 0.1 });
    },
  };
}

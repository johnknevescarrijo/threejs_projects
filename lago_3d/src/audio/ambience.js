// Paisagem sonora procedural alpina via Web Audio API (sem arquivos externos):
// marolas suaves no lago, brisa nos pinheiros, cachoeira ao longe, pássaros de dia e grilos à noite.

import { clamp, lerp } from '../core/noise.js';

function createPinkNoiseBuffer(ctx, durationSec = 4) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.065;
      b6 = white * 0.115926;
    }
    // Crossfade nas pontas para loop contínuo sem estalo.
    const fadeSamples = Math.min(4096, Math.floor(length * 0.08));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      out[i] = out[i] * t + out[tailIdx] * (1 - t);
      out[tailIdx] *= 1 - t * 0.15;
    }
  }
  return buffer;
}

export function createAmbience() {
  let ctx = null;
  let masterGain = null;
  let windGain = null;
  let windFilter = null;
  let lapGain = null;
  let wfGain = null;
  let chirpTimer = null;
  let cricketTimer = null;
  let enabled = false;
  let disposed = false;
  let currentWind = 0.48;
  let currentNight = 0.0;

  function scheduleTimers() {
    clearTimers();
    if (!ctx || disposed) return;

    const triggerBird = () => {
      if (!enabled || !ctx || ctx.state !== 'running') return;
      if (currentNight < 0.58) {
        const now = ctx.currentTime;
        const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
        if (pan) {
          pan.pan.value = (Math.random() - 0.5) * 1.3;
          pan.connect(masterGain);
        }
        const dest = pan || masterGain;
        const baseFreq = 2450 + Math.random() * 1450;
        const notes = 2 + Math.floor(Math.random() * 2);

        for (let i = 0; i < notes; i++) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          const t0 = now + i * (0.14 + Math.random() * 0.09);
          const f0 = baseFreq * (i % 2 === 0 ? 1.0 : 1.18 + Math.random() * 0.12);
          osc.frequency.setValueAtTime(f0, t0);
          osc.frequency.exponentialRampToValueAtTime(f0 * (0.82 + Math.random() * 0.42), t0 + 0.1);
          const amp = (0.018 + Math.random() * 0.014) * (1.0 - currentNight * 1.2);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(Math.max(0.0001, amp), t0 + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.115);
          osc.connect(g);
          g.connect(dest);
          osc.start(t0);
          osc.stop(t0 + 0.13);
        }
      }
      chirpTimer = window.setTimeout(triggerBird, 4200 + Math.random() * 6800);
    };

    const triggerCrickets = () => {
      if (!enabled || !ctx || ctx.state !== 'running') return;
      if (currentNight > 0.4) {
        const now = ctx.currentTime;
        const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
        if (pan) {
          pan.pan.value = (Math.random() - 0.5) * 1.4;
          pan.connect(masterGain);
        }
        const dest = pan || masterGain;
        const carrierFreq = 3850 + Math.random() * 520;
        const pulses = 3 + Math.floor(Math.random() * 3);
        const level = clamp((currentNight - 0.35) / 0.65, 0, 1);

        for (let i = 0; i < pulses; i++) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          const t0 = now + i * 0.078;
          osc.frequency.setValueAtTime(carrierFreq, t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.0085 * level, t0 + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
          osc.connect(g);
          g.connect(dest);
          osc.start(t0);
          osc.stop(t0 + 0.065);
        }
      }
      cricketTimer = window.setTimeout(triggerCrickets, 950 + Math.random() * 1450);
    };

    chirpTimer = window.setTimeout(triggerBird, 1800);
    cricketTimer = window.setTimeout(triggerCrickets, 1100);
  }

  function clearTimers() {
    if (chirpTimer) {
      window.clearTimeout(chirpTimer);
      chirpTimer = null;
    }
    if (cricketTimer) {
      window.clearTimeout(cricketTimer);
      cricketTimer = null;
    }
  }

  function buildGraph() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);

    const pinkBuf = createPinkNoiseBuffer(ctx, 4.5);

    // 1. Marolas suaves do lago (duplo LFO fora de fase).
    const lapSrc = ctx.createBufferSource();
    lapSrc.buffer = pinkBuf;
    lapSrc.loop = true;
    const lapFilter = ctx.createBiquadFilter();
    lapFilter.type = 'lowpass';
    lapFilter.frequency.value = 420;
    lapFilter.Q.value = 0.9;
    lapGain = ctx.createGain();
    lapGain.gain.value = 0.24;

    const lfo1 = ctx.createOscillator();
    lfo1.type = 'sine';
    lfo1.frequency.value = 0.13;
    const lfo1Amt = ctx.createGain();
    lfo1Amt.gain.value = 190;
    lfo1.connect(lfo1Amt);
    lfo1Amt.connect(lapFilter.frequency);

    const lfo2 = ctx.createOscillator();
    lfo2.type = 'sine';
    lfo2.frequency.value = 0.19;
    const lfo2Amt = ctx.createGain();
    lfo2Amt.gain.value = 0.08;
    lfo2.connect(lfo2Amt);
    lfo2Amt.connect(lapGain.gain);

    lapSrc.connect(lapFilter);
    lapFilter.connect(lapGain);
    lapGain.connect(masterGain);

    // 2. Brisa alpina nos pinheiros.
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuf;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 560;
    windFilter.Q.value = 1.05;
    windGain = ctx.createGain();
    windGain.gain.value = 0.12;

    const wLfo = ctx.createOscillator();
    wLfo.type = 'sine';
    wLfo.frequency.value = 0.09;
    const wLfoAmt = ctx.createGain();
    wLfoAmt.gain.value = 160;
    wLfo.connect(wLfoAmt);
    wLfoAmt.connect(windFilter.frequency);

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);

    // 3. Murmúrio suave da cachoeira distante.
    const wfSrc = ctx.createBufferSource();
    wfSrc.buffer = pinkBuf;
    wfSrc.loop = true;
    const wfHp = ctx.createBiquadFilter();
    wfHp.type = 'highpass';
    wfHp.frequency.value = 180;
    const wfLp = ctx.createBiquadFilter();
    wfLp.type = 'lowpass';
    wfLp.frequency.value = 1180;
    wfGain = ctx.createGain();
    wfGain.gain.value = 0.14;
    wfSrc.connect(wfHp);
    wfHp.connect(wfLp);
    wfLp.connect(wfGain);
    wfGain.connect(masterGain);

    lapSrc.start();
    windSrc.start();
    wfSrc.start();
    lfo1.start();
    lfo2.start();
    wLfo.start();
    return true;
  }

  async function setEnabled(nextEnabled) {
    if (disposed) return false;
    try {
      if (nextEnabled) {
        if (!ctx) {
          const ok = buildGraph();
          if (!ok) return false;
        }
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        enabled = true;
        masterGain.gain.setTargetAtTime(0.45, ctx.currentTime, 0.32);
        scheduleTimers();
        return true;
      } else {
        enabled = false;
        clearTimers();
        if (ctx && masterGain) {
          masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.22);
        }
        return false;
      }
    } catch {
      enabled = false;
      clearTimers();
      return false;
    }
  }

  function update({ windStrength = 0.48, nightFactor = 0 } = {}) {
    currentWind = clamp(windStrength, 0, 1);
    currentNight = clamp(nightFactor, 0, 1);
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    if (windGain && windFilter) {
      windGain.gain.setTargetAtTime(lerp(0.05, 0.28, currentWind), now, 0.25);
      windFilter.frequency.setTargetAtTime(lerp(390, 920, currentWind), now, 0.35);
    }
    if (lapGain) {
      lapGain.gain.setTargetAtTime(lerp(0.16, 0.32, currentWind), now, 0.3);
    }
    if (wfGain) {
      wfGain.gain.setTargetAtTime(lerp(0.14, 0.19, currentNight), now, 0.4);
    }
  }

  function dispose() {
    disposed = true;
    enabled = false;
    clearTimers();
    if (ctx) {
      try {
        ctx.close();
      } catch {
        // ignora erro de fechamento em navegadores restritos
      }
      ctx = null;
    }
  }

  return {
    setEnabled,
    update,
    dispose,
  };
}

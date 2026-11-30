/**
 * Tesorito: small synthesized sounds (WebAudio, no audio files): dice clacks, the ink splat, coin pings
 * and a chime per item. Volume follows Foundry's interface volume; the client setting "sons" turns them off.
 */
import { MODULE_ID } from "./constants.mjs";

let ctx = null;
let noiseBuffer = null;

function enabled() {
  try {
    return game.settings.get(MODULE_ID, "sons") !== false;
  } catch {
    return true;
  }
}

function master() {
  let v = 0.5;
  try {
    v = Number(game.settings.get("core", "globalInterfaceVolume"));
  } catch { /* outside Foundry */ }
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5;
}

function audio() {
  if ( !enabled() ) return null;
  const vol = master();
  if ( vol <= 0 ) return null;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if ( ctx.state === "suspended" ) ctx.resume().catch(() => {});
    if ( !noiseBuffer ) {
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for ( let i = 0; i < data.length; i++ ) data[i] = Math.random() * 2 - 1;
    }
    return { ctx, vol };
  } catch {
    return null;
  }
}

function noise(a, { at = 0, dur = 0.08, freq = 2500, q = 1.2, type = "bandpass", gain = 0.5 } = {}) {
  const t = a.ctx.currentTime + at;
  const src = a.ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = a.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(gain * a.vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(a.ctx.destination);
  src.start(t, Math.random() * 0.3, dur + 0.05);
}

function tone(a, { at = 0, freq = 440, to = null, dur = 0.3, type = "sine", gain = 0.2, attack = 0.005 } = {}) {
  const t = a.ctx.currentTime + at;
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if ( to ) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * a.vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A die hitting the table (strength 0..1). */
export function clack(strength = 1) {
  const a = audio();
  if ( !a ) return;
  noise(a, { dur: 0.05 + 0.04 * strength, freq: 2200 + Math.random() * 1600, q: 2.5, gain: 0.35 * strength });
  tone(a, { freq: 180 + Math.random() * 60, to: 90, dur: 0.07, type: "triangle", gain: 0.25 * strength });
}

/** The ink splat of the reveal. */
export function splat() {
  const a = audio();
  if ( !a ) return;
  noise(a, { dur: 0.35, freq: 520, q: 0.7, type: "lowpass", gain: 0.9 });
  tone(a, { freq: 150, to: 45, dur: 0.32, type: "sine", gain: 0.45 });
  noise(a, { at: 0.04, dur: 0.18, freq: 3200, q: 0.8, gain: 0.18 });
}

/** A small thud when the numbers of the d% show. */
export function thud() {
  const a = audio();
  if ( !a ) return;
  tone(a, { freq: 110, to: 55, dur: 0.22, type: "sine", gain: 0.35 });
  noise(a, { dur: 0.12, freq: 300, type: "lowpass", gain: 0.3 });
}

const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

/** One chime per item row (higher and brighter for better rarities, rank 0..7). */
export function chime(i = 0, rank = 2) {
  const a = audio();
  if ( !a ) return;
  const f0 = PENTA[Math.min(PENTA.length - 1, i % 6 + (rank >= 5 ? 2 : 0))];
  tone(a, { freq: f0, dur: 0.45, type: "triangle", gain: 0.12 });
  tone(a, { freq: f0 * 2, dur: 0.3, type: "sine", gain: 0.05, at: 0.01 });
  if ( rank >= 5 ) tone(a, { freq: f0 * 1.5, dur: 0.6, type: "sine", gain: 0.07, at: 0.06 });
}

/** Coin ping (the counter). */
export function coin() {
  const a = audio();
  if ( !a ) return;
  const f0 = 2200 + Math.random() * 900;
  tone(a, { freq: f0, dur: 0.12, type: "sine", gain: 0.06 });
  tone(a, { freq: f0 * 1.34, dur: 0.1, type: "sine", gain: 0.04, at: 0.03 });
}

/** The spotlight item. */
export function fanfare(rank = 5) {
  const a = audio();
  if ( !a ) return;
  const notes = rank >= 7 ? [523.25, 659.25, 783.99, 1046.5, 1318.51] : rank >= 5 ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 783.99];
  notes.forEach((n, i) => tone(a, { freq: n, dur: 0.5 + (i === notes.length - 1 ? 0.6 : 0), type: "triangle", gain: 0.1, at: i * 0.085 }));
}

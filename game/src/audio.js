// Generated cockpit audio: an engine hum tied to throttle, a chime for each
// goal reached, a thud for arrivals and a warning tone near the stall. All
// sound is synthesised with WebAudio — no files, no network.

let context = null;
let engineOsc = null;
let engineGain = null;
let propOsc = null;

export function startAudio() {
  if (context) return;
  try {
    context = new (window.AudioContext || window.webkitAudioContext)();
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engineOsc = context.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    propOsc = context.createOscillator();
    propOsc.type = 'square';
    propOsc.frequency.value = 28;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc.connect(filter);
    propOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(context.destination);
    engineOsc.start();
    propOsc.start();
  } catch {
    context = null;
  }
}

export function updateEngine(throttle, speed, stalled) {
  if (!context || !engineOsc) return;
  const t = context.currentTime;
  const base = 42 + throttle * 95 + speed * 0.35;
  engineOsc.frequency.setTargetAtTime(base, t, 0.08);
  propOsc.frequency.setTargetAtTime(base * 0.5, t, 0.08);
  engineGain.gain.setTargetAtTime(0.015 + throttle * 0.05, t, 0.1);
  if (stalled && Math.random() < 0.06) tone(880, 0.09, 'square', 0.03);
}

export function stopEngine() {
  if (!context || !engineGain) return;
  engineGain.gain.setTargetAtTime(0, context.currentTime, 0.15);
}

function tone(frequency, seconds, type = 'sine', volume = 0.08, delay = 0) {
  if (!context) return;
  const start = context.currentTime + delay;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain);
  gain.connect(context.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.05);
}

export function chimeGoal() {
  tone(784, 0.16, 'sine', 0.09);
  tone(1047, 0.22, 'sine', 0.09, 0.09);
  tone(1319, 0.3, 'sine', 0.07, 0.18);
}

export function chimeLoaded() {
  tone(523, 0.14, 'triangle', 0.09);
  tone(659, 0.2, 'triangle', 0.09, 0.08);
}

export function thudTouchdown(hard) {
  tone(hard ? 70 : 95, hard ? 0.4 : 0.22, 'sine', 0.16);
  if (hard) tone(48, 0.5, 'sawtooth', 0.1, 0.03);
}

export function fanfareFinish() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.09, i * 0.11));
}

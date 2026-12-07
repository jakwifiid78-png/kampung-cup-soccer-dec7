// All sound is synthesized with WebAudio: no audio files, nothing fetched. The context is
// created on the first user gesture (browsers block sound before one) and every call is a
// no-op until then, so the game plays silently but fine without it.

let context = null;
let master = null;

export function ensureAudio() {
  if (context) {
    if (context.state === 'suspended') context.resume().catch(() => {});
    return;
  }
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.5;
    master.connect(context.destination);
  } catch {
    context = null;
  }
}

function tone({ type, from, to, seconds, when = 0, volume = 0.5 }) {
  if (!context || !master) return;
  const start = context.currentTime + when;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + seconds);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  osc.connect(gain);
  gain.connect(master);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

function noiseBurst({ seconds, when = 0, volume = 0.5, lowpass = 2400 }) {
  if (!context || !master) return;
  const start = context.currentTime + when;
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    data[index] = (Math.random() * 2 - 1) * (1 - index / length);
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = context.createGain();
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  source.start(start);
}

/** The thump of a boot on the ball. */
export function playKick() {
  tone({ type: 'sine', from: 170, to: 55, seconds: 0.12, volume: 0.7 });
  noiseBurst({ seconds: 0.06, volume: 0.25, lowpass: 900 });
}

/** A referee's whistle: one short blast, or two for full time. */
export function playWhistle(blasts = 1) {
  for (let blast = 0; blast < blasts; blast += 1) {
    tone({ type: 'square', from: 2350, to: 2150, seconds: 0.32, when: blast * 0.45, volume: 0.16 });
    tone({ type: 'square', from: 2470, to: 2280, seconds: 0.32, when: blast * 0.45, volume: 0.1 });
  }
}

/** The crowd roars when the ball crosses the line. */
export function playGoalCheer() {
  noiseBurst({ seconds: 1.6, volume: 0.55, lowpass: 3200 });
  tone({ type: 'sawtooth', from: 392, to: 523, seconds: 0.5, when: 0.05, volume: 0.12 });
  tone({ type: 'sawtooth', from: 523, to: 659, seconds: 0.5, when: 0.3, volume: 0.12 });
  tone({ type: 'sawtooth', from: 659, to: 784, seconds: 0.7, when: 0.55, volume: 0.12 });
}

/** A soft tick for a tackle that wins the ball back. */
export function playSteal() {
  tone({ type: 'triangle', from: 320, to: 210, seconds: 0.09, volume: 0.35 });
}

/** A menu click. */
export function playClick() {
  tone({ type: 'sine', from: 660, to: 520, seconds: 0.07, volume: 0.3 });
}

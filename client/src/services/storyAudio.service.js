export const STORY_MUSIC_PRESETS = [
  {
    id: 'chill-lofi',
    title: 'Chill Lo-Fi',
    artist: 'Conversa Beats',
    mood: 'Relaxed',
    bpm: 84,
    wave: 'triangle',
    notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 349.23, 440.0, 523.25, 440.0, 349.23],
    bass: [130.81, 130.81, 110.0, 110.0, 146.83, 146.83, 196.0, 196.0],
  },
  {
    id: 'sunny-pop',
    title: 'Sunny Pop',
    artist: 'Upbeat Vibes',
    mood: 'Happy',
    bpm: 118,
    wave: 'sine',
    notes: [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 659.25, 783.99, 880.0, 783.99, 659.25],
    bass: [130.81, 196.0, 174.61, 196.0, 130.81, 196.0, 220.0, 196.0],
  },
  {
    id: 'dreamy-piano',
    title: 'Dreamy Piano',
    artist: 'Soft Keys',
    mood: 'Calm',
    bpm: 76,
    wave: 'sine',
    notes: [293.66, 369.99, 440.0, 587.33, 493.88, 440.0, 369.99, 329.63, 392.0, 493.88, 440.0, 369.99],
    bass: [146.83, 146.83, 123.47, 123.47, 196.0, 196.0, 220.0, 220.0],
  },
  {
    id: 'night-drive',
    title: 'Night Drive',
    artist: 'Synthwave',
    mood: 'Neon',
    bpm: 108,
    wave: 'sawtooth',
    notes: [220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 196.0, 246.94, 293.66, 392.0, 329.63, 293.66],
    bass: [110.0, 110.0, 87.31, 87.31, 98.0, 98.0, 110.0, 98.0],
  },
  {
    id: 'warm-acoustic',
    title: 'Warm Acoustic',
    artist: 'Golden Hour',
    mood: 'Cozy',
    bpm: 94,
    wave: 'triangle',
    notes: [392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 329.63, 392.0, 493.88, 523.25, 493.88, 392.0],
    bass: [196.0, 196.0, 164.81, 164.81, 130.81, 130.81, 146.83, 146.83],
  },
  {
    id: 'energetic-beat',
    title: 'Party Pulse',
    artist: 'Dance Mix',
    mood: 'Energy',
    bpm: 126,
    wave: 'square',
    notes: [329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63, 440.0, 523.25, 587.33, 523.25, 440.0],
    bass: [164.81, 164.81, 130.81, 130.81, 146.83, 146.83, 196.0, 196.0],
  },
];

export const findMusicPreset = (presetId) =>
  STORY_MUSIC_PRESETS.find((preset) => preset.id === presetId) || STORY_MUSIC_PRESETS[0];

/**
 * Lightweight Web Audio synthesizer for built-in story music tracks.
 * Returns a controller with { stop, setMuted }.
 */
export const startPresetMusicLoop = (presetId, { muted = false } = {}) => {
  if (typeof window === 'undefined') {
    return { stop: () => {}, setMuted: () => {} };
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return { stop: () => {}, setMuted: () => {} };
  }

  const preset = findMusicPreset(presetId);
  const ctx = new AudioCtx();
  const masterGain = ctx.createGain();
  masterGain.gain.value = muted ? 0 : 0.16;
  masterGain.connect(ctx.destination);

  let step = 0;
  let stopped = false;
  const stepMs = Math.round((60 / preset.bpm) * 500); // eighth-note pulse

  const playStep = () => {
    if (stopped || ctx.state === 'closed') return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const noteFreq = preset.notes[step % preset.notes.length];
    const bassFreq = preset.bass[Math.floor(step / 2) % preset.bass.length];

    // Lead melody voice
    const osc = ctx.createOscillator();
    const noteGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = preset.wave === 'sawtooth' || preset.wave === 'square' ? 1400 : 2800;

    osc.type = preset.wave;
    osc.frequency.setValueAtTime(noteFreq, now);

    const dur = (stepMs / 1000) * 0.92;
    noteGain.gain.setValueAtTime(0.001, now);
    noteGain.gain.linearRampToValueAtTime(0.45, now + 0.025);
    noteGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(masterGain);

    osc.start(now);
    osc.stop(now + dur + 0.02);

    // Subtle warm bass on even beats
    if (step % 2 === 0) {
      const bassOsc = ctx.createOscillator();
      const bassGain = ctx.createGain();
      bassOsc.type = 'sine';
      bassOsc.frequency.setValueAtTime(bassFreq, now);

      const bassDur = (stepMs / 1000) * 1.8;
      bassGain.gain.setValueAtTime(0.001, now);
      bassGain.gain.linearRampToValueAtTime(0.32, now + 0.03);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + bassDur);

      bassOsc.connect(bassGain);
      bassGain.connect(masterGain);

      bassOsc.start(now);
      bassOsc.stop(now + bassDur + 0.02);
    }

    step += 1;
  };

  playStep();
  const intervalId = setInterval(playStep, stepMs);

  return {
    setMuted(nextMuted) {
      if (ctx.state !== 'closed') {
        masterGain.gain.setTargetAtTime(nextMuted ? 0 : 0.16, ctx.currentTime, 0.03);
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(intervalId);
      try {
        ctx.close().catch(() => {});
      } catch {
        // Ignore close errors
      }
    },
  };
};

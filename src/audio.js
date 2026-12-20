/**
 * StavePad — Web Audio piano & metronome synthesizer
 */
(function (global) {
  'use strict';

  const StavePad = (global.StavePad = global.StavePad || {});

  let ctx = null;
  let unlocked = false;
  const activeVoices = new Set();

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx({ latencyHint: 'interactive' });
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    return ctx;
  }

  /**
   * iPadOS / iOS Safari requires unlocking AudioContext inside a user gesture.
   * Playing a 1-sample silent buffer ensures the very first metronome click is audible.
   */
  function unlock() {
    const audio = ensureContext();
    if (!audio || unlocked) return;
    try {
      if (audio.state === 'suspended') {
        void audio.resume();
      }
      const buffer = audio.createBuffer(1, 1, 22050);
      const src = audio.createBufferSource();
      src.buffer = buffer;
      src.connect(audio.destination);
      src.start(0);
      unlocked = true;
    } catch (_) {
      // ignore unlock errors
    }
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /**
   * Play a warm electric/acoustic piano tone at an exact AudioContext time.
   */
  function playNote(midi, durationSec, options = {}) {
    const audio = ensureContext();
    if (!audio) return null;

    const now = audio.currentTime;
    const startAt = Math.max(now, options.when ?? now);
    const volume = options.volume ?? 0.85;
    const dur = Math.max(0.12, durationSec ?? 0.65);

    const master = audio.createGain();
    master.gain.setValueAtTime(volume, startAt);
    master.connect(audio.destination);

    const freq = midiToFreq(midi);
    const harmonics = [
      { mult: 1, type: 'triangle', peak: 0.24, sustain: 0.1 },
      { mult: 2, type: 'sine', peak: 0.055, sustain: 0.015 },
      { mult: 3, type: 'sine', peak: 0.016, sustain: 0.003 }
    ];

    const oscs = harmonics.map((h) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = h.type;
      osc.frequency.setValueAtTime(freq * h.mult, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(h.peak, startAt + 0.008);
      gain.gain.setTargetAtTime(h.sustain, startAt + 0.01, Math.min(0.28, dur * 0.55));
      gain.gain.setTargetAtTime(0.0001, startAt + dur, 0.035);

      osc.connect(gain).connect(master);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.14);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      return osc;
    });

    const stopFn = () => {
      const t = audio.currentTime;
      try {
        master.gain.cancelScheduledValues(t);
        master.gain.setTargetAtTime(0.0001, t, 0.015);
        oscs.forEach((o) => {
          try {
            o.stop(t + 0.08);
          } catch (_) {
            // already stopped
          }
        });
      } catch (_) {
        // ignore
      }
      activeVoices.delete(stopFn);
    };

    activeVoices.add(stopFn);
    oscs[0].addEventListener(
      'ended',
      () => {
        master.disconnect();
        activeVoices.delete(stopFn);
      },
      { once: true }
    );

    return stopFn;
  }

  /**
   * Play a crisp wooden metronome tick.
   * @param {'accent'|'regular'|'countin'} kind
   * @param {number} [when]
   */
  function playMetronomeClick(kind = 'regular', when) {
    const audio = ensureContext();
    if (!audio) return;

    const now = audio.currentTime;
    const t = Math.max(now, when ?? now);

    const osc = audio.createOscillator();
    const gain = audio.createGain();

    if (kind === 'accent') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1320, t);
      osc.frequency.exponentialRampToValueAtTime(880, t + 0.035);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    } else if (kind === 'countin') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(660, t + 0.03);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    }

    osc.connect(gain).connect(audio.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.075);
  }

  function stopAll() {
    for (const stop of Array.from(activeVoices)) {
      stop();
    }
    activeVoices.clear();
  }

  StavePad.audio = {
    ensureContext,
    unlock,
    playNote,
    playMetronomeClick,
    stopAll,
    get currentTime() {
      return ctx ? ctx.currentTime : 0;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);

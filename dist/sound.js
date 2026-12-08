'use strict';

const arcadeSound = (() => {
  const storageKey = 'disctrack.sound.v1';
  const button = document.getElementById('sound');
  let enabled = true;
  let context;
  let master;
  let noise;
  try { enabled = localStorage.getItem(storageKey) !== 'off'; } catch { /* Default to sound on. */ }

  function updateButton() {
    button.textContent = enabled ? 'Sound on' : 'Sound off';
    button.setAttribute('aria-pressed', String(enabled));
  }

  async function unlock() {
    if (!enabled) return false;
    try {
      if (!context) {
        const Engine = window.AudioContext || window.webkitAudioContext;
        context = new Engine();
        master = context.createGain();
        master.gain.value = .65;
        master.connect(context.destination);
        noise = context.createBuffer(1, Math.ceil(context.sampleRate * .3), context.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
      }
      if (context.state !== 'running') await context.resume();
      return context.state === 'running';
    } catch {
      button.textContent = 'Sound unavailable';
      return false;
    }
  }

  function note(at, from, to, duration, volume, type = 'triangle') {
    const wave = context.createOscillator();
    const gain = context.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(from, at);
    wave.frequency.exponentialRampToValueAtTime(to, at + duration);
    gain.gain.setValueAtTime(.001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + .012);
    gain.gain.exponentialRampToValueAtTime(.001, at + duration);
    wave.connect(gain).connect(master);
    wave.start(at);
    wave.stop(at + duration + .01);
  }

  function hiss(at, from, to, duration, volume) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.Q.value = .7;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(.001, at + duration);
    source.connect(filter).connect(gain).connect(master);
    source.start(at);
    source.stop(at + duration);
  }

  function chime(at, notes, step = .09) {
    notes.forEach((frequency, index) => note(at + step * index, frequency, frequency * 1.025, .18, .23));
  }

  const cues = {
    start(at) {
      note(at, 1150, 1270, .16, .13, 'sine');
      chime(at + .095, [392, 587]);
    },
    throw(at) {
      hiss(at, 4100, 480, .24, .64);
      note(at, 420, 135, .15, .12, 'sine');
    },
    catch(at) {
      note(at, 175, 63, .09, .38, 'sine');
      chime(at + .026, [523, 784], .07);
    },
    combo(at) {
      note(at, 195, 74, .09, .38, 'sine');
      chime(at + .018, [587, 784, 1047], .065);
    },
    turnover(at) {
      hiss(at, 1900, 520, .16, .33);
      note(at + .015, 280, 91, .18, .23, 'sawtooth');
    },
    tick(at) { note(at, 880, 730, .06, .19, 'sine'); },
    win(at) { chime(at, [392, 523, 659, 784, 1047], .11); },
    finish(at) { chime(at, [392, 330, 262], .11); },
    select(at) { note(at, 450, 620, .08, .14); }
  };
  function play(cue) {
    if (enabled && context?.state === 'running') cues[cue](context.currentTime + .01);
  }
  button.addEventListener('click', async () => {
    enabled = !enabled;
    if (master) master.gain.value = enabled ? .65 : 0;
    try { localStorage.setItem(storageKey, enabled ? 'on' : 'off'); } catch { /* Keep this visit's preference. */ }
    updateButton();
    if (enabled && await unlock()) play('select');
  });
  updateButton();
  return { unlock, play };
})();

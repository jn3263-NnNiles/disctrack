'use strict';

(() => {
  const el = (id) => document.getElementById(id);
  const canvas = el('pitch-canvas');
  const ctx = canvas.getContext('2d');
  const arcade = el('arcade');
  const start = el('start-match');
  const launcher = el('throw-disc');
  const levels = Array.from(el('difficulty').querySelectorAll('button'));
  const arrows = [el('aim-up'), el('aim-down')];
  const bars = Array.from(el('drive-progress').children);
  const key = 'disctrack.arcade.v1';
  const lime = '#dcff76';
  const pink = '#ffc1e3';
  const stations = [143, 312, 482, 688];
  const centers = [190, 214, 172];
  const settings = {
    rookie: { stall: 12, low: .56, high: .86, catch: 35, block: 13, speed: 1.36, cut: 54, note: '12-second stall count. The lime dot shows where to lead your pass.' },
    pro: { stall: 8, low: .63, high: .79, catch: 21, block: 18, speed: 2.05, cut: 76, note: '8-second stall count, faster cuts and a tighter power window.' }
  };
  let mode = 'rookie';
  let state = fresh('ready');
  let record = restore();
  let frameTime;
  let sound = false;
  let audio;

  function fresh(phase) {
    return { phase, stage: 0, clock: 0, time: 0, y: 192, aim: 192, power: 0, charging: false, flight: null };
  }
  function rules() { return settings[mode]; }
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function mix(a, b, n) { return a + (b - a) * n; }
  function receiver(stage, time) { return centers[stage] + Math.sin(time * rules().speed + stage * 1.15) * rules().cut; }
  function defender(stage, time) { return 195 + Math.sin(time * rules().speed * .86 + stage * .9 + 2.4) * 91; }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && Number.isSafeInteger(saved.wins) && saved.wins >= 0 &&
          Number.isSafeInteger(saved.games) && saved.games >= saved.wins &&
          (saved.best === null || (Number.isFinite(saved.best) && saved.best > 0))) return saved;
    } catch {
      // The game can run without local storage.
    }
    return { wins: 0, games: 0, best: null };
  }
  function setRecord() {
    el('record-wins').textContent = record.wins;
    el('record-games').textContent = record.games;
    el('record-best').textContent = record.best === null ? '—' : record.best.toFixed(1) + 's';
  }
  function setDifficulty(next) {
    mode = next;
    for (const button of levels) button.setAttribute('aria-pressed', String(button.dataset.level === mode));
    el('difficulty-note').textContent = rules().note;
    el('power-window').style.left = rules().low * 100 + '%';
    el('power-window').style.width = (rules().high - rules().low) * 100 + '%';
  }
  function playing() { return state.phase === 'playing'; }
  function active() { return playing() || state.phase === 'flight'; }

  function showOverlay(reason) {
    el('match-overlay').hidden = active();
    for (const button of levels) button.disabled = active();
    if (active()) return;
    const ready = state.phase === 'ready';
    const win = state.phase === 'won';
    el('overlay-label').textContent = ready ? 'SUDDEN DEATH' : win ? 'FINAL • 15–14' : 'FINAL • 14–15';
    el('overlay-title').textContent = ready ? 'Win the final point.' : win ? 'You win!' : 'Turnover.';
    el('overlay-detail').textContent = reason || 'Lead your moving teammate and release in the lime zone on the power meter.';
    start.textContent = ready ? 'Play match' : 'Play again';
  }
  function updateDisplay() {
    const remaining = Math.max(0, rules().stall - state.clock);
    const stall = el('stall');
    el('home-score').textContent = state.phase === 'won' ? '15' : '14';
    el('away-score').textContent = state.phase === 'lost' ? '15' : '14';
    el('match-state').textContent = playing() ? 'STALL COUNT' : state.phase === 'flight' ? 'IN FLIGHT' : state.phase === 'ready' ? 'MATCH POINT' : 'FINAL';
    stall.textContent = playing() ? Math.ceil(remaining) + 's' : '—';
    stall.classList.toggle('urgent', playing() && remaining <= 3);
    el('drive-label').textContent = state.stage + ' / 3 PASSES';
    bars.forEach((bar, index) => bar.classList.toggle('complete', index < state.stage));
    const percent = Math.round(state.power * 100) + '%';
    el('power-fill').style.width = percent;
    el('power-needle').style.left = percent;
    el('power-value').textContent = percent;
    launcher.disabled = !playing();
    launcher.classList.toggle('charging', state.charging);
    for (const button of arrows) button.disabled = !playing();
  }
  function startMatch() {
    state = fresh('playing');
    el('play-status').textContent = 'Find your first cutter.';
    showOverlay();
    updateDisplay();
    tone([330, 440]);
    canvas.focus({ preventScroll: true });
  }
  function endMatch(win, reason) {
    state.phase = win ? 'won' : 'lost';
    state.charging = false;
    state.power = 0;
    record.games += 1;
    if (win) {
      record.wins += 1;
      record.best = record.best === null ? state.time : Math.min(record.best, state.time);
    }
    try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Keep the in-memory record. */ }
    el('play-status').textContent = reason;
    showOverlay(reason);
    setRecord();
    updateDisplay();
    tone(win ? [440, 550, 660, 880] : [234, 175]);
    start.focus({ preventScroll: true });
  }
  function aimBy(amount) {
    if (playing()) state.aim = clamp(state.aim + amount, 48, 336);
  }
  function aimAt(event) {
    if (!playing()) return;
    const bounds = canvas.getBoundingClientRect();
    state.aim = clamp((event.clientY - bounds.top) * canvas.height / bounds.height, 48, 336);
  }
  function begin() {
    if (!playing() || state.charging) return;
    state.charging = true;
    state.power = 0;
    updateDisplay();
  }
  function cancel() {
    if (!state.charging) return;
    state.charging = false;
    state.power = 0;
    updateDisplay();
  }
  function release() {
    if (!playing() || !state.charging) return;
    const { stage, power, aim, y, clock } = state;
    const startX = stations[stage];
    const targetX = stations[stage + 1];
    const duration = .75 - .18 * power;
    const crossing = .57;
    const crossY = mix(y, aim, crossing);
    const weak = power < rules().low;
    const hard = power > rules().high;
    const block = !weak && !hard && Math.abs(crossY - defender(stage, clock + duration * crossing)) < rules().block;
    const offTarget = Math.abs(aim - receiver(stage, clock + duration)) > rules().catch;
    let miss = '';
    let toX = targetX;
    let toY = aim;
    if (weak) {
      toX = mix(startX, targetX, .34 + power);
      miss = 'Too short. Hold until the needle enters the lime window.';
    } else if (hard) {
      toX = Math.min(774, targetX + 65);
      miss = 'Overthrown. Release inside the lime window.';
    } else if (block) {
      toX = mix(startX, targetX, crossing);
      toY = crossY;
      miss = 'Intercepted. Wait for the defender to clear the lane.';
    } else if (offTarget) {
      miss = 'Incomplete. Aim ahead of your moving teammate.';
    }
    state.flight = { fromX: startX, fromY: y, toX, toY, duration: block ? duration * crossing : duration, time: 0, miss };
    state.phase = 'flight';
    state.charging = false;
    el('play-status').textContent = 'Disc in the air…';
    updateDisplay();
    tone([520]);
  }
  function settle() {
    const { miss } = state.flight;
    state.flight = null;
    state.power = 0;
    if (miss) {
      endMatch(false, miss);
      return;
    }
    state.y = receiver(state.stage, state.clock);
    state.stage += 1;
    if (state.stage === 3) {
      endMatch(true, 'Three catches. You scored the winning point in ' + state.time.toFixed(1) + ' seconds.');
      return;
    }
    state.phase = 'playing';
    state.clock = 0;
    state.aim = receiver(state.stage, .62);
    el('play-status').textContent = state.stage === 2 ? 'Two complete. Hit the end zone to win.' : 'One complete. Find the next open cutter.';
    tone([520, 690]);
  }
  function tick(delta) {
    if (!active()) return;
    state.clock += delta;
    state.time += delta;
    if (state.phase === 'flight') {
      state.flight.time += delta;
      if (state.flight.time >= state.flight.duration) settle();
    } else if (state.clock >= rules().stall) {
      endMatch(false, 'Stall out. Release the disc before the count reaches zero.');
    } else if (state.charging) {
      state.power = (state.power + delta * 1.14) % 1;
    }
  }

  function fill(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function circle(x, y, radius, color, outline = false) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    if (outline) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  function label(text, x, y, color, size = 13) {
    ctx.fillStyle = color;
    ctx.font = '800 ' + size + 'px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }
  function pitch() {
    fill(0, 0, 800, 384, '#251f38');
    for (let i = 0; i < 10; i += 1) fill(34 + i * 73.2, 40, 73.3, 304, i % 2 ? '#413a60' : '#393556');
    fill(34, 40, 94, 304, '#3c3559');
    fill(650, 40, 116, 304, '#4d4764');
    ctx.strokeStyle = '#bfb0dc90';
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 40, 732, 304);
    line(128, 40, 128, 344, '#bfb0dc90', 2);
    line(650, 40, 650, 344, '#d5f48780', 2);
    ctx.setLineDash([3, 7]);
    for (const x of [232, 316, 400, 483, 568]) line(x, 40, x, 344, '#aaa0bf46');
    for (const y of [115, 192, 269]) line(128, y, 650, y, '#aaa0bf39');
    ctx.setLineDash([]);
    for (const x of [34, 128, 650, 766]) {
      for (const y of [40, 344]) fill(x - 3, y - 4, 6, 8, '#e5a479');
    }
    label('ULTIMATE FIELD', 106, 20, '#c7b8dd');
    label('ATTACKING RIGHT', 693, 20, lime);
    label('END ZONE', 710, 318, '#def5aa');
    label('DEFEND', 78, 318, '#d7b7dd');
  }
  function player(x, y, color, name) {
    fill(x - 10, y + 9, 22, 6, '#1a112f99');
    fill(x - 10, y - 9, 21, 20, '#171126');
    fill(x - 6, y - 15, 13, 9, '#171126');
    fill(x - 8, y - 5, 17, 11, color);
    fill(x - 4, y - 14, 9, 8, '#e6c7aa');
    fill(x - 5, y + 6, 4, 5, '#4e395c');
    fill(x + 3, y + 6, 4, 5, '#4e395c');
    label(name, x, y + 26, color, canvas.clientWidth < 500 ? 19 : 13);
  }
  function disc(x, ground, height) {
    circle(x, ground + 2, 5, '#17102288');
    const y = ground - height;
    ctx.beginPath();
    ctx.ellipse(x, y, 9, 3.8, -.18, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdfc';
    ctx.fill();
    line(x - 4, y, x + 4, y - 1, '#9870d7');
  }
  function draw() {
    pitch();
    const stage = Math.min(2, state.stage);
    const x = stations[stage];
    const targetX = stations[stage + 1];
    if (state.phase === 'won') {
      player(stations[3], state.y, lime, 'GOAL');
      disc(stations[3] + 18, state.y - 5, 0);
      return;
    }
    if (playing()) {
      ctx.setLineDash([6, 7]);
      line(x, state.y, targetX, state.aim, '#f9f5ffc4', 2);
      ctx.setLineDash([]);
      circle(targetX, state.aim, 10, '#fff', true);
      if (mode === 'rookie') circle(targetX, receiver(stage, state.clock + .62), 6, lime);
    }
    player(x, state.y, lime, 'YOU');
    player(targetX, receiver(stage, state.clock), lime, stage === 2 ? 'END ZONE CUT' : 'CUTTER');
    player(mix(x, targetX, .57), defender(stage, state.clock), pink, 'DEFENDER');
    if (state.flight) {
      const { time, duration, fromX, fromY, toX, toY } = state.flight;
      const t = clamp(time / duration, 0, 1);
      disc(mix(fromX, toX, t), mix(fromY, toY, t), Math.sin(t * Math.PI) * 36);
    } else if (state.phase !== 'lost') {
      disc(x + 18, state.y - 5, 0);
    }
  }
  function tone(frequencies) {
    if (!sound || !audio) return;
    frequencies.forEach((frequency, index) => {
      const beginAt = audio.currentTime + index * .09;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(.085, beginAt);
      gain.gain.exponentialRampToValueAtTime(.001, beginAt + .15);
      osc.connect(gain).connect(audio.destination);
      osc.start(beginAt);
      osc.stop(beginAt + .15);
    });
  }
  function navigate() {
    const hash = location.hash;
    const trainingOpen = hash === '#practice' || hash === '#history';
    arcade.hidden = trainingOpen;
    el('practice').hidden = !trainingOpen;
    cancel();
    frameTime = undefined;
    for (const link of document.querySelectorAll('nav a')) {
      if (link.hash === (trainingOpen ? '#practice' : '#arcade')) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (hash === '#history') el('history').scrollIntoView();
  }

  start.addEventListener('click', startMatch);
  for (const button of levels) button.addEventListener('click', () => setDifficulty(button.dataset.level));
  arrows[0].addEventListener('click', () => aimBy(-12));
  arrows[1].addEventListener('click', () => aimBy(12));
  canvas.addEventListener('pointerdown', aimAt);
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || event.buttons) aimAt(event);
  });
  launcher.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    launcher.setPointerCapture(event.pointerId);
    begin();
  });
  launcher.addEventListener('pointerup', release);
  launcher.addEventListener('pointercancel', cancel);
  launcher.addEventListener('click', (event) => {
    if (event.detail !== 0) return;
    if (state.charging) release();
    else begin();
  });

  function hasFocus() { return !arcade.hidden && [canvas, launcher].includes(document.activeElement); }
  addEventListener('keydown', (event) => {
    if (!hasFocus() || !playing()) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) begin();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      aimBy(event.key === 'ArrowUp' ? -7 : 7);
    }
  });
  addEventListener('keyup', (event) => {
    if (event.code !== 'Space' || !hasFocus() || !state.charging) return;
    event.preventDefault();
    release();
  });
  addEventListener('blur', cancel);
  canvas.addEventListener('blur', cancel);
  launcher.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', () => { frameTime = undefined; cancel(); });
  addEventListener('hashchange', navigate);
  el('sound').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (!sound) {
      try {
        audio ??= new AudioContext();
        await audio.resume();
      } catch {
        button.textContent = 'Sound unavailable';
        return;
      }
    }
    sound = !sound;
    button.textContent = sound ? 'Sound on' : 'Sound off';
    button.setAttribute('aria-pressed', String(sound));
    tone([330, 440]);
  });

  function frame(time) {
    if (!arcade.hidden && !document.hidden) {
      tick(frameTime === undefined ? 0 : Math.min(.05, (time - frameTime) / 1000));
      if (active()) updateDisplay();
      draw();
      frameTime = time;
    }
    requestAnimationFrame(frame);
  }
  setDifficulty(mode);
  setRecord();
  showOverlay();
  updateDisplay();
  navigate();
  requestAnimationFrame(frame);
})();

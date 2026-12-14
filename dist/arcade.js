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
  const gameButtons = Array.from(el('game-modes').querySelectorAll('button'));
  const routeButtons = Array.from(el('routes').querySelectorAll('button'));
  const lime = '#dcff76';
  const pink = '#ffc1e3';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const stations = [143, 312, 482, 688];
  const routeStations = [143, 282, 432, 570, 688];
  const historyKey = 'disctrack.matches.v1';
  const rushTime = 35;
  const rushGoal = 7;
  const games = {
    universe: {
      title: 'UNIVERSE POINT', description: '14–14. Three passes to the end zone. One turnover ends the match.',
      tag: 'SUDDEN DEATH', heading: 'Win the final point.', action: 'Play match', objective: 'Drive',
      prompt: 'Lead your moving teammate and release in the lime zone on the power meter.',
      key: 'disctrack.arcade.v1'
    },
    rush: {
      title: 'COMBO RUSH', description: '35 seconds. Complete seven catches and chase your highest combo score.',
      tag: 'TIME ATTACK', heading: 'Keep the disc moving.', action: 'Start rush', objective: 'Combo',
      prompt: 'Catches build a score multiplier up to ×5. A miss resets the streak and costs four seconds.',
      key: 'disctrack.arcade.rush.v1'
    },
    playbook: {
      title: 'PLAYBOOK', description: 'Choose a safe cut or a risky deep shot. Reach the end zone before your second turnover.',
      tag: 'TACTICAL DRIVE', heading: 'Call your route.', action: 'Start drive', objective: 'Field position',
      prompt: 'Safe cuts advance one zone. Deep shots skip a zone and demand more power and accuracy.',
      key: 'disctrack.arcade.playbook.v1'
    },
    lab: {
      title: 'THROW LAB', description: 'Practice timing and aim with no defenders, timer, or turnover limit.',
      tag: 'OPEN PRACTICE', heading: 'Learn the throw.', action: 'Start practice', objective: 'Practice catches',
      prompt: 'Aim at the lime dot. Hold to build power, then release in the highlighted window. Complete three catches.',
      key: 'disctrack.arcade.lab.v1'
    }
  };
  const centers = [190, 214, 172];
  const settings = {
    rookie: { stall: 12, low: .56, high: .86, catch: 35, block: 13, speed: 1.36, cut: 54, note: '12-second stall count. The lime dot shows where to lead your pass.' },
    pro: { stall: 8, low: .63, high: .79, catch: 21, block: 18, speed: 2.05, cut: 76, note: '8-second stall count, faster cuts and a tighter power window.' }
  };
  let difficulty = 'rookie';
  let game = 'universe';
  let windEnabled = false;
  let state = fresh('ready');
  let record = restore();
  let matches = readMatches();
  let frameTime;

  function fresh(phase) {
    return {
      phase, paused: false, stage: 0, clock: 0, time: 0, y: 192, aim: 192, power: 0,
      charging: false, flight: null, lastShot: null, marker: null, route: 'safe', lives: 2, catches: 0,
      combo: 0, score: 0, penalty: 0, wind: 0
    };
  }
  const practiceRules = { ...settings.rookie, low: .45, high: .90, catch: 48, speed: .88, cut: 40 };
  function rules() { return lab() ? practiceRules : settings[difficulty]; }
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function mix(a, b, n) { return a + (b - a) * n; }
  function lab() { return game === 'lab'; }
  function rush() { return game === 'rush'; }
  function playbook() { return game === 'playbook'; }
  function crosswind(stage) {
    return lab() || !windEnabled ? 0 : ((stage + state.catches) % 3 === 1 ? -state.wind : state.wind);
  }
  function paintWind() {
    const indicator = el('wind-readout');
    indicator.hidden = lab() || !windEnabled || !active();
    if (!indicator.hidden) indicator.textContent = crosswind(state.stage) > 0
      ? 'Wind pushes the disc down. Aim higher.' : 'Wind pushes the disc up. Aim lower.';
  }
  function fieldStations() { return playbook() ? routeStations : stations; }
  function routeStep(route) { return playbook() && route === 'deep' ? 2 : 1; }
  function canGoDeep() { return playbook() && state.stage < routeStations.length - 2; }
  function target(stage, route) {
    return Math.min(stage + routeStep(route), fieldStations().length - 1);
  }
  function lane(stage, route, time) {
    const deep = playbook() && route === 'deep';
    const base = centers[stage % centers.length] + (playbook() ? deep ? -47 : 30 : 0);
    const phase = stage * 1.15 + (rush() ? state.catches * .86 : 0);
    return clamp(base + Math.sin(time * rules().speed + phase) * rules().cut, 53, 329);
  }
  function defender(stage, time) {
    return 195 + Math.sin(time * rules().speed * .86 + stage * .9 + 2.4) * 91;
  }
  function powerWindow(route) {
    const deep = playbook() && route === 'deep';
    return deep ? { low: rules().low + .12, high: Math.min(.97, rules().high + .045) } : rules();
  }
  function duration(power, route) {
    return .75 - .18 * power + (playbook() && route === 'deep' ? .20 : 0);
  }
  function remainingTime() {
    return lab() ? Infinity : rush() ? rushTime - state.time - state.penalty : rules().stall - state.clock;
  }
  function readMatches() {
    try {
      const stored = JSON.parse(localStorage.getItem(historyKey));
      if (Array.isArray(stored)) return stored.filter((item) => item &&
        Object.hasOwn(games, item.game) && typeof item.won === 'boolean' &&
        Number.isFinite(item.score) && Number.isFinite(item.time) &&
        Number.isFinite(Date.parse(new Date(item.date))) &&
        ['Rookie', 'Pro', 'Practice'].includes(item.difficulty)).slice(0, 12);
    } catch { /* Use an empty history if storage fails. */ }
    return [];
  }
  function renderMatches() {
    const list = el('match-history');
    list.replaceChildren();
    el('match-history-empty').hidden = matches.length > 0;
    const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
    for (const match of matches) {
      const row = document.createElement('li');
      const name = document.createElement('strong');
      const detail = document.createElement('span');
      const result = document.createElement('span');
      name.textContent = games[match.game].title;
      detail.textContent = match.difficulty + (match.wind ? ' · Wind' : '') + ' · ' + calendar.format(match.date);
      result.textContent = (match.won ? 'Won' : 'Finished') + ' · ' + (match.game === 'rush' ? match.score + ' pts' : match.time.toFixed(1) + 's');
      row.append(name, detail, result);
      list.append(row);
    }
  }
  function rememberMatch(won) {
    matches = [{
      game, won, score: state.score, time: state.time, date: Date.now(),
      difficulty: lab() ? 'Practice' : difficulty === 'pro' ? 'Pro' : 'Rookie',
      wind: !lab() && windEnabled
    }, ...matches].slice(0, 12);
    try { localStorage.setItem(historyKey, JSON.stringify(matches)); } catch { /* Keep the in-memory history. */ }
    renderMatches();
  }
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(games[game].key));
      if (saved && Number.isSafeInteger(saved.wins) && saved.wins >= 0 &&
          Number.isSafeInteger(saved.games) && saved.games >= saved.wins &&
          (saved.best === null || (Number.isFinite(saved.best) && saved.best >= 0))) return saved;
    } catch {
      // The game can run without local storage.
    }
    return { wins: 0, games: 0, best: null };
  }
  function setRecord() {
    el('record-wins').textContent = record.wins;
    el('record-games').textContent = record.games;
    el('record-label').textContent = rush() ? 'Best score' : 'Best time';
    el('record-best').textContent = record.best === null ? '—' : rush() ? String(record.best) : record.best.toFixed(1) + 's';
  }
  function setDifficulty(next) {
    difficulty = next;
    for (const button of levels) button.setAttribute('aria-pressed', String(button.dataset.level === difficulty));
    el('difficulty-note').textContent = lab() ? 'Throw Lab uses a wider release window and slower receivers.' : rush()
      ? (difficulty === 'rookie' ? 'Wider catching window and a lead marker.' : 'Faster cutters and a tighter power window.')
      : rules().note;
    updatePowerWindow();
  }
  function updatePowerWindow() {
    const { low, high } = powerWindow(state.route);
    el('power-window').style.left = low * 100 + '%';
    el('power-window').style.width = (high - low) * 100 + '%';
  }
  function chooseRoute(route) {
    if (!playbook() || state.phase === 'flight' || state.charging || (route === 'deep' && !canGoDeep())) return;
    state.route = route;
    state.aim = lane(state.stage, route, state.clock + duration(.72, route));
    updatePowerWindow();
    updateDisplay();
    arcadeSound.play('select');
  }
  function selectGame(next) {
    game = next;
    state = fresh('ready');
    record = restore();
    el('share-status').textContent = '';
    el('share-url').hidden = true;
    el('game-title').textContent = games[game].title;
    el('game-description').textContent = games[game].description;
    el('objective-title').textContent = games[game].objective;
    el('home-label').textContent = lab() ? 'CATCHES' : rush() ? 'SCORE' : playbook() ? 'ZONES' : 'YOUR TEAM';
    el('away-label').textContent = lab() ? 'TARGET' : rush() ? 'MULTIPLIER' : playbook() ? 'CHANCES' : 'RIVALS';
    el('play-status').textContent = games[game].prompt;
    el('routes').hidden = !playbook();
    el('drive-progress').hidden = game !== 'universe' && !lab();
    for (const button of gameButtons) button.setAttribute('aria-pressed', String(button.dataset.game === game));
    setDifficulty(difficulty);
    setRecord();
    showLastThrow();
    showOverlay();
    updateDisplay();
  }
  function playing() { return state.phase === 'playing' && !state.paused; }
  function active() { return state.phase === 'playing' || state.phase === 'flight'; }

  function showOverlay(reason) {
    el('match-overlay').hidden = active() && !state.paused;
    for (const button of gameButtons) button.disabled = active();
    el('wind-toggle').disabled = active() || lab();
    for (const button of levels) button.disabled = active() || lab();
    el('end-run').hidden = !active();
    el('pause-run').hidden = !active();
    el('pause-run').textContent = state.paused ? 'Resume' : 'Pause';
    el('end-run').textContent = rush() ? 'End run' : 'Restart';
    if (state.paused) {
      el('overlay-label').textContent = 'ON HOLD';
      el('overlay-title').textContent = 'Match paused.';
      el('overlay-detail').textContent = 'Resume to continue from the same position and time.';
      start.textContent = 'Resume';
      return;
    }
    if (active()) return;
    const ready = state.phase === 'ready';
    const win = state.phase === 'won';
    el('overlay-label').textContent = ready ? games[game].tag : lab() ? 'PRACTICE COMPLETE' : rush() ? 'RUN COMPLETE' : playbook() ? 'DRIVE COMPLETE' : win ? 'FINAL • 15–14' : 'FINAL • 14–15';
    el('overlay-title').textContent = ready ? games[game].heading : win ? (lab() ? 'Practice complete!' : rush() ? 'Target cleared!' : 'You win!') : (rush() ? 'Time to try again.' : 'Turnover.');
    el('overlay-detail').textContent = reason || games[game].prompt;
    start.textContent = ready ? games[game].action : 'Play again';
  }
  function showLastThrow() {
    const shot = state.lastShot;
    el('shot-feedback').hidden = !shot;
    el('shot-empty').hidden = Boolean(shot);
    if (!shot) return;
    el('shot-power').textContent = shot.power + '% (' + shot.timing + ')';
    el('shot-aim').textContent = shot.aim;
    el('shot-result').textContent = shot.result;
  }
  function updateDisplay() {
    const remaining = Math.max(0, remainingTime());
    paintWind();
    const stall = el('stall');
    el('home-score').textContent = lab() ? state.catches : rush() ? state.score : playbook() ? state.stage + '/4' : state.phase === 'won' ? '15' : '14';
    el('away-score').textContent = lab() ? 3 : rush() ? '×' + Math.max(1, Math.min(5, state.combo)) : playbook() ? state.lives : state.phase === 'lost' ? '15' : '14';
    el('match-state').textContent = state.paused ? 'PAUSED' : lab() && active() ? 'FREE THROW' : rush() && active() ? 'TIME LEFT' : playing() ? 'STALL COUNT' : state.phase === 'flight' ? 'IN FLIGHT' : state.phase === 'ready' ? games[game].tag : 'FINAL';
    stall.textContent = !lab() && (state.paused || playing() || (rush() && active())) ? Math.ceil(remaining) + 's' : '—';
    stall.classList.toggle('urgent', active() && remaining <= 3);
    el('drive-label').textContent = rush() ? state.catches + ' / ' + rushGoal + ' CATCHES' : playbook() ? state.stage + ' / 4 ZONES' : state.stage + ' / 3 PASSES';
    bars.forEach((bar, index) => bar.classList.toggle('complete', index < state.stage));
    const percent = Math.round(state.power * 100) + '%';
    el('power-fill').style.width = percent;
    el('power-needle').style.left = percent;
    el('power-value').textContent = percent;
    launcher.disabled = !playing();
    launcher.classList.toggle('charging', state.charging);
    for (const button of arrows) button.disabled = !playing();
    for (const button of routeButtons) {
      button.disabled = !playing() || state.charging || (button.dataset.route === 'deep' && !canGoDeep());
      button.setAttribute('aria-pressed', String(button.dataset.route === state.route));
    }
  }
  function togglePause() {
    if (!active()) return;
    if (!state.paused) cancel();
    state.paused = !state.paused;
    frameTime = undefined;
    showOverlay();
    updateDisplay();
    (state.paused ? start : canvas).focus({ preventScroll: true });
  }
  function startMatch() {
    if (state.paused) {
      togglePause();
      return;
    }
    const match = fresh('playing');
    state = match;
    match.wind = (Math.random() < .5 ? -1 : 1) * 42;
    showLastThrow();
    arcadeSound.unlock().then((ready) => {
      if (ready && state === match && active()) arcadeSound.play('start');
    });
    el('play-status').textContent = playbook() ? 'Choose your route before the stall count expires.' : 'Find your first cutter.';
    updatePowerWindow();
    showOverlay();
    updateDisplay();
    canvas.focus({ preventScroll: true });
  }
  function endMatch(win, reason) {
    if (state.flight && state.lastShot) {
      state.lastShot.result = 'Run ended';
      showLastThrow();
    }
    state.phase = win ? 'won' : 'lost';
    state.paused = false;
    state.charging = false;
    state.power = 0;
    state.flight = null;
    record.games += 1;
    if (win) record.wins += 1;
    if (rush()) record.best = Math.max(record.best ?? 0, state.score);
    else if (win) record.best = record.best === null ? state.time : Math.min(record.best, state.time);
    try { localStorage.setItem(games[game].key, JSON.stringify(record)); } catch { /* Keep the in-memory record. */ }
    rememberMatch(win);
    el('play-status').textContent = reason;
    showOverlay(reason);
    setRecord();
    updateDisplay();
    arcadeSound.play(win ? 'win' : 'finish');
    start.focus({ preventScroll: true });
  }
  function endRush() {
    endMatch(state.catches >= rushGoal, state.catches + ' catches. Final score: ' + state.score + ' points.');
  }
  function resetPossession() {
    state.phase = 'playing';
    state.clock = 0;
    state.power = 0;
    state.charging = false;
    state.flight = null;
    state.route = 'safe';
    state.aim = lane(state.stage, state.route, .62);
    updatePowerWindow();
  }
  function turnover(reason) {
    arcadeSound.play('turnover');
    if (lab()) {
      el('play-status').textContent = reason + ' Try again from the same spot.';
      resetPossession();
      return;
    }
    if (rush()) {
      state.combo = 0;
      state.penalty += 4;
      if (remainingTime() <= 0) {
        endRush();
        return;
      }
      el('play-status').textContent = reason + ' −4 seconds and streak reset.';
    } else if (playbook()) {
      state.lives -= 1;
      if (state.lives === 0) {
        endMatch(false, reason);
        return;
      }
      el('play-status').textContent = reason + ' One more chance from this zone.';
    } else {
      endMatch(false, reason);
      return;
    }
    resetPossession();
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
    const { stage, route, power, aim, y, clock } = state;
    const field = fieldStations();
    const arrival = target(stage, route);
    const startX = field[stage];
    const targetX = field[arrival];
    const airtime = duration(power, route);
    const crossing = .57;
    const drift = crosswind(stage);
    const crossY = mix(y, aim, crossing) + drift * crossing ** 2;
    const window = powerWindow(route);
    const weak = power < window.low;
    const hard = power > window.high;
    const block = !lab() && !weak && !hard && Math.abs(crossY - defender(stage, clock + airtime * crossing)) < rules().block;
    const catchRadius = rules().catch + (playbook() ? route === 'deep' ? -9 : 8 : 0);
    const aimError = aim + drift - lane(stage, route, clock + airtime);
    const offTarget = Math.abs(aimError) > catchRadius;
    let miss = '';
    let toX = targetX;
    let toY = clamp(aim + drift, 16, 368);
    if (weak) {
      toX = mix(startX, targetX, .34 + power * .72);
      miss = 'Too short. Release in the lime window.';
    } else if (hard) {
      toX = Math.min(774, targetX + 65);
      miss = 'Overthrown. Release in the lime window.';
    } else if (block) {
      toX = mix(startX, targetX, crossing);
      toY = crossY;
      miss = 'Intercepted. Wait for a clear lane.';
    } else if (offTarget) {
      miss = 'Incomplete. Aim ahead of your teammate.';
    }
    const timing = weak ? 'too soft' : hard ? 'too hard' : 'in range';
    const aimLabel = weak || hard || block ? '—' : offTarget ? (aimError < 0 ? 'Too high' : 'Too low') : 'On target';
    state.lastShot = { power: Math.round(power * 100), timing, aim: aimLabel, result: 'In flight' };
    showLastThrow();
    state.flight = { fromX: startX, fromY: y, toX, toY, duration: block ? airtime * crossing : airtime, time: 0, miss, arrival, bend: drift * (block ? crossing ** 2 : 1) };
    state.phase = 'flight';
    state.charging = false;
    el('play-status').textContent = 'Disc in the air…';
    updateDisplay();
    arcadeSound.play('throw');
  }
  function settle() {
    const { miss, arrival, toX, toY } = state.flight;
    state.marker = { x: toX, y: toY, hit: !miss, start: state.time };
    state.flight = null;
    state.lastShot.result = miss ? miss.split('.')[0] : 'Caught';
    showLastThrow();
    if (miss) {
      turnover(miss);
      return;
    }
    state.y = lane(state.stage, state.route, state.clock);
    state.catches += 1;
    state.stage = arrival;
    if (rush()) {
      state.combo += 1;
      const multiplier = Math.min(5, state.combo);
      state.score += 100 * multiplier;
      if (arrival === stations.length - 1) {
        state.stage = 0;
        state.y = 192;
      }
      el('play-status').textContent = 'Catch! +' + (100 * multiplier) + ' points · ×' + multiplier + ' combo.';
      arcadeSound.play(multiplier > 1 ? 'combo' : 'catch');
    } else if (arrival === fieldStations().length - 1) {
      endMatch(true, 'End zone catch! You scored in ' + state.time.toFixed(1) + ' seconds.');
      return;
    } else {
      el('play-status').textContent = playbook() ? 'Catch complete. Choose your next route.' : 'Catch complete. Find the next open cutter.';
      arcadeSound.play('catch');
    }
    resetPossession();
  }
  function tick(delta) {
    if (!active() || state.paused) return;
    const previous = Math.ceil(remainingTime());
    state.clock += delta;
    state.time += delta;
    const remaining = remainingTime();
    const seconds = Math.ceil(remaining);
    if (seconds > 0 && seconds <= 3 && seconds < previous && (rush() || playing())) arcadeSound.play('tick');
    if (rush() && remaining <= 0) {
      endRush();
    } else if (state.phase === 'flight') {
      state.flight.time += delta;
      if (state.flight.time >= state.flight.duration) settle();
    } else if (remaining <= 0) {
      turnover('Stall out. Release before the count reaches zero.');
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
  function flightPoint(flight, t) {
    return {
      x: mix(flight.fromX, flight.toX, t),
      y: mix(flight.fromY, flight.toY, t) - flight.bend * t * (1 - t),
      height: Math.sin(t * Math.PI) * (state.route === 'deep' ? 56 : 36)
    };
  }
  function drawMarker() {
    if (!state.marker) return;
    const { x, y, hit, start } = state.marker;
    const age = state.time - start;
    if (age > .8) return;
    ctx.save();
    ctx.globalAlpha = 1 - age / .8;
    const color = hit ? lime : pink;
    circle(x, y, 12 + (reducedMotion.matches ? 0 : age * 20), color, true);
    label(hit ? 'CATCH!' : 'MISS', x, y - 26, color, 16);
    ctx.restore();
  }
  function draw() {
    pitch();
    const field = fieldStations();
    const last = field.length - 1;
    const stage = Math.min(last - 1, state.stage);
    const x = field[stage];
    const next = target(stage, state.route);
    const targetX = field[next];
    if (state.phase === 'won' && !rush()) {
      player(field[last], state.y, lime, 'GOAL');
      disc(field[last] + 18, state.y - 5, 0);
      drawMarker();
      return;
    }
    if (playing()) {
      ctx.setLineDash([6, 7]);
      line(x, state.y, targetX, state.aim, '#f9f5ffc4', 2);
      ctx.setLineDash([]);
      circle(targetX, state.aim, 10, '#fff', true);
      if (difficulty === 'rookie' || lab()) {
        const { low, high } = powerWindow(state.route);
        circle(targetX, lane(stage, state.route, state.clock + duration((low + high) / 2, state.route)) - crosswind(stage), 6, lime);
      }
    }
    player(x, state.y, lime, 'YOU');
    if (canGoDeep()) {
      for (const route of ['safe', 'deep']) {
        const activeRoute = state.route === route;
        player(field[target(stage, route)], lane(stage, route, state.clock), activeRoute ? lime : '#b9a8e8', route === 'safe' ? '1 SAFE CUT' : '2 DEEP SHOT');
      }
    } else {
      player(targetX, lane(stage, state.route, state.clock), lime, next === last ? 'END ZONE CUT' : 'CUTTER');
    }
    if (!lab()) player(mix(x, targetX, .57), defender(stage, state.clock), pink, 'DEFENDER');
    if (state.flight) {
      const t = clamp(state.flight.time / state.flight.duration, 0, 1);
      if (!reducedMotion.matches) {
        for (let i = 4; i > 0; i -= 1) {
          const previous = t - i * .047;
          if (previous < 0) continue;
          const trace = flightPoint(state.flight, previous);
          ctx.save();
          ctx.globalAlpha = .55 - i * .09;
          circle(trace.x, trace.y - trace.height, 5 - i * .55, lime);
          ctx.restore();
        }
      }
      const point = flightPoint(state.flight, t);
      disc(point.x, point.y, point.height);
    } else if (state.phase !== 'lost') {
      disc(x + 18, state.y - 5, 0);
    }
    drawMarker();
  }
  async function copyModeLink() {
    const selected = game;
    const link = new URL(location.href);
    link.hash = 'mode=' + selected;
    try {
      await navigator.clipboard.writeText(link.href);
      if (game === selected) el('share-status').textContent = 'Mode link copied.';
    } catch {
      if (game !== selected) return;
      const input = el('share-url');
      input.value = link.href;
      input.hidden = false;
      input.focus();
      input.select();
      el('share-status').textContent = 'Copy the selected link.';
    }
  }
  function navigate() {
    const hash = location.hash;
    const requested = hash.startsWith('#mode=') ? hash.slice(6) : '';
    if (requested !== game && Object.hasOwn(games, requested)) selectGame(requested);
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
  el('share-mode').hidden = location.protocol === 'file:';
  el('share-mode').addEventListener('click', copyModeLink);
  el('wind-toggle').addEventListener('change', (event) => {
    windEnabled = event.currentTarget.checked;
  });
  el('pause-run').addEventListener('click', togglePause);
  for (const button of gameButtons) button.addEventListener('click', () => {
    selectGame(button.dataset.game);
    history.replaceState(null, '', '#mode=' + game);
    arcadeSound.play('select');
  });
  for (const button of routeButtons) button.addEventListener('click', () => {
    chooseRoute(button.dataset.route);
    canvas.focus({ preventScroll: true });
  });
  el('end-run').addEventListener('click', () => {
    if (rush()) endRush();
    else {
      selectGame(game);
      start.focus({ preventScroll: true });
    }
  });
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
    if (event.key === 'Escape' && !event.repeat && !arcade.hidden && active()) {
      event.preventDefault();
      togglePause();
      return;
    }
    if (!hasFocus() || !playing()) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) begin();
    } else if (playbook() && (event.code === 'Digit1' || event.code === 'Digit2') && !event.repeat) {
      chooseRoute(event.code === 'Digit1' ? 'safe' : 'deep');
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
  function frame(time) {
    if (!arcade.hidden && !document.hidden) {
      tick(frameTime === undefined ? 0 : Math.min(.05, (time - frameTime) / 1000));
      if (active()) updateDisplay();
      draw();
      frameTime = time;
    }
    requestAnimationFrame(frame);
  }
  selectGame(game);
  renderMatches();
  navigate();
  requestAnimationFrame(frame);
})();

'use strict';

const drills = [
  { id: 'precision', name: 'Precision Ladder', summary: 'Dial in your release', icon: '◎', limit: 10, sizes: [.25, .21, .17] },
  { id: 'sideline', name: 'Sideline Challenge', summary: 'Find the tight window', icon: '◫', limit: 8, sizes: [.20] },
  { id: 'deep', name: 'Deep Shot', summary: 'Hit the end zone', icon: '◇', limit: 6, sizes: [.23] }
];
const positions = {
  precision: [[3, 3], [4, 2], [2, 2], [3, 1]],
  sideline: [[1, 3], [5, 2], [1, 2], [5, 3]],
  deep: [[3, 1], [2, 1], [4, 1], [1, 1], [5, 1]]
};
const storageKey = 'disctrack.sessions.v1';
const gridSize = 7;
const byId = (id) => document.getElementById(id);
const field = byId('field');
const grid = byId('grid');
const target = byId('target');
const throwType = byId('throw-type');
const status = byId('throw-status');
let drill = drills[0];
let throws = [];
let sessions = loadSessions();
let demo = false;

function loadSessions() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(data) ? data.filter((session) => session &&
      drills.some((item) => item.id === session.drillId) &&
      typeof session.date === 'string' && Number.isFinite(Date.parse(session.date)) &&
      Array.isArray(session.throws) && session.throws.length > 0 &&
      session.throws.every((shot) => shot && typeof shot.hit === 'boolean')) : [];
  } catch {
    return [];
  }
}

function positionFor(index) {
  return (index + .5) / gridSize;
}

function getTarget(shotIndex) {
  const sequence = positions[drill.id];
  const [column, row] = sequence[shotIndex % sequence.length];
  return {
    x: positionFor(column),
    y: positionFor(row),
    size: drill.sizes[Math.min(Math.floor(shotIndex / 3), drill.sizes.length - 1)]
  };
}

function summarize(shots) {
  let hits = 0;
  let points = 0;
  let streak = 0;
  for (const shot of shots) {
    if (shot.hit) {
      hits += 1;
      streak += 1;
      points += 10 + Math.min(streak - 1, 5) * 2;
    } else {
      streak = 0;
    }
  }
  return { points, streak, accuracy: shots.length ? Math.round(100 * hits / shots.length) : null };
}

function makeGrid() {
  const rows = ['Deep', 'End zone edge', 'Far', 'Midfield', 'Near midfield', 'Short', 'Near baseline'];
  const columns = ['left edge', 'left sideline', 'inside left', 'center', 'inside right', 'right sideline', 'right edge'];
  const cells = document.createDocumentFragment();
  for (const [row, distance] of rows.entries()) {
    for (const [column, lane] of columns.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = row === 3 && column === 3 ? 0 : -1;
      button.setAttribute('aria-label', distance + ', ' + lane);
      button.addEventListener('click', (event) => {
        const bounds = field.getBoundingClientRect();
        if (event.detail === 0) {
          logThrow(positionFor(column), positionFor(row));
        } else {
          logThrow(
            (event.clientX - bounds.left - field.clientLeft) / field.clientWidth,
            (event.clientY - bounds.top - field.clientTop) / field.clientHeight
          );
        }
      });
      button.addEventListener('focus', () => {
        const previous = grid.querySelector('[tabindex="0"]');
        if (previous) previous.tabIndex = -1;
        button.tabIndex = 0;
      });
      button.addEventListener('keydown', (event) => {
        const offsets = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        const offset = offsets[event.key];
        if (!offset) return;
        event.preventDefault();
        const nextRow = Math.max(0, Math.min(gridSize - 1, row + offset[0]));
        const nextColumn = Math.max(0, Math.min(gridSize - 1, column + offset[1]));
        grid.children[nextRow * gridSize + nextColumn].focus();
      });
      cells.append(button);
    }
  }
  grid.append(cells);
}

function makeDrills() {
  for (const item of drills) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'drill';
    button.dataset.drill = item.id;
    button.innerHTML = '<span class="drill-icon" aria-hidden="true"></span><span><strong></strong><small></small></span><span class="drill-count"></span>';
    button.querySelector('.drill-icon').textContent = item.icon;
    button.querySelector('strong').textContent = item.name;
    button.querySelector('small').textContent = item.summary;
    button.querySelector('.drill-count').textContent = item.limit + ' throws';
    button.addEventListener('click', () => {
      if (item === drill || !canRestart()) return;
      drill = item;
      reset('Drill selected. Tap the field to log a throw.');
    });
    byId('drills').append(button);
  }
}

function canRestart() {
  return !throws.length || window.confirm('Discard the throws from this unsaved session?');
}

function reset(message) {
  throws = [];
  demo = false;
  render(message);
}

function logThrow(x, y) {
  if (throws.length >= drill.limit) return;
  const aim = getTarget(throws.length);
  const distance = Math.hypot((x - aim.x) * field.clientWidth, (y - aim.y) * field.clientHeight);
  const radius = aim.size * Math.min(field.clientWidth, field.clientHeight) / 2;
  const hit = distance <= radius;
  throws.push({ x, y, hit, type: throwType.value });
  const left = drill.limit - throws.length;
  const result = hit ? 'Hit!' : 'Miss.';
  render(left ? result + ' ' + left + (left === 1 ? ' throw left.' : ' throws left.') : result + ' Drill complete. Save your score!');
}

function render(message) {
  const current = getTarget(throws.length);
  const total = summarize(throws);
  const finished = throws.length >= drill.limit;
  const description = {
    precision: 'Follow the target as it moves and shrinks.',
    sideline: 'Alternate between the two sideline windows.',
    deep: 'Land your throws near the far end zone.'
  };
  const targetCell = grid.children[
    Math.floor(current.y * gridSize) * gridSize + Math.floor(current.x * gridSize)
  ];
  byId('field-description').textContent = description[drill.id];
  target.hidden = finished;
  target.style.display = finished ? 'none' : '';
  target.style.left = current.x * 100 + '%';
  target.style.top = current.y * 100 + '%';
  target.style.setProperty('--target-size', current.size * Math.min(field.clientWidth, field.clientHeight) + 'px');
  const nextMarkers = document.createDocumentFragment();
  for (const shot of throws) {
    const marker = document.createElement('span');
    marker.className = shot.hit ? 'marker' : 'marker miss';
    marker.textContent = shot.hit ? '+' : '×';
    marker.style.left = shot.x * 100 + '%';
    marker.style.top = shot.y * 100 + '%';
    nextMarkers.append(marker);
  }
  byId('markers').replaceChildren(nextMarkers);
  for (const cell of grid.children) {
    cell.removeAttribute('aria-description');
    cell.setAttribute('aria-disabled', String(finished));
  }
  if (!finished) targetCell.setAttribute('aria-description', 'Current target');
  if (message) status.textContent = message;
  byId('attempts').textContent = throws.length + '/' + drill.limit;
  byId('accuracy').textContent = total.accuracy === null ? '—' : total.accuracy + '%';
  byId('points').textContent = total.points;
  byId('streak').textContent = total.streak > 1 ? total.streak + ' in a row' : '';
  byId('progress').max = drill.limit;
  byId('progress').value = throws.length;
  byId('undo').disabled = !throws.length;
  byId('save').disabled = !throws.length;
  for (const button of byId('drills').children) {
    button.setAttribute('aria-pressed', String(button.dataset.drill === drill.id));
  }
}

function renderTrainingStats() {
  const panel = byId('training-stats');
  panel.replaceChildren();
  const types = Array.from(throwType.options, (option) => option.value);
  const totals = new Map(types.map((type) => [type, { hits: 0, attempts: 0 }]));
  for (const session of sessions) {
    if (session.demo) continue;
    for (const shot of session.throws) {
      const stats = totals.get(shot.type);
      if (!stats) continue;
      stats.attempts += 1;
      stats.hits += Number(shot.hit);
    }
  }
  for (const [type, { hits, attempts }] of totals) {
    const row = document.createElement('div');
    const name = document.createElement('strong');
    const gauge = document.createElement('meter');
    const label = document.createElement('span');
    const percent = attempts ? Math.round(hits / attempts * 100) : 0;
    name.textContent = type;
    gauge.max = 100;
    gauge.value = percent;
    gauge.setAttribute('aria-hidden', 'true');
    label.textContent = attempts ? percent + '% (' + hits + '/' + attempts + ')' : 'No throws yet';
    row.append(name, gauge, label);
    panel.append(row);
  }
}

function renderSessions() {
  renderTrainingStats();
  byId('export-training').disabled = !sessions.length;
  const list = byId('sessions');
  list.replaceChildren();
  if (!sessions.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Save a session to see it here.';
    list.append(empty);
    return;
  }
  const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  for (const session of sessions) {
    const total = summarize(session.throws);
    const item = drills.find((option) => option.id === session.drillId);
    const row = document.createElement('div');
    row.className = 'session';
    const name = document.createElement('strong');
    name.textContent = item.name + (session.demo ? ' (demo)' : '');
    const date = document.createElement('small');
    date.textContent = dateFormat.format(new Date(session.date));
    const accuracy = document.createElement('span');
    accuracy.textContent = total.accuracy + '%';
    const points = document.createElement('span');
    points.textContent = total.points + ' pts';
    row.append(name, date, accuracy, points);
    list.append(row);
  }
}

function trainingCsv() {
  const rows = [['session_utc', 'drill', 'throw_number', 'throw_type', 'hit', 'landing_x_pct', 'landing_y_pct', 'demo']];
  const types = Array.from(throwType.options, (option) => option.value);
  const coordinate = (value) => Number.isFinite(value) ? (value * 100).toFixed(1) : '';
  for (const session of sessions) {
    const date = new Date(session.date).toISOString();
    const drillName = drills.find((item) => item.id === session.drillId).name;
    for (const [index, shot] of session.throws.entries()) {
      const type = types.includes(shot.type) ? shot.type : 'Unknown';
      rows.push([date, drillName, index + 1, type, shot.hit ? 'yes' : 'no', coordinate(shot.x), coordinate(shot.y), session.demo ? 'yes' : 'no']);
    }
  }
  return rows.map((row) => row.map((value) => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n';
}

byId('export-training').addEventListener('click', () => {
  if (!sessions.length) return;
  const url = URL.createObjectURL(new Blob([trainingCsv()], { type: 'text/csv;charset=utf-8' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = 'disctrack-training.csv';
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

byId('undo').addEventListener('click', () => {
  throws.pop();
  render('Last throw removed.');
});
byId('save').addEventListener('click', () => {
  if (!throws.length) return;
  const session = { drillId: drill.id, date: new Date().toISOString(), throws: [...throws], demo };
  const updated = [session, ...sessions];
  try {
    localStorage.setItem(storageKey, JSON.stringify(updated));
  } catch {
    status.textContent = 'Could not save. Browser storage may be disabled or full.';
    return;
  }
  sessions = updated;
  reset('Session saved. Start another drill whenever you’re ready.');
  renderSessions();
});
byId('demo').addEventListener('click', () => {
  if (!canRestart()) return;
  drill = drills[0];
  demo = true;
  throws = [0, 1, 2, 3, 4].map((index) => {
    const aim = getTarget(index);
    const hit = index !== 2;
    return { x: hit ? aim.x : .17, y: hit ? aim.y : .58, hit, type: index % 2 ? 'Backhand' : 'Forehand' };
  });
  render('Demo loaded. Try landing the next throw in the target.');
  byId('field-title').scrollIntoView({ block: 'nearest' });
});
makeGrid();
makeDrills();
render();
renderSessions();
new ResizeObserver(() => render()).observe(field);

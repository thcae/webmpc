// WebMPC client: main menu + singleplayer save + multiplayer (host/join)
const menu = document.getElementById('menu');
const mp = document.getElementById('mp');
const joinForm = document.getElementById('joinForm');
const game = document.getElementById('game');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const pool = document.getElementById('pool');
const clicks = document.getElementById('clicks');
const generators = document.getElementById('generators');
const rate = document.getElementById('rate');
const status = document.getElementById('status');

let mode = 'single';          // 'single' | 'multi'
let roomId = 'default';       // multiplayer co-op room
let hostIp = '';              // multiplayer host/join target
let hostPort = '';            // multiplayer host/join target

let gameState = { pool: 0, clicks: 0, generators: 1 };
let clicksTotal = 0;
let saved = false;

function loadSingle() {
  const raw = localStorage.getItem('webmpc-singleplayer');
  if (raw) {
    try { gameState = JSON.parse(raw); } catch (e) { gameState = { pool: 0, clicks: 0, generators: 1 }; }
  }
  clicksTotal = 0;
}
function saveSingle() {
  localStorage.setItem('webmpc-singleplayer', JSON.stringify(gameState));
  log('single-player saved to localStorage');
}

function log(msg) { status.textContent = msg; }
function room() { return roomId; }

function fetchJson(url, opts) {
  return fetch(url, opts).then(r => r.json()).catch(() => null);
}

// Multiplayer: talk to the server at the entered IP/port.
function apiBase() {
  // Same-origin when the server serves the client; otherwise use the entered IP.
  if (hostIp && hostPort) return `http://${hostIp}:${hostPort}`;
  return '';
}
function loadState() {
  if (mode === 'multi') {
    return fetchJson(`${apiBase()}/api/state?roomId=${encodeURIComponent(room())}`).then(s => {
      if (s) { gameState.pool = s.pool; gameState.clicks = s.clicks; gameState.generators = s.generators; }
    });
  } else {
    return Promise.resolve();
  }
}

function refresh() {
  loadState().then(() => render());
}

function render() {
  pool.textContent = gameState.pool.toFixed(1);
  clicks.textContent = gameState.clicks;
  generators.textContent = gameState.generators;
  rate.textContent = (1.5 * gameState.generators).toFixed(1) + '/s';
  status.textContent = mode === 'single' ? 'singleplayer — local save' : `multiplayer @ ${hostIp || 'self'}:${hostPort || '8080'} room=${room()}`;
}

function clickNow() {
  if (mode === 'single') {
    gameState.pool += 1.0; gameState.clicks += 1; clicksTotal++;
    render(); draw();
  } else {
    fetchJson(`${apiBase()}/api/click?roomId=${encodeURIComponent(room())}`, { method: 'POST' })
      .then(s => { if (s) { gameState.pool = s.pool; gameState.clicks = s.clicks; render(); draw(); } });
  }
}
function buyGenerator() {
  if (mode === 'single') {
    gameState.generators += 1;
    gameState.pool += 1.5;
    render(); draw();
  } else {
    fetchJson(`${apiBase()}/api/idle?roomId=${encodeURIComponent(room())}`, { method: 'POST' })
      .then(s => { if (s) { gameState.pool = s.pool; render(); draw(); } });
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#13131c'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const bar = Math.min(canvas.height - 40, gameState.pool * 0.5);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(10, canvas.height - 20 - bar, Math.min(canvas.width - 20, gameState.pool * 3), bar);
  ctx.fillStyle = '#ffffff'; ctx.font = '16px system-ui';
  ctx.fillText(`pool ${gameState.pool.toFixed(1)}   clicks ${gameState.clicks}   ${gameState.generators} gen`, 14, 30);
}

canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left; const y = e.clientY - rect.top;
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
  clickNow();
});
document.getElementById('clickBtn').addEventListener('click', clickNow);
document.getElementById('buyBtn').addEventListener('click', buyGenerator);
document.getElementById('saveBtn').addEventListener('click', () => {
  if (mode === 'single') saveSingle();
  else log('multiplayer — no local save (server-side)');
});

// idle loop: 1 tick per second
setInterval(() => {
  if (mode === 'single') {
    gameState.pool += 1.5 * gameState.generators;
    render(); draw();
  } else { loadState().then(render); }
}, 1000);

// menu wiring
function showScreen(name) {
  menu.hidden = name !== 'menu';
  mp.hidden = name !== 'mp';
  game.hidden = name !== 'game';
  joinForm.hidden = name !== 'mp' || joinFormMode !== 'join-form';
}

let joinFormMode = 'idle';

document.getElementById('singleplayerBtn').addEventListener('click', () => {
  mode = 'single'; loadSingle();
  showScreen('game');
  render(); draw();
});

document.getElementById('multiplayerBtn').addEventListener('click', () => {
  joinFormMode = 'idle';
  showScreen('mp');
});

document.getElementById('hostBtn').addEventListener('click', () => {
  mode = 'multi';
  hostIp = ''; hostPort = ''; roomId = 'co-op-room';
  showScreen('game');
  status.textContent = 'hosting — server must be running on this machine';
  render(); draw();
});

document.getElementById('joinBtn').addEventListener('click', () => {
  joinFormMode = 'join-form';
  showScreen('mp');
});

document.getElementById('joinConfirm').addEventListener('click', () => {
  hostIp = HOST_IP.value.trim();
  hostPort = HOST_PORT.value.trim() || '8080';
  if (!hostIp) { status.textContent = 'enter a host IP first'; return; }
  mode = 'multi';
  roomId = 'co-op-room';
  showScreen('game');
  status.textContent = `joining ${hostIp}:${hostPort}`;
  loadState().then(() => render());
});

document.getElementById('backBtn').addEventListener('click', () => {
  showScreen('menu');
});
showScreen('menu');

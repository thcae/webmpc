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

// host/join panel elements
const HOST_IP = document.getElementById('hostIp');
const HOST_PORT = document.getElementById('hostPort');

// ---------- dark mode toggle ----------
function applyTheme(theme) {
  document.body.dataset.theme = theme;
  const btn = document.getElementById('themeBtn');
  btn.textContent = theme === 'dark' ? '🌘 Dark mode' : '🌒 Light mode';
}
const savedTheme = localStorage.getItem('webmpc-theme') || 'dark';
applyTheme(savedTheme);
document.getElementById('themeBtn').addEventListener('click', () => {
  const next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('webmpc-theme', next);
  applyTheme(next);
});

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
  if (hostIp && hostPort) return `http://${hostIp}:${hostPort}`;
  if (location.protocol === 'http:' || location.protocol === 'https:') return '';
  return '';   // file:// with no actual server — never fall back to an unverified port
}

// Find an actual running WebMPC game server on localhost.
// Only ports that answer with a valid /api/state JSON (pool + clicks) count.
// Returns { host, port } if found, or null if no game server is running.
async function findServer() {
  const host = '127.0.0.1';
  for (let p = 8080; p < 8080 + 20; p++) {
    try {
      const r = await fetch(`http://${host}:${p}/api/state?roomId=co-op-room`);
      if (r.ok) {
        const j = await r.json();
        if (j && typeof j.pool === 'number' && typeof j.clicks === 'number' && typeof j.generators === 'number') {
          return { host, port: p };
        }
      }
    } catch (e) { /* nothing on this port */ }
  }
  return null;
}
function loadState() {
  if (mode === 'multi') {
    if (!hostIp || !hostPort) return Promise.resolve();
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
  status.textContent = mode === 'single' ? 'singleplayer — local save' : (hostPort ? `multiplayer @ ${hostIp}:${hostPort} room=${room()}` : 'multiplayer — no game server running');
}

function clickNow() {
  if (mode === 'single') {
    gameState.pool += 1.0; gameState.clicks += 1; clicksTotal++;
    render(); draw();
  } else if (hostPort) {
    fetchJson(`${apiBase()}/api/click?roomId=${encodeURIComponent(room())}`, { method: 'POST' })
      .then(s => { if (s) { gameState.pool = s.pool; gameState.clicks = s.clicks; render(); draw(); } });
  } else {
    status.textContent = 'no game server running — start it with ./run.sh';
  }
}
function buyGenerator() {
  if (mode === 'single') {
    gameState.generators += 1;
    gameState.pool += 1.5;
    render(); draw();
  } else if (hostPort) {
    fetchJson(`${apiBase()}/api/idle?roomId=${encodeURIComponent(room())}`, { method: 'POST' })
      .then(s => { if (s) { gameState.pool = s.pool; render(); draw(); } });
  } else {
    status.textContent = 'no game server running — start it with ./run.sh';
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

document.getElementById('hostBtn').addEventListener('click', async () => {
  mode = 'multi';
  hostIp = ''; roomId = 'co-op-room';
  status.textContent = 'checking for a running game server...';
  showScreen('game');
  const found = await findServer();
  if (found) {
    hostIp = found.host;
    hostPort = String(found.port);
    status.textContent = `using game server on ${found.host}:${found.port}`;
    loadState().then(() => render());
  } else {
    hostIp = '';
    hostPort = '';
    status.textContent = 'no game server running — start it with ./run.sh (it picks a free port)';
    render(); draw();
  }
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

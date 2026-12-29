// 入口：大廳、PeerJS 連線、事件處理
import { Room } from './room.js';
import { tableHTML, renderWalls, diceHTML, renderBoard, renderMe, renderResult, renderTools, renderAI, renderAbility, renderAbInfo, renderPicker, renderSound, stampHTML } from './ui.js';
import { unlock, play } from './sound.js';
import { VOICES, vol, setVol, setBgm, onUnlock, preload, say, audioState } from './audio.js';
import { AB } from './abilities.js';

const PREFIX = 'rmj-online-v1-';
const $ = (id) => document.getElementById(id);
const show = (id) => { for (const s of ['lobby', 'wait', 'game']) $(s).hidden = s !== id; };

const state = {
  mode: null,        // 'host' | 'client' | 'solo'
  room: null,        // 房主端 Room
  peer: null,
  conn: null,        // 玩家端連線
  seat: 0,
  view: null,
  roomInfo: null,
  deadline: 0,
  lastSeq: 0,
  ui: { selected: null, riichiMode: false, coarse: matchMedia('(pointer: coarse)').matches, peek: false, auto: false },
  extra: null,
  showAI: null,
  lastMsgAt: 0,
};

// ---------- 偏好：模式、異能、配音 ----------
const prefs = {
  ability: AB[localStorage.getItem('rmj-ability')] ? localStorage.getItem('rmj-ability') : null,
  voice: VOICES.some((x) => x.id === localStorage.getItem('rmj-voice')) ? localStorage.getItem('rmj-voice') : 'metan',
};
let mode = localStorage.getItem('rmj-mode') === 'normal' ? 'normal' : 'ability';
function drawPrefs() {
  for (const b of document.querySelectorAll('[data-act="mode"]')) b.classList.toggle('on', b.dataset.m === mode);
  $('pickCard').hidden = state.mode && state.lobby ? !state.lobby.abilities : mode !== 'ability';
  renderPicker($('picker'), prefs.ability);
  $('voices').innerHTML = VOICES.map((x) => `<button class="${x.id === prefs.voice ? 'on' : ''}" data-act="voice" data-id="${x.id}">${x.name}</button>`).join('');
}
function sendPrefs() {
  drawPrefs();
  const a = { type: 'pref', ability: prefs.ability, voice: prefs.voice };
  if (state.mode === 'client') { try { state.conn.send({ t: 'act', a }); } catch (e) { /* */ } } else if (state.room) state.room.action(0, a);
}

// ---------- 大廳 ----------
$('name').value = localStorage.getItem('rmj-name') || '';
const params = new URLSearchParams(location.search);
if (params.get('room')) $('code').value = params.get('room').toUpperCase();
const myName = () => {
  const n = $('name').value.trim() || '玩家' + Math.floor(Math.random() * 90 + 10);
  localStorage.setItem('rmj-name', n);
  $('name').value = n;
  return n;
};
const lobbyMsg = (t) => { $('lobbyMsg').textContent = t; };

function randomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

$('btnSolo').onclick = () => {
  state.mode = 'solo';
  state.room = new Room({ hostName: myName(), rounds: Number($('rounds').value), abilities: mode === 'ability', prefs });
  state.room.setLocalDeliver(onMessage);
  state.seat = 0;
  state.room.start();
};

$('btnHost').onclick = () => {
  if (!window.Peer) { lobbyMsg('連線元件載入失敗（PeerJS），請檢查網路後重新整理。'); return; }
  const name = myName();
  lobbyMsg('建立房間中…');
  const tryCreate = (left) => {
    const code = randomCode();
    const peer = new Peer(PREFIX + code, { debug: 1 });
    peer.on('open', () => {
      state.mode = 'host';
      state.peer = peer;
      state.code = code;
      state.room = new Room({ hostName: name, rounds: Number($('rounds').value), abilities: mode === 'ability', prefs });
      state.room.setLocalDeliver(onMessage);
      state.seat = 0;
      lobbyMsg('');
      showWait(code);
      state.room.update();
    });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && left > 0) { peer.destroy(); tryCreate(left - 1); return; }
      if (state.mode === 'host' && (e.type === 'peer-unavailable' || e.type === 'webrtc')) return;
      lobbyMsg('連線錯誤：' + (e.type || e.message));
    });
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    peer.on('connection', (conn) => acceptConn(conn));
  };
  tryCreate(3);
};

function acceptConn(conn) {
  const key = conn.peer + ':' + conn.connectionId;
  let seat = -1;
  let lastSeen = Date.now();
  const send = (m) => { try { if (conn.open) conn.send(m); } catch (e) { /* 斷線中 */ } };
  conn.on('data', (msg) => {
    lastSeen = Date.now();
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'join') {
      const r = state.room.join(msg.name, key, send, msg.prefs);
      if (!r.ok) { send({ t: 'err', msg: r.reason }); setTimeout(() => conn.close(), 500); return; }
      seat = r.seat;
      send({ t: 'welcome', seat, code: state.code });
      state.room.update();
    } else if (msg.t === 'act') {
      const idx = state.room.seatOfKey(key);
      if (idx >= 0) state.room.action(idx, msg.a);
    }
  });
  const ping = setInterval(() => {
    send({ t: 'ping' });
    if (Date.now() - lastSeen > 20000) { cleanup(); try { conn.close(); } catch (e) { /* */ } }
  }, 5000);
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    clearInterval(ping);
    state.room.leave(key);
  };
  conn.on('close', cleanup);
  conn.on('error', cleanup);
}

$('btnJoin').onclick = () => {
  if (!window.Peer) { lobbyMsg('連線元件載入失敗（PeerJS），請檢查網路後重新整理。'); return; }
  const code = $('code').value.trim().toUpperCase();
  if (!code) { lobbyMsg('請輸入房間代碼'); return; }
  const name = myName();
  lobbyMsg('連線中…');
  const peer = new Peer({ debug: 1 });
  state.peer = peer;
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    state.conn = conn;
    const timeout = setTimeout(() => { if (!conn.open) lobbyMsg('連不上房主（可能是網路環境阻擋點對點連線），請再試一次。'); }, 15000);
    conn.on('open', () => {
      clearTimeout(timeout);
      state.mode = 'client';
      state.code = code;
      state.lastMsgAt = Date.now();
      conn.send({ t: 'join', name, prefs });
      state.hb = setInterval(() => {
        try { conn.send({ t: 'ping' }); } catch (e) { /* */ }
        if (Date.now() - state.lastMsgAt > 20000) hostLost();
      }, 5000);
    });
    conn.on('data', (m) => { state.lastMsgAt = Date.now(); onMessage(m); });
    conn.on('close', hostLost);
  });
  peer.on('error', (e) => {
    if (e.type === 'peer-unavailable') lobbyMsg('找不到房間 ' + code + '，請確認代碼。');
    else lobbyMsg('連線錯誤：' + (e.type || e.message));
  });
};

function hostLost() {
  if (state.mode !== 'client' || state.lost) return;
  state.lost = true;
  clearInterval(state.hb);
  alert('與房主的連線中斷了。若房主還在，可以用同一個名字重新加入，拿回座位。');
  location.href = location.pathname + '?room=' + state.code;
}

function showWait(code) {
  show('wait');
  $('waitPrefs').append($('pickCard'), $('voiceCard'));
  $('roomCode').textContent = code;
  const url = location.origin + location.pathname + '?room=' + code;
  $('inviteUrl').textContent = url;
  $('btnCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(url); $('btnCopy').textContent = '已複製！'; } catch (e) { prompt('複製這個連結', url); }
    setTimeout(() => { $('btnCopy').textContent = '複製邀請連結'; }, 1500);
  };
  const isHost = state.mode === 'host';
  $('btnStart').hidden = !isHost;
  $('waitHint').textContent = isHost ? '把代碼或連結傳給朋友。人數不足時按開始，空位會由電腦補上；對局中也能有人加入接手電腦。' : '等待房主開始…';
}
$('btnStart').onclick = () => state.room && state.room.start();
$('btnLeave').onclick = () => { location.href = location.pathname; };

// ---------- 訊息 ----------
function onMessage(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'ping') return;
  if (m.t === 'err') { lobbyMsg(m.msg); return; }
  if (m.t === 'welcome') { state.seat = m.seat; if (!state.view) showWait(m.code); return; }
  if (m.t === 'lobby') {
    state.lobby = m;
    if ($('wait').hidden) showWait(state.code);
    drawPrefs();
    $('waitMode').textContent = `${m.abilities ? '異能模式' : '一般模式'}・${m.rounds === 2 ? '半莊戰' : '東風戰'}`;
    $('seatList').innerHTML = m.seats.map((s, i) => s
      ? `<li class="${s.kind === 'bot' ? 'bot' : ''}">${escapeHTML(s.name)}${i === 0 ? '（房主）' : ''}${i === state.seat ? '（你）' : ''}${m.abilities ? `　${s.pick ? stampHTML(s.pick) + AB[s.pick].name : '隨機異能'}` : ''}</li>`
      : '<li class="empty">空位</li>').join('');
    return;
  }
  if (m.t === 'view') {
    const prevPhase = state.view && state.view.phase;
    if (state.mode !== 'demo') playSounds(state.view, m.v, m.room);
    state.view = m.v;
    state.roomInfo = m.room;
    state.extra = m.extra || null;
    state.ui.auto = !!(m.extra && m.extra.auto);
    if (state.showAI === null && m.extra) state.showAI = false;
    state.seat = m.v.you;
    state.deadline = m.timeLeft ? Date.now() + m.timeLeft : 0;
    if (!m.v.play) { state.ui.selected = null; state.ui.riichiMode = false; }
    if (prevPhase !== m.v.phase) state.ui.peek = false;
    show('game');
    render();
  }
}

const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sendAct(a) {
  state.ui.selected = null;
  state.ui.riichiMode = false;
  if (state.mode === 'demo') { render(); return; }
  if (state.mode === 'client') { try { state.conn.send({ t: 'act', a }); } catch (e) { /* */ } }
  else state.room.action(0, a);
}

// ---------- 畫面 ----------
function render() {
  const v = state.view;
  if (!v) return;
  const isHost = state.mode !== 'client';
  if (!$('walls')) $('tableBase').innerHTML = tableHTML();
  renderWalls($('walls'), v);
  // 攤牌時牌山降下去，看得到每一家的手牌
  $('walls').classList.toggle('down', v.phase === 'end' || v.phase === 'over');
  renderBoard($('boardIn'), $('seats'), $('info'), v, state.roomInfo);
  dealAnim(v);
  renderMe($('actions'), $('hand'), v, state.ui);
  if ((v.phase === 'end' || v.phase === 'over') && state.ui.peek) {
    $('modal').hidden = true;
    $('actions').innerHTML = '<button class="primary" data-act="unpeek">顯示結算</button>';
  } else renderResult($('modal'), v, state.roomInfo, isHost);
  $('log').innerHTML = v.log.map(escapeHTML).join('<br>');
  renderAbility($('ability'), v, state.roomInfo, state.extra);
  renderTools($('tools'), state.extra, !!v.ab, state.menu);
  showFx(v);
  renderAI($('ai'), state.extra, state.showAI);
  $('game').classList.toggle('with-ai', !!(state.showAI && state.extra));
  // 浮動提示
  if (v.lastAct && v.lastAct.seq > state.lastSeq) {
    state.lastSeq = v.lastAct.seq;
    const r = v.lastAct.seat == null ? 'c' : (v.lastAct.seat - v.you + 4) % 4;
    const t = $('toast');
    t.textContent = v.lastAct.text;
    t.className = 'toast show p' + r;
    clearTimeout(state.toastT);
    state.toastT = setTimeout(() => { t.className = 'toast p' + r; }, 900);
  }
  fitBoard();
  tick();
}

// 每局開始播一次洗牌、擲骰、升牌山；只是疊在桌上的畫面，不會擋操作
function dealAnim(v) {
  const key = v.roundLabel + ':' + v.dora[0];
  if (state.dealKey === key) return;
  state.dealKey = key;
  if (v.phase === 'end' || v.phase === 'over' || v.seats.some((s) => s.discards.length > 1)) return;
  clearTimeout(state.dealT);
  $('board').classList.remove('dealing');
  void $('board').offsetWidth;
  $('deal').innerHTML = diceHTML(v);
  $('board').classList.add('dealing');
  if (state.mode !== 'demo') play('shuffle');
  state.dealT = setTimeout(() => { $('board').classList.remove('dealing'); $('deal').innerHTML = ''; }, 2300);
}

function tick() {
  const el = $('timer');
  if (!el) return;
  if (state.deadline) {
    const s = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
    el.textContent = s <= 20 ? `⏱ ${s}` : '';
    if (s <= 5 && s > 0 && s !== state.lastTick) { state.lastTick = s; play('tick'); }
  } else el.textContent = '';
}
setInterval(tick, 500);

// 依畫面大小決定桌子尺寸與視角：橫向是坐在桌前的斜俯視，直向傾斜小一點
function fitBoard() {
  const g = $('game'), side = g.classList.contains('with-ai') && innerWidth > 900 ? 284 : 0;
  const W = innerWidth - side, H = innerHeight, land = W > H * 1.1;
  g.classList.toggle('land', land); g.classList.toggle('port', !land);
  const B = land ? Math.min(H * 0.99, W * 0.64) : Math.min(W * 0.985, (H - 290) * 1.05);
  // 桌邊空間不夠放完整名牌時，省掉「電腦」標示，把位置留給名字
  g.classList.toggle('tight', land && W / 2 - B * 0.62 < 150);
  const st = g.style;
  // 手牌：直向時依張數撐滿寬度，鳴牌後剩下的牌會變大
  const n = Math.max(8, $('hand').querySelectorAll('.tiles .t').length);
  const real = $('hand').querySelectorAll('.tiles .t').length;
  // 自己的副露：永遠不超出畫面。直向時跟手牌同一列，整列撐滿寬度
  const M = $('hand').querySelectorAll('.mymelds .meld').length;
  const units = $('hand').querySelectorAll('.mymelds .t:not(.add)').length + $('hand').querySelectorAll('.mymelds .t.side:not(.add)').length * 0.4;
  const hw = land ? Math.min(W * 0.051, H * 0.092, 74)
    : M ? Math.min((W - 24 - real - M * 4) / (real + 0.65 + units * 0.8), 42) : Math.min((W - 14 - n) / (n + 0.25), 42);
  let mw = hw * (land ? 0.68 : 0.8);
  if (M && land) mw = Math.min(mw, (W - 32 - (real + 0.7) * (hw + 1) - (M - 1) * 6) / units);
  st.setProperty('--hw', hw.toFixed(2) + 'px');
  st.setProperty('--mw', Math.max(12, mw).toFixed(2) + 'px');
  // 直向用固定的預留高度，按鈕出現或消失時桌子不會上下跳
  const top = 128, me = land ? $('me').offsetHeight : 160 + hw * 1.4 + H * 0.03;
  const cy = land ? Math.max(B * 0.466, (H - me) * 0.5) : Math.max(top + B * 0.58, H - me - B * 0.57 - Math.max(8, (H - me - top - B * 1.13) * 0.35));
  st.setProperty('--B', B.toFixed(1) + 'px');
  st.setProperty('--W', W + 'px');
  st.setProperty('--cy', cy.toFixed(1) + 'px');
}
addEventListener('resize', fitBoard);

$('hand').addEventListener('click', (e) => {
  const t = e.target.closest('.t');
  const v = state.view;
  if (!t || !v || !v.play || state.ui.auto || !t.classList.contains('ok')) return;
  const id = Number(t.dataset.id);
  if (state.ui.coarse && state.ui.selected !== id) { state.ui.selected = id; render(); return; }
  state.ui.tapped = true;
  sendAct({ type: 'discard', id, riichi: state.ui.riichiMode || undefined });
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const v = state.view;
  const act = b.dataset.act;
  if (state.menu && b.closest('.menu') && act !== 'speed' && act !== 'open') { state.menu = false; render(); }
  switch (act) {
    case 'riichi': state.ui.riichiMode = !state.ui.riichiMode; state.ui.selected = null; render(); break;
    case 'tsumo': case 'ron': case 'pon': case 'kan': case 'pass': case 'next': case 'restart':
      sendAct({ type: act }); break;
    case 'ankan': case 'kakan': sendAct({ type: act, kind: Number(b.dataset.kind) }); break;
    case 'chi': sendAct({ type: 'chi', ids: v.claim.opts.chi[Number(b.dataset.i)] }); break;
    case 'menu': state.menu = !state.menu; render(); break;
    case 'log': $('log').hidden = !$('log').hidden; break;
    case 'peek': state.ui.peek = true; render(); break;
    case 'auto': sendAct({ type: 'auto', on: !state.ui.auto }); break;
    case 'open': sendAct({ type: 'cfg', open: !state.extra.cfg.open }); break;
    case 'speed': {
      const order = ['slow', 'mid', 'fast'];
      sendAct({ type: 'cfg', speed: order[(order.indexOf(state.extra.cfg.speed) + 1) % 3] });
      break;
    }
    case 'aipanel': state.showAI = !state.showAI; render(); break;
    case 'sound': renderSound($('soundbox'), vol); break;
    case 'soundclose': $('soundbox').hidden = true; break;
    case 'abinfo': if (v && v.ab) renderAbInfo($('abinfo'), v, state.roomInfo); break;
    case 'abclose': $('abinfo').hidden = true; break;
    case 'seal': sendAct({ type: 'seal', target: Number(b.dataset.t) }); break;
    case 'mode': mode = b.dataset.m; localStorage.setItem('rmj-mode', mode); drawPrefs(); break;
    case 'pick': prefs.ability = b.dataset.id || null; localStorage.setItem('rmj-ability', b.dataset.id); sendPrefs(); break;
    case 'voice': prefs.voice = b.dataset.id; localStorage.setItem('rmj-voice', prefs.voice); sendPrefs(); onUnlock(); say(prefs.voice, 'riichi'); break;
    case 'unpeek': state.ui.peek = false; render(); break;
    case 'lobby': location.href = location.pathname; break;
  }
});


addEventListener('beforeunload', (e) => {
  if (state.mode === 'host' && state.room && state.room.humans().length > 1) { e.preventDefault(); e.returnValue = ''; }
});

// 極限畫面展示：?demo=1（可加 &scene=N）
if (params.has('demo')) {
  state.mode = 'demo';
  import('./demo.js').then((m) => m.startDemo(onMessage));
}

// ---------- 音效 ----------
// 瀏覽器規定要使用者先互動過才能出聲
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => { unlock(); onUnlock(); }, { passive: true });
document.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.vol) setVol(e.target.dataset.vol, e.target.value); });
document.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.vol; if (k === 'sfx') play('discard'); if (k === 'voice') say(prefs.voice, 'pon'); });
setBgm('lobby');
$('petals').innerHTML = Array.from({ length: 9 }, (_, i) => `<i style="--x:${(i * 37) % 100 - 6}%;--d:${13 + (i * 5) % 9}s;--s:-${i * 2.3}s"></i>`).join('');
drawPrefs();
window.__audio = audioState;

const ACT_SOUND = { 碰: 'call', 吃: 'call', 槓: 'kan', 加槓: 'kan', 立直: 'riichi', 榮和: 'win', 自摸: 'win', 流局: 'ryuukyoku' };
const ACT_VOICE = { 碰: 'pon', 吃: 'chi', 槓: 'kan', 加槓: 'kan', 立直: 'riichi', 榮和: 'ron', 自摸: 'tsumo', 流局: 'draw' };
// 異能演出：自己發動與重大事件用橫幅，別家發動在他的名牌旁跳出印章，其餘用小字條
function showFx(v) {
  if (!v.ab) return;
  const news = v.ab.fx.filter((f) => f.seq > (state.lastFx || 0));
  for (const f of news) {
    state.lastFx = f.seq;
    const mine = f.seat === v.you;
    if (f.big || (f.cast && mine)) {
      (state.cuts ||= []).push(f);
      if (state.cuts.length > 3) state.cuts.shift();
      // 有人剛喊立直／碰等，先讓那個大字播完再出橫幅
      if (!state.cutT) state.cutT = setTimeout(nextCut, v.lastAct && v.lastAct.seq > state.lastSeq ? 1100 : 0);
      if (f.draw && v.drew != null) state.boon = { id: v.drew, color: AB[f.id].color };
    } else if (f.cast) seatTag(f, (f.seat - v.you + 4) % 4);
    else {
      const el = $('fx');
      el.innerHTML = `${stampHTML(f.id)}<span>${escapeHTML(f.text)}</span>`;
      el.className = 'fx show';
      clearTimeout(state.fxT);
      state.fxT = setTimeout(() => { el.className = 'fx'; }, 2600);
    }
    if (state.mode === 'demo') continue;
    // 同一種異能每局最多說一次台詞
    const key = v.roundLabel + f.id + f.seat;
    if (!(state.fxSaid ||= new Set()).has(key)) { state.fxSaid.add(key); say(state.roomInfo.voices[f.seat], f.id, true); }
  }
  // 靠異能摸到的那張牌持續發光，直到打出下一張
  if (state.boon && v.drew !== state.boon.id) state.boon = null;
  const t = state.boon && $('hand').querySelector('.t.drew');
  if (t) { t.classList.add('boon'); t.style.setProperty('--c', state.boon.color); }
}
function nextCut() {
  const f = (state.cuts || []).shift(), el = $('cut');
  if (!f) { state.cutT = null; el.className = 'cut'; el.innerHTML = ''; return; }
  const a = AB[f.id];
  el.style.setProperty('--c', a.color);
  el.className = 'cut';
  void el.offsetWidth;
  el.innerHTML = `<div class="band"><i class="ray"></i><b class="seal">${a.seal}</b><div class="tx"><strong>${a.name}</strong><span>${escapeHTML(f.text)}</span></div></div>`;
  el.className = 'cut show';
  play('cast');
  $('ability').classList.toggle('cast', f.seat === state.view.you);
  state.cutT = setTimeout(() => { $('ability').classList.remove('cast'); nextCut(); }, 1700);
}
function seatTag(f, r) {
  const seat = document.querySelector(`#seats .s${r}`);
  if (!seat) return;
  const b = seat.getBoundingClientRect(), a = AB[f.id], el = document.createElement('div');
  el.className = 'tagfx';
  el.style.setProperty('--c', a.color);
  el.innerHTML = `<b>${a.seal}</b><span>${a.name}<em>發動！</em></span>`;
  $('game').appendChild(el);
  const w = el.offsetWidth;
  el.style.left = Math.max(6, Math.min(innerWidth - w - 6, b.left + b.width / 2 - w / 2)) + 'px';
  el.style.top = b.bottom + 4 + 'px';
  play('cast2');
  setTimeout(() => el.remove(), 2000);
}
function playSounds(prev, v, room) {
  if (!v) return;
  setBgm(v.lastHand ? 'final' : 'table');
  if (!prev || prev.phase === 'over') { state.lastFx = 0; state.lastSeq = 0; preload(room.voices); if (v.log.length < 4) say(room.voices[v.you], 'start'); }
  if (!prev) return;
  const total = (x) => x.seats.reduce((a, s) => a + s.discards.length, 0);
  let special = null;
  if (v.lastAct && (!prev.lastAct || v.lastAct.seq > prev.lastAct.seq)) special = ACT_SOUND[v.lastAct.text] || null;
  const d = total(v) - total(prev);
  if (d > 0 && d <= 2 && (!special || special === 'riichi')) play('discard');
  if (special) {
    play(special);
    const key = ACT_VOICE[v.lastAct.text];
    if (key) say(room.voices[v.lastAct.seat ?? v.you], key);
  }
  if (v.turn === v.you && v.drew != null && v.drew !== prev.drew && v.phase === 'play') play('draw');
  if (v.claim && !prev.claim && !state.ui.auto) play('ping');
  if (v.phase === 'over' && prev.phase !== 'over') { play('end'); say(room.voices[v.you], 'end'); }
}

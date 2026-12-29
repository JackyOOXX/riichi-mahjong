// 畫面渲染
import { AB, ABILITIES } from './abilities.js';
import { kindOf, isRed, kindName, WIND_NAMES } from './tiles.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- 筒子／索子圖案（SVG，viewBox 30x40）----
const BLUE = '#2b4a8f', RED = '#c22f42', GREEN = '#237950';
const PAPER = '#fffdf6';
function pin(x, y, r, c) {
  const k = (f) => (r * f).toFixed(2);
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${k(0.6)}" fill="none" stroke="${PAPER}" stroke-width="${k(0.2)}"/><circle cx="${x}" cy="${y}" r="${k(0.2)}" fill="${PAPER}"/>`;
}
// 竹節：兩段竹身、三個節
function stick(x, y, h, c) {
  const t = y - h / 2, b = y + h / 2, n = 2.1, w = 1.35;
  const seg = (p, q) => `M${x - n} ${p}C${x - w} ${p + 1.8} ${x - w} ${q - 1.8} ${x - n} ${q}H${x + n}C${x + w} ${q - 1.8} ${x + w} ${p + 1.8} ${x + n} ${p}Z`;
  return `<path d="${seg(t + 0.4, y)}${seg(y, b - 0.4)}" fill="${c}" stroke="${c}" stroke-width=".7" stroke-linejoin="round"/>`
    + `<path d="M${x - 1.5} ${y}H${x + 1.5}" stroke="${PAPER}" stroke-width=".7" stroke-linecap="round"/><path d="M${x} ${t + 2}V${y - 1.7}M${x} ${y + 1.7}V${b - 2}" stroke="${PAPER}" stroke-width=".6" stroke-linecap="round" opacity=".6"/>`;
}
const PIN = {
  1: [[15, 20, 12, 'big']],
  2: [[15, 10.5, 7, GREEN], [15, 29.5, 7, BLUE]],
  3: [[7.5, 8, 6, BLUE], [15, 20, 6, RED], [22.5, 32, 6, GREEN]],
  4: [[8.4, 10.5, 5.8, BLUE], [21.6, 10.5, 5.8, GREEN], [8.4, 29.5, 5.8, GREEN], [21.6, 29.5, 5.8, BLUE]],
  5: [[8, 8.5, 5.5, BLUE], [22, 8.5, 5.5, GREEN], [15, 20, 5.5, RED], [8, 31.5, 5.5, GREEN], [22, 31.5, 5.5, BLUE]],
  6: [[9, 7, 5, GREEN], [21, 7, 5, GREEN], [9, 21, 5, RED], [21, 21, 5, RED], [9, 33, 5, RED], [21, 33, 5, RED]],
  7: [[6, 5.5, 4.4, GREEN], [15, 9.5, 4.4, GREEN], [24, 13.5, 4.4, GREEN], [9, 23.5, 4.6, RED], [21, 23.5, 4.6, RED], [9, 34, 4.6, RED], [21, 34, 4.6, RED]],
  8: [[9, 5.5, 4.4, BLUE], [21, 5.5, 4.4, BLUE], [9, 15.2, 4.4, BLUE], [21, 15.2, 4.4, BLUE], [9, 24.8, 4.4, BLUE], [21, 24.8, 4.4, BLUE], [9, 34.5, 4.4, BLUE], [21, 34.5, 4.4, BLUE]],
  9: [5.6, 15, 24.4].flatMap((x) => [[x, 7, 4.3, BLUE], [x, 20, 4.3, RED], [x, 33, 4.3, GREEN]]),
};
const G = GREEN;
const SOU = {
  2: [[15, 10.5, 16.4, G], [15, 29.5, 16.4, G]],
  3: [[15, 10.5, 16.4, G], [9, 29.5, 16.4, G], [21, 29.5, 16.4, G]],
  4: [[9, 10.5, 16.4, G], [21, 10.5, 16.4, G], [9, 29.5, 16.4, G], [21, 29.5, 16.4, G]],
  5: [[8, 10.5, 16.4, G], [22, 10.5, 16.4, G], [15, 20, 16.4, RED], [8, 29.5, 16.4, G], [22, 29.5, 16.4, G]],
  6: [7, 15, 23].flatMap((x) => [[x, 10.5, 16.4, G], [x, 29.5, 16.4, G]]),
  7: [[15, 6.5, 11, RED], ...[7, 15, 23].flatMap((x) => [[x, 20, 11, G], [x, 32.5, 11, G]])],
  8: [[4.6, 10.5, 16, G], [11.4, 10.5, 16, G, -20], [18.6, 10.5, 16, G, 20], [25.4, 10.5, 16, G], [4.6, 29.5, 16, G], [11.4, 29.5, 16, G, 20], [18.6, 29.5, 16, G, -20], [25.4, 29.5, 16, G]],
  9: [7, 15, 23].flatMap((x) => [[x, 7.5, 11, x === 15 ? RED : G], [x, 20, 11, x === 15 ? RED : G], [x, 32.5, 11, x === 15 ? RED : G]]),
};
const feather = (a) => `<g transform="rotate(${a} 14 21)"><path d="M14 20Q9.6 31 14 38.5Q18.4 31 14 20Z" fill="${GREEN}"/><circle cx="14" cy="33.4" r="2" fill="${PAPER}"/><circle cx="14" cy="33.4" r="1.15" fill="${RED}"/></g>`;
const BIRD = feather(34) + feather(-34) + feather(0)
  + `<path d="M18.5 7.5Q24 15 19.5 22Q15 28 9.5 23Q5.5 18.5 9 14Q13 12.5 15 7.5Z" fill="${GREEN}"/>`
  + `<path d="M9.6 17.2Q13 21.5 18 17.6M9.6 20.6Q13.4 24.6 17.6 21" stroke="${PAPER}" stroke-width="1.1" fill="none" stroke-linecap="round" opacity=".85"/>`
  + `<circle cx="17.6" cy="7.6" r="3.9" fill="${GREEN}"/><path d="M20.9 6.4L25.6 8.4L20.7 9.6Z" fill="#d79a35"/><circle cx="18.6" cy="7" r=".95" fill="${PAPER}"/>`
  + `<path d="M16.6 4.2Q14.6 1.6 12.6 2.2M17.8 3.8Q17.6 1 15.8 .6" stroke="${RED}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
const faceCache = {};
function suitFace(s, n, red) {
  const key = s + '' + n + (red ? 'r' : '');
  if (faceCache[key]) return faceCache[key];
  let body = '';
  if (s === 1) {
    if (n === 1) body = `<circle cx="15" cy="20" r="13" fill="${GREEN}"/><circle cx="15" cy="20" r="10.5" fill="${PAPER}"/><circle cx="15" cy="20" r="8.5" fill="${RED}"/>`
      + `<circle cx="15" cy="20" r="5.5" fill="#fff"/><circle cx="15" cy="20" r="3.6" fill="${BLUE}"/><circle cx="15" cy="20" r="1.4" fill="#fff"/>`;
    else body = PIN[n].map(([x, y, r, c]) => pin(x, y, r, red ? RED : c)).join('');
  } else {
    if (n === 1) body = BIRD;
    else body = SOU[n].map(([x, y, h, c, a]) => (a ? `<g transform="rotate(${a} ${x} ${y})">${stick(x, y, h, c)}</g>` : stick(x, y, h, red ? RED : c))).join('');
  }
  return (faceCache[key] = `<svg class="pip" viewBox="0 0 30 40" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`);
}

export function tileHTML(id, cls = '') {
  if (id == null || id < 0) return `<div class="t back ${cls}"></div>`;
  const k = kindOf(id);
  if (k >= 27) {
    const ch = '東南西北白發中'[k - 27];
    return `<div class="t ${k <= 30 ? 'wind' : ''} z${k - 26} ${cls}" data-id="${id}" title="${ch}"><span class="in"><span class="h">${k === 31 ? '' : ch}</span></span></div>`;
  }
  const s = Math.floor(k / 9), n = (k % 9) + 1;
  const red = isRed(id);
  const title = `${kindName(k)}${red ? '(赤)' : ''}`;
  if (s === 0) {
    return `<div class="t m ${red ? 'red' : ''} ${cls}" data-id="${id}" title="${title}"><span class="in"><span class="a">${'一二三四五六七八九'[n - 1]}</span><span class="b">萬</span></span></div>`;
  }
  return `<div class="t ${'mps'[s]} ${cls}" data-id="${id}" title="${title}"><span class="in">${suitFace(s, n, red)}</span></div>`;
}

function meldHTML(m, owner) {
  if (m.type === 'ankan') {
    return `<div class="meld">${tileHTML(-1)}${tileHTML(m.tiles[1])}${tileHTML(m.tiles[2])}${tileHTML(-1)}</div>`;
  }
  const rel = (m.from - owner + 4) % 4; // 3 上家 2 對家 1 下家
  const base = m.type === 'kakan' ? m.tiles.slice(0, 3) : m.tiles;
  const others = base.filter((id) => id !== m.called);
  const pos = rel === 3 ? 0 : rel === 2 ? 1 : others.length;
  const parts = others.map((id) => tileHTML(id));
  let called = tileHTML(m.called, 'side');
  // 加槓：第四張疊在橫牌的內側，不另外佔一格
  if (m.type === 'kakan') called = `<div class="kk">${tileHTML(m.tiles[3], 'side add')}${called}</div>`;
  parts.splice(pos, 0, called);
  return `<div class="meld">${parts.join('')}</div>`;
}

export const stampHTML = (id, cls = '') => (AB[id] ? `<span class="stamp ${cls}" style="--c:${AB[id].color}" title="${AB[id].name}">${AB[id].seal}</span>` : '');

// 液晶七段數字（SVG）：暗段也畫出來，像真的顯示器
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
const SEGP = { a: 'M2 1H8L7 2.6H3Z', b: 'M9 1.8V8.2L7.4 7.4V3.4Z', c: 'M9 9.8V16.2L7.4 14.6V10.6Z', d: 'M2 17H8L7 15.4H3Z', e: 'M1 9.8V16.2L2.6 14.6V10.6Z', f: 'M1 1.8V8.2L2.6 7.4V3.4Z', g: 'M2.2 9L3.2 8.2H6.8L7.8 9L6.8 9.8H3.2Z' };
export function ledHTML(n, width = 0) {
  const s = String(n).padStart(width, ' ');
  let on = '', off = '';
  [...s].forEach((ch, i) => { for (const k in SEGP) { const d = SEGP[k].replace(/([MLH])([\d.]+)/g, (_, c, x) => c + (+x + i * 11)); if ((SEG[ch] || '').includes(k)) on += d; else off += d; } });
  return `<svg class="led" viewBox="0 0 ${s.length * 11 - 1} 18" role="img" aria-label="${n}"><path class="off" d="${off}"/><path d="${on}"/></svg>`;
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = (n, c) => `<span class="die ${c}">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<i class="${PIPS[n].includes(i) ? (n === 1 ? 'one' : 'p') : ''}"></i>`).join('')}</span>`;
// 骰子只是裝飾，用公開的寶牌指示算出，讓每個人看到一樣的點數
export function diceHTML(v) {
  const d = v.dora[0];
  return `<div class="dome"><div class="dice">${die(1 + d % 6, 'd1')}${die(1 + Math.floor(d / 6) % 6, 'd2')}</div></div>`;
}

// 立體方塊：x、y、寬、深、高都以一張牌的寬度為單位，原點在桌子中央
const box = (cls, x, y, w, d, h) => `<div class="bx ${cls}" style="--x:${x};--y:${y};--bw:${w};--d:${d};--h:${h}"><i class="f tp"></i><i class="f fr"></i><i class="f bk"></i><i class="f lf"></i><i class="f rt"></i></div>`;

// 桌子本體：桌布與四邊木框，只畫一次
export function tableHTML() {
  const rails = [0, 1, 2, 3].map((r) => `<div class="side3" style="transform:rotate(${-90 * r}deg)"><div class="inlay"></div><div class="lip"></div><div class="railtop"><b></b></div><div class="railout"></div></div>`).join('');
  return `<div class="cloth"></div>${rails}<div id="walls"></div>`;
}

// 牌山：由骰子決定的位置開始，順時針逐疊拿走
export function renderWalls(el, v) {
  const gone = 122 - v.live, start = (v.dora[0] * 7) % 68;
  const h = new Array(68).fill(2);
  for (let i = 0; i < 61; i++) h[(start + i) % 68] = Math.max(0, 2 - Math.max(0, gone - i * 2));
  // 各家副露的寬度：會擋到副露的那幾疊牌山，降到只剩薄薄一層
  const mw = [0, 1, 2, 3].map((r) => {
    const m = v.seats[(v.you + r) % 4].melds;
    const n = m.reduce((a, x) => a + (x.type === 'kakan' ? 3 : x.tiles.length) + (x.type === 'ankan' ? 0 : 0.37), 0);
    return m.length ? (n + m.length * 0.25) * (m.length > 2 ? 0.86 : 1) : 0;
  });
  const low = (r, i) => (r > 0 && mw[r] && 7.1 - i > 11.6 - mw[r] - 0.4) || (mw[(r + 3) % 4] && r !== 1 && 6.1 - i < -6.4);
  const key = h.join('') + mw.join();
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  let html = '';
  [0, 3, 2, 1].forEach((r, si) => {
    let inner = '';
    for (let i = 0; i < 17;) {
      const v0 = h[si * 17 + i];
      let j = i;
      const lo = low(r, i);
      while (j < 17 && h[si * 17 + j] === v0 && !low(r, j) === !lo) j++;
      if (v0) inner += box(lo ? 'wl n1 low' : `wl n${v0}`, 7.1 - j, r === 0 ? 9.35 : 8.85, j - i, 1.37, lo ? 0.12 : 0.84 * v0);
      i = j;
    }
    html += `<div class="side3" style="transform:rotate(${-90 * r}deg)">${inner}</div>`;
  });
  el.innerHTML = html;
}

const meldsHTML = (st, s) => st.melds.slice().reverse().map((m) => meldHTML(m, s)).join('');

export function renderBoard(el, seatsEl, infoEl, v, room) {
  const live = v.phase === 'play' || v.phase === 'claim';
  let html = '', seats = '', screens = '';
  for (let r = 0; r < 4; r++) {
    const s = (v.you + r) % 4;
    const st = v.seats[s];
    const flag = `${live && v.turn === s ? ' turn' : ''}${st.riichi ? ' riichi' : ''}`;
    const last = st.discards[st.discards.length - 1];
    // 被鳴走的牌已經在別人的副露裡，河裡就不再留
    const rv = st.discards.filter((d) => !d.called).map((d) => tileHTML(d.id, `${d.riichi ? 'side' : ''} ${v.lastDiscard && v.lastDiscard.id === d.id && d === last ? 'last' : ''}`));
    const river = [rv.slice(0, 6), rv.slice(6, 12), rv.slice(12)].filter((x) => x.length).map((x) => `<div class="rrow">${x.join('')}</div>`).join('');
    let hand = '';
    if (r !== 0) {
      if (st.hand) hand = `<div class="open${st.melds.length < 2 ? ' few' : ''}">${st.hand.map((id) => tileHTML(id, v.result && v.result.winner === s && v.result.winId === id ? 'last' : '')).join('')}</div>`;
      else hand = `<div class="hs">${'<i></i>'.repeat(st.handCount)}</div>`;
    }
    html += `<div class="quad q${r}${flag}" style="transform:rotate(${-90 * r}deg)">
      <div class="stick"></div><div class="river">${river}</div>${hand}
      ${r ? `<div class="melds${st.melds.length > 2 ? ' many' : ''}">${meldsHTML(st, s)}</div>` : ''}</div>`;
    screens += `<div class="scr${flag}" style="transform:rotate(${-90 * r}deg)"><div><span class="w ${st.wind === 0 ? 'dealer' : ''}">${WIND_NAMES[st.wind]}</span>${ledHTML(v.points[s], 5)}</div></div>`;
    const ab = v.ab && v.ab.seats[s];
    const tag = room.kinds[s] === 'bot' ? '<small>電腦</small>' : room.autos && room.autos[s] ? '<small>託管</small>' : '';
    if (r) seats += `<button class="seat s${r}${flag}" ${v.ab ? 'data-act="abinfo"' : ''}>${ab && ab.id ? stampHTML(ab.id, ab.sealed || ab.off ? 'off' : '') : ''}<span class="nm">${esc(room.names[s])}</span>${tag}${st.riichi ? '<em>立直</em>' : ''}<span class="pt">${v.points[s]}</span></button>`;
  }
  html += `<div class="console"><div class="mid"><b>${v.roundLabel.split(' ')[0]}</b><span>餘 ${ledHTML(v.live, 2)}</span><div class="timer" id="timer"></div></div>${screens}</div>`;
  el.innerHTML = html;
  seatsEl.innerHTML = seats;
  infoEl.innerHTML = `<div class="dora">${v.dora.map((id) => tileHTML(id)).join('')}${tileHTML(-1).repeat(5 - v.dora.length)}</div><div class="cnt">寶牌指示<span>本場 ${v.honba}</span><span>供託 ${v.sticks}</span></div>`;
}

export function renderMe(actionsEl, handEl, v, ui) {
  const { selected, riichiMode, coarse } = ui;
  let acts = '';
  let allowed = new Set();
  if (ui.auto && (v.phase === 'play' || v.phase === 'claim')) {
    acts = '<span class="info">🤖 託管中，AI 幫你打（右上可取消）</span>';
  } else if (v.play && v.phase === 'play') {
    const p = v.play;
    allowed = new Set(p.discard);
    if (riichiMode) allowed = new Set(p.discard.filter((id) => p.riichi.includes(kindOf(id))));
    if (p.tsumo) acts += `<button class="ron" data-act="tsumo">自摸 ${p.tsumo.label || ''}</button>`;
    if (p.riichi.length) acts += `<button class="riichi ${riichiMode ? 'on' : ''}" data-act="riichi">${riichiMode ? '取消立直' : '立直'}</button>`;
    for (const k of p.ankan) acts += `<button class="call" data-act="ankan" data-kind="${k}">暗槓 ${kindName(k)}</button>`;
    for (const k of p.kakan) acts += `<button class="call" data-act="kakan" data-kind="${k}">加槓 ${kindName(k)}</button>`;
    acts += `<span class="info">${riichiMode ? '選一張牌宣告立直' : coarse && !ui.tapped ? '點兩下出牌' : ''}</span>`;
  } else if (v.claim) {
    const o = v.claim.opts;
    acts += `<span class="info">${tileHTML(v.claim.id)}</span>`;
    if (o.ron) acts += `<button class="ron" data-act="ron">榮和 ${o.ron.label || ''}</button>`;
    if (o.pon) acts += `<button class="call" data-act="pon">碰</button>`;
    if (o.kan) acts += `<button class="call" data-act="kan">槓</button>`;
    if (o.chi) o.chi.forEach((pair, i) => {
      acts += `<button class="call chiopt" data-act="chi" data-i="${i}">吃 ${pair.map((id) => tileHTML(id)).join('')}</button>`;
    });
    acts += `<button data-act="pass">跳過</button>`;
  } else if (v.phase === 'play' || v.phase === 'claim') {
    if (v.waits && v.waits.length) {
      acts += `<span class="info">聽牌：${v.waits.map((k) => tileHTML(k * 4 + 1)).join('')}${v.furiten ? '　<b class="furi">振聽</b>' : ''}</span>`;
    } 
  }
  actionsEl.innerHTML = acts;

  const tiles = v.hand.map((id) => {
    const c = [allowed.has(id) ? 'ok' : v.play ? 'dis' : ''];
    if (selected === id) c.push('sel');
    return tileHTML(id, c.join(' '));
  });
  if (v.drew != null) {
    const c = ['drew', allowed.has(v.drew) ? 'ok' : 'dis'];
    if (selected === v.drew) c.push('sel');
    tiles.push(tileHTML(v.drew, c.join(' ')));
  }
  handEl.className = 'hand' + (v.play ? '' : ' waiting');
  const melds = meldsHTML(v.seats[v.you], v.you);
  handEl.innerHTML = `<div class="tiles">${tiles.join('')}</div>${melds ? `<div class="mymelds">${melds}</div>` : ''}`;
}

// 工具列：常用的託管放外面，其餘收進選單
export function renderTools(el, extra, hasAb, open) {
  if (!extra) { el.innerHTML = ''; return; }
  const b = (act, text, on) => `<button data-act="${act}" class="${on ? 'on' : ''}">${text}</button>`;
  let m = '';
  if (open) {
    if (hasAb) m += b('abinfo', '本場異能');
    m += b('aipanel', 'AI 思考');
    if (extra.spectate && extra.isHost) m += b('open', extra.cfg.open ? '明牌：開' : '明牌：關', extra.cfg.open) + b('speed', '速度：' + { slow: '慢', mid: '中', fast: '快' }[extra.cfg.speed]);
    m = `<div class="menu">${m}${b('sound', '聲音')}${b('log', '紀錄')}${b('lobby', '離開牌桌')}</div>`;
  }
  el.innerHTML = b('auto', extra.auto ? '取消託管' : '託管', extra.auto) + b('menu', '選單', open) + m;
}

// AI 思考面板
export function renderAI(el, extra, show) {
  if (!show || !extra) { el.hidden = true; return; }
  const log = (extra.aiLog || []).slice().reverse();
  const body = log.length ? log.map((e) => {
    let c = '';
    if (e.cands && e.cands.length > 1) {
      c = '<div class="cands">' + e.cands.map((x, i) => `<div class="cand ${i === 0 ? 'pick' : ''}">${tileHTML(x.k * 4 + 1)}<span>${x.sh <= 0 ? '聽' : x.sh + '向'}${x.uk != null ? '<br>' + x.uk + '張' : ''}</span></div>`).join('') + '</div>';
    }
    const hand = e.hand ? `<div class="ahand">${e.hand.slice().sort((a, b) => a - b).map((id) => tileHTML(id)).join('')}</div>` : '';
    return `<div class="aent"><div class="ah"><b>${esc(e.name)}</b><span>${esc(e.round)}</span></div><div class="why">${esc(e.why)}</div>${hand}${c}</div>`;
  }).join('') : '<div class="hint">還沒有 AI 的動作。開「託管」或在單人模式下就能看到電腦每一步的想法。</div>';
  el.innerHTML = `<div class="aitop"><b>AI 思考</b><span class="hint">候選：向聽／進張數</span><button data-act="aipanel">✕</button></div>${body}`;
  el.hidden = false;
}

export function renderResult(el, v, room, isHost) {
  if (v.phase !== 'end' && v.phase !== 'over') { el.hidden = true; el.innerHTML = ''; return; }
  const r = v.result;
  const N = (s) => esc(room.names[s]);
  const deltaRows = [0, 1, 2, 3].map((s) => {
    const d = r.delta[s];
    return `<tr><td>${WIND_NAMES[v.seats[s].wind]} ${N(s)}</td><td class="r">${v.points[s]}</td><td class="r ${d > 0 ? 'plus' : d < 0 ? 'minus' : ''}">${d > 0 ? '+' : ''}${d || ''}</td></tr>`;
  }).join('');
  let body = '';
  if (v.phase === 'over' || (r.matchEnd && v.phase === 'over')) {
    const rank = r.ranking || [0, 1, 2, 3].sort((a, b) => v.points[b] - v.points[a]);
    body = `<h2>終局</h2><table>${rank.map((s, i) => `<tr><td>${i + 1} 位</td><td>${N(s)}</td><td class="r">${v.points[s]}</td></tr>`).join('')}</table>
      <div class="btns">${isHost ? '<button class="primary" data-act="restart">再來一場</button>' : '<span class="hint">等待房主再開一場…</span>'}<button data-act="lobby">離開牌桌</button></div>`;
  } else if (r.type === 'win') {
    const w = r.winner;
    let hand = v.seats[w].hand.slice();
    if (r.tsumo) hand.splice(hand.indexOf(r.winId), 1);
    const melds = v.seats[w].melds.map((m) => meldHTML(m, w)).join('<span class="gap"></span>');
    const yaku = r.yaku.map((y) => `<tr><td>${y.name}</td><td class="r">${y.yakuman ? (y.yakuman > 1 ? y.yakuman + '倍役滿' : '役滿') : y.han + ' 翻'}</td></tr>`).join('');
    const score = r.yakuman ? r.label : `${r.han} 翻 ${r.fu} 符 ${r.label}`;
    const pts = r.delta[w];
    body = `<div class="rl"><h2><span class="nm">${N(w)}</span>${r.tsumo ? '自摸' : r.chankan ? '搶槓' : '榮和'}</h2>
      ${r.from != null ? `<div class="hint">放銃：${N(r.from)}</div>` : ''}
      <div class="wh">${hand.map((id) => tileHTML(id)).join('')}<span class="gap"></span>${tileHTML(r.winId, 'last')}<span class="gap"></span>${melds}</div>
      <table>${yaku}</table></div>
      <div class="rr"><div class="total">${score}　+${pts}</div>
      <div class="dl">寶牌指示：${v.dora.map((id) => tileHTML(id)).join('')}${r.ura ? '　裏：' + r.ura.map((id) => tileHTML(id)).join('') : ''}</div>
      <table>${deltaRows}</table></div>`;
  } else {
    const tp = [0, 1, 2, 3].filter((s) => r.tenpai[s]);
    body = `<div class="rl"><h2>流局</h2>
      <div>${tp.length ? '聽牌：' + tp.map(N).join('、') : '全員未聽'}</div>
      ${tp.map((s) => `<div class="whn">${N(s)}</div><div class="wh">${v.seats[s].hand.map((id) => tileHTML(id)).join('')}<span class="gap"></span>${v.seats[s].melds.map((m) => meldHTML(m, s)).join('')}</div>`).join('')}
      </div><div class="rr"><table>${deltaRows}</table></div>`;
  }
  if (v.phase === 'end') {
    body += `<div class="btns">${isHost ? `<button class="primary" data-act="next">${r.matchEnd ? '看最終結果' : '下一局'}</button>` : '<span class="hint">等待房主進入下一局…</span>'}<button data-act="peek">看牌桌</button></div>`;
  }
  el.innerHTML = `<div class="box ${v.phase === 'end' ? 'cols' : ''}">${body}</div>`;
  el.hidden = false;
}

// ---------- 異能 ----------
// 自己的異能狀態列
export function renderAbility(el, v, room, extra) {
  const ab = v.ab;
  const me = ab && ab.seats[v.you];
  if (!me || !me.id || v.phase === 'over') { el.hidden = true; el.innerHTML = ''; return; }
  const a = AB[me.id];
  let h = `<button class="abname" data-act="abinfo">${stampHTML(me.id, me.sealed || me.off ? 'off' : '')}<b>${a.name}</b></button>`;
  if (a.energy) h += `<span class="qi" title="氣：這局還能發動的次數">${'<i class="on"></i>'.repeat(me.energy)}${'<i></i>'.repeat(Math.max(0, a.energy - me.energy))}</span>`;
  const note = [];
  if (me.sealed) note.push('<em>這局被封印</em>');
  else if (me.off) note.push('<em>力量暫失</em>');
  else {
    if (ab.known.length) note.push(`接下來摸到 ${ab.known.map((id) => tileHTML(id)).join('')}`);
    else if (me.id === 'seer') note.push('輪到自己時可預見');
    if (me.id === 'ghost') note.push(ab.hidRiichi ? '隱身立直中' : ab.ghostOn ? '隱身中' : '尚未隱身');
    if (me.id === 'streak') note.push(`連勝 ${me.streak}・和牌至少 ${ab.minHan} 翻`);
    if (me.id === 'harvest') note.push(ab.planted.length ? `已種下 ${ab.planted.slice(-6).map((k) => tileHTML(k * 4 + 1)).join('')}` : '第一張捨牌會被種下');
    if (me.id === 'north') note.push(v.seats[v.you].wind === 3 ? '現在是北家，生效中' : '等待輪到北家');
    if (me.id === 'seal') note.push(`剩 ${me.sealLeft} 次`);
    if (extra && extra.hint && !extra.auto) note.push('建議打 ' + extra.hint.map((x, i) => `<span class="${i ? 'alt' : ''}">${tileHTML(x.k * 4 + 1)}${x.sh <= 0 ? '聽牌' : ''}</span>`).join(''));
  }
  h += `<span class="abnote">${note.join('　')}</span>`;
  if (!(extra && extra.auto)) for (const t of ab.targets) h += `<button class="sealbtn" data-act="seal" data-t="${t}">封${stampHTML(ab.seats[t].id)}<span class="nm">${esc(room.names[t])}</span></button>`;
  el.innerHTML = h;
  el.hidden = false;
}

export function renderAbInfo(el, v, room) {
  const rows = [0, 1, 2, 3].map((r) => {
    const s = (v.you + r) % 4, x = v.ab.seats[s];
    if (!x.id) return '';
    const a = AB[x.id];
    const state = x.sealed ? '（這局被封印）' : x.off ? '（力量暫失）' : a.energy ? `　氣 ${x.energy}/${a.energy}` : '';
    return `<div class="abrow">${stampHTML(x.id, 'big')}<div><h3>${a.name}<small>${esc(room.names[s])}${r === 0 ? '（你）' : ''}${state}</small></h3><p>${a.desc}</p><p class="weak">弱點：${a.weak}</p></div></div>`;
  }).join('');
  el.innerHTML = `<div class="box"><h2>本場異能</h2><div class="abgrid">${rows}</div><p class="hint">「氣」每局補滿，發動一次用掉一點。35000 點以上的人發動率下降，12000 點以下的人上升。</p><div class="btns"><button class="primary" data-act="abclose">關閉</button></div></div>`;
  el.hidden = false;
}

// 選異能：小圖章排成格子，下方顯示說明
export function renderPicker(el, sel) {
  const a = AB[sel];
  const cell = (id, inner, name) => `<button class="abpick ${id === (sel || '') ? 'on' : ''}" data-act="pick" data-id="${id}">${inner}<span>${name}</span></button>`;
  el.innerHTML = `<div class="picks">${cell('', '<span class="stamp" style="--c:#9a94a3">？</span>', '隨機')}${ABILITIES.map((x) => cell(x.id, stampHTML(x.id), x.name)).join('')}</div>`
    + `<div class="pickinfo">${a ? `<b>${a.name}</b><i>${a.style}</i><p>${a.desc}</p><p class="weak">弱點：${a.weak}</p>` : '<b>隨機</b><p>開局時抽一種，不會和其他人選的重複。</p>'}</div>`;
}

export function renderSound(el, vol) {
  const row = (k, n) => `<label>${n}<input type="range" min="0" max="100" step="5" value="${vol[k]}" data-vol="${k}"></label>`;
  el.innerHTML = `<div class="box small"><h2>聲音</h2>${row('music', '音樂')}${row('voice', '配音')}${row('sfx', '音效')}<div class="btns"><button class="primary" data-act="soundclose">關閉</button></div></div>`;
  el.hidden = false;
}

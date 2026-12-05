// 畫面渲染
import { kindOf, isRed, kindName, WIND_NAMES } from './tiles.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function tileHTML(id, cls = '') {
  if (id == null || id < 0) return `<div class="t back ${cls}"></div>`;
  const k = kindOf(id);
  if (k >= 27) {
    const ch = '東南西北白發中'[k - 27];
    return `<div class="t ${k <= 30 ? 'wind' : ''} z${k - 26} ${cls}" data-id="${id}" title="${ch}"><span class="h">${k === 31 ? '' : ch}</span></div>`;
  }
  const s = Math.floor(k / 9), n = (k % 9) + 1;
  const a = s === 0 ? '一二三四五六七八九'[n - 1] : String(n);
  return `<div class="t ${'mps'[s]} ${isRed(id) ? 'red' : ''} ${cls}" data-id="${id}" title="${kindName(k)}${isRed(id) ? '(赤)' : ''}"><span class="a">${a}</span><span class="b">${['萬', '筒', '索'][s]}</span></div>`;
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
  if (m.type === 'kakan') called += tileHTML(m.tiles[3], 'side');
  parts.splice(pos, 0, called);
  return `<div class="meld">${parts.join('')}</div>`;
}

export function renderBoard(el, v, room) {
  const live = v.phase === 'play' || v.phase === 'claim';
  let html = '';
  for (let r = 0; r < 4; r++) {
    const s = (v.you + r) % 4;
    const st = v.seats[s];
    const cls = ['quad'];
    if (live && v.turn === s) cls.push('turn');
    if (st.riichi) cls.push('riichi');
    const river = st.discards.map((d, i) => {
      const c = [];
      if (d.riichi) c.push('side');
      if (d.called) c.push('ghost');
      if (v.lastDiscard && v.lastDiscard.id === d.id && i === st.discards.length - 1 && !d.called) c.push('last');
      return tileHTML(d.id, c.join(' '));
    }).join('');
    const melds = st.melds.slice().reverse().map((m) => meldHTML(m, s)).join('');
    let handPart = '';
    if (r !== 0) {
      if (st.hand) handPart = `<div class="backs">${st.hand.map((id) => tileHTML(id)).join('')}</div>`;
      else handPart = `<div class="backs">${tileHTML(-1).repeat(st.handCount)}</div>`;
    } else handPart = '<div></div>';
    const kind = room.kinds[s];
    const tag = kind === 'bot' ? '<span class="ai">電腦</span>' : '';
    html += `<div class="${cls.join(' ')}" style="transform:rotate(${-90 * r}deg)">
      <div class="label"><span class="w ${st.wind === 0 ? 'dealer' : ''}">${WIND_NAMES[st.wind]}</span>${esc(room.names[s])}${tag}<span class="pts">${v.points[s]}</span></div>
      <div class="stick"></div>
      <div class="river">${river}</div>
      <div class="zone">${handPart}<div class="melds">${melds}</div></div>
    </div>`;
  }
  const doras = v.dora.map((id) => tileHTML(id)).join('') + tileHTML(-1).repeat(5 - v.dora.length);
  html += `<div class="center">
    <div class="round">${v.roundLabel}</div>
    <div class="sub">餘 ${v.live} 張　供託 ${v.sticks}</div>
    <div class="dora">${doras}</div>
    <div class="timer" id="timer"></div>
  </div>`;
  el.innerHTML = html;
}

export function renderMe(actionsEl, handEl, v, ui) {
  const { selected, riichiMode, coarse } = ui;
  let acts = '';
  let allowed = new Set();
  if (v.play && v.phase === 'play') {
    const p = v.play;
    allowed = new Set(p.discard);
    if (riichiMode) allowed = new Set(p.discard.filter((id) => p.riichi.includes(kindOf(id))));
    if (p.tsumo) acts += `<button class="ron" data-act="tsumo">自摸 ${p.tsumo.label || ''}</button>`;
    if (p.riichi.length) acts += `<button class="riichi ${riichiMode ? 'on' : ''}" data-act="riichi">${riichiMode ? '取消立直' : '立直'}</button>`;
    for (const k of p.ankan) acts += `<button class="call" data-act="ankan" data-kind="${k}">暗槓 ${kindName(k)}</button>`;
    for (const k of p.kakan) acts += `<button class="call" data-act="kakan" data-kind="${k}">加槓 ${kindName(k)}</button>`;
    acts += `<span class="info">${riichiMode ? '選一張牌宣告立直' : coarse ? '點兩下出牌' : '點選出牌'}</span>`;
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
      acts += `<span class="info">聽牌：${v.waits.map((k) => tileHTML(k * 4 + 1)).join('')}${v.furiten ? '　<b style="color:#ff8f8f">振聽</b>' : ''}</span>`;
    } else acts += `<span class="info">等待其他玩家…</span>`;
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
  // 自己的副露放在手牌右邊
  const myMelds = v.seats[v.you].melds.map((m) => meldHTML(m, v.you)).join('');
  handEl.innerHTML = tiles.join('') + (myMelds ? `<div style="width:14px"></div>${myMelds}` : '');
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
      <div class="btns">${isHost ? '<button class="primary" data-act="restart">再來一場</button>' : '<span class="hint">等待房主再開一場…</span>'}<button data-act="lobby">回大廳</button></div>`;
  } else if (r.type === 'win') {
    const w = r.winner;
    let hand = v.seats[w].hand.slice();
    if (r.tsumo) hand.splice(hand.indexOf(r.winId), 1);
    const melds = v.seats[w].melds.map((m) => meldHTML(m, w)).join('<span class="gap"></span>');
    const yaku = r.yaku.map((y) => `<tr><td>${y.name}</td><td class="r">${y.yakuman ? (y.yakuman > 1 ? y.yakuman + '倍役滿' : '役滿') : y.han + ' 翻'}</td></tr>`).join('');
    const score = r.yakuman ? r.label : `${r.han} 翻 ${r.fu} 符 ${r.label}`;
    const pts = r.delta[w];
    body = `<h2>${N(w)}　${r.tsumo ? '自摸' : r.chankan ? '搶槓' : '榮和'}</h2>
      ${r.from != null ? `<div class="hint">放銃：${N(r.from)}</div>` : ''}
      <div class="wh">${hand.map((id) => tileHTML(id)).join('')}<span class="gap"></span>${tileHTML(r.winId, 'last')}<span class="gap"></span>${melds}</div>
      <table>${yaku}</table>
      <div class="total">${score}　+${pts}</div>
      <div class="dl">寶牌指示：${v.dora.map((id) => tileHTML(id)).join('')}${r.ura ? '　裏：' + r.ura.map((id) => tileHTML(id)).join('') : ''}</div>
      <table>${deltaRows}</table>`;
  } else {
    const tp = [0, 1, 2, 3].filter((s) => r.tenpai[s]);
    body = `<h2>流局</h2>
      <div>${tp.length ? '聽牌：' + tp.map(N).join('、') : '全員未聽'}</div>
      ${tp.map((s) => `<div class="wh">${v.seats[s].hand.map((id) => tileHTML(id)).join('')}<span class="gap"></span>${v.seats[s].melds.map((m) => meldHTML(m, s)).join('')}</div>`).join('')}
      <table>${deltaRows}</table>`;
  }
  if (v.phase === 'end') {
    body += `<div class="btns">${isHost ? `<button class="primary" data-act="next">${r.matchEnd ? '看最終結果' : '下一局'}</button>` : '<span class="hint">等待房主進入下一局…</span>'}<button data-act="peek">看牌桌</button></div>`;
  }
  el.innerHTML = `<div class="box">${body}</div>`;
  el.hidden = false;
}

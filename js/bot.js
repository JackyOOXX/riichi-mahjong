// 電腦玩家與託管：對每一種打法估「期望得分」＝ 和牌率 × 打點 − 放銃率 × 損失，選最高的。
// 只用自己看得到的資訊（自己的手牌、捨牌、副露、寶牌指示、公開的異能與氣），不偷看別人手牌與牌山。
// 改這裡之後要跑：node tools/duel.mjs（和舊版對打）、node tools/balance.mjs（異能平衡）
import { kindOf, countsOf, isYaochu, isDragon, isRed, kindName } from './tiles.js';
import { shanten, waitsOf, agari } from './rules.js';
import { BRAIN } from './brain.js';
import { active, seenRiichi, seenDiscards, sealTargets, minHan, T, AB } from './abilities.js';

// 可調數值（由 tools/duel.mjs 對打決定）
export const P = {
  own: 1, foe: 1,        // 是否配合自己的異能／防範對手的異能（對照實驗用）
  haz: 0.0075, hazR: 0.09, // 每巡被別人先和走的機率：隨巡數增加／每位立直者再加
  ron: 2.0, ronRiichi: 1.5, // 榮和機會是自摸的幾倍：默聽或副露／立直後
  callMul: 1.9, menMul: 1.15, // 副露手／門清手靠鳴牌加速的倍率
  risk: 1.0, noten: 1200, wait: 5.5, feed: 250, callMargin: 1.05,
  shape: 0.8, back: 0.55, flat: 0,
  net: 0.8, man: 1, moonK: 1, ghostK: 1, northK: 1, eps: 0, // 評估模型的比重；訓練時偶爾試別的打法 // 牌形改良；主動退一步時打的折扣
};

function unseen(g, s) {
  const u = new Array(34).fill(4);
  for (const id of g.hands[s]) u[kindOf(id)]--;
  for (let i = 0; i < 4; i++) {
    for (const d of seenDiscards(g, s, i)) if (!d.called && d.id >= 0) u[kindOf(d.id)]--;
    for (const m of g.melds[i]) for (const id of m.tiles) u[kindOf(id)]--;
  }
  for (const id of g.dead.ind.slice(0, g.doraCount)) u[kindOf(id)]--;
  return u.map((x) => Math.max(0, x));
}

const isLast = (g) => g.roundWind === g.rounds - 1 && (g.dealer - g.startDealer + 4) % 4 === 3;
const isYakuhaiFor = (g, s, k) => isDragon(k) || k === 27 + g.seatWind(s) || k === 27 + g.roundWind;
const isOpen = (melds) => melds.some((m) => m.type !== 'ankan');

// 翻數 → 大約點數
const PTS = [0, 1300, 2600, 5200, 7700, 8000, 12000, 12000, 16000, 16000, 16000, 24000, 24000, 32000];
function pts(han, dealer) {
  const h = Math.max(0, Math.min(13, han)), i = Math.floor(h);
  return (PTS[i] + (PTS[Math.min(13, i + 1)] - PTS[i]) * (h - i)) * (dealer ? 1.5 : 1);
}

// ---------- 局面：一次算好這一手要用的公開資訊 ----------
function context(g, s, o) {
  const u = unseen(g, s);
  const ab = g.ab;
  const x = { g, s, o, u, U: Math.max(1, u.reduce((a, b) => a + b, 0)), turns: Math.floor(g.live.length / 4), dealer: s === g.dealer, dora: g.doraKinds() };
  x.pot = g.sticks * 1000 + g.honba * 300;
  x.min = o.own ? minHan(g, s) : 1;
  x.foes = [0, 1, 2, 3].filter((i) => i !== s).map((i) => foe(g, s, i, o));
  x.riichers = x.foes.filter((f) => f.riichi);
  // 對手的異能讓場面變快時，自己剩下的時間也變少
  const fast = x.foes.filter((f) => f.fast).length;
  x.surv = (left) => Math.max(0.5, 1 - o.haz * Math.max(1, 18 - left) - o.hazR * x.riichers.length - 0.012 * fast);
  // 自己的異能：每次摸牌「額外變好」的機率
  const id = ab && o.own && active(g, s, ab.ids[s]) && ab.energy[s] > 0 ? ab.ids[s] : null;
  const turn = g.discards[s].length;
  x.id = id;
  x.boost = (left) => { // left＝還剩幾巡
    const t = turn + (x.turns - left);
    if (id === 'east') return g.roundWind === 0 && t < 8 ? T.east : 0;
    if (id === 'moon') return left * 4 <= T.moonLateAt ? T.moonLate : 0;
    if (id === 'streak') return g.handNo > 1 ? T.streakBase + T.streakStep * ab.streak[s] : 0;
    if (id === 'harvest') return isLast(g) ? T.harvest : 0;
    if (id === 'ghost') return ab.ghostOn[s] ? T.ghost : 0;
    if (id === 'seal') return ab.sealing[s] != null ? T.seal : 0;
    return 0;
  };
  // 滿月潮：差一步聽牌時摸牌會被擋；吃碰進來的擋不住
  x.moon = o.foe && ab && !active(g, s, 'logic') && x.foes.some((f) => f.id === 'moon' && f.energy > 0) ? T.moonBlock * o.moonK : 0;
  // 最後一局看名次決定要保守還是拚
  const rank = g.ranking().indexOf(s);
  x.risk = o.risk * (isLast(g) ? [1.35, 1.05, 1, 0.75][rank] : 1);
  return x;
}

// 沒立直的人聽牌的機率（tools/calib.mjs 實測；門清略調高，因為真人比較常默聽）
const TEN = (open, n) => (open === 0 ? 0.01 + 0.3 * (Math.min(17, n) / 17) ** 4 : open === 1 ? Math.min(0.53, 0.0009 * n * n + 0.013 * n) : open === 2 ? Math.min(0.68, 0.042 * n) : Math.min(0.88, 0.075 * n));

function foe(g, s, i, o) {
  const ab = g.ab, id = ab && o.foe && active(g, i, ab.ids[i]) ? ab.ids[i] : null;
  const seen = seenDiscards(g, s, i), melds = g.melds[i], open = melds.filter((m) => m.type !== 'ankan').length;
  const f = { i, id, energy: ab ? ab.energy[i] : 0, riichi: seenRiichi(g, s, i), dealer: i === g.dealer, open };
  const n = seen.length;
  // 絕對安全：自己打過的＋他立直之後別人打過而沒被榮和的
  f.safe = new Set(seen.filter((d) => d.id >= 0).map((d) => kindOf(d.id)));
  if (f.riichi) {
    const at = (seen.find((d) => d.riichi) || {}).n;
    if (at) for (let j = 0; j < 4; j++) if (j !== i) for (const d of seenDiscards(g, s, j)) if (d.id >= 0 && d.n > at) f.safe.add(kindOf(d.id));
  }
  // 聽牌機率
  f.ten = f.riichi ? 1 : TEN(open, n);
  f.ghost = id === 'ghost' && !open && n >= 6 && (seen.some((d) => d.id < 0) || ab.ghostOn[i] === undefined);
  if (f.ghost) f.ten = Math.min(0.6, 0.045 * n); // 捨牌蓋起來的人可能已經偷偷立直
  // 打點
  const dora = g.doraKinds();
  let han = f.riichi || f.ghost ? 3.4 : open ? 1.5 : 2;
  for (const m of melds) {
    for (const t of m.tiles) han += dora.filter((k) => k === kindOf(t)).length + (isRed(t) ? 1 : 0);
    if (m.type !== 'chi' && isYakuhaiFor(g, i, m.kind)) han += 0.5;
    if (m.type.includes('kan')) han += 0.4;
  }
  if (id === 'dora') han += 1.5;
  if (id === 'streak') han = Math.max(han, 1 + ab.streak[i]);
  f.loss = pts(han, f.dealer) + g.honba * 300;
  f.badwait = id === 'badwait' && f.riichi;
  f.fast = (id === 'east' && g.roundWind === 0 && n < 8) || (id === 'north' && g.seatWind(i) === 3) || (id === 'harvest' && isLast(g)) || f.badwait;
  // 不想餵給他的牌：鬼門之風的風牌、秋收種下的牌（每局第一張捨牌大家都看過）
  f.feed = id === 'north' && g.seatWind(i) === 3 ? [30, 27 + g.roundWind] : id === 'harvest' && isLast(g) ? ab.planted[i].slice(-6) : [];
  return f;
}

// ---------- 放銃 ----------
function dealRate(x, f, k) {
  if (f.safe.has(k)) return 0;
  const u = x.u;
  if (k >= 27) return (f.riichi ? [0, 0.002, 0.018, 0.037, 0.04] : [0, 0.004, 0.055, 0.12, 0.12])[u[k]] ?? 0.05;
  const r = k % 9;
  // 每一種兩面聽是否還可能：現物筋、牌被看光（壁）就不可能
  let p = 0;
  const two = f.riichi ? 0.054 : 0.044;
  if (r <= 5 && !f.safe.has(k + 3)) p += two * Math.min(1, (u[k + 1] * u[k + 2]) / 5); // 聽 k、k+3
  if (r >= 3 && !f.safe.has(k - 3)) p += two * Math.min(1, (u[k - 1] * u[k - 2]) / 5);
  let odd = 0.002 + 0.006 * Math.min(3, u[k]); // 單騎、雙碰
  if (r >= 1 && r <= 7) odd += 0.03 * Math.min(1, (u[k - 1] * u[k + 1]) / 5); // 嵌張
  if (r === 2) odd += 0.022 * Math.min(1, (u[k - 1] * u[k - 2]) / 5); // 邊張
  if (r === 6) odd += 0.022 * Math.min(1, (u[k + 1] * u[k + 2]) / 5);
  if (f.badwait) { odd *= 2.5; p *= 0.35; } // 惡待：專聽單一種牌，筋牌不安全
  return p + odd;
}
const u34 = (fn) => Array.from({ length: 34 }, (_, k) => fn(k));
function danger(x, k) {
  let rate = 0, cost = 0;
  for (const f of x.foes) {
    const p = f.ten * dealRate(x, f, k);
    rate += p; cost += p * f.loss;
    if (f.feed.includes(k) && x.u[k] >= 2) cost += x.o.feed;
  }
  return { rate, cost: cost * x.risk };
}

// ---------- 自己手牌的價值（13 張） ----------
function handHan(x, c, melds, aka, sh) {
  const { g, s } = x, open = isOpen(melds);
  let dora = aka, yaku = 0, sure = 0;
  const cnt = c.slice();
  for (const m of melds) for (const t of m.tiles) cnt[kindOf(t)]++;
  for (const k of x.dora) dora += cnt[k];
  let yao = 0, trip = 0, pair = 0;
  const suit = [0, 0, 0]; let honor = 0;
  for (let k = 0; k < 34; k++) {
    if (!cnt[k]) continue;
    if (k < 27) suit[Math.floor(k / 9)] += cnt[k]; else honor += cnt[k];
    if (isYaochu(k)) yao += c[k];
    if (cnt[k] >= 3) trip++; else if (cnt[k] === 2) pair++;
    if (k >= 27) {
      const v = (isDragon(k) ? 1 : 0) + (k === 27 + g.seatWind(s) ? 1 : 0) + (k === 27 + g.roundWind ? 1 : 0);
      if (!v) continue;
      if (cnt[k] >= 3) { yaku += v; sure = 1; }
      else if (cnt[k] === 2 && x.u[k]) { const q = x.id === 'north' && k < 31 ? 0.8 : x.u[k] === 2 ? 0.6 : 0.35; yaku += v * q; sure = Math.max(sure, q); }
    }
  }
  const meldSimple = melds.every((m) => m.tiles.every((t) => !isYaochu(kindOf(t))));
  if (meldSimple && yao <= Math.max(0, sh)) { const q = [1, 0.8, 0.6, 0.4][Math.min(3, yao)]; yaku += q; sure = Math.max(sure, q * 0.95); }
  const main = Math.max(...suit), off = 13 - 0 + melds.filter((m) => m.type.includes('kan')).length - main - honor;
  if (off <= sh && off <= 3) { const q = [1, 0.75, 0.45, 0.25][off]; yaku += q * (open ? 2 : 3) + (honor ? 0 : q * 3); sure = Math.max(sure, q); }
  if (melds.every((m) => m.type !== 'chi') && trip + pair >= 5 && trip >= 1 + (open ? 0 : 1)) { yaku += 1.4; sure = Math.max(sure, 0.75); }
  return { han: yaku + dora + (open ? 0 : 1.8), sure: open ? sure : 1, yaku, dora };
}

// 聽牌後每種和法的實際翻數與點數（用真正的規則算）
function tenpaiValue(x, c, melds, aka, riichi, waits) {
  const { g, s, u } = x;
  const cnt = c.slice();
  for (const m of melds) for (const t of m.tiles) cnt[kindOf(t)]++;
  const own = new Set(g.discards[s].map((d) => kindOf(d.id)));
  if (x.also != null) own.add(x.also);
  const furiten = waits.some((k) => own.has(k));
  const hand = []; for (let k = 0; k < 34; k++) for (let i = 0; i < c[k]; i++) hand.push(k);
  let n = 0, nT = 0, nR = 0, vT = 0, vR = 0;
  for (const k of waits) {
    const w = u[k]; if (!w) continue;
    n += w;
    const dora = x.dora.reduce((a, d) => a + cnt[d] + (d === k ? 1 : 0), 0);
    for (const tsumo of [true, false]) {
      if (!tsumo && furiten) continue;
      const r = agari({ hand: [...hand, k], melds: melds.map((m) => ({ type: m.type, kind: m.kind })), winTile: k, tsumo, seatWind: g.seatWind(s), roundWind: g.roundWind,
        riichi: riichi ? 1 : 0, ippatsu: false, haitei: false, houtei: false, rinshan: false, chankan: false, tenhou: false, chiihou: false, dora, ura: 0, aka });
      if (!r || (!r.yakuman && r.han < x.min)) continue;
      const v = r.yakuman ? 32000 * (x.dealer ? 1.5 : 1) : pts(r.han + (riichi ? 0.8 : 0), x.dealer);
      if (tsumo) { nT += w; vT += w * v; } else { nR += w; vR += w * v; }
    }
  }
  return { n, nT, nR, vT: nT ? vT / nT : 0, vR: nR ? vR / nR : 0, kinds: waits.length, furiten };
}

// 逐巡推算期望得分：t＝聽牌後的資料，adv[k]＝k 向聽時的有效牌張數
function dp(x, sh, adv, t, open, riichi) {
  const { o, U, turns } = x;
  const mul = open ? o.callMul : o.menMul;
  let bw = 0;
  if (x.id === 'badwait' && !open && (t.kinds === 1 || sh > 0)) bw = T.badwait * (sh > 0 ? 0.35 : riichi ? 1 : 0);
  let row = new Array(sh + 1).fill(0), win = new Array(sh + 1).fill(0);
  row[0] = o.noten;
  for (let left = 1; left <= turns; left++) {
    const sv = x.surv(left), b = x.boost(left), nr = row.slice(), nw = win.slice();
    let a = t.nT / U; a += (Math.max(b * 0.5, bw)) * (t.nT ? 1 - a : 0);
    const rr = Math.min(0.5, (t.nR / U) * (riichi ? o.ronRiichi : o.ron));
    nr[0] = a * (t.vT + x.pot) + (1 - a) * (rr * (t.vR + x.pot) + (1 - rr) * sv * row[0]);
    nw[0] = a + (1 - a) * (rr + (1 - rr) * sv * win[0]);
    for (let k = 1; k <= sh; k++) {
      let p = Math.min(0.9, (adv[k] / U));
      p += b * (1 - p);
      if (k === 1 && x.moon) p *= 1 - x.moon * (open ? 0.6 : 0.9);
      p = Math.min(0.92, p * mul);
      nr[k] = sv * (p * row[k - 1] + (1 - p) * row[k]);
      nw[k] = sv * (p * win[k - 1] + (1 - p) * win[k]);
    }
    row = nr; win = nw;
  }
  return { ev: row[sh], win: win[sh] };
}

const NOMINAL = [0, 14, 25, 37, 50, 60, 66]; // 各向聽數平均有幾張有效牌
// 這張附近有沒有牌（沒有就不可能是有效牌，省時間）
const near = (c, q) => { const r = q % 9; return c[q] || (r > 0 && c[q - 1]) || (r > 1 && c[q - 2]) || (r < 8 && c[q + 1]) || (r < 7 && c[q + 2]); };
function value13(x, c, melds, aka, opt = {}) {
  const mc = melds.length, open = isOpen(melds), sh = shanten(c, mc);
  if (sh === 0) {
    const waits = waitsOf(c, mc);
    const dama = tenpaiValue(x, c, melds, aka, false, waits);
    let best = { ...dp(x, 0, [], dama, open, false), riichi: false, t: dama }, both = null;
    if (opt.riichi) {
      const t = tenpaiValue(x, c, melds, aka, true, waits);
      const r = { ...dp(x, 0, [], t, false, true), riichi: true, t };
      // 立直的代價：供託 1000、之後不能防守（薄影不會被發現，別人也不會防）
      const foes = x.foes.reduce((a, f) => a + f.ten * f.loss, 0);
      r.ev -= 1000 * (1 - r.win) + foes * 0.045 * Math.min(6, x.turns) * 0.5;
      if (t.n > 0) { both = [best, r]; if (r.ev > best.ev) best = r; }
    }
    return { ...best, sh, uk: dama.n, both };
  }
  // 有效牌
  let uk = 0; const ks = [];
  for (let k = 0; k < 34; k++) {
    if (!x.u[k] || c[k] >= 4) continue;
    c[k]++; if (shanten(c, mc) < sh) { uk += x.u[k]; ks.push(k); } c[k]--;
  }
  const h = handHan(x, c, melds, aka, sh);
  let n = x.o.wait, look = null, next = 0;
  if (sh === 1 && opt.deep) { // 差一步：對每張有效牌找出最好的聽牌，用真正的規則算張數與點數
    let sum = 0, a = 0, r = 0, va = 0, vr = 0;
    for (const k of ks) {
      c[k]++; let b = 0, at = -1, ws = null;
      for (let d = 0; d < 34; d++) {
        if (!c[d] || d === k) continue;
        c[d]--;
        if (shanten(c, mc) === 0) { const q = waitsOf(c, mc), w = q.reduce((e, y) => e + x.u[y] - (y === k ? 1 : 0), 0); if (w > b) { b = w; at = d; ws = q; } }
        c[d]++;
      }
      if (b) {
        c[at]--; x.u[k]--;
        const v = tenpaiValue(x, c, melds, aka, !open, ws), g = x.u[k] + 1;
        x.u[k]++; c[at]++;
        a += v.nT * g; r += v.nR * g; va += v.nT * g * v.vT; vr += v.nR * g * v.vR;
      }
      c[k]--; sum += b * x.u[k];
    }
    n = uk ? sum / uk : 0;
    if (uk) look = { n, nT: a / uk, nR: r / uk, vT: a ? va / a : 0, vR: r ? vr / r : 0, kinds: 2 };
  } else if (sh === 2 && opt.deep) { // 差兩步：看進一張之後還有多少有效牌
    let sum = 0;
    for (const k of ks) {
      c[k]++; let b = 0;
      for (let d = 0; d < 34; d++) {
        if (!c[d] || d === k) continue;
        c[d]--;
        if (shanten(c, mc) === 1) {
          let w = 0;
          for (let q = 0; q < 34; q++) if (x.u[q] && c[q] < 4 && (q >= 27 ? c[q] : near(c, q))) { c[q]++; if (shanten(c, mc) === 0) w += x.u[q]; c[q]--; }
          if (w > b) b = w;
        }
        c[d]++;
      }
      c[k]--; sum += b * x.u[k];
    }
    next = uk ? sum / uk : 0;
  }
  let han = h.han, sure = h.sure;
  if (han < x.min) sure *= han < x.min - 1 ? 0.15 : 0.5; // 連勝旋風：翻數不夠不能和
  const v = pts(Math.max(1, han), x.dealer) * (1 - x.o.flat) + 5500 * x.o.flat; // 離聽牌還遠時打點只是猜測，別太貪
  const t = look && !x.o.nolook ? look : { n, nT: n * sure, nR: n * sure, vT: v, vR: v, kinds: 2 };
  const o0 = x.o, adv = NOMINAL.slice(0, sh + 1);
  if (next && !x.o.nolook) adv[1] = 0.8 * next + 0.2 * adv[1]; adv[sh] = Math.max(uk, 0.65 * uk + 0.35 * o0.shape * adv[sh]); // 有效牌少時，之後還會摸到改良牌形的牌
  return { ...dp(x, sh, adv, t, open, !open), sh, uk, han, n, next, look };
}

// 訓練用：把立直改成默聽（或反過來），讓模型兩種都看過
function flip(x, y, c, melds, aka0) {
  const q = y.both[Math.random() < 0.5 ? 0 : 1];
  Object.assign(y, { ev: q.ev, win: q.win, riichi: q.riichi, t: q.t });
  c[y.k]--; y.fv = features(x, y, c, melds, aka0 - (isRed(y.id) ? 1 : 0), false); c[y.k]++;
}

// 看得到接下來兩張牌時，最好能進到幾向聽
function future(c, mc, known) {
  for (const id of known) c[kindOf(id)]++;
  let best = 99;
  const go = (left, from) => {
    if (!left) { best = Math.min(best, shanten(c, mc)); return; }
    for (let k = from; k < 34; k++) if (c[k]) { c[k]--; go(left - 1, k); c[k]++; }
  };
  go(known.length, 0);
  for (const id of known) c[kindOf(id)]--;
  return best;
}

const akaOf = (ids, melds) => ids.filter(isRed).length + melds.reduce((a, m) => a + m.tiles.filter(isRed).length, 0);

// ---------- 評估模型：自我對局學來的小網路（tools/selfplay.mjs → tools/train.py → js/brain.js） ----------
// 輸入打完這一手之後的局面，輸出這一局之後預計賺賠多少（單位 8000 點）
export function features(x, y, c, melds, aka, pass) {
  const { g, s, foes } = x, open = isOpen(melds), t = y.t && y.sh === 0 ? y.t : null, h = y.sh <= 3 ? handHan(x, c, melds, aka, y.sh) : { han: 0, sure: 0, yaku: 0, dora: 0 };
  const ab = g.ab, my = ab && active(g, s, ab.ids[s]) ? ab.ids[s] : null;
  const rest = []; // 手上剩下的牌有多危險：之後能不能守得住
  for (let k = 0; k < 34; k++) for (let i = 0; i < c[k]; i++) rest.push(x.risks[k]);
  rest.sort((a, b) => a - b);
  const mean = rest.reduce((a, b) => a + b, 0) / Math.max(1, rest.length), ten = foes.map((f) => f.ten).sort((a, b) => b - a);
  const b = (v) => (v ? 1 : 0);
  let trip = 0, wind = 0;
  for (let k = 0; k < 34; k++) if (c[k] === 3) trip++;
  for (const k of [30, 27 + g.roundWind]) wind += Math.min(3, c[k]);
  return [
    b(y.sh === 0), b(y.sh === 1), b(y.sh === 2), b(y.sh === 3), b(y.sh >= 4), (y.uk || 0) / 40, y.sh === 1 ? (y.uk || 0) / 20 : 0, y.sh === 1 ? (y.n || 0) / 8 : 0,
    t ? t.nT / 8 : 0, t ? t.nR / 8 : 0, t ? t.vT / 8000 : 0, t ? t.vR / 8000 : 0, b(t && t.kinds === 1), (y.win || 0), (y.ev || 0) / 8000,
    h.han / 5, h.sure, h.dora / 3, b(open), melds.length / 3, b(y.riichi), x.turns / 18, (y.win || 0) * x.turns / 18, b(x.dealer),
    pass ? 0 : y.danger.rate * 8, pass ? 0 : y.danger.cost / x.risk / 800, ten[0], ten[1], ten[2], x.riichers.length / 2, foes.reduce((a, f) => a + f.ten * f.loss, 0) / 8000, b(foes.some((f) => f.dealer && f.riichi)),
    (rest[0] || 0) * 10, (rest[1] || 0) * 10, (rest[3] || 0) * 10, mean * 10, x.pot / 2000, b(pass),
    x.boost(x.turns) * 3, x.boost(Math.max(1, x.turns - 5)) * 3, x.moon * 3, (x.min - 1) / 2, foes.filter((f) => f.fast).length / 2, b(foes.some((f) => f.ghost)),
    b(my === 'ghost' && !open), b(my === 'ghost' && ab.ghostOn[s]), b(my === 'dora'), b(my === 'dora' && y.breaks), my === 'rinshan' ? trip / 2 : 0, my === 'north' && g.seatWind(s) === 3 ? wind / 4 : 0,
    b(my === 'badwait' && t && t.kinds === 1 && y.riichi), b(my === 'badwait'), y.future != null ? (y.sh - y.future) / 2 : 0, b(ab && foes.some((f) => f.id === 'dora')), b(ab && foes.some((f) => f.badwait)), ab ? ab.energy[s] / 4 : 0, pass ? 0 : b(foes.some((f) => f.feed.includes(y.k))),
    (y.next || 0) / 16, y.look ? y.look.nT / 8 : 0, y.look ? y.look.nR / 8 : 0, y.look ? y.look.vR / 8000 : 0,
  ];
}
function predict(net, f) {
  let v = f;
  for (let l = 0; l < net.length; l++) {
    const { w, b } = net[l], out = new Array(b.length), n = w.length / b.length;
    for (let i = 0; i < b.length; i++) { let a = b[i]; for (let j = 0, q = i * n; j < n; j++, q++) a += w[q] * v[j]; out[i] = l < net.length - 1 && a < 0 ? 0 : a; }
    v = out;
  }
  return v[0] * 8000;
}

// 每一種捨牌的期望得分
function rateDiscards(x, ids, melds, allowed, canRiichi) {
  const { g, s, o } = x, c = countsOf(ids), mc = melds.length, aka0 = akaOf(ids, melds);
  const kinds = [...new Set(allowed.map(kindOf))];
  x.risks ||= u34((k) => danger(x, k).rate);
  const known = o.own && g.ab && active(g, s, 'seer') ? g.ab.known[s] : [];
  const list = kinds.map((k) => { c[k]--; const sh = shanten(c, mc); c[k]++; return { k, sh }; });
  const min = Math.min(...list.map((y) => y.sh));
  for (const y of list) {
    const k = y.k, same = allowed.filter((id) => kindOf(id) === k);
    y.id = same.find((id) => !isRed(id)) ?? same[0]; // 保留赤牌
    y.danger = danger(x, k);
    y.tie = isYaochu(k) ? 1 : 0;
    c[k]--; x.also = k;
    if (y.sh <= min + 1) {
      const v = value13(x, c, melds, aka0 - (isRed(y.id) ? 1 : 0), { riichi: canRiichi.includes(k), deep: y.sh === min });
      y.n = v.n; y.next = v.next; y.look = v.look; y.both = v.both;
      Object.assign(y, { ev: v.ev, win: v.win, uk: v.uk, riichi: v.riichi, t: v.t });
      if (y.sh > min) { y.ev *= o.back; y.win *= o.back; }
    } else { y.ev = 0; y.win = 0; y.uk = null; }
    if (known.length && y.sh <= min + 1) { y.future = future(c, mc, known); y.ev *= 1.35 ** (min - y.future); }
    y.breaks = x.dora.includes(k) || isRed(y.id);
    y.score = y.ev - y.danger.cost + (y.tie ? 6 : 0);
    const aka = aka0 - (isRed(y.id) ? 1 : 0), net = o.brain || BRAIN;
    if (net && o.net) {
      // 能立直時，立直和默聽各算一次
      let top = null;
      for (const q of y.both || [y]) {
        const z = q === y ? y : { ...y, ...q, uk: y.uk };
        const fv = features(x, z, c, melds, aka, false), v = predict(net, fv) - (x.risk - 1) * y.danger.cost / x.risk;
        if (!top || v > top.v) top = { v, fv, q };
      }
      if (top.q !== y) Object.assign(y, { ev: top.q.ev, win: top.q.win, riichi: top.q.riichi, t: top.q.t });
      y.score = o.net * top.v + (1 - o.net) * y.score; y.fv = top.fv;
    } else if (o.log) y.fv = features(x, y, c, melds, aka, false);
    c[k]++; x.also = null;
    if (g.ab && o.own) {
      const last = isLast(g);
      // 聚寶體質：打出寶牌會失去力量
      if (active(g, s, 'dora') && !y.riichi && y.breaks) y.score -= o.man * (900 + (last ? 0 : 500));
      // 鬼門之風：風牌會陸續靠過來，先留著
      if (x.id === 'north' && g.seatWind(s) === 3 && k >= 27 && k <= 30 && x.u[k] && (k === 30 || k === 27 + g.roundWind)) y.score -= 450 * o.man * o.northK;
      // 嶺上花：刻子容易變成槓
      if (x.id === 'rinshan' && c[k] === 3 && x.u[k]) y.score -= 250 * o.man;
      // 秋收：每局第一張會在最後一局回來，優先種役牌並湊成同一種
      if (g.ab.ids[s] === 'harvest' && !last && !g.discards[s].length && y.sh === min) {
        const had = g.ab.planted[s].filter((q) => q === k).length;
        y.score += (isDragon(k) ? 260 : k >= 27 ? 120 : 0) + (had && had < 3 && k >= 27 ? 300 : 0);
      }
    }
  }
  list.sort((a, b) => b.score - a.score || a.sh - b.sh || (b.uk ?? -1) - (a.uk ?? -1));
  if (o.eps && Math.random() < o.eps && list.length > 1) { const i = 1 + Math.floor(Math.random() * Math.min(3, list.length - 1)); list.unshift(list.splice(i, 1)[0]); if (list[0].both) flip(x, list[0], c, melds, aka0); }
  return list;
}

// ---------- 封印的時機 ----------
function pickSeal(g, s) {
  const t = sealTargets(g, s);
  if (!t.length) return null;
  const last = isLast(g);
  // 這一局封掉他能省下多少
  const heat = (i) => {
    const id = g.ab.ids[i];
    if (g.ab.energy[i] <= 0 && id !== 'seer') return 0;
    if (id === 'north') return g.seatWind(i) === 3 ? 4 : 0;
    if (id === 'east') return g.roundWind === 0 && g.discards[i].length < 3 ? 3 : 0;
    if (id === 'harvest') return last ? 4 : 0;
    if (id === 'streak') return g.handNo > 1 ? 1 + g.ab.streak[i] : 0;
    if (id === 'badwait') return seenRiichi(g, s, i) ? 5 : 0; // 等他立直再封，他已經不能改
    if (id === 'dora') return g.ab.doraOff[i] ? 0 : 2.5;
    if (id === 'moon') return 2.5;
    return id === 'rinshan' ? 2 : 1.5;
  };
  const lead = (i) => (g.points[i] - g.points[s]) / 20000;
  t.sort((a, b) => heat(b) + lead(b) - heat(a) - lead(a));
  // 次數有限：剩下的局數多就挑大的，局數少就別留
  const handsLeft = (g.rounds - g.roundWind) * 4 - ((g.dealer - g.startDealer + 4) % 4);
  return heat(t[0]) >= (handsLeft <= g.ab.sealLeft[s] ? 1.5 : 2.5) ? t[0] : null;
}

const shName = (sh) => (sh <= 0 ? '聽牌' : `${sh} 向聽`);
const pct = (p) => `${Math.round(p * 100)}%`;
const foeName = (g, f) => g.nameOf(f.i);

// 打出這張的理由裡，和異能有關的部分
function abilityNote(x, best, list) {
  const { g, s } = x, out = [];
  if (!g.ab) return '';
  const my = active(g, s, g.ab.ids[s]) ? g.ab.ids[s] : null;
  const fast = list.slice().sort((a, b) => a.sh - b.sh || (b.uk ?? -1) - (a.uk ?? -1))[0]; // 只看速度會打的牌
  const other = fast.k !== best.k;
  if (my === 'seer' && best.future != null && best.future < best.sh) out.push(`預知接下來會摸到 ${g.ab.known[s].map((id) => kindName(kindOf(id))).join('、')}`);
  if (my === 'dora' && other && x.dora.includes(fast.k)) out.push('留住寶牌，不讓聚寶體質失效');
  if (my === 'north' && other && fast.k >= 27 && fast.k <= 30) out.push('風牌會靠過來，先留著');
  if (my === 'badwait' && best.riichi && best.t && best.t.kinds === 1) out.push('只聽一種，發動惡待');
  if (x.min > 1 && best.sh === 0) out.push(`連勝中，至少要 ${x.min} 翻才能和`);
  for (const f of x.foes) {
    if (f.feed.includes(fast.k) && other) out.push(`扣住 ${kindName(fast.k)}，不餵給${foeName(g, f)}的${AB[f.id].name}`);
    else if (f.ghost && other && f.ten * dealRate(x, f, fast.k) > 0.02) out.push(`提防${foeName(g, f)}用薄影偷偷立直`);
  }
  return out.length ? `（${out.slice(0, 2).join('；')}）` : '';
}

// ---------- 主函式：回傳 { a: 動作, why: 說明, cands: 候選 } ----------
export function botThink(g, s, opt) {
  const o = opt ? { ...P, ...opt } : P;
  if (g.phase === 'play' && g.turn === s) return thinkPlay(g, s, o);
  if (g.phase === 'claim') return thinkClaim(g, s, o);
  return null;
}

function thinkPlay(g, s, o) {
  const po = g.playOptions(s);
  if (po.tsumo) return { a: { type: 'tsumo' }, why: `自摸和了！${po.tsumo.label || po.tsumo.han + '翻'}` };
  const st = g.ab ? pickSeal(g, s) : null;
  if (st != null) return { a: { type: 'seal', target: st }, why: `封印 ${g.nameOf(st)} 這一局的「${AB[g.ab.ids[st]].name}」` };
  if (g.riichi[s]) {
    if (po.ankan.length) return { a: { type: 'ankan', kind: po.ankan[0] }, why: `立直中摸到第四張 ${kindName(po.ankan[0])}，聽牌不變 → 暗槓` };
    return { a: { type: 'discard', id: g.justDrew }, why: `立直中，摸到 ${kindName(kindOf(g.justDrew))} 不能和 → 摸切` };
  }
  const x = context(g, s, o), melds = g.melds[s];
  const list = rateDiscards(x, g.hands[s], melds, po.discard, po.riichi);
  const best = list[0];
  // 槓：槓完手牌不退步，而且沒有在防守時才槓（多翻的寶牌也會送給別人）
  const rin = x.id === 'rinshan';
  for (const [type, ks] of [['ankan', po.ankan], ['kakan', po.kakan]]) for (const k of ks) {
    const c = countsOf(g.hands[s]); c[k] = type === 'ankan' ? 0 : c[k] - 1;
    const sh = shanten(c, melds.length + (type === 'ankan' ? 1 : 0));
    const threat = x.riichers.length > 0;
    if (type === 'kakan' && x.foes.some((f) => f.ten > 0.3 && dealRate(x, f, k) > 0.05)) continue; // 可能被搶槓
    if (sh > best.sh || (threat && sh > (rin ? 1 : 0))) continue;
    return { a: { type, kind: k }, why: `${type === 'ankan' ? '四張' : '已碰的'} ${kindName(k)} → ${type === 'ankan' ? '暗槓' : '加槓'}（手牌不退步${rin ? '，嶺上牌容易是需要的牌' : ''}）` };
  }
  const name = kindName(best.k), a = { type: 'discard', id: best.id };
  const minSh = Math.min(...list.map((y) => y.sh));
  const top = list.slice(0, 6), note = abilityNote(x, best, list);
  const fold = best.sh > minSh && best.danger.cost < list.find((y) => y.sh === minSh).danger.cost;
  const fv = best.fv;
  const cands = top.map((y) => ({ k: y.k, sh: y.sh, uk: y.uk }));
  if (best.riichi) {
    a.riichi = true;
    const c = countsOf(g.hands[s]); c[best.k]--;
    return { a, why: `打 ${name} 立直！聽 ${waitsOf(c, melds.length).map(kindName).join('、')}（剩 ${best.uk} 張${x.id === 'badwait' ? '' : `，和牌率約 ${pct(best.win)}`}）${note}`, cands, fv };
  }
  let why;
  if (fold) {
    const who = x.foes.filter((f) => f.ten >= 0.25).map((f) => foeName(g, f) + (f.riichi ? '立直' : '可能聽牌')).join('、');
    why = `${who || '後面風險高'}，硬拚不划算 → 防守，打 ${name}（放銃率約 ${pct(best.danger.rate)}）${note}`;
  } else {
    why = `${shName(best.sh)}，打 ${name}，${best.sh === 0 ? '可和' : '進張'} ${best.uk ?? 0} 張`;
    if (best.sh === 0 && po.riichi.includes(best.k)) why += '，先不立直';
    if (x.riichers.length) why += `；${best.danger.rate < 0.01 ? '這張安全' : `值得拚（放銃率約 ${pct(best.danger.rate)}）`}`;
    why += note;
  }
  return { a, why, cands, fv };
}

function thinkClaim(g, s, o) {
  const co = g.claimOptions(s);
  if (!co) return null;
  const k = g.claim.k, tn = kindName(k), id = g.claim.id;
  if (co.ron) return { a: { type: 'ron' }, why: `榮和 ${tn}！${co.ron.label || co.ron.han + '翻' + co.ron.fu + '符'}` };
  if (!co.pon && !co.chi && !co.kan) return { a: { type: 'pass' }, why: '跳過' };
  const x = context(g, s, o), hand = g.hands[s], melds = g.melds[s];
  x.turns = Math.max(1, x.turns);
  const now = value13(x, countsOf(hand), melds, akaOf(hand, melds), { riichi: !isOpen(melds), deep: true });
  let base = now.ev, fvPass = null;
  const net = o.brain || BRAIN;
  if ((net && o.net) || o.log) {
    x.risks = u34((q) => danger(x, q).rate);
    fvPass = features(x, { ...now, riichi: false, danger: { rate: 0, cost: 0 } }, countsOf(hand), melds, akaOf(hand, melds), true);
    if (net && o.net) base = o.net * predict(net, fvPass) + (1 - o.net) * base;
  }
  // 鳴牌會失去的東西
  let toll = 0, tollWhy = '';
  if (g.ab && o.own) {
    if (active(g, s, 'ghost') && !isOpen(melds)) { toll = (g.ab.ghostOn[s] ? 900 : 350) * o.ghostK; tollWhy = '會讓薄影現形'; }
    if (active(g, s, 'seer') && g.ab.known[s].length) { toll = 200; tollWhy = '會讓預知作廢'; }
  }
  // 打斷對手的預知
  if (o.foe && g.ab && x.foes.some((f) => f.id === 'seer')) toll -= 80;
  const tries = [];
  const consider = (type, use, ids) => {
    const left = hand.slice();
    for (const t of use) left.splice(left.indexOf(t), 1);
    const m = { type: type === 'kan' ? 'minkan' : type, kind: type === 'chi' ? Math.min(...[id, ...use].map(kindOf)) : k, tiles: [id, ...use] };
    const nm = [...melds, m];
    if (type === 'kan') { // 只有嶺上花值得明槓：補進來的牌很可能有用
      const v = value13(x, countsOf(left), nm, akaOf(left, nm), {});
      if (v.sh > now.sh) return;
      const c = countsOf(left); let up = 0;
      for (let q = 0; q < 34; q++) if (x.u[q] && c[q] < 4) { c[q]++; if (shanten(c, nm.length) < v.sh) { up = 1; } c[q]--; }
      tries.push({ type, ev: v.ev * (1 + T.rinshanDraw * 0.6 * up), sh: v.sh });
      return;
    }
    const ban = type === 'pon' ? [k] : [k, k === m.kind && k % 9 <= 5 ? k + 3 : -1, k === m.kind + 2 && m.kind % 9 >= 1 ? m.kind - 1 : -1];
    const ok = left.filter((t) => !ban.includes(kindOf(t)));
    const r = rateDiscards(x, left, nm, ok.length ? ok : left, [])[0];
    tries.push({ type, ids, ev: r.score, sh: r.sh, win: r.win, fv: r.fv });
  };
  const mine = hand.filter((t) => kindOf(t) === k).sort((a, b) => isRed(a) - isRed(b));
  if (co.pon) consider('pon', mine.slice(0, 2));
  if (co.chi) for (const p of co.chi) consider('chi', p, p);
  if (co.kan && x.id === 'rinshan' && !x.riichers.length) consider('kan', mine.slice(0, 3));
  tries.sort((a, b) => b.ev - a.ev);
  const t = tries[0], word = { pon: '碰', chi: '吃', kan: '槓' };
  let take = t && (net && o.net && t.type !== 'kan' ? t.ev - toll > base + 30 : t.ev - toll > now.ev * o.callMargin + 40);
  if (t && o.eps && Math.random() < o.eps && t.type !== 'kan' && t.sh <= now.sh) take = !take;
  if (take) {
    const a = t.type === 'chi' ? { type: 'chi', ids: t.ids } : { type: t.type };
    const extra = x.moon && now.sh === 1 && t.sh === 0 ? '，衝破滿月潮' : t.type === 'kan' ? '，發動嶺上花' : '';
    return { a, why: `${word[t.type]} ${tn}：${shName(now.sh)} → ${shName(t.sh)}${extra}` };
  }
  const why = t && t.ev > base && toll > 0 ? tollWhy : t && t.sh >= now.sh ? '手牌沒有前進' : isOpen(melds) ? '不划算' : '門清比較划算';
  return { fv: fvPass, a: { type: 'pass' }, why: `不${t ? word[t.type] : '槓'} ${tn}：${why}` };
}

export function botAct(g, s, opt) {
  const r = botThink(g, s, opt);
  return r ? r.a : null;
}

// 校正工具 tools/calib.mjs 用
export const _inner = { context, dealRate, danger, value13, rateDiscards };

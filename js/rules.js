// 立直麻將規則：和牌形判定、聽牌、向聽、役與符的計算
import { isYaochu, isTerminal, isHonor, isDragon, suitOf } from './tiles.js';

export const KOKUSHI = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
const GREEN = new Set([19, 20, 21, 23, 25, 32]); // 二三四六八索、發

const sum = (c) => c.reduce((a, b) => a + b, 0);

export function kindCounts(kinds) {
  const c = new Array(34).fill(0);
  for (const k of kinds) c[k]++;
  return c;
}

// ---------- 形狀判定 ----------
function canSets(c) {
  let i = 0;
  while (i < 34 && c[i] === 0) i++;
  if (i === 34) return true;
  if (c[i] >= 3) {
    c[i] -= 3;
    const r = canSets(c);
    c[i] += 3;
    if (r) return true;
  }
  if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
    c[i]--; c[i + 1]--; c[i + 2]--;
    const r = canSets(c);
    c[i]++; c[i + 1]++; c[i + 2]++;
    if (r) return true;
  }
  return false;
}

export function isChiitoi(c) {
  let pairs = 0;
  for (let k = 0; k < 34; k++) {
    if (c[k] === 2) pairs++;
    else if (c[k] !== 0) return false;
  }
  return pairs === 7;
}

export function isKokushi(c) {
  if (sum(c) !== 14) return false;
  let pair = false;
  for (let k = 0; k < 34; k++) {
    const y = KOKUSHI.includes(k);
    if (!y && c[k]) return false;
    if (y && c[k] === 0) return false;
    if (c[k] === 2) pair = true;
    if (c[k] > 2) return false;
  }
  return pair;
}

export function isRegularShape(c) {
  for (let p = 0; p < 34; p++) {
    if (c[p] >= 2) {
      c[p] -= 2;
      const ok = canSets(c);
      c[p] += 2;
      if (ok) return true;
    }
  }
  return false;
}

export function isAgariShape(c, meldCount) {
  if (sum(c) !== 14 - 3 * meldCount) return false;
  if (isRegularShape(c)) return true;
  if (meldCount === 0 && (isChiitoi(c) || isKokushi(c))) return true;
  return false;
}

// c 為 13-3m 張時，哪些牌可和（形狀上）
export function waitsOf(c, meldCount) {
  const w = [];
  for (let k = 0; k < 34; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (isAgariShape(c, meldCount)) w.push(k);
    c[k]--;
  }
  return w;
}

// ---------- 向聽數 ----------
// 每個花色獨立算「m 面子、有無雀頭時最多幾個搭子」並快取，再合併四個花色
const suitMemo = new Map();
function suitTable(c, from, len) {
  let key = len;
  for (let i = 0; i < len; i++) key = key * 5 + c[from + i];
  let tb = suitMemo.get(key);
  if (tb) return tb;
  const cc = c.slice(from, from + len);
  tb = new Int8Array(10).fill(-1); // [雀頭*5 + 面子] = 最多搭子數
  const seq = len === 9;
  const rec = (i, m, t, p) => {
    while (i < len && cc[i] === 0) i++;
    if (i === len) { if (tb[p * 5 + m] < t) tb[p * 5 + m] = t; return; }
    if (cc[i] >= 3 && m < 4) { cc[i] -= 3; rec(i, m + 1, t, p); cc[i] += 3; }
    if (seq && i <= 6 && cc[i + 1] && cc[i + 2] && m < 4) {
      cc[i]--; cc[i + 1]--; cc[i + 2]--; rec(i, m + 1, t, p); cc[i]++; cc[i + 1]++; cc[i + 2]++;
    }
    if (cc[i] >= 2) {
      cc[i] -= 2;
      if (!p) rec(i, m, t, 1);
      rec(i, m, t + 1, p);
      cc[i] += 2;
    }
    if (seq && i <= 7 && cc[i + 1]) { cc[i]--; cc[i + 1]--; rec(i, m, t + 1, p); cc[i]++; cc[i + 1]++; }
    if (seq && i <= 6 && cc[i + 2]) { cc[i]--; cc[i + 2]--; rec(i, m, t + 1, p); cc[i]++; cc[i + 2]++; }
    cc[i]--; rec(i, m, t, p); cc[i]++;
  };
  rec(0, 0, 0, 0);
  if (suitMemo.size > 60000) suitMemo.clear();
  suitMemo.set(key, tb);
  return tb;
}

export function shanten(c, meldCount) {
  const need = 4 - meldCount;
  let cur = new Int8Array(10).fill(-1);
  cur[0] = 0;
  for (let s = 0; s < 4; s++) {
    const tb = suitTable(c, s * 9, s === 3 ? 7 : 9);
    const nx = new Int8Array(10).fill(-1);
    for (let a = 0; a < 10; a++) {
      if (cur[a] < 0) continue;
      for (let b = 0; b < 10; b++) {
        if (tb[b] < 0 || (a >= 5 && b >= 5)) continue;
        const m = (a % 5) + (b % 5);
        if (m > need) continue;
        const i = (a >= 5 || b >= 5 ? 5 : 0) + m;
        if (nx[i] < cur[a] + tb[b]) nx[i] = cur[a] + tb[b];
      }
    }
    cur = nx;
  }
  let best = 2 * need;
  for (let i = 0; i < 10; i++) {
    if (cur[i] < 0) continue;
    const m = i % 5;
    best = Math.min(best, 2 * need - 2 * m - Math.min(cur[i], need - m) - (i >= 5 ? 1 : 0));
  }
  if (meldCount === 0) {
    let pairs = 0, kinds = 0, yao = 0, yaoPair = 0;
    for (let k = 0; k < 34; k++) {
      if (c[k]) kinds++;
      if (c[k] >= 2) pairs++;
    }
    for (const k of KOKUSHI) {
      if (c[k]) yao++;
      if (c[k] >= 2) yaoPair = 1;
    }
    best = Math.min(best, 6 - pairs + Math.max(0, 7 - kinds), 13 - yao - yaoPair);
  }
  return best;
}

// ---------- 拆解 ----------
function enumSets(c, groups, out) {
  let i = 0;
  while (i < 34 && c[i] === 0) i++;
  if (i === 34) { out.push(groups.slice()); return; }
  if (c[i] >= 3) {
    c[i] -= 3; groups.push({ t: 'pung', k: i });
    enumSets(c, groups, out);
    groups.pop(); c[i] += 3;
  }
  if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
    c[i]--; c[i + 1]--; c[i + 2]--; groups.push({ t: 'chow', k: i });
    enumSets(c, groups, out);
    groups.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
  }
}

function decompositions(c) {
  const res = [];
  for (let p = 0; p < 34; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    const out = [];
    enumSets(c, [], out);
    c[p] += 2;
    for (const g of out) res.push({ pair: p, groups: g });
  }
  return res;
}

// ---------- 點數 ----------
export function basicPoints(han, fu, yakuman) {
  if (yakuman) return 8000 * yakuman;
  if (han >= 13) return 8000;
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  return Math.min(2000, fu * 2 ** (2 + han));
}

export function limitName(basic, yakuman, han) {
  if (yakuman) return yakuman > 1 ? `${yakuman}倍役滿` : '役滿';
  if (han >= 13) return '累計役滿';
  if (basic >= 6000) return '三倍滿';
  if (basic >= 4000) return '倍滿';
  if (basic >= 3000) return '跳滿';
  if (basic >= 2000) return '滿貫';
  return '';
}

const up100 = (x) => Math.ceil(x / 100) * 100;

// 依和牌者是否為莊、自摸或榮和，計算每家應付（不含本場與供託）
export function payments(basic, isDealer, tsumo) {
  if (tsumo) {
    if (isDealer) return { all: up100(basic * 2) };
    return { dealer: up100(basic * 2), other: up100(basic) };
  }
  return { ron: up100(basic * (isDealer ? 6 : 4)) };
}

/*
 ctx: {
   hand: 手中牌種類（含和了牌，14-3m 張）, melds: [{type, kind}],
   winTile, tsumo, seatWind, roundWind, riichi(0/1/2), ippatsu,
   haitei, houtei, rinshan, chankan, tenhou, chiihou,
   dora, ura, aka  (寶牌張數)
 }
 回傳最高分的解釋，無役時回傳 null
*/
export function agari(ctx) {
  const c = kindCounts(ctx.hand);
  const meldCount = ctx.melds.length;
  if (!isAgariShape(c.slice(), meldCount)) return null;
  const menzen = ctx.melds.every((m) => m.type === 'ankan');
  let best = null;
  const consider = (r) => {
    if (!r) return;
    if (!best || r.basic > best.basic || (r.basic === best.basic && (r.han > best.han || (r.han === best.han && r.fu > best.fu)))) best = r;
  };

  if (menzen && meldCount === 0 && isKokushi(c)) {
    consider(finish(ctx, [{ name: '國士無雙', yakuman: 1 }], 0, menzen));
  }
  for (const d of decompositions(c.slice())) {
    // 和了牌放在哪一組
    const places = [];
    if (d.pair === ctx.winTile) places.push({ idx: -1, wait: 'tanki' });
    d.groups.forEach((g, idx) => {
      if (g.t === 'pung' && g.k === ctx.winTile) places.push({ idx, wait: 'shanpon' });
      if (g.t === 'chow' && ctx.winTile >= g.k && ctx.winTile <= g.k + 2) {
        const pos = ctx.winTile - g.k;
        let wait;
        if (pos === 1) wait = 'kanchan';
        else if (pos === 0) wait = g.k % 9 === 6 ? 'penchan' : 'ryanmen';
        else wait = g.k % 9 === 0 ? 'penchan' : 'ryanmen';
        places.push({ idx, wait });
      }
    });
    for (const pl of places) consider(evalRegular(ctx, d, pl, menzen, c));
  }
  if (menzen && meldCount === 0 && isChiitoi(c)) consider(evalChiitoi(ctx, c));
  return best;
}

function commonYaku(ctx, menzen) {
  const y = [];
  if (ctx.riichi === 2) y.push({ name: '兩立直', han: 2 });
  else if (ctx.riichi === 1) y.push({ name: '立直', han: 1 });
  if (ctx.riichi && ctx.ippatsu) y.push({ name: '一發', han: 1 });
  if (menzen && ctx.tsumo) y.push({ name: '門前清自摸和', han: 1 });
  if (ctx.haitei) y.push({ name: '海底摸月', han: 1 });
  if (ctx.houtei) y.push({ name: '河底撈魚', han: 1 });
  if (ctx.rinshan) y.push({ name: '嶺上開花', han: 1 });
  if (ctx.chankan) y.push({ name: '搶槓', han: 1 });
  return y;
}

function finish(ctx, yaku, fu, menzen) {
  const yakuman = yaku.reduce((a, y) => a + (y.yakuman || 0), 0);
  if (yakuman) {
    const list = yaku.filter((y) => y.yakuman);
    const basic = basicPoints(0, 0, yakuman);
    return { yaku: list, han: 0, fu: 0, yakuman, basic, label: limitName(basic, yakuman, 0) };
  }
  const yakuHan = yaku.reduce((a, y) => a + y.han, 0);
  if (yakuHan === 0) return null;
  const list = yaku.slice();
  if (ctx.dora) list.push({ name: '寶牌', han: ctx.dora, dora: true });
  if (ctx.aka) list.push({ name: '赤寶牌', han: ctx.aka, dora: true });
  if (ctx.riichi && ctx.ura) list.push({ name: '裏寶牌', han: ctx.ura, dora: true });
  const han = list.reduce((a, y) => a + y.han, 0);
  const basic = basicPoints(han, fu, 0);
  return { yaku: list, han, fu, yakuman: 0, basic, label: limitName(basic, 0, han) };
}

function evalChiitoi(ctx, c) {
  const y = commonYaku(ctx, true);
  // 役滿
  const kinds = [];
  for (let k = 0; k < 34; k++) if (c[k]) kinds.push(k);
  const ym = [];
  if (kinds.every(isHonor)) ym.push({ name: '字一色', yakuman: 1 });
  if (ctx.tenhou) ym.push({ name: '天和', yakuman: 1 });
  if (ctx.chiihou) ym.push({ name: '地和', yakuman: 1 });
  if (ym.length) return finish(ctx, ym, 0, true);
  y.push({ name: '七對子', han: 2 });
  if (kinds.every((k) => !isYaochu(k))) y.push({ name: '斷么九', han: 1 });
  if (kinds.every(isYaochu)) y.push({ name: '混老頭', han: 2 });
  const suits = new Set(kinds.filter((k) => k < 27).map(suitOf));
  const hasHonor = kinds.some(isHonor);
  if (suits.size === 1 && !hasHonor) y.push({ name: '清一色', han: 6 });
  else if (suits.size === 1 && hasHonor) y.push({ name: '混一色', han: 3 });
  return finish(ctx, y, 25, true);
}

function evalRegular(ctx, d, place, menzen, concealedCounts) {
  const seatK = 27 + ctx.seatWind;
  const roundK = 27 + ctx.roundWind;
  const groups = d.groups.map((g, i) => ({
    t: g.t, k: g.k, open: false, kan: false,
    // 榮和完成的明刻
    ronPung: !ctx.tsumo && place.wait === 'shanpon' && i === place.idx,
  }));
  for (const m of ctx.melds) {
    if (m.type === 'chi') groups.push({ t: 'chow', k: m.kind, open: true, kan: false });
    else if (m.type === 'pon') groups.push({ t: 'pung', k: m.kind, open: true, kan: false });
    else groups.push({ t: 'pung', k: m.kind, open: m.type !== 'ankan', kan: true });
  }
  const pair = d.pair;
  const pungs = groups.filter((g) => g.t === 'pung');
  const chows = groups.filter((g) => g.t === 'chow');
  const ankou = pungs.filter((g) => !g.open && !g.ronPung).length;
  const kans = pungs.filter((g) => g.kan).length;
  const allKinds = [pair];
  for (const g of groups) {
    if (g.t === 'chow') allKinds.push(g.k, g.k + 1, g.k + 2);
    else allKinds.push(g.k);
  }
  const dragonP = pungs.filter((g) => isDragon(g.k)).length;
  const windP = pungs.filter((g) => g.k >= 27 && g.k <= 30).length;
  const suits = new Set(allKinds.filter((k) => k < 27).map(suitOf));
  const hasHonor = allKinds.some(isHonor);

  // ---- 役滿 ----
  const ym = [];
  if (ctx.tenhou) ym.push({ name: '天和', yakuman: 1 });
  if (ctx.chiihou) ym.push({ name: '地和', yakuman: 1 });
  if (ankou === 4) ym.push({ name: '四暗刻', yakuman: 1 });
  if (dragonP === 3) ym.push({ name: '大三元', yakuman: 1 });
  if (windP === 4) ym.push({ name: '大四喜', yakuman: 2 });
  else if (windP === 3 && pair >= 27 && pair <= 30) ym.push({ name: '小四喜', yakuman: 1 });
  if (allKinds.every(isHonor)) ym.push({ name: '字一色', yakuman: 1 });
  if (allKinds.every(isTerminal)) ym.push({ name: '清老頭', yakuman: 1 });
  if (allKinds.every((k) => GREEN.has(k))) ym.push({ name: '綠一色', yakuman: 1 });
  if (kans === 4) ym.push({ name: '四槓子', yakuman: 1 });
  if (menzen && ctx.melds.length === 0 && suits.size === 1 && !hasHonor) {
    const s = [...suits][0] * 9;
    const cc = concealedCounts.slice(s, s + 9);
    const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    if (cc.every((v, i) => v >= base[i])) ym.push({ name: '九蓮寶燈', yakuman: 1 });
  }
  if (ym.length) return finish(ctx, ym, 0, menzen);

  // ---- 一般役 ----
  const y = commonYaku(ctx, menzen);
  const isYakuhaiPair = isDragon(pair) || pair === seatK || pair === roundK;
  const pinfu = menzen && chows.length === 4 && !isYakuhaiPair && place.wait === 'ryanmen';
  if (pinfu) y.push({ name: '平和', han: 1 });
  if (allKinds.every((k) => !isYaochu(k))) y.push({ name: '斷么九', han: 1 });
  if (menzen) {
    const cnt = {};
    for (const g of chows) cnt[g.k] = (cnt[g.k] || 0) + 1;
    let pk = 0;
    for (const v of Object.values(cnt)) pk += Math.floor(v / 2);
    if (pk >= 2) y.push({ name: '二盃口', han: 3 });
    else if (pk === 1) y.push({ name: '一盃口', han: 1 });
  }
  for (const g of pungs) {
    if (g.k === 31) y.push({ name: '役牌 白', han: 1 });
    if (g.k === 32) y.push({ name: '役牌 發', han: 1 });
    if (g.k === 33) y.push({ name: '役牌 中', han: 1 });
    if (g.k === seatK) y.push({ name: '自風 ' + '東南西北'[ctx.seatWind], han: 1 });
    if (g.k === roundK) y.push({ name: '場風 ' + '東南西北'[ctx.roundWind], han: 1 });
  }
  const groupHasYao = (g) => (g.t === 'chow' ? g.k % 9 === 0 || g.k % 9 === 6 : isYaochu(g.k));
  const groupHasTerm = (g) => (g.t === 'chow' ? g.k % 9 === 0 || g.k % 9 === 6 : isTerminal(g.k));
  const allYaoKinds = allKinds.every(isYaochu);
  if (chows.length > 0 && isYaochu(pair) && groups.every(groupHasYao)) {
    if (!hasHonor && isTerminal(pair) && groups.every(groupHasTerm)) y.push({ name: '純全帶么九', han: menzen ? 3 : 2 });
    else y.push({ name: '混全帶么九', han: menzen ? 2 : 1 });
  }
  for (let s = 0; s < 3; s++) {
    const ks = new Set(chows.map((g) => g.k));
    if (ks.has(s * 9) && ks.has(s * 9 + 3) && ks.has(s * 9 + 6)) y.push({ name: '一氣通貫', han: menzen ? 2 : 1 });
  }
  {
    const ks = new Set(chows.map((g) => g.k));
    for (let r = 0; r < 7; r++) {
      if (ks.has(r) && ks.has(9 + r) && ks.has(18 + r)) { y.push({ name: '三色同順', han: menzen ? 2 : 1 }); break; }
    }
    const ps = new Set(pungs.map((g) => g.k));
    for (let r = 0; r < 9; r++) {
      if (ps.has(r) && ps.has(9 + r) && ps.has(18 + r)) { y.push({ name: '三色同刻', han: 2 }); break; }
    }
  }
  if (chows.length === 0) y.push({ name: '對對和', han: 2 });
  if (ankou === 3) y.push({ name: '三暗刻', han: 2 });
  if (kans === 3) y.push({ name: '三槓子', han: 2 });
  if (allYaoKinds) y.push({ name: '混老頭', han: 2 });
  if (dragonP === 2 && isDragon(pair)) y.push({ name: '小三元', han: 2 });
  if (suits.size === 1 && !hasHonor) y.push({ name: '清一色', han: menzen ? 6 : 5 });
  else if (suits.size === 1 && hasHonor) y.push({ name: '混一色', han: menzen ? 3 : 2 });

  // ---- 符 ----
  let fu;
  if (pinfu && ctx.tsumo) fu = 20;
  else if (pinfu) fu = 30;
  else {
    fu = 20;
    if (menzen && !ctx.tsumo) fu += 10;
    if (ctx.tsumo) fu += 2;
    for (const g of pungs) {
      let f = 2;
      if (isYaochu(g.k)) f *= 2;
      if (!g.open && !g.ronPung) f *= 2;
      if (g.kan) f *= 4;
      fu += f;
    }
    if (isDragon(pair)) fu += 2;
    if (pair === seatK) fu += 2;
    if (pair === roundK) fu += 2;
    if (place.wait === 'kanchan' || place.wait === 'penchan' || place.wait === 'tanki') fu += 2;
    fu = Math.ceil(fu / 10) * 10;
    if (fu === 20) fu = 30; // 副露平和形
  }
  return finish(ctx, y, fu, menzen);
}

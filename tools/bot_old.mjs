// 電腦玩家：牌效（向聽＋進張）為主，對手立直時簡單防守
// AI 只看得到自己的手牌與場上公開資訊（捨牌、副露、寶牌指示），不偷看別人手牌
import { kindOf, countsOf, isYaochu, isDragon, isRed, kindName } from '../js/tiles.js';
import { shanten, waitsOf } from '../js/rules.js';
import { active, seenRiichi, seenDiscards, sealTargets } from '../js/abilities.js';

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

function ukeire(c, mc, sh, u) {
  let n = 0;
  for (let k = 0; k < 34; k++) {
    if (!u[k] || c[k] >= 4) continue;
    c[k]++;
    if (shanten(c, mc) < sh) n += u[k];
    c[k]--;
  }
  return n;
}

const shName = (sh) => (sh <= 0 ? '聽牌' : `${sh} 向聽`);
const SAFE_NAME = ['現物', '字牌(已見3張)', '字牌', '么九牌', '中張牌'];

// 評估所有捨牌候選
function evalDiscards(c, mc, allowedKinds, u, safety) {
  const cands = [];
  for (const k of allowedKinds) {
    c[k]--;
    cands.push({ k, sh: shanten(c, mc) });
    c[k]++;
  }
  const minSh = Math.min(...cands.map((x) => x.sh));
  for (const x of cands) {
    if (x.sh === minSh) { c[x.k]--; x.uk = ukeire(c, mc, x.sh, u); c[x.k]++; }
    else x.uk = null;
    x.tie = isYaochu(x.k) ? 1 : 0;
    if (safety) x.safe = safety(x.k);
  }
  if (safety) cands.sort((a, b) => a.safe - b.safe || a.sh - b.sh || (b.uk ?? -1) - (a.uk ?? -1));
  else cands.sort((a, b) => a.sh - b.sh || (b.uk ?? -1) - (a.uk ?? -1) || b.tie - a.tie);
  return cands;
}

// 依自己的異能調整捨牌順序（只用自己看得到的資訊）
function abilityOrder(g, s, cands, c, mc) {
  if (!g.ab) return '';
  if (active(g, s, 'dora')) {
    const dk = g.doraKinds();
    const cost = (x) => x.sh + (dk.includes(x.k) || (x.k < 27 && x.k % 9 === 4 && g.hands[s].filter((id) => kindOf(id) === x.k).every(isRed)) ? 1 : 0);
    cands.sort((a, b) => cost(a) - cost(b));
    return '';
  }
  const known = g.ab.known[s];
  if (active(g, s, 'seer') && known.length) {
    for (const x of cands) {
      c[x.k]--;
      for (const id of known) c[kindOf(id)]++;
      // 看得到的牌進來之後，最好能到幾向聽
      let best = 99;
      const go = (left, from) => {
        if (!left) { best = Math.min(best, shanten(c, mc)); return; }
        for (let k = from; k < 34; k++) if (c[k]) { c[k]--; go(left - 1, k); c[k]++; }
      };
      go(known.length, 0);
      for (const id of known) c[kindOf(id)]--;
      c[x.k]++;
      x.future = best;
    }
    const top = cands[0].k;
    cands.sort((a, b) => a.future - b.future || a.sh - b.sh || (b.uk ?? -1) - (a.uk ?? -1));
    if (cands[0].k !== top) return `（預知接下來會摸到 ${known.map((id) => kindName(kindOf(id))).join('、')}）`;
    return '';
  }
  if (active(g, s, 'badwait') && cands[0].sh === 0) {
    const nw = (x) => { c[x.k]--; const n = waitsOf(c, mc).length; c[x.k]++; return n; };
    const one = cands.filter((x) => x.sh === 0 && x.uk > 0 && nw(x) === 1);
    if (one.length && cands[0].uk <= 5) { cands.splice(cands.indexOf(one[0]), 1); cands.unshift(one[0]); }
    return '';
  }
  if (g.ab.ids[s] === 'harvest' && !g.discards[s].length) {
    const pl = g.ab.planted[s];
    const v = (x) => (x.k >= 27 ? (pl.includes(x.k) ? 3 : 0) + (isDragon(x.k) ? 2 : 1) : 0);
    cands.sort((a, b) => a.sh - b.sh || v(b) - v(a));
  }
  return '';
}

// 封印的時機：挑這一局最有威脅的異能
function pickSeal(g, s) {
  const t = sealTargets(g, s);
  if (!t.length) return null;
  const heat = (i) => {
    const id = g.ab.ids[i];
    const last = g.roundWind === g.rounds - 1 && (g.dealer - g.startDealer + 4) % 4 === 3;
    if (id === 'north') return g.seatWind(i) === 3 ? 3 : 0;
    if (id === 'east') return g.roundWind === 0 && g.discards[i].length < 3 ? 3 : 0;
    if (id === 'harvest') return last ? 3 : 0;
    if (id === 'streak') return 1 + g.ab.streak[i];
    if (id === 'dora') return g.ab.doraOff[i] ? 0 : 2;
    return 2;
  };
  t.sort((a, b) => heat(b) - heat(a) || g.points[b] - g.points[a]);
  return heat(t[0]) >= 2 ? t[0] : null;
}

function isYakuhaiFor(g, s, k) {
  return isDragon(k) || k === 27 + g.seatWind(s) || k === 27 + g.roundWind;
}

// 回傳 { a: 動作, why: 說明, cands: 候選 }
export function botThink(g, s) {
  if (g.phase === 'play' && g.turn === s) {
    const o = g.playOptions(s);
    if (o.tsumo) return { a: { type: 'tsumo' }, why: `自摸和了！${o.tsumo.label || o.tsumo.han + '翻'}` };
    const st = g.ab ? pickSeal(g, s) : null;
    if (st != null) return { a: { type: 'seal', target: st }, why: `封印 ${g.nameOf(st)} 這一局的異能` };
    if (o.ankan.length) return { a: { type: 'ankan', kind: o.ankan[0] }, why: `四張 ${kindName(o.ankan[0])} → 暗槓（多一張寶牌、不影響門清）` };
    if (g.riichi[s]) return { a: { type: 'discard', id: g.justDrew }, why: `立直中，摸到 ${kindName(kindOf(g.justDrew))} 不能和 → 摸切` };
    if (o.kakan.length) return { a: { type: 'kakan', kind: o.kakan[0] }, why: `已碰的 ${kindName(o.kakan[0])} 摸到第四張 → 加槓` };
    const c = countsOf(g.hands[s]);
    const mc = g.melds[s].length;
    const u = unseen(g, s);
    const allowed = [...new Set(o.discard.map(kindOf))];
    const riichers = [0, 1, 2, 3].filter((i) => i !== s && seenRiichi(g, s, i));
    const curSh = Math.min(...allowed.map((k) => { c[k]--; const v = shanten(c, mc); c[k]++; return v; }));
    let safety = null;
    if (riichers.length && curSh >= 2) {
      safety = (k) => {
        if (riichers.every((r) => seenDiscards(g, s, r).some((d) => d.id >= 0 && kindOf(d.id) === k))) return 0;
        if (k >= 27) return u[k] <= 1 ? 1 : 2;
        if (isYaochu(k)) return 3;
        return 4;
      };
    }
    const cands = evalDiscards(c, mc, allowed, u, safety);
    const abNote = safety ? '' : abilityOrder(g, s, cands, c, mc);
    const best = cands[0];
    const ids = o.discard.filter((id) => kindOf(id) === best.k);
    const id = ids.find((x) => !(x === 16 || x === 52 || x === 88)) ?? ids[0]; // 保留赤牌
    const name = kindName(best.k);
    if (o.riichi.includes(best.k) && best.sh === 0) {
      c[best.k]--;
      const w = waitsOf(c, mc).map(kindName).join('、');
      return { a: { type: 'discard', id, riichi: true }, why: `打 ${name} 聽牌 → 立直！聽 ${w}（剩 ${best.uk} 張）`, cands };
    }
    let why;
    if (safety) {
      why = `${g.names ? riichers.map((r) => g.names[r]).join('、') : '對手'} 立直，自己還 ${curSh} 向聽 → 棄和防守，打${SAFE_NAME[best.safe]} ${name}`;
    } else {
      why = `${shName(best.sh)}，打 ${name}，進張 ${best.uk ?? '—'} 張${abNote}`;
      const alt = cands.filter((x) => x.sh === best.sh && x.k !== best.k);
      if (alt.length && alt[0].uk === best.uk) why += `（和 ${kindName(alt[0].k)} 進張一樣${best.tie && !alt[0].tie ? '，先丟么九字牌' : ''}）`;
    }
    return { a: { type: 'discard', id }, why, cands };
  }
  if (g.phase === 'claim') {
    const o = g.claimOptions(s);
    if (!o) return null;
    const k = g.claim.k;
    const tn = kindName(k);
    if (o.ron) return { a: { type: 'ron' }, why: `榮和 ${tn}！${o.ron.label || o.ron.han + '翻' + o.ron.fu + '符'}` };
    const c = countsOf(g.hands[s]);
    const mc = g.melds[s].length;
    const cur = shanten(c, mc);
    const hasYakuMeld = g.melds[s].some((m) => m.type !== 'chi' && isYakuhaiFor(g, s, m.kind));
    const yaochuInHand = g.hands[s].filter((id) => isYaochu(kindOf(id))).length;
    const tanyaoPath = !isYaochu(k) && g.melds[s].every((m) => m.tiles.every((id) => !isYaochu(kindOf(id)))) && yaochuInHand <= 1;
    const afterBest = (cc, mc2) => {
      let m = 99;
      for (let x = 0; x < 34; x++) if (cc[x]) { cc[x]--; m = Math.min(m, shanten(cc, mc2)); cc[x]++; }
      return m;
    };
    const yakuReason = isYakuhaiFor(g, s, k) ? '役牌' : hasYakuMeld ? '已有役牌副露' : tanyaoPath ? '走食斷' : null;
    const reasons = [];
    if (o.pon) {
      const cc = c.slice(); cc[k] -= 2;
      const after = afterBest(cc, mc + 1);
      if (isYakuhaiFor(g, s, k)) return { a: { type: 'pon' }, why: `碰 ${tn}：役牌，碰了就有役（${shName(cur)} → ${shName(after)}）` };
      if (yakuReason && after < cur) return { a: { type: 'pon' }, why: `碰 ${tn}：${yakuReason}，${shName(cur)} → ${shName(after)}` };
      reasons.push(!yakuReason ? `不碰 ${tn}：碰了會沒役（門清還能立直）` : `不碰 ${tn}：向聽沒有前進`);
    }
    if (o.chi) {
      if (!yakuReason || isYakuhaiFor(g, s, k)) reasons.push(`不吃 ${tn}：吃了會沒役`);
      else {
        for (const pair of o.chi) {
          const cc = c.slice();
          for (const id of pair) cc[kindOf(id)]--;
          const after = afterBest(cc, mc + 1);
          if (after < cur) return { a: { type: 'chi', ids: pair }, why: `吃 ${tn}：${yakuReason}，${shName(cur)} → ${shName(after)}` };
        }
        reasons.push(`不吃 ${tn}：向聽沒有前進`);
      }
    }
    if (o.kan && !o.pon) reasons.push(`不槓 ${tn}`);
    return { a: { type: 'pass' }, why: reasons.join('；') || '跳過' };
  }
  return null;
}

export function botAct(g, s) {
  const r = botThink(g, s);
  return r ? r.a : null;
}

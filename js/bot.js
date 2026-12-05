// 電腦玩家：牌效（向聽＋進張）為主，對手立直時簡單防守
import { kindOf, countsOf, isYaochu, isDragon } from './tiles.js';
import { shanten } from './rules.js';

function unseen(g, s) {
  const u = new Array(34).fill(4);
  for (const id of g.hands[s]) u[kindOf(id)]--;
  for (let i = 0; i < 4; i++) {
    for (const d of g.discards[i]) if (!d.called) u[kindOf(d.id)]--;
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

// 從手牌 counts 中挑最佳捨牌種類（限定 allowed）
function bestDiscard(c, mc, allowedKinds, u, safety) {
  let cands = [];
  for (const k of allowedKinds) {
    c[k]--;
    cands.push({ k, sh: shanten(c, mc) });
    c[k]++;
  }
  const minSh = Math.min(...cands.map((x) => x.sh));
  if (safety) {
    // 防守：安全度優先，再看向聽
    cands.forEach((x) => { x.safe = safety(x.k); });
    cands.sort((a, b) => a.safe - b.safe || a.sh - b.sh);
    return cands[0];
  }
  cands = cands.filter((x) => x.sh === minSh);
  for (const x of cands) {
    c[x.k]--;
    x.uk = ukeire(c, mc, x.sh, u);
    c[x.k]++;
    // 同分時先丟字牌/么九
    x.tie = isYaochu(x.k) ? 1 : 0;
  }
  cands.sort((a, b) => b.uk - a.uk || b.tie - a.tie);
  return cands[0];
}

function isYakuhaiFor(g, s, k) {
  return isDragon(k) || k === 27 + g.seatWind(s) || k === 27 + g.roundWind;
}

export function botAct(g, s) {
  if (g.phase === 'play' && g.turn === s) {
    const o = g.playOptions(s);
    if (o.tsumo) return { type: 'tsumo' };
    if (o.ankan.length) return { type: 'ankan', kind: o.ankan[0] };
    if (g.riichi[s]) return { type: 'discard', id: g.justDrew };
    if (o.kakan.length) return { type: 'kakan', kind: o.kakan[0] };
    const c = countsOf(g.hands[s]);
    const mc = g.melds[s].length;
    const u = unseen(g, s);
    const allowed = [...new Set(o.discard.map(kindOf))];
    const riichers = [0, 1, 2, 3].filter((i) => i !== s && g.riichi[i]);
    let safety = null;
    if (riichers.length && shanten(c, mc) >= 2) {
      safety = (k) => {
        if (riichers.every((r) => g.discards[r].some((d) => kindOf(d.id) === k))) return 0;
        if (k >= 27) return u[k] <= 1 ? 1 : 2;
        if (isYaochu(k)) return 3;
        return 4;
      };
    }
    const best = bestDiscard(c, mc, allowed, u, safety);
    // 保留赤牌：同種類時先丟非赤
    const ids = o.discard.filter((id) => kindOf(id) === best.k).sort((a, b) => (a % 4 === 0) - (b % 4 === 0) || b - a);
    const id = ids.find((x) => !(x === 16 || x === 52 || x === 88)) ?? ids[0];
    if (o.riichi.includes(best.k) && best.sh === 0) return { type: 'discard', id, riichi: true };
    return { type: 'discard', id };
  }
  if (g.phase === 'claim') {
    const o = g.claimOptions(s);
    if (!o) return null;
    if (o.ron) return { type: 'ron' };
    const k = g.claim.k;
    const c = countsOf(g.hands[s]);
    const mc = g.melds[s].length;
    const cur = shanten(c, mc);
    const hasYakuMeld = g.melds[s].some((m) => m.type !== 'chi' && isYakuhaiFor(g, s, m.kind));
    const tanyaoPath = !isYaochu(k) && g.melds[s].every((m) => m.tiles.every((id) => !isYaochu(kindOf(id))))
      && g.hands[s].filter((id) => isYaochu(kindOf(id))).length <= 1;
    const afterBest = (cc, mc2) => {
      let m = 99;
      for (let x = 0; x < 34; x++) if (cc[x]) { cc[x]--; m = Math.min(m, shanten(cc, mc2)); cc[x]++; }
      return m;
    };
    if (o.pon) {
      const ok = isYakuhaiFor(g, s, k) || hasYakuMeld || tanyaoPath;
      if (ok) {
        const cc = c.slice(); cc[k] -= 2;
        if (isYakuhaiFor(g, s, k) || afterBest(cc, mc + 1) < cur) return { type: 'pon' };
      }
    }
    if (o.chi && (hasYakuMeld || tanyaoPath)) {
      for (const pair of o.chi) {
        const cc = c.slice();
        for (const id of pair) cc[kindOf(id)]--;
        if (afterBest(cc, mc + 1) < cur) return { type: 'chi', ids: pair };
      }
    }
    return { type: 'pass' };
  }
  return null;
}

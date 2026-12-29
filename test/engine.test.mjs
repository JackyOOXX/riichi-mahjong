// node test/engine.test.mjs  —— 規則單元測試 + 電腦自動對戰壓力測試
import assert from 'node:assert/strict';
import { agari, shanten, waitsOf, kindCounts, isAgariShape } from '../js/rules.js';
import { Game } from '../js/engine.js';
import { botAct } from '../js/bot.js';
import { mulberry32, kindOf } from '../js/tiles.js';

// 牌字串：123m456p789s11z  (z: 1東2南3西4北5白6發7中)
function P(str) {
  const out = [];
  for (const part of str.match(/\d+[mpsz]/g)) {
    const suit = part.at(-1);
    const base = { m: 0, p: 9, s: 18, z: 27 }[suit];
    for (const d of part.slice(0, -1)) out.push(base + Number(d) - 1);
  }
  return out;
}
const ctx = (hand, win, extra = {}) => ({
  hand: P(hand), melds: [], winTile: P(win)[0], tsumo: false, seatWind: 1, roundWind: 0, riichi: 0,
  ippatsu: false, dora: 0, ura: 0, aka: 0, ...extra,
});
const names = (r) => r.yaku.map((y) => y.name);

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('  ok', name); }

t('平和 斷么 門清自摸 20符', () => {
  const r = agari(ctx('234m567m345p55678s', '3p', { tsumo: true }));
  assert.deepEqual(names(r).sort(), ['平和', '斷么九', '門前清自摸和'].sort());
  assert.equal(r.fu, 20); assert.equal(r.han, 3);
});
t('立直 平和 榮和 30符', () => {
  const r = agari(ctx('123m456m789p23455s', '2s', { riichi: 1 }));
  assert.ok(names(r).includes('平和')); assert.equal(r.fu, 30);
});
t('無役 → null', () => {
  const melds = [{ type: 'chi', kind: P('1m')[0] }];
  assert.equal(agari({ ...ctx('456m789p234s1199s', '9s'), melds }), null);
});
t('七對子 25符', () => {
  const r = agari(ctx('1122m3344p5566s77z', '7z'));
  assert.ok(names(r).includes('七對子')); assert.equal(r.fu, 25);
});
t('二盃口優先於七對子', () => {
  const r = agari(ctx('112233m445566p77s', '7s', { riichi: 1 }));
  assert.ok(names(r).includes('二盃口'));
});
t('國士無雙', () => {
  const r = agari(ctx('19m19p19s12345677z', '7z'));
  assert.equal(r.yakuman, 1);
});
t('四暗刻 自摸', () => {
  const r = agari(ctx('111m333p555s777s22z', '2z', { tsumo: true }));
  assert.ok(names(r).includes('四暗刻'));
});
t('單騎以外的雙碰榮和 → 三暗刻非四暗刻', () => {
  const r = agari(ctx('111m333p555s777s22z', '7s'));
  assert.ok(!names(r).includes('四暗刻'));
});
t('大三元', () => {
  assert.equal(agari(ctx('555666777z123m99p', '9p')).yakuman, 1);
});
t('清一色 一氣通貫', () => {
  const r = agari(ctx('12334556778999m', '5m', { riichi: 1 }));
  assert.ok(names(r).includes('清一色'));
});
t('九蓮寶燈', () => {
  const r = agari(ctx('11123456789995m', '5m'));
  assert.equal(r.yakuman, 1);
});
t('滿貫 / 點數表', () => {
  const r = agari(ctx('234m567m345p55678s', '3p', { tsumo: true, dora: 2 }));
  assert.equal(r.han, 5); assert.equal(r.basic, 2000); assert.equal(r.label, '滿貫');
});
t('役牌 中 + 符', () => {
  const melds = [{ type: 'pon', kind: P('7z')[0] }];
  const r = agari({ ...ctx('234m567p11s789s', '1s'), melds });
  assert.ok(names(r).includes('役牌 中')); assert.equal(r.fu, 30);
});
t('向聽數', () => {
  assert.equal(shanten(kindCounts(P('123m456p789s1122z')), 0), 0);
  assert.equal(shanten(kindCounts(P('19m19p19s1234567z')), 0), 0);
  assert.equal(shanten(kindCounts(P('123m456p789s112z')), 0), 1);
});
t('聽牌', () => {
  assert.deepEqual(waitsOf(kindCounts(P('1112345678999m')), 0), P('123456789m'));
});

// ---- 自動對戰 ----
function checkInvariants(g) {
  let n = g.live.length + g.dead.ind.length + g.dead.ura.length + g.dead.rinshan.length;
  const all = [...g.live, ...g.dead.ind, ...g.dead.ura, ...g.dead.rinshan];
  for (let i = 0; i < 4; i++) {
    all.push(...g.hands[i]);
    for (const d of g.discards[i]) if (!d.called) all.push(d.id);
    for (const m of g.melds[i]) all.push(...m.tiles);
  }
  // 槓後從牌山移入王牌的牌不在任何陣列中 → 數量 = 136 - kanCount
  // 榮和時和了牌同時在 discards(called) 與 hands 之外，另計
  const set = new Set(all);
  assert.equal(set.size, all.length, '重複的牌');
  const expected = 136 - g.kanCount - (g.result && g.result.type === 'win' && !g.result.tsumo ? 1 : 0);
  assert.equal(all.length, expected, '牌數不守恆');
  const total = g.points.reduce((a, b) => a + b, 0) + g.sticks * 1000;
  assert.equal(total, 100000, '點數不守恆');
  for (let i = 0; i < 4; i++) {
    const sz = g.hands[i].length + 3 * g.melds[i].length;
    const mine = (g.phase === 'play' && g.turn === i) || (g.phase === 'claim' && g.claim.kind === 'chankan' && g.claim.from === i);
    if (g.phase !== 'end' && g.phase !== 'over') assert.equal(sz, mine ? 14 : 13, `手牌張數錯誤 seat ${i} ${sz}`);
  }
}

const stats = { hands: 0, wins: 0, tsumo: 0, draws: 0, riichi: 0, calls: 0, kans: 0, yaku: {}, matches: 0 };
const t0 = Date.now();
for (let seed = 1; seed <= 60; seed++) {
  const g = new Game({ rng: mulberry32(seed), rounds: 2 });
  g.startHand();
  let steps = 0;
  while (g.phase !== 'over') {
    if (++steps > 100000) throw new Error('卡住 seed ' + seed);
    checkInvariants(g);
    if (g.phase === 'end') {
      stats.hands++;
      const r = g.result;
      if (r.type === 'win') {
        stats.wins++; if (r.tsumo) stats.tsumo++;
        for (const y of r.yaku) if (!y.dora) stats.yaku[y.name] = (stats.yaku[y.name] || 0) + 1;
        // 和牌一定要合法形狀
        const s = r.winner;
        const c = kindCounts(g.hands[s].map(kindOf).concat(r.tsumo ? [] : [kindOf(r.winId)]));
        assert.ok(isAgariShape(c, g.melds[s].length), '和牌形狀不合法 seed ' + seed);
      } else stats.draws++;
      // 攤牌：和牌只亮贏家，流局只亮聽牌的人；其他人的手牌連資料都不能送出
      for (let you = 0; you < 4; you++) {
        g.viewFor(you).seats.forEach((x, i) => {
          if (i !== you) assert.equal(!!x.hand, r.type === 'win' ? r.winner === i : r.tenpai[i], '攤牌規則 seed ' + seed);
        });
      }
      stats.riichi += g.riichi.filter(Boolean).length;
      stats.calls += g.melds.flat().filter((m) => m.type !== 'ankan').length;
      stats.kans += g.kanCount;
      g.nextHand();
      continue;
    }
    let acted = false;
    for (let s = 0; s < 4 && !acted; s++) {
      const a = botAct(g, s);
      if (a) { assert.ok(g.act(s, a), `非法動作 ${JSON.stringify(a)} seed ${seed}`); acted = true; }
    }
    if (!acted) throw new Error('沒有人可以動作 phase=' + g.phase);
  }
  stats.matches++;
}
console.log(`\n${pass} 個規則測試通過`);
console.log(`自動對戰 ${stats.matches} 場半莊 / ${stats.hands} 局，${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
console.log(`和了 ${stats.wins}（自摸 ${stats.tsumo}）流局 ${stats.draws}，立直 ${stats.riichi}，副露 ${stats.calls}，槓 ${stats.kans}`);
console.log('役出現次數:', Object.entries(stats.yaku).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v}`).join(' '));

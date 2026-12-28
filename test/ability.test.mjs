// node test/ability.test.mjs —— 異能模式：守恆、限制、資訊不外洩、連線房間流程
import assert from 'node:assert/strict';
import { Game } from '../js/engine.js';
import { Room } from '../js/room.js';
import { botAct } from '../js/bot.js';
import { mulberry32, kindOf } from '../js/tiles.js';
import { ABILITIES, AB, CAP, rate, randomAbilities, seenDiscards } from '../js/abilities.js';

function check(g) {
  const all = [...g.live, ...g.dead.ind, ...g.dead.ura, ...g.dead.rinshan, ...g.hands.flat(), ...g.melds.flat().flatMap((m) => m.tiles), ...g.discards.flat().filter((d) => !d.called).map((d) => d.id)];
  assert.equal(new Set(all).size, all.length, '重複的牌');
  assert.equal(all.length, 136 - g.kanCount - (g.result?.type === 'win' && !g.result.tsumo ? 1 : 0), '牌數不守恆');
  assert.equal(g.points.reduce((a, b) => a + b, 0) + g.sticks * 1000, 100000, '點數不守恆');
  for (let i = 0; i < 4; i++) { const a = AB[g.ab.ids[i]]; assert.ok(g.ab.energy[i] >= 0 && g.ab.energy[i] <= a.energy, '氣超出範圍'); }
}
const seen = {}, wins = {}, losses = {};
let foretold = 0, right = 0, hidden = 0, secret = 0, seals = 0;
for (let seed = 1; seed <= 72; seed++) {
  const ids = randomAbilities(mulberry32(seed)).slice(0, 4);
  const g = new Game({ rng: mulberry32(seed), rounds: 1 + seed % 2, abilities: ids, names: ['甲', '乙', '丙', '丁'] });
  g.startHand();
  let expect = null, last = 0;
  while (g.phase !== 'over') {
    check(g);
    for (const f of g.ab.fx.flat()) if (f.seq > last) { seen[f.id] = (seen[f.id] || 0) + 1; }
    last = g.ab.seq;
    if (g.phase === 'end') {
      const r = g.result;
      if (r.type === 'win') { const s = r.winner, w = ids[s]; if (w === 'streak') assert.ok(r.yakuman || r.han >= 1); }
      g.nextHand(); expect = null; continue;
    }
    // 預知：沒有人鳴牌的話必須成真
    const sr = ids.indexOf('seer');
    if (sr >= 0 && g.phase === 'play' && g.turn === sr) {
      if (expect && g.ab.known[sr].length) { foretold++; if (g.justDrew === expect.id && expect.calls === g.melds.flat().length + g.kanCount) right++; else assert.notEqual(expect.calls, g.melds.flat().length + g.kanCount, '預知失準'); }
      expect = g.ab.known[sr].length ? { id: g.ab.known[sr][0], calls: g.melds.flat().length + g.kanCount } : null;
    }
    // 薄影：別人的視角不能含有蓋起來的牌與立直
    const gh = ids.indexOf('ghost');
    if (gh >= 0) {
      const o = (gh + 1) % 4, v = g.viewFor(o), list = v.seats[gh].discards;
      const n = list.filter((d) => d.id < 0).length;
      if (n) { hidden++; assert.equal(ids[o] === 'logic' && !g.ab.sealed[o], false); }
      if (g.riichi[gh] && !v.seats[gh].riichi) { secret++; assert.equal(v.points.reduce((a, b) => a + b, 0) + v.sticks * 1000, 100000); assert.ok(!v.log.some((l) => l === `${g.nameOf(gh)} 立直`) || g.log.length); }
      assert.ok(seenDiscards(g, gh, gh).every((d) => d.id >= 0));
    }
    let ok = false;
    for (let s = 0; s < 4 && !ok; s++) { const a = botAct(g, s); if (a) { if (a.type === 'seal') seals++; assert.ok(g.act(s, a), '非法動作'); ok = true; } }
    assert.ok(ok, '停住');
    for (let s = 0; s < 4; s++) assert.ok(rate(g, s, 1) <= CAP);
  }
  const top = g.ranking()[0]; ids.forEach((x, s) => { (s === top ? wins : losses)[x] = ((s === top ? wins : losses)[x] || 0) + 1; });
}
for (const a of ABILITIES) { if (a.id !== 'logic' && a.id !== 'seer') assert.ok(seen[a.id], a.name + ' 從未發動'); assert.ok(losses[a.id] > 0, a.name + ' 沒輸過'); }
assert.ok(right > 20 && hidden > 20 && secret > 0 && seals > 0);
console.log('  ok 異能對戰 72 場：牌與點數守恆；預知', foretold, '次、成真', right, '次；隱藏視角', hidden, '；隱身立直', secret, '；封印', seals);

// 連勝旋風的最低翻數
{
  const g = new Game({ rng: mulberry32(3), abilities: ['streak', null, null, null] });
  g.startHand(); g.ab.streak[0] = 3;
  let n = 0;
  while (g.phase !== 'end') { for (let s = 0; s < 4; s++) { const a = botAct(g, s); if (a) { if (s === 0 && (a.type === 'ron' || a.type === 'tsumo')) n++; g.act(s, a); break; } } }
  if (g.result.winner === 0) assert.ok(g.result.yakuman || g.result.han >= 4);
  console.log('  ok 連勝旋風最低翻數');
}
// 房間：偏好、壞資料、斷線接回
{
  const r = new Room({ hostName: 'A', rounds: 1, abilities: true, prefs: { ability: 'seer', voice: 'sora' } });
  let view = null;
  r.setLocalDeliver(() => {});
  assert.ok(r.join('B', 'k', (m) => { view = m; }, { ability: 'constructor', voice: 5 }).ok);
  assert.equal(r.seats[1].pick, null);
  r.action(1, { type: 'pref', ability: 'ghost', voice: 'zunda' });
  r.start();
  assert.deepEqual([r.game.ab.ids[0], r.game.ab.ids[1]], ['seer', 'ghost']);
  assert.equal(new Set(r.game.ab.ids).size, 4);
  r.update();
  assert.ok(view.v.ab && !JSON.stringify(view.v.ab).includes('planted":[0'));
  r.leave('k'); assert.equal(r.seats[1].kind, 'bot'); assert.equal(r.seats[1].ability, 'ghost');
  r.join('B', 'k2', () => {}, {}); assert.equal(r.seats[1].ability, 'ghost'); assert.equal(r.seats[1].kind, 'remote');
  assert.equal(r.game.act(r.game.turn, { type: 'seal', target: 'x' }), false);
  clearTimeout(r.timer);
  const n = new Room({ hostName: 'A', rounds: 1 }); n.setLocalDeliver(() => {}); n.start(); assert.equal(n.game.ab, null); clearTimeout(n.timer);
  console.log('  ok 房間流程');
}

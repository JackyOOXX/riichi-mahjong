// 校正：比對 AI 的預估和實際發生的比例。node tools/calib.mjs [場數] [ab|no]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Game } from '../js/engine.js';
import { botThink, _inner, P } from '../js/bot.js';
import { mulberry32, kindOf, isYaochu } from '../js/tiles.js';
import { randomAbilities } from '../js/abilities.js';
const N = +(process.argv[2] || 400), mode = process.argv[3] || 'no';
if (isMainThread) {
  const n = 10, T = {};
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { i, n }, argv: process.argv.slice(2) }); w.on('message', (o) => { for (const k in o) { const a = (T[k] ||= [0, 0, 0]); o[k].forEach((v, j) => { a[j] += v; }); } ok(); }); w.on('error', no); })));
  for (const k of Object.keys(T).sort()) if (T[k][0] > 150) console.log(k.padEnd(30), String(T[k][0]).padStart(8), '預估', (T[k][1] / T[k][0]).toFixed(4), '實際', (T[k][2] / T[k][0]).toFixed(4));
} else {
  const T = {}, add = (k, a, b) => { const t = (T[k] ||= [0, 0, 0]); t[0]++; t[1] += a; t[2] += b; };
  for (let j = workerData.i; j < N; j += workerData.n) {
    const g = new Game({ rng: mulberry32(40001 + j), rounds: 2, abilities: mode === 'ab' ? randomAbilities(mulberry32(j)).slice(0, 4) : null }); g.startHand();
    let pend = [], last = null;
    while (g.phase !== 'over') {
      if (g.phase === 'end') { const r = g.result; if (last && r.type === 'win' && r.from === last.s) { const f = last.fs.find((q) => q.i === r.winner); add(`loss ${f.riichi ? '立直' : '副露' + f.open}${f.dealer ? ' 莊' : ''}`, f.loss, -r.delta[last.s]); } last = null; for (const [k, s, w, ev] of pend) { add('win ' + k, w, r.winner === s ? 1 : 0); if (r.winner === s) add('pts ' + k, ev, r.delta[s]); } pend = []; g.nextHand(); continue; }
      for (let s = 0; s < 4; s++) {
        if (g.phase === 'play' ? g.turn !== s : !g.claimOptions(s)) continue;
        if (g.phase === 'play' && !g.riichi[s]) {
          const x = _inner.context(g, s, P), po = g.playOptions(s);
          if (!po.tsumo) {
            const list = _inner.rateDiscards(x, g.hands[s], g.melds[s], po.discard, po.riichi), b = list[0];
            last = { s, fs: x.foes };
            const open = g.melds[s].some((m) => m.type !== 'ankan') ? '副露' : '門清', tb = x.turns >= 12 ? '1早' : x.turns >= 7 ? '2中' : '3晚';
            pend.push([`${open} 向聽${b.sh}${b.riichi ? '立' : ' '} ${tb}${x.riichers.length ? ' 有立直' : ''}`, s, b.win, b.win ? b.ev / b.win : 0]);
            for (const f of x.foes) {
              const w = g._waits(f.i);
              if (!f.riichi) add(`ten 副露${f.open}${f.ghost ? '影' : ''} 捨${String(Math.min(17, g.discards[f.i].length)).padStart(2, '0')}`, f.ten, w.length ? 1 : 0);
              if (w.length && !g._discardFuriten(f.i)) for (const y of list) {
                const k = y.k, r = k % 9, t = f.safe.has(k) ? '現' : k >= 27 ? '字' + x.u[k] : ['19', '28', '37', '46', '55'][Math.min(r, 8 - r)] + ((r <= 5 && f.safe.has(k + 3) ? 1 : 0) + (r >= 3 && f.safe.has(k - 3) ? 1 : 0));
                add(`deal ${f.riichi ? '立' : '副'} ${t}`, _inner.dealRate(x, f, k), w.includes(k) ? 1 : 0);
              }
            }
          }
        }
        g.act(s, botThink(g, s).a); break;
      }
    }
  }
  parentPort.postMessage(T);
}

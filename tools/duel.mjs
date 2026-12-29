// AI 對打：node tools/duel.mjs [場數=400] [模式 ab|no|all:異能代號] [甲 JSON 參數] [乙＝old 或 JSON 參數]
// 每場兩位用甲、兩位用乙，同一副牌山交換座位再打一次，避免牌運影響
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Game } from '../js/engine.js';
import * as neu from '../js/bot.js';
import * as old from './bot_old.mjs';
import { mulberry32 } from '../js/tiles.js';
import { randomAbilities, ABILITIES } from '../js/abilities.js';

const SEED = +(process.env.SEED || 0);
const N = +(process.argv[2] || 400), mode = process.argv[3] || 'ab', A = process.argv[4] || '{}', B = process.argv[5] || 'old';
const vs = {}, brains = {};
for (const t of [A, B]) { const m = /"b":"([^"]+)"/.exec(t); if (m) brains[m[1]] = (await import('file:///' + m[1])).BRAIN; }
for (const t of [A, B]) if (t.endsWith('.mjs')) vs[t] = await import('./' + t);
const make = (t) => { if (vs[t]) return (g, s) => vs[t].botAct(g, s); if (t === 'old') return (g, s) => old.botAct(g, s); const o = JSON.parse(t); if (o.b) o.brain = brains[o.b]; return (g, s) => neu.botAct(g, s, o); };
if (isMainThread) {
  const n = +(process.env.N || 8), t0 = Date.now();
  const all = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { i, n }, argv: process.argv.slice(2) }); w.on('message', ok); w.on('error', no);
  })));
  const S = [0, 1].map(() => ({ m: 0, rk: 0, r2: 0, first: 0, last: 0, pt: 0, h: 0, w: 0, wp: 0, d: 0, dp: 0, ri: 0, ms: 0, mx: 0, k: 0, call: 0 })), per = {};
  for (const o of all) { o.S.forEach((x, i) => { for (const k in x) S[i][k] = k === 'mx' ? Math.max(S[i].mx, x.mx) : S[i][k] + x[k]; }); for (const k in o.per) { const p = (per[k] ||= [0, 0, 0, 0]); o.per[k].forEach((v, i) => { p[i] += v; }); } }
  S.forEach((x, i) => {
    const m = x.rk / x.m, se = Math.sqrt((x.r2 / x.m - m * m) / x.m);
    console.log(`${i ? '乙' : '甲'} 平均名次 ${m.toFixed(3)}±${se.toFixed(3)} 第一 ${(100 * x.first / x.m).toFixed(1)}% 墊底 ${(100 * x.last / x.m).toFixed(1)}% 終局 ${Math.round(x.pt / x.m)} ｜和 ${(100 * x.w / x.h).toFixed(1)}% 打點 ${Math.round(x.wp / x.w)} 銃 ${(100 * x.d / x.h).toFixed(1)}% 銃點 ${Math.round(x.dp / x.d)} 立直 ${(100 * x.ri / x.h).toFixed(1)}% 副露 ${(100 * x.call / x.h).toFixed(1)}% ｜思考 ${(x.ms / x.k).toFixed(2)}ms 最久 ${x.mx.toFixed(0)}ms`);
  });
  if (mode === 'ab') console.log(ABILITIES.map((a) => { const p = per[a.id]; return `${a.name} ${(p[0] / p[1]).toFixed(2)}/${(p[2] / p[3]).toFixed(2)}`; }).join('  '), '（各異能平均名次 甲/乙）');
  console.log(((Date.now() - t0) / 1000).toFixed(0) + ' 秒');
} else {
  const { i, n } = workerData, bots = [make(A), make(B)];
  const S = [0, 1].map(() => ({ m: 0, rk: 0, r2: 0, first: 0, last: 0, pt: 0, h: 0, w: 0, wp: 0, d: 0, dp: 0, ri: 0, ms: 0, mx: 0, k: 0, call: 0 })), per = {};
  for (let j = i; j < N; j += n) for (const flip of [0, 1]) {
    const rng = mulberry32(90001 + SEED + j), ids = mode.startsWith('all:') ? Array(4).fill(mode.slice(4)) : mode === "ab" ? randomAbilities(mulberry32(5 + SEED + j)).slice(0, 4) : null;
    const who = [[0, 1, 0, 1], [0, 0, 1, 1], [0, 1, 1, 0]][j % 3].map((x) => x ^ flip);
    const g = new Game({ rng, rounds: 2, abilities: ids }); g.startHand();
    for (let c = 0; g.phase !== 'over'; c++) {
      if (c > 50000) throw new Error('卡住');
      if (g.phase === 'end') {
        const r = g.result;
        for (let s = 0; s < 4; s++) { const x = S[who[s]]; x.h++; if (g.riichi[s]) x.ri++; if (g.melds[s].some((m) => m.type !== 'ankan')) x.call++; if (r.winner === s) { x.w++; x.wp += r.delta[s]; } if (r.type === 'win' && r.from === s) { x.d++; x.dp -= r.delta[s]; } }
        g.nextHand(); continue;
      }
      let ok = false;
      for (let s = 0; s < 4 && !ok; s++) {
        if (g.phase === 'play' ? g.turn !== s : !g.claimOptions(s)) continue;
        const t = performance.now(), a = bots[who[s]](g, s), ms = performance.now() - t, x = S[who[s]];
        x.ms += ms; x.k++; x.mx = Math.max(x.mx, ms);
        if (!a || !g.act(s, a)) throw new Error('非法 ' + JSON.stringify(a)); ok = true;
      }
      if (!ok) throw new Error('停住');
    }
    const rank = g.ranking();
    for (let s = 0; s < 4; s++) { const x = S[who[s]], r = rank.indexOf(s) + 1; x.m++; x.rk += r; x.r2 += r * r; x.first += r === 1; x.last += r === 4; x.pt += g.points[s];
      if (ids) { const p = (per[ids[s]] ||= [0, 0, 0, 0]); p[who[s] * 2] += r; p[who[s] * 2 + 1]++; } }
  }
  parentPort.postMessage({ S, per });
}

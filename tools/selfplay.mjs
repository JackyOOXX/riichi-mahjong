// 自我對局產生訓練資料：node tools/selfplay.mjs 秒數 輸出資料夾 [探索率=0.08] [種子] [參數 JSON，b＝模型檔]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import { Game } from '../js/engine.js';
import { botThink } from '../js/bot.js';
import { mulberry32 } from '../js/tiles.js';
import { randomAbilities } from '../js/abilities.js';
const SEC = +(process.argv[2] || 60), dir = process.argv[3], eps = +(process.argv[4] || 0.08), seed = +(process.argv[5] || 1), extra = JSON.parse(process.argv[6] || '{}');
if (extra.b) extra.brain = (await import('file:///' + extra.b)).BRAIN;
if (isMainThread) {
  fs.mkdirSync(dir, { recursive: true });
  const n = 11; let hands = 0, rows = 0;
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { i, n }, argv: process.argv.slice(2) }); w.on('message', (o) => { hands += o.hands; rows += o.rows; ok(); }); w.on('error', no); })));
  console.log('局數', hands, '筆數', rows);
} else {
  const t0 = Date.now(), opt = { log: 1, eps, ...extra }; let out = [], hands = 0, rows = 0, part = 0;
  const flush = () => { const a = new Float32Array(out.length); a.set(out); fs.writeFileSync(`${dir}/${seed}_${workerData.i}_${part++}.f32`, Buffer.from(a.buffer)); out = []; };
  for (let j = workerData.i; Date.now() - t0 < SEC * 1000; j += workerData.n) {
    const r0 = mulberry32(seed * 1e6 + j);
    const g = new Game({ rng: mulberry32(seed * 7e6 + j), rounds: 2, abilities: r0() < 0.75 ? randomAbilities(r0).slice(0, 4) : null }); g.startHand();
    let pend = [];
    while (g.phase !== 'over') {
      if (g.phase === 'end') {
        const r = g.result;
        // 最後一欄：同一人下一次決定在幾列之後（0＝沒有了），訓練時逐步回推用
        const nx = [0, 0, 0, 0], step = new Array(pend.length);
        for (let i = pend.length - 1; i >= 0; i--) { const q = pend[i][0]; step[i] = nx[q] ? nx[q] - i : 0; nx[q] = i; }
        for (const [i, [s, p, fv]] of pend.entries()) { const d = r.delta[s] + p; for (const v of fv) out.push(v); out.push(Math.max(-4, Math.min(4, d / 8000)), r.winner === s ? 1 : 0, r.type === 'win' && r.from === s ? 1 : 0, step[i]); rows++; }
        hands++; pend = []; if (out.length > 3e6) flush(); g.nextHand(); continue;
      }
      for (let s = 0; s < 4; s++) {
        if (g.phase === 'play' ? g.turn !== s : !g.claimOptions(s)) continue;
        const r = botThink(g, s, opt);
        if (r.fv) pend.push([s, r.a.riichi ? -1000 : 0, r.fv]);
        if (r.a.riichi) for (const q of pend) if (q[0] === s && q !== pend[pend.length - 1]) q[1] = -1000;
        g.act(s, r.a); break;
      }
    }
  }
  flush(); parentPort.postMessage({ hands, rows });
}

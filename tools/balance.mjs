// 平衡模擬：node tools/balance.mjs [每種異能的場數=600] [東風1/半莊2]
//  單挑：一位有異能、三位普通人 → 第一名率應高於 25%，但遠低於必勝
//  混戰：四位隨機異能 → 每種異能都該有輸有贏
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { Game } from '../js/engine.js';
import { botAct } from '../js/bot.js';
import { mulberry32 } from '../js/tiles.js';
import { ABILITIES, randomAbilities } from '../js/abilities.js';

function play(seed, rounds, ids) {
  const g = new Game({ rng: mulberry32(seed), rounds, abilities: ids, names: ['a', 'b', 'c', 'd'] });
  g.startHand();
  const w = [0, 0, 0, 0], pts = [0, 0, 0, 0]; let hands = 0, maxRun = [0, 0, 0, 0], run = [0, 0, 0, 0];
  for (let n = 0; g.phase !== 'over'; n++) {
    if (n > 50000) throw new Error('卡住 ' + seed);
    if (g.phase === 'end') {
      hands++;
      const r = g.result;
      for (let i = 0; i < 4; i++) { if (r.type === 'win' && r.winner === i) { w[i]++; pts[i] += r.delta[i]; run[i]++; maxRun[i] = Math.max(maxRun[i], run[i]); } else run[i] = 0; }
      g.nextHand(); continue;
    }
    let ok = false;
    for (let s = 0; s < 4 && !ok; s++) { const a = botAct(g, s); if (a) { if (!g.act(s, a)) throw new Error('非法 ' + JSON.stringify(a)); ok = true; } }
    if (!ok) throw new Error('停住 ' + seed);
  }
  return { rank: g.ranking(), w, pts, hands, maxRun };
}

if (isMainThread) {
  const N = Number(process.argv[2] || 600), R = Number(process.argv[3] || 2);
  const n = Math.max(1, Math.min(12, os.cpus().length - 4)), t0 = Date.now();
  const all = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { i, n, N, R } }); w.on('message', ok); w.on('error', no);
  })));
  const sum = {};
  for (const o of all) for (const k in o) { const a = (sum[k] ||= new Array(o[k].length).fill(0)); o[k].forEach((v, i) => { a[i] += v; }); }
  const show = (tag, name) => {
    const [m, f, , , l, w, p, h, best] = sum[tag];
    const se = 100 * Math.sqrt((f / m) * (1 - f / m) / m);
    return `${name.padEnd(5, '　')} 第一 ${(100 * f / m).toFixed(1)}%±${se.toFixed(1)}  墊底 ${(100 * l / m).toFixed(1)}%  和率 ${(100 * w / h).toFixed(1)}%  均打點 ${Math.round(p / Math.max(1, w))}  連和4次以上的場 ${(100 * best / m).toFixed(1)}%`;
  };
  for (const [t, title] of [['solo', '一位異能 對 三位普通人'], ['mix', '四位都有異能']]) {
    console.log(`\n== ${title}（${R === 2 ? '半莊' : '東風'}）`);
    for (const a of ABILITIES) console.log(show(t + ':' + a.id, a.name));
  }
  console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
} else {
  const { i, n, N, R } = workerData, out = {};
  const add = (tag, r, s) => {
    const a = (out[tag] ||= new Array(9).fill(0));
    a[0]++; a[1 + r.rank.indexOf(s)]++; a[5] += r.w[s]; a[6] += r.pts[s]; a[7] += r.hands; a[8] += r.maxRun[s] >= 4 ? 1 : 0;
  };
  let job = 0;
  for (const ab of ABILITIES) for (let j = 0; j < N; j++) if (job++ % n === i) {
    const s = j % 4, ids = [null, null, null, null]; ids[s] = ab.id;
    add('solo:' + ab.id, play(1000 + j, R, ids), s);
  }
  for (let j = 0; j < N * 3; j++) if (job++ % n === i) {
    const ids = randomAbilities(mulberry32(777 + j)).slice(0, 4);
    const r = play(50000 + j, R, ids);
    ids.forEach((id, s) => add('mix:' + id, r, s));
  }
  parentPort.postMessage(out);
}

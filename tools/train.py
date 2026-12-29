# 訓練評估模型：python tools/train.py 輸出.js 秒數 資料夾...
import sys, glob, time, json, numpy as np
out, sec, dirs = sys.argv[1], float(sys.argv[2]), sys.argv[3:]
H = (40, 20)
rng = np.random.default_rng(1)
txt = open('js/bot.js', encoding='utf-8').read()
import subprocess
D = int(subprocess.check_output(['node', '--input-type=module', '-e', "import {Game} from './js/engine.js';import {botThink} from './js/bot.js';const g=new Game();g.startHand();console.log(botThink(g,0,{log:1}).fv.length)"]))
files = sorted(f for d in dirs for f in glob.glob(d + '/*.f32'))
X = np.concatenate([np.fromfile(f, np.float32).reshape(-1, D + 4) for f in files])
cut = int(len(X) * .94)                     # 最後一段當驗證（整局整局分開）
V = X[cut:]; X = X[:cut]
assert np.isfinite(X).all()
mu = X[:, :D].mean(0); sd = X[:, :D].std(0) + 1e-3
print('資料', len(X), '驗證', len(V), '特徵', D, flush=True)
sizes = [D, *H, 3]
W = [rng.normal(0, np.sqrt(2 / a), (a, b)).astype(np.float32) for a, b in zip(sizes, sizes[1:])]; W[-1] *= .1
B = [np.zeros(b, np.float32) for b in sizes[1:]]
def fwd(x):
    hs = [x]
    for l in range(len(W)):
        x = x @ W[l] + B[l]
        if l < len(W) - 1: x = np.maximum(x, 0)
        hs.append(x)
    return hs
sig = lambda z: 1 / (1 + np.exp(-np.clip(z, -30, 30)))
ps = W + B; m = [np.zeros_like(p) for p in ps]; v = [np.zeros_like(p) for p in ps]
Vn = ((V[:, :D] - mu) / sd).astype(np.float32)
def val():
    o = fwd(Vn)[-1]; r = V[:, D] - o[:, 0]
    q = sig(o[:, 1]); return r.var() / V[:, D].var(), np.mean((q - V[:, D + 1]) ** 2) / V[:, D + 1].var()
# 分段訓練：第一段直接學結果；之後用上一段的模型逐步回推（λ 回報），雜訊小很多
STAGES = 4; LAM = .75; bs = 4096
nxt = X[:, D + 3].astype(np.int64); idx = np.arange(len(X)); has = (nxt > 0) & (idx + nxt < len(X))
mc = X[:, D].copy(); tgt = mc.copy()
Xn = ((X[:, :D] - mu) / sd).astype(np.float32)
ema = [p.copy() for p in ps]
def relabel():
    pv = np.concatenate([fwd(Xn[i:i + 200000])[-1][:, 0] for i in range(0, len(Xn), 200000)])
    t = mc.copy()
    # 由後往前：一局最多幾十次決定，反覆代入直到收斂
    j = np.where(has)[0]; n = j + nxt[j]
    for _ in range(45): t[j] = (1 - LAM) * pv[n] + LAM * t[n]
    return t
t0 = time.time(); step = 0; stage = 0
while True:
    fr = (time.time() - t0) / sec
    if fr >= 1: break
    if int(fr * STAGES) > stage:
        stage = int(fr * STAGES)
        live = [p.copy() for p in ps]
        for p, e in zip(ps, ema): p[...] = e
        print('階段', stage, '未解釋比例 點數 %.4f 和牌 %.4f' % val(), flush=True)
        tgt = relabel()
        for p, e in zip(ps, live): p[...] = e
    lr = 1.5e-3 * (1 - fr) ** 1.5 + 1e-5
    i = rng.integers(0, len(X), bs); b = X[i]
    hs = fwd(Xn[i]); o = hs[-1]
    g = np.stack([np.clip(o[:, 0] - tgt[i], -2, 2), .5 * (sig(o[:, 1]) - b[:, D + 1]), .5 * (sig(o[:, 2]) - b[:, D + 2])], 1).astype(np.float32) / bs
    gw, gb = [0] * len(W), [0] * len(W)
    for l in reversed(range(len(W))):
        gw[l] = hs[l].T @ g + 2e-4 * W[l]; gb[l] = g.sum(0)
        if l: g = (g @ W[l].T) * (hs[l] > 0)
    step += 1
    for k, gr in enumerate(gw + gb):
        m[k] += .1 * (gr - m[k]); v[k] += .001 * (gr * gr - v[k])
        ps[k] -= lr * (m[k] / (1 - .9 ** step)) / (np.sqrt(v[k] / (1 - .999 ** step)) + 1e-8)
        ema[k] += .002 * (ps[k] - ema[k])
for p, e in zip(ps, ema): p[...] = e
print('結束', step, '未解釋比例 點數 %.4f 和牌 %.4f' % val())
# 把標準化併進第一層，輸出只留點數那一格
w0 = W[0] / sd[:, None]; b0 = B[0] - mu @ w0
L = [(w0, b0), *[(W[l], B[l]) for l in range(1, len(W) - 1)], (W[-1][:, :1], B[-1][:1])]
f = lambda a: [float('%.4g' % z) for z in a]
open(out, 'w', newline='\n').write('// 由 tools/train.py 產生，不要手改\nexport const BRAIN = ' + json.dumps([{'w': f(w.T.ravel()), 'b': f(b)} for w, b in L], separators=(',', ':')) + ';\n')

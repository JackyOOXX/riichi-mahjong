// 基礎音效：全部用 Web Audio API 即時合成，不使用任何外部音檔，沒有版權／授權問題
let volume = 0.6;
let ctx = null, master = null, noiseBuf = null;

function noise(ac) {
  if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate && ac === ctx) return noiseBuf;
  const b = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  if (ac === ctx) noiseBuf = b;
  return b;
}

// 包絡：從 t 開始，attack 後以指數衰減到 t+dur
function env(ac, out, t, peak, dur, attack = 0.003) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}
function tone(ac, out, t, freq, dur, peak, type = 'sine', attack = 0.004) {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.connect(env(ac, out, t, peak, dur, attack));
  o.start(t);
  o.stop(t + dur + 0.02);
  return o;
}
function burst(ac, out, t, freq, q, dur, peak) {
  const s = ac.createBufferSource();
  s.buffer = noise(ac);
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f);
  f.connect(env(ac, out, t, peak, dur, 0.001));
  s.start(t, Math.random() * 0.3);
  s.stop(t + dur + 0.02);
}

const SOUNDS = {
  // 打牌：木頭碰桌的「喀」
  discard(ac, out, t) {
    const j = 1 + (Math.random() - 0.5) * 0.12;
    burst(ac, out, t, 2300 * j, 1.4, 0.07, 1.9);
    burst(ac, out, t, 4200 * j, 3, 0.025, 0.7);
    tone(ac, out, t, 170 * j, 0.09, 0.7, 'sine', 0.002);
  },
  // 電動桌：機器洗牌的滾動聲、骰子、牌山升起到位
  shuffle(ac, out, t) {
    for (let i = 0; i < 26; i++) burst(ac, out, t + i * 0.036 + Math.random() * 0.02, 1500 + Math.random() * 2600, 2.2, 0.05, 0.16 + Math.random() * 0.2);
    tone(ac, out, t, 72, 1.1, 0.16, 'triangle', 0.15);
    [0.15, 0.28, 0.39, 0.52, 0.7].forEach((d) => burst(ac, out, t + d, 5200, 4, 0.03, 0.55));
    burst(ac, out, t + 1.05, 900, 1.2, 0.1, 1.1);
    tone(ac, out, t + 1.05, 140, 0.12, 0.45, 'sine', 0.002);
  },
  // 摸牌：輕的「嗒」
  draw(ac, out, t) {
    burst(ac, out, t, 3600, 2, 0.035, 0.75);
    tone(ac, out, t, 260, 0.04, 0.25, 'sine', 0.002);
  },
  // 碰／吃
  call(ac, out, t) {
    tone(ac, out, t, 659, 0.16, 0.32, 'triangle');
    tone(ac, out, t + 0.09, 880, 0.22, 0.32, 'triangle');
  },
  // 槓
  kan(ac, out, t) {
    [523, 659, 784].forEach((f, i) => tone(ac, out, t + i * 0.07, f, 0.22, 0.28, 'triangle'));
    burst(ac, out, t, 2000, 1.2, 0.08, 0.5);
  },
  // 立直：上滑音＋鈴
  riichi(ac, out, t) {
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(380, t);
    o.frequency.exponentialRampToValueAtTime(1180, t + 0.22);
    o.connect(env(ac, out, t, 0.22, 0.26, 0.01));
    o.start(t); o.stop(t + 0.3);
    tone(ac, out, t + 0.22, 1568, 1.1, 0.22, 'sine', 0.003);
    tone(ac, out, t + 0.22, 2349, 0.7, 0.08, 'sine', 0.003);
    tone(ac, out, t + 0.22, 3136, 0.4, 0.04, 'sine', 0.003);
  },
  // 和了：琶音＋和弦
  win(ac, out, t) {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => tone(ac, out, t + i * 0.085, f, 0.5, 0.2, 'triangle'));
    const c = t + notes.length * 0.085 + 0.05;
    [523, 659, 784, 1047].forEach((f) => tone(ac, out, c, f, 1.3, 0.13, 'triangle', 0.02));
    tone(ac, out, c, 2093, 0.9, 0.05, 'sine', 0.01);
  },
  // 流局：下降兩音
  ryuukyoku(ac, out, t) {
    tone(ac, out, t, 440, 0.4, 0.22, 'sine', 0.02);
    tone(ac, out, t + 0.28, 330, 0.6, 0.22, 'sine', 0.02);
  },
  // 有人可以叫你鳴牌／榮和
  ping(ac, out, t) {
    tone(ac, out, t, 1047, 0.12, 0.24, 'sine');
    tone(ac, out, t + 0.1, 1319, 0.16, 0.24, 'sine');
  },
  // 異能發動：自己（上揚的鈴聲）、別家（短一點、輕一點）
  cast(ac, out, t) {
    [523, 784, 1047, 1568].forEach((f, i) => tone(ac, out, t + i * 0.055, f, 0.5, 0.17, 'triangle'));
    tone(ac, out, t, 196, 0.45, 0.3, 'sine');
    tone(ac, out, t + 0.24, 2093, 0.9, 0.08, 'sine');
  },
  cast2(ac, out, t) {
    [659, 988].forEach((f, i) => tone(ac, out, t + i * 0.07, f, 0.35, 0.13, 'triangle'));
  },
  // 倒數計時
  tick(ac, out, t) {
    tone(ac, out, t, 1200, 0.035, 0.3, 'square', 0.001);
  },
  // 終局
  end(ac, out, t) {
    [392, 523, 659, 784].forEach((f, i) => tone(ac, out, t + i * 0.12, f, 0.6, 0.18, 'triangle'));
    [392, 523, 784].forEach((f) => tone(ac, out, t + 0.55, f, 1.6, 0.12, 'triangle', 0.03));
  },
};
export const SOUND_NAMES = Object.keys(SOUNDS);

function chain(ac, dest, vol) {
  const comp = ac.createDynamicsCompressor(); // 防止疊音爆音
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  const g = ac.createGain();
  g.gain.value = vol;
  g.connect(comp);
  comp.connect(dest);
  return g;
}

export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = chain(ctx, ctx.destination, volume);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) { /* 瀏覽器不支援就安靜 */ }
}

export function play(name) {
  if (!volume || !SOUNDS[name]) return;
  if (!ctx) unlock();
  if (!ctx || ctx.state !== 'running') return;
  try { SOUNDS[name](ctx, master, ctx.currentTime + 0.01); } catch (e) { /* */ }
}

export const getCtx = () => ctx;
export function setSfx(v) { volume = v; if (master) master.gain.value = v; }

// 測試用：離線算出波形，回傳峰值與長度
export async function analyze(name) {
  const sr = 44100;
  const oc = new OfflineAudioContext(1, sr * 3, sr);
  SOUNDS[name](oc, chain(oc, oc.destination, 0.9), 0.01);
  const buf = await oc.startRendering();
  const d = buf.getChannelData(0);
  let peak = 0, last = 0, sq = 0;
  for (let i = 0; i < d.length; i++) {
    const a = Math.abs(d[i]);
    if (a > peak) peak = a;
    if (a > 0.001) last = i;
    sq += d[i] * d[i];
  }
  return { name, peak: +peak.toFixed(3), dur: +(last / sr).toFixed(2), rms: +Math.sqrt(sq / (last || 1)).toFixed(3) };
}

// 背景音樂與配音（音效仍在 sound.js 即時合成）
// 配音出處：VOICEVOX:四国めたん、VOICEVOX:九州そら、VOICEVOX:ずんだもん
import { getCtx, setSfx } from './sound.js';

export const VOICES = [
  { id: 'metan', name: '凜然' }, { id: 'sora', name: '沉穩' }, { id: 'zunda', name: '元氣' }, { id: 'metan2', name: '甜美' },
];
const saved = (() => { try { return JSON.parse(localStorage.getItem('rmj-vol')) || {}; } catch (e) { return {}; } })();
export const vol = { music: 45, voice: 90, sfx: 60, ...saved };
setSfx(vol.sfx / 100);

let musicGain = null, voiceGain = null;
function nodes() {
  const c = getCtx();
  if (!c) return null;
  if (!musicGain) {
    musicGain = c.createGain(); voiceGain = c.createGain();
    musicGain.gain.value = vol.music / 100; voiceGain.gain.value = vol.voice / 100;
    musicGain.connect(c.destination); voiceGain.connect(c.destination);
  }
  return c;
}
export function setVol(k, v) {
  vol[k] = Math.max(0, Math.min(100, Number(v) || 0));
  localStorage.setItem('rmj-vol', JSON.stringify(vol));
  if (k === 'sfx') setSfx(vol.sfx / 100);
  if (nodes()) { musicGain.gain.value = vol.music / 100; voiceGain.gain.value = vol.voice / 100; }
  sync();
}

// ---------- 背景音樂：曲尾與下一首交叉淡入 ----------
const LISTS = { lobby: ['lobby'], table: ['table1', 'table2'], final: ['final'] };
const FADE = 3;
let scene = null, idx = 0, cur = null;
function startTrack() {
  const c = nodes();
  if (!c || !scene) return;
  const el = new Audio(`audio/bgm_${LISTS[scene][idx % LISTS[scene].length]}.mp3`);
  const g = c.createGain();
  c.createMediaElementSource(el).connect(g); g.connect(musicGain);
  g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.linearRampToValueAtTime(1, c.currentTime + FADE);
  const me = { el, g };
  el.addEventListener('timeupdate', () => {
    if (cur === me && el.duration && el.currentTime > el.duration - FADE - 0.3) { idx++; stopTrack(); startTrack(); }
  });
  el.addEventListener('ended', () => { if (cur === me) { idx++; stopTrack(); startTrack(); } });
  cur = me;
  el.play().catch(() => { if (cur === me) cur = null; });
}
function stopTrack() {
  const o = cur; cur = null;
  if (!o) return;
  const t = getCtx().currentTime;
  o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0.0001, t + FADE);
  setTimeout(() => { o.el.pause(); o.el.removeAttribute('src'); o.el.load(); o.g.disconnect(); }, FADE * 1000 + 100);
}
function sync() {
  const c = getCtx();
  if (!c || c.state !== 'running') return;
  const want = vol.music > 0 && !document.hidden;
  if (!want) { if (cur) cur.el.pause(); return; }
  if (!cur) startTrack(); else if (cur.el.paused) cur.el.play().catch(() => {});
}
export function setBgm(s) { if (s !== scene) { scene = s; idx = 0; stopTrackSafe(); } sync(); }
function stopTrackSafe() { if (cur) stopTrack(); }
document.addEventListener('visibilitychange', sync);
export function onUnlock() { const c = nodes(); if (!c) return; if (c.state === 'running') sync(); else c.resume().then(sync).catch(() => {}); }
export const audioState = () => ({ scene, playing: !!cur && !cur.el.paused, time: cur ? cur.el.currentTime : 0, src: cur ? cur.el.src : '', voices: Object.keys(bufs), spoken: spoken.slice(-12) });

// ---------- 配音 ----------
let table = null;
const bufs = {}, spoken = [];
let busyUntil = 0;
async function load(v) {
  const c = nodes();
  if (!c) return null;
  if (!table) table = fetch('audio/voice.json').then((r) => r.json());
  if (!bufs[v]) bufs[v] = fetch(`audio/voice_${v}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b));
  try { return [await table, await bufs[v]]; } catch (e) { delete bufs[v]; table = null; return null; }
}
export function preload(list) { if (vol.voice) list.forEach((v) => { if (VOICES.some((x) => x.id === v)) load(v); }); }
// 重要喊聲立刻出聲；異能台詞若有人正在說話就略過
export async function say(v, line, soft = false) {
  if (!vol.voice || document.hidden || !VOICES.some((x) => x.id === v)) return;
  const c = nodes();
  if (!c || c.state !== 'running') return;
  if (soft && c.currentTime < busyUntil) return;
  const asked = performance.now();
  const r = await load(v);
  if (!r || !r[0][v][line] || performance.now() - asked > 1200) return;
  const [at, len] = r[0][v][line];
  const s = c.createBufferSource();
  s.buffer = r[1]; s.connect(voiceGain);
  s.start(0, at, len + 0.12);
  spoken.push(v + ':' + line);
  busyUntil = c.currentTime + len;
  // 說話時把音樂壓低
  const m = musicGain.gain, t = c.currentTime, base = vol.music / 100;
  m.cancelScheduledValues(t); m.setTargetAtTime(base * 0.45, t, 0.05); m.setTargetAtTime(base, t + len + 0.1, 0.3);
}

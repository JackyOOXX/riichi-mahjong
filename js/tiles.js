// 牌的表示：實體牌 id 0..135，種類 kind = id >> 2（0..33）
// 0-8 萬、9-17 筒、18-26 索、27-30 東南西北、31 白、32 發、33 中
// 赤五：每種五的第 0 張（id 16 / 52 / 88）

export const RED_IDS = new Set([16, 52, 88]);
export const kindOf = (id) => id >> 2;
export const isRed = (id) => RED_IDS.has(id);
export const isHonor = (k) => k >= 27;
export const isTerminal = (k) => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isYaochu = (k) => isHonor(k) || isTerminal(k);
export const suitOf = (k) => (k < 27 ? Math.floor(k / 9) : 3);
export const rankOf = (k) => (k % 9) + 1;
export const isDragon = (k) => k >= 31;
export const isWind = (k) => k >= 27 && k <= 30;

export const WIND_NAMES = ['東', '南', '西', '北'];
const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR = ['東', '南', '西', '北', '白', '發', '中'];

export function kindName(k) {
  if (k >= 27) return HONOR[k - 27];
  return CN_NUM[k % 9] + ['萬', '筒', '索'][suitOf(k)];
}

// 寶牌指示牌 → 寶牌
export function doraFromIndicator(k) {
  if (k < 27) return suitOf(k) * 9 + ((k % 9) + 1) % 9;
  if (k <= 30) return 27 + ((k - 27 + 1) % 4);
  return 31 + ((k - 31 + 1) % 3);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(rng) {
  const w = [];
  for (let i = 0; i < 136; i++) w.push(i);
  for (let i = w.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [w[i], w[j]] = [w[j], w[i]];
  }
  return w;
}

export const sortIds = (ids) => ids.slice().sort((a, b) => a - b);

export function countsOf(ids) {
  const c = new Array(34).fill(0);
  for (const id of ids) c[id >> 2]++;
  return c;
}

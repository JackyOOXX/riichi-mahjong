// 異能模式：12 種異能的資料與規則。只由房主端引擎呼叫，純邏輯、可在 node 測試。
//
// 防止「絕對贏不了」的共同限制（每一種異能都受限）：
//  1. 沒有必定發生的效果：抽牌類都是機率，單次上限 CAP。
//  2. 每局的「氣」有限，用完就和普通人一樣。
//  3. 逆風補正：點數領先的人發動率下降，落後的人上升。
//  4. 只會把「牌山裡還沒翻開的牌」換位置，不會憑空變牌；封不住別人的榮和與鳴牌。
//  5. 每種異能都有對手能利用的弱點。
import { kindOf, isRed, countsOf, kindName } from './tiles.js';
import { shanten, waitsOf } from './rules.js';

export const CAP = 0.6;

export const ABILITIES = [
  { id: 'rinshan', seal: '花', color: '#d9779b', name: '嶺上花', energy: 3, style: '進攻',
    desc: '開槓後，嶺上牌有很高機會正好是需要的牌；手中有刻子時，也較容易摸到第四張。',
    weak: '不槓就幾乎沒有效果，而且每次開槓都會多翻一張寶牌送給大家。' },
  { id: 'moon', seal: '月', color: '#6f86c9', name: '滿月潮', energy: 4, style: '壓制',
    desc: '差一步聽牌的對手有時會被潮水擋住；牌山剩 24 張以下時，自己的摸牌變好。',
    weak: '前半局自己沒有加成；吃、碰進來的牌擋不住，用鳴牌就能衝破。' },
  { id: 'east', seal: '疾', color: '#e08a4f', name: '東風疾走', energy: 3, style: '速攻',
    desc: '東場每局的前 8 巡摸牌很順，適合搶先和牌。東風戰會隨局數逐漸減弱。',
    weak: '過了第 8 巡就沒力；進入南場後完全失效。' },
  { id: 'dora', seal: '寶', color: '#c9a03c', name: '聚寶體質', energy: 4, style: '打點',
    desc: '寶牌與赤牌會往手裡聚集，和牌打點高。',
    weak: '親手打出寶牌（立直後除外），這一局剩下的時間和下一局都會失去力量；手牌常因此變慢。' },
  { id: 'seer', seal: '見', color: '#5fa8a0', name: '一巡先見', energy: 0, style: '情報',
    desc: '自己回合時，看得到自己接下來會摸到的兩張牌。看見的牌不會被別人的異能動手腳。',
    weak: '只要有人吃、碰、槓，摸牌順序一變，預知就作廢。' },
  { id: 'ghost', seal: '影', color: '#8b83a8', name: '薄影', energy: 1, style: '隱匿',
    desc: '打出 5 張牌後存在感消失：之後的捨牌會在別人眼中蓋起來，立直也不會被發現，摸牌也略順。',
    weak: '自己吃、碰、明槓就會現形；捨牌打出的瞬間仍看得到，也照樣會放銃。「牌理至上」看得穿。' },
  { id: 'badwait', seal: '待', color: '#b5657f', name: '惡待', energy: 3, style: '賭運',
    desc: '只聽一種牌時立直，自摸率大幅提高。',
    weak: '聽兩種以上就沒有效果；必須立直，等於先告訴大家要防守。' },
  { id: 'streak', seal: '連', color: '#c9685a', name: '連勝旋風', energy: 3, style: '滾雪球',
    desc: '第一局只觀察。之後摸牌略順，連續和牌會越來越順。',
    weak: '每連勝一次，下次和牌至少要多 1 翻；別人一和牌就歸零，連勝 3 次後也會重新開始。' },
  { id: 'logic', seal: '理', color: '#5b93c4', name: '牌理至上', energy: 0, style: '反制',
    desc: '不受干擾與封印影響，看得穿薄影，並讓其他人的異能發動率減半；輪到自己時會提示最有效率的捨牌。',
    weak: '自己的摸牌沒有任何加成，全靠實力。' },
  { id: 'north', seal: '北', color: '#7a9a6a', name: '鬼門之風', energy: 4, style: '爆發',
    desc: '輪到自己是北家時，起手容易帶東、北的對子，風牌也會陸續靠過來。',
    weak: '四局只有一局是北家；對手扣住風牌不打就能拖慢。' },
  { id: 'harvest', seal: '穗', color: '#bf9550', name: '秋收', energy: 4, style: '逆轉',
    desc: '每局打出的第一張牌會被種下，最後一局開始時一起回到起手牌，而且那一局摸牌很順。',
    weak: '最後一局之前都是普通人，第一張捨牌也會讓人猜到你在種什麼；收成只有一次。' },
  { id: 'seal', seal: '封', color: '#8a6fae', name: '封印', energy: 2, style: '反制',
    desc: '自己回合可封住一位對手這一局的異能，整場共 3 次；封印期間自己的摸牌略順。',
    weak: '次數有限、一局只能封一人；對「牌理至上」和普通人無效。' },
];
export const AB = Object.fromEntries(ABILITIES.map((a) => [a.id, a]));

// 可調數值集中在這裡，由 tools/balance.mjs 模擬後決定
export const T = {
  rinshanDraw: 0.6, rinshanFourth: 0.2,
  moonBlock: 0.3, moonLate: 0.3, moonLateAt: 24,
  east: 0.2, dora: 0.2, badwait: 0.35, ghost: 0.15,
  streakBase: 0.05, streakStep: 0.05,
  north: 0.35, northStart: 0.8, harvest: 0.3, seal: 0.2, logic: 0.5,
};

export function randomAbilities(rng, taken = []) {
  const pool = ABILITIES.map((a) => a.id).filter((id) => !taken.includes(id));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool;
}

export function initAb(ids) {
  return {
    ids: ids.map((x) => (AB[x] ? x : null)),
    energy: [0, 0, 0, 0], sealed: [false, false, false, false], sealing: [null, null, null, null], sealLeft: [3, 3, 3, 3],
    doraOff: [0, 0, 0, 0], streak: [0, 0, 0, 0], planted: [[], [], [], []], reaped: [false, false, false, false],
    ghostOn: [false, false, false, false], hidRiichi: [false, false, false, false],
    known: [[], [], [], []], fx: [[], [], [], []], seq: 0,
  };
}

// 異能目前有沒有作用（沒被封、沒失效）
export function active(g, s, id) {
  const ab = g.ab;
  if (!ab || ab.ids[s] !== id || ab.sealed[s]) return false;
  if (id === 'dora' && ab.doraOff[s] > 0) return false;
  return true;
}

// 訊息：seats 是看得到的人，owner 是使用異能的人
// cast＝發動異能：本人看到細節，其他人只知道「誰發動了什麼」（薄影是隱匿型，不公開）
function cast(g, s, id, text, draw = false) {
  fx(g, [s], id, text, s, { cast: true, draw });
  if (id !== 'ghost') { g.ab.seq--; fx(g, ALL.filter((x) => x !== s), id, `${g.nameOf(s)} 發動「${AB[id].name}」`, s, { cast: true }); }
}
function fx(g, seats, id, text, owner = seats.length === 1 ? seats[0] : g.ab.ids.indexOf(id), more = {}) {
  g.ab.seq++;
  for (const s of seats) {
    g.ab.fx[s].push({ seq: g.ab.seq, id, text, seat: owner, ...more });
    if (g.ab.fx[s].length > 4) g.ab.fx[s].shift();
  }
}
const ALL = [0, 1, 2, 3];

// 逆風補正
export function standing(points) {
  if (points >= 45000) return 0.5;
  if (points >= 35000) return 0.75;
  if (points <= 12000) return 1.25;
  return 1;
}

export function rate(g, s, p) {
  let r = p * standing(g.points[s]);
  if (ALL.some((i) => i !== s && active(g, i, 'logic'))) r *= T.logic;
  return Math.min(CAP, r);
}

const isLastHand = (g) => g.roundWind === g.rounds - 1 && (g.dealer - g.startDealer + 4) % 4 === 3;
const isDoraId = (g, id) => isRed(id) || g.doraKinds().includes(kindOf(id));

// 能讓手牌前進（或和牌）的種類
export function usefulKinds(g, s) {
  const c = countsOf(g.hands[s]), mc = g.melds[s].length;
  const sh = shanten(c, mc);
  if (sh <= 0) return { sh, set: new Set(waitsOf(c, mc)) };
  const set = new Set();
  for (let k = 0; k < 34; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (shanten(c, mc) < sh) set.add(k);
    c[k]--;
  }
  return { sh, set };
}

const locked = (g) => new Set(g.ab.known.flat());

// 把牌山中符合條件的一張換到 arr[0]；找不到就不發動
function pull(g, arr, pred) {
  if (pred(arr[0])) return true;
  const lock = locked(g), idx = [];
  for (let j = arr === g.live ? 1 : 0; j < g.live.length; j++) if (!lock.has(g.live[j]) && pred(g.live[j])) idx.push(j);
  if (!idx.length) return false;
  const j = idx[Math.floor(g.rng() * idx.length)];
  [arr[0], g.live[j]] = [g.live[j], arr[0]];
  return true;
}

// 摸牌前：先看自己的加成，沒有加成才輪到對手的壓制
export function beforeDraw(g, s, rinshan) {
  const ab = g.ab;
  if (!ab) return;
  const arr = rinshan ? g.dead.rinshan : g.live;
  if (!arr.length || locked(g).has(arr[0])) return;
  const id = ab.ids[s], turn = g.discards[s].length;
  let p = 0, want = 'useful', text = '';
  if (id && active(g, s, id) && ab.energy[s] > 0) {
    if (id === 'rinshan') {
      if (rinshan) { p = T.rinshanDraw; text = '嶺上之花綻放'; }
      else { p = T.rinshanFourth; want = 'fourth'; text = '第四張牌靠過來了'; }
    } else if (id === 'moon' && !rinshan && g.live.length <= T.moonLateAt) { p = T.moonLate; text = '月滿潮生'; }
    else if (id === 'east' && g.roundWind === 0 && turn < 8) {
      const kyoku = (g.dealer - g.startDealer + 4) % 4;
      p = T.east * (g.rounds === 1 ? 1 - kyoku * 0.2 : 1); text = '東風助陣';
    } else if (id === 'dora') { p = T.dora; want = 'dora'; text = '寶牌聚集'; }
    else if (id === 'badwait' && g.riichi[s] && g._waits(s).length === 1) { p = T.badwait; text = '惡待成真'; }
    else if (id === 'streak' && g.handNo > 1) { p = T.streakBase + T.streakStep * ab.streak[s]; text = '旋風加速'; }
    else if (id === 'north' && g.seatWind(s) === 3) { p = T.north; want = 'wind'; text = '鬼門風起'; }
    else if (id === 'harvest' && isLastHand(g)) { p = T.harvest; text = '豐收'; }
    else if (id === 'ghost' && ab.ghostOn[s]) { p = T.ghost; text = '無聲靠近'; }
    else if (id === 'seal' && ab.sealing[s] != null) { p = T.seal; text = '趁封印借到對手的氣'; }
  }
  if (p && g.rng() < rate(g, s, p)) {
    const c = countsOf(g.hands[s]);
    let pred = null;
    if (want === 'useful') {
      const u = usefulKinds(g, s);
      // 已聽牌時，直接自摸的加成減半（嶺上與惡待本來就是為了這一刻）
      if (u.sh > 0 || id === 'rinshan' || id === 'badwait' || g.rng() < 0.5) pred = (x) => u.set.has(kindOf(x));
    } else if (want === 'fourth') {
      const pon = new Set(g.melds[s].filter((m) => m.type === 'pon').map((m) => m.kind));
      pred = (x) => c[kindOf(x)] === 3 || pon.has(kindOf(x));
    } else if (want === 'dora') pred = (x) => isDoraId(g, x);
    else pred = (x) => kindOf(x) >= 27 && kindOf(x) <= 30 && c[kindOf(x)] > 0 && c[kindOf(x)] < 3;
    if (pred && pull(g, arr, pred)) {
      ab.energy[s]--;
      cast(g, s, id, text, true);
      return;
    }
  }
  if (rinshan || active(g, s, 'logic')) return;
  for (const h of ALL) {
    if (h === s || !active(g, h, 'moon') || ab.energy[h] <= 0) continue;
    if (g.rng() >= rate(g, h, T.moonBlock)) continue;
    const u = usefulKinds(g, s);
    if (u.sh !== 1 || !u.set.has(kindOf(arr[0]))) continue;
    if (pull(g, arr, (x) => !u.set.has(kindOf(x)))) { ab.energy[h]--; cast(g, h, 'moon', '潮水擋住了對手'); }
    return;
  }
}

// 摸牌後：預知者看到之後兩張（再過 4 張、8 張）
export function afterDraw(g, s) {
  const ab = g.ab;
  if (!ab || ab.ids[s] !== 'seer') return;
  ab.known[s] = active(g, s, 'seer') ? [g.live[3], g.live[7]].filter((x) => x !== undefined) : [];
}

export function onHandStart(g) {
  const ab = g.ab;
  if (!ab) return;
  ab.known = [[], [], [], []];
  ab.sealed = [false, false, false, false];
  ab.sealing = [null, null, null, null];
  ab.ghostOn = [false, false, false, false];
  ab.hidRiichi = [false, false, false, false];
  for (const s of ALL) {
    const id = ab.ids[s];
    if (!id) continue;
    ab.energy[s] = AB[id].energy;
    if (id === 'dora' && ab.doraOff[s] > 0) ab.doraOff[s]--;
    if (id === 'north' && g.seatWind(s) === 3) {
      let n = 0;
      for (const k of [27, 30]) if (g.rng() < rate(g, s, 1) * T.northStart / CAP) n += give(g, s, k, 2);
      if (n) fx(g, ALL, 'north', `${g.nameOf(s)} 位於北家，鬼門之風吹起`, s, { big: true });
    }
    if (id === 'harvest' && isLastHand(g) && !ab.reaped[s]) {
      ab.reaped[s] = true;
      let n = 0;
      const want = {};
      for (const k of ab.planted[s].slice(-6)) want[k] = Math.min(3, (want[k] || 0) + 1);
      for (const k in want) n += give(g, s, Number(k), want[k]);
      if (n) fx(g, ALL, 'harvest', `${g.nameOf(s)} 迎來秋收，種下的牌回到手中`, s, { big: true });
    }
  }
}

// 起手補到 n 張某種牌（從牌山換，換掉手上最孤立的牌）
function give(g, s, k, n) {
  const h = g.hands[s];
  let got = 0;
  while (h.filter((x) => kindOf(x) === k).length < n) {
    const j = g.live.findIndex((x) => kindOf(x) === k);
    if (j < 0) break;
    const c = countsOf(h);
    let worst = -1, ws = 99;
    h.forEach((x, i) => {
      const q = kindOf(x);
      if (q === k || (g.ab.ids[s] === 'north' && (q === 27 || q === 30)) || (g.ab.ids[s] === 'harvest' && g.ab.planted[s].includes(q))) return;
      let v = (c[q] - 1) * 3;
      if (q < 27) for (const d of [-2, -1, 1, 2]) if (q + d >= 0 && Math.floor((q + d) / 9) === Math.floor(q / 9) && c[q + d]) v += Math.abs(d) === 1 ? 2 : 1;
      if (v < ws) { ws = v; worst = i; }
    });
    if (worst < 0) break;
    [h[worst], g.live[j]] = [g.live[j], h[worst]];
    got++;
  }
  return got;
}

export function onDiscard(g, s, id) {
  const ab = g.ab;
  if (!ab) return;
  if (ab.ids[s] === 'dora' && !g.riichi[s] && isDoraId(g, id) && !ab.doraOff[s]) {
    ab.doraOff[s] = 2; // 本局剩餘時間＋下一局（下一局開始時減 1、再下一局歸零）
    fx(g, ALL, 'dora', `${g.nameOf(s)} 捨棄了寶牌，力量暫時離去`, s);
  }
  if (ab.ids[s] === 'harvest' && g.discards[s].length === 1 && !isLastHand(g)) {
    ab.planted[s].push(kindOf(id));
    fx(g, [s], 'harvest', `種下 ${kindName(kindOf(id))}`);
  }
  if (active(g, s, 'ghost') && !ab.ghostOn[s] && g.discards[s].length >= 5 && g.melds[s].every((m) => m.type === 'ankan')) {
    ab.ghostOn[s] = true;
    fx(g, [s], 'ghost', '存在感消失了');
  }
}

// 有人鳴牌或開槓：預知作廢；自己鳴牌會現形
export function onCall(g, s, open) {
  const ab = g.ab;
  if (!ab) return;
  ab.known = [[], [], [], []];
  if (open && ab.ghostOn[s]) { ab.ghostOn[s] = false; fx(g, ALL, 'ghost', `${g.nameOf(s)} 的身影浮現了`, s); }
}

export function onHandEnd(g, winner) {
  const ab = g.ab;
  if (!ab) return;
  ab.known = [[], [], [], []];
  if (winner == null) return;
  for (const s of ALL) {
    if (ab.ids[s] !== 'streak') continue;
    ab.streak[s] = s === winner ? (ab.streak[s] + 1) % 4 : 0;
  }
}

// 和牌最低翻數（只有連勝旋風會提高）
export const minHan = (g, s) => (g.ab && g.ab.ids[s] === 'streak' ? 1 + g.ab.streak[s] : 1);

// ---------- 封印 ----------
export function sealTargets(g, s) {
  if (!active(g, s, 'seal') || g.ab.sealLeft[s] <= 0 || g.ab.sealing[s] != null) return [];
  return ALL.filter((i) => i !== s && g.ab.ids[i] && g.ab.ids[i] !== 'logic' && !g.ab.sealed[i]);
}
export function doSeal(g, s, target) {
  if (!sealTargets(g, s).includes(target)) return false;
  const ab = g.ab;
  ab.sealLeft[s]--;
  ab.sealing[s] = target;
  ab.sealed[target] = true;
  ab.known[target] = [];
  fx(g, ALL, 'seal', `${g.nameOf(s)} 封印了 ${g.nameOf(target)} 的「${AB[ab.ids[target]].name}」`, s, { big: true });
  return true;
}

// ---------- 視角（薄影） ----------
export function hiddenFrom(g, viewer, s) {
  return !!g.ab && viewer !== s && g.ab.ghostOn[s] && active(g, s, 'ghost') && !active(g, viewer, 'logic')
    && g.phase !== 'end' && g.phase !== 'over';
}
export function seenRiichi(g, viewer, s) {
  return !!g.riichi[s] && !(g.ab && g.ab.hidRiichi[s] && hiddenFrom(g, viewer, s));
}
export function seenDiscards(g, viewer, s) {
  const list = g.discards[s];
  if (!hiddenFrom(g, viewer, s)) return list;
  return list.map((d, i) => (i < 5 || d.called || (g.lastDiscard && g.lastDiscard.id === d.id) ? { ...d, riichi: d.riichi && !g.ab.hidRiichi[s] } : { id: -1, riichi: false, called: false }));
}

export function abView(g, s) {
  const ab = g.ab;
  if (!ab) return null;
  return {
    seats: ALL.map((i) => ({
      id: ab.ids[i], energy: ab.energy[i], sealed: ab.sealed[i],
      off: ab.ids[i] === 'dora' && ab.doraOff[i] > 0,
      streak: ab.ids[i] === 'streak' ? ab.streak[i] : 0,
      sealLeft: ab.ids[i] === 'seal' ? ab.sealLeft[i] : undefined,
    })),
    fx: ab.fx[s],
    known: ab.known[s],
    planted: ab.ids[s] === 'harvest' ? ab.planted[s] : [],
    ghostOn: ab.ghostOn[s] && active(g, s, 'ghost'),
    hidRiichi: ab.hidRiichi[s],
    targets: g.phase === 'play' && g.turn === s ? sealTargets(g, s) : [],
    minHan: minHan(g, s),
  };
}

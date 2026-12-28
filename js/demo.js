// 極限畫面展示：網址加 ?demo=1，用假資料把最擠的狀況排出來，檢查版面
const T = (k, c = 1) => k * 4 + c; // 種類 → 實體牌 id（c=0 的五是赤五）
const M = (n) => n - 1, P = (n) => 8 + n, S = (n) => 17 + n;
const E = 27, SO = 28, W = 29, N = 30, HAKU = 31, HATSU = 32, CHUN = 33;
const LONG = ['超長名字測試玩家ＡＢ', '十二個字的名字到底多長呢', 'ＷＷＷＷＷＷＷＷＷＷＷＷ', '測'];

function river(seed, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = (seed * 7 + i * 5) % 34;
    out.push({ id: T(k, (i + seed) % 4), riichi: i === 6, called: i % 9 === 4 });
  }
  return out;
}

// 四組槓（暗槓、大明槓、加槓、大明槓）：最寬的副露組合
function fourKans(owner, base) {
  const from = (owner + 3) % 4;
  return [
    { type: 'ankan', tiles: [T(base, 0), T(base, 1), T(base, 2), T(base, 3)], from: owner },
    { type: 'minkan', tiles: [T(base + 1, 0), T(base + 1, 1), T(base + 1, 2), T(base + 1, 3)], from: (owner + 2) % 4, called: T(base + 1, 3) },
    { type: 'kakan', tiles: [T(base + 2, 0), T(base + 2, 1), T(base + 2, 2), T(base + 2, 3)], from, called: T(base + 2, 2) },
    { type: 'minkan', tiles: [T(base + 3, 0), T(base + 3, 1), T(base + 3, 2), T(base + 3, 3)], from: (owner + 1) % 4, called: T(base + 3, 3) },
  ];
}

function baseView() {
  const seats = [0, 1, 2, 3].map((i) => ({
    handCount: 1, melds: fourKans(i, [M(1), P(1), S(1), M(5)][i]), discards: river(i + 1, 24), riichi: true, wind: i,
  }));
  return {
    you: 0, phase: 'play', turn: 0, dealer: 0, roundLabel: '南4局 12本場', honba: 12, sticks: 7, live: 0,
    dora: [T(E), T(P(9)), T(S(5), 0), T(CHUN), T(M(9))],
    points: [123400, -25300, 8000, -6100],
    seats, hand: [T(HAKU)], drew: T(HAKU, 2), lastDiscard: { id: seats[3].discards[23].id, from: 3 },
    lastAct: null, log: ['極限畫面展示'], play: null, claim: null, result: null,
    ab: {
      seats: [{ id: 'seal', energy: 1, sealLeft: 3 }, { id: 'streak', energy: 2, streak: 3 }, { id: 'dora', energy: 4, off: true }, { id: 'ghost', energy: 1, sealed: true }],
      fx: [{ seq: 1, id: 'seal', seat: 0, text: '超長名字測試玩家ＡＢ 封印了 十二個字的名字到底多長呢 的「一巡先見」' }],
      known: [], planted: [], ghostOn: false, hidRiichi: false, targets: [1, 2, 3], minHan: 1,
    },
  };
}
const room = { voices: ['metan', 'sora', 'zunda', 'metan2'], names: LONG, kinds: ['local', 'remote', 'bot', 'remote'], autos: [false, false, false, true], rounds: 2 };
const extra = (o = {}) => ({ auto: false, spectate: true, isHost: true, cfg: { open: false, speed: 'mid', think: true }, aiLog: [], ...o });

const longYaku = [
  ['立直', 1], ['一發', 1], ['門前清自摸和', 1], ['平和', 1], ['斷么九', 1], ['一盃口', 1], ['三色同順', 2],
  ['海底摸月', 1], ['寶牌', 4, 1], ['赤寶牌', 3, 1], ['裏寶牌', 4, 1],
].map(([name, han, dora]) => ({ name, han, dora: !!dora }));

const SCENES = {
  '牌桌全滿（四家各 4 槓、河 24 張）': () => {
    const v = baseView();
    v.play = { discard: [v.hand[0], v.drew], tsumo: null, riichi: [], ankan: [], kakan: [] };
    return { v };
  },
  '自己手牌 13 張＋摸牌＋按鈕全開': () => {
    const v = baseView();
    v.seats[0].melds = [];
    v.hand = [T(M(1)), T(M(1), 2), T(M(1), 3), T(M(5), 0), T(P(2)), T(P(2), 2), T(P(2), 3), T(S(9)), T(S(9), 2), T(S(9), 3), T(E), T(E, 2), T(E, 3)];
    v.drew = T(M(1), 0);
    v.seats[0].melds = [];
    v.play = { discard: [...v.hand, v.drew], tsumo: { label: '累計役滿', han: 13 }, riichi: [M(1), P(2), S(9), E], ankan: [M(1)], kakan: [] };
    v.seats[0].melds = [{ type: 'pon', tiles: [T(CHUN, 0), T(CHUN, 1), T(CHUN, 2)], from: 3, called: T(CHUN, 2) }];
    v.play.kakan = [CHUN]; v.play.ankan = [M(1), P(2), S(9)];
    return { v };
  },
  '鳴牌按鈕全開（榮和＋碰＋槓＋三種吃）': () => {
    const v = baseView();
    v.seats[0].melds = [];
    v.hand = [T(M(1)), T(M(2)), T(M(3)), T(M(3), 2), T(M(4)), T(M(4), 2), T(M(4), 3), T(M(5)), T(M(6)), T(P(5)), T(P(5), 2), T(S(7)), T(S(8))];
    v.drew = null; v.turn = 3;
    v.claim = { opts: { ron: { label: '跳滿', han: 6 }, pon: true, kan: true, chi: [[T(M(2)), T(M(3))], [T(M(3)), T(M(5))], [T(M(5)), T(M(6))]] }, id: T(M(4), 0), from: 3, kind: 'discard' };
    v.phase = 'claim';
    return { v };
  },
  '聽牌提示（聽 9 種＋振聽）': () => {
    const v = baseView();
    v.seats[0].melds = [];
    v.hand = [T(M(1)), T(M(1), 2), T(M(1), 3), T(M(2)), T(M(3)), T(M(4)), T(M(5)), T(M(6)), T(M(7)), T(M(8)), T(M(9)), T(M(9), 2), T(M(9), 3)];
    v.drew = null; v.turn = 2;
    v.waits = [0, 1, 2, 3, 4, 5, 6, 7, 8]; v.furiten = true;
    return { v };
  },
  '結算：役一大串（累計役滿）': () => {
    const v = baseView();
    v.phase = 'end';
    v.seats.forEach((s) => { s.hand = [T(HAKU)]; });
    v.seats[1].melds = fourKans(1, P(1));
    v.result = {
      type: 'win', winner: 1, from: null, tsumo: true, winId: T(HAKU), yaku: longYaku, han: 20, fu: 30, yakuman: 0,
      label: '累計役滿', delta: [-16300, 52900, -8300, -8300], ura: [T(N), T(W), T(SO), T(E), T(HATSU)], matchEnd: false,
    };
    return { v };
  },
  '結算：多倍役滿': () => {
    const v = baseView();
    v.phase = 'end';
    const h = [T(E), T(E, 2), T(E, 3), T(SO), T(SO, 2), T(SO, 3), T(W), T(W, 2), T(W, 3), T(N), T(N, 2), T(N, 3), T(HAKU)];
    v.seats.forEach((s) => { s.hand = h; s.melds = []; });
    v.result = {
      type: 'win', winner: 2, from: 1, tsumo: false, winId: T(HAKU, 2),
      yaku: [{ name: '大四喜', yakuman: 2 }, { name: '字一色', yakuman: 1 }, { name: '四暗刻', yakuman: 1 }, { name: '天和', yakuman: 1 }],
      han: 0, fu: 0, yakuman: 5, label: '5倍役滿', delta: [0, -160000, 160000, 0], ura: null, matchEnd: true,
    };
    return { v };
  },
  '流局：四家聽牌全攤開': () => {
    const v = baseView();
    v.phase = 'end';
    v.seats.forEach((s, i) => { s.hand = [T(HAKU)]; s.melds = fourKans(i, [M(1), P(1), S(1), M(5)][i]); });
    v.result = { type: 'draw', tenpai: [true, true, true, true], delta: [0, 0, 0, 0], renchan: true };
    return { v };
  },
  '終局排名': () => {
    const v = baseView();
    v.phase = 'over';
    v.result = { type: 'draw', tenpai: [false, false, false, false], delta: [0, 0, 0, 0], matchEnd: true, ranking: [0, 2, 3, 1] };
    return { v };
  },
  '一般副露＋整圈牌山＋封印': () => {
    const v = baseView();
    v.live = 62; v.dora = [T(E)]; v.honba = 0; v.sticks = 0;
    v.seats.forEach((s, i) => {
      const k = fourKans(i, [M(1), P(1), S(1), M(5)][i]);
      s.melds = i === 0 ? [] : [k[1], { type: 'pon', tiles: k[2].tiles.slice(0, 3), from: (i + 3) % 4, called: k[2].tiles[2] }].slice(0, i === 1 ? 1 : 2);
      s.handCount = 13 - s.melds.length * 3; s.riichi = false; s.discards = river(i + 1, 5);
    });
    v.hand = [T(M(1)), T(M(2)), T(M(3)), T(M(3), 2), T(M(4)), T(M(4), 2), T(M(4), 3), T(M(5)), T(M(6)), T(P(5)), T(P(5), 2), T(S(7)), T(S(8))];
    v.drew = T(S(9)); v.play = { discard: [...v.hand, v.drew], tsumo: null, riichi: [], ankan: [], kakan: [] };
    v.lastDiscard = null; v.ab.fx = [];
    return { v };
  },
  'AI 思考面板塞滿': () => {
    const v = baseView();
    v.play = null; v.turn = 1;
    const aiLog = [];
    for (let i = 0; i < 14; i++) {
      aiLog.push({
        seq: i, seat: i % 4, name: LONG[i % 4], round: '南4局 12本場',
        why: '十二個字的名字到底多長呢、超長名字測試玩家ＡＢ 立直，自己還 3 向聽 → 棄和防守，打字牌(已見3張) 發（和 二萬 進張一樣，先丟么九字牌）',
        hand: [T(M(1)), T(M(2)), T(M(3)), T(P(4)), T(P(5)), T(P(6)), T(S(7)), T(S(8)), T(S(9)), T(E), T(E, 2), T(HAKU), T(HATSU), T(CHUN)],
        cands: [E, HAKU, HATSU, CHUN, M(1)].map((k, j) => ({ k, sh: 3, uk: 120 - j })),
      });
    }
    return { v, extra: { aiLog } };
  },
};

export function startDemo(onMessage) {
  const names = Object.keys(SCENES);
  const bar = document.createElement('div');
  bar.className = 'demobar';
  bar.innerHTML = `<select id="demoSel">${names.map((n, i) => `<option value="${i}">${i + 1}. ${n}</option>`).join('')}</select><button id="demoNext">下一個 ▶</button>`;
  document.body.appendChild(bar);
  const sel = bar.querySelector('#demoSel');
  const show = (i) => {
    sel.value = String(i);
    const r = SCENES[names[i]]();
    onMessage({ t: 'view', v: r.v, room, timeLeft: 9000, extra: extra(r.extra) });
  };
  sel.onchange = () => show(Number(sel.value));
  bar.querySelector('#demoNext').onclick = () => show((Number(sel.value) + 1) % names.length);
  const start = Number(new URLSearchParams(location.search).get('scene') || 1) - 1;
  show(Math.max(0, Math.min(names.length - 1, start)));
  return names.length;
}

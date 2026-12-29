// 立直麻將對局引擎（由房主端執行，純邏輯、可在 node 測試）
import { shuffled, kindOf, isRed, sortIds, countsOf, doraFromIndicator, kindName, WIND_NAMES } from './tiles.js';
import { agari, isAgariShape, waitsOf, payments } from './rules.js';
import * as abi from './abilities.js';

export class Game {
  constructor(opts = {}) {
    this.rng = opts.rng || Math.random;
    this.rounds = opts.rounds || 1; // 1 = 東風戰, 2 = 半莊戰
    this.points = [25000, 25000, 25000, 25000];
    this.roundWind = 0;
    this.dealer = 0;
    this.startDealer = 0;
    this.honba = 0;
    this.sticks = 0;
    this.handNo = 0;
    this.phase = 'idle';
    this.seq = 0;
    this.lastAct = null;
    this.log = [];
    this.names = opts.names || null;
    this.ab = opts.abilities ? abi.initAb(opts.abilities) : null; // null = 一般模式
  }

  seatWind(s) { return (s - this.dealer + 4) % 4; }
  roundLabel() {
    return `${WIND_NAMES[this.roundWind]}${(this.dealer - this.startDealer + 4) % 4 + 1}局` + (this.honba ? ` ${this.honba}本場` : '');
  }
  _say(seat, text, logText) {
    this.seq++;
    this.lastAct = { seat, text, seq: this.seq };
    if (logText) this._log(logText);
  }
  _log(t) {
    this.log.push(t);
    if (this.log.length > 30) this.log.shift();
  }

  startHand() {
    this.handNo++;
    const w = shuffled(this.rng);
    this.dead = { ind: w.slice(0, 5), ura: w.slice(5, 10), rinshan: w.slice(10, 14) };
    this.live = w.slice(14);
    this.doraCount = 1;
    this.hands = [[], [], [], []];
    this.melds = [[], [], [], []];
    this.discards = [[], [], [], []];
    this.riichi = [0, 0, 0, 0];
    this.ippatsu = [false, false, false, false];
    this.riichiFuriten = [false, false, false, false];
    this.tempFuriten = [false, false, false, false];
    this.firstGo = [true, true, true, true];
    this.discNo = 0;
    this.anyCall = false;
    this.kanCount = 0;
    this.pendingRiichi = null;
    this.claim = null;
    this.result = null;
    this.justDrew = null;
    this.afterCall = false;
    this.kuikae = [];
    this.rinshanFlag = false;
    this.lastDiscard = null;
    this.log = [];
    for (let r = 0; r < 13; r++) for (let i = 0; i < 4; i++) this.hands[(this.dealer + i) % 4].push(this.live.shift());
    abi.onHandStart(this);
    for (let i = 0; i < 4; i++) this.hands[i] = sortIds(this.hands[i]);
    this._log(`── ${this.roundLabel()} 開始 ──`);
    this._draw(this.dealer, false);
  }

  doraKinds() { return this.dead.ind.slice(0, this.doraCount).map((id) => doraFromIndicator(kindOf(id))); }
  uraKinds() { return this.dead.ura.slice(0, this.doraCount).map((id) => doraFromIndicator(kindOf(id))); }

  _draw(s, rinshan) {
    if (!rinshan && this.live.length === 0) { this._ryuukyoku(); return; }
    abi.beforeDraw(this, s, rinshan);
    let id;
    if (rinshan) {
      id = this.dead.rinshan.shift();
      this.live.pop(); // 王牌維持 14 張
    } else id = this.live.shift();
    this.tempFuriten[s] = false; // 同巡振聽在自己摸牌時解除（立直振聽另計）
    this.hands[s].push(id);
    this.justDrew = id;
    this.turn = s;
    this.phase = 'play';
    this.rinshanFlag = rinshan;
    this.afterCall = false;
    this.kuikae = [];
    abi.afterDraw(this, s);
  }

  // 去掉某張後的手牌種類
  _kinds(s) { return this.hands[s].map(kindOf); }

  _agariFor(s, winKind, tsumo, extra = {}) {
    const handIds = this.hands[s].slice();
    if (!tsumo) handIds.push(extra.ronId);
    const allIds = handIds.slice();
    for (const m of this.melds[s]) allIds.push(...m.tiles);
    const allKinds = allIds.map(kindOf);
    const countK = (list) => list.reduce((a, d) => a + allKinds.filter((k) => k === d).length, 0);
    const ctx = {
      hand: handIds.map(kindOf),
      melds: this.melds[s].map((m) => ({ type: m.type, kind: m.kind })),
      winTile: winKind,
      tsumo,
      seatWind: this.seatWind(s),
      roundWind: this.roundWind,
      riichi: this.riichi[s],
      ippatsu: this.ippatsu[s],
      haitei: tsumo && this.live.length === 0 && !this.rinshanFlag,
      houtei: !tsumo && this.live.length === 0 && !extra.chankan,
      rinshan: tsumo && this.rinshanFlag,
      chankan: !!extra.chankan,
      tenhou: tsumo && s === this.dealer && this.firstGo[s] && !this.anyCall,
      chiihou: tsumo && s !== this.dealer && this.firstGo[s] && !this.anyCall,
      dora: countK(this.doraKinds()),
      ura: this.riichi[s] && !extra.noUra ? countK(this.uraKinds()) : 0,
      aka: allIds.filter(isRed).length,
    };
    return agari(ctx);
  }

  // 能不能和的預先判斷：不含裏寶牌（避免按鈕洩漏裏寶牌），並檢查最低翻數
  _canWin(s, winKind, tsumo, extra = {}) {
    const r = this._agariFor(s, winKind, tsumo, { ...extra, noUra: true });
    return r && (r.yakuman || r.han >= abi.minHan(this, s)) ? { han: r.han, fu: r.fu, label: r.label, yakuman: r.yakuman } : null;
  }

  _waits(s) { return waitsOf(countsOf(this.hands[s]), this.melds[s].length); }

  _discardFuriten(s) {
    const w = this._waits(s);
    const mine = new Set(this.discards[s].map((d) => kindOf(d.id)));
    return w.some((k) => mine.has(k));
  }

  playOptions(s) {
    if (this.phase !== 'play' || this.turn !== s) return null;
    const h = this.hands[s];
    const c = countsOf(h);
    const mc = this.melds[s].length;
    const o = { discard: [], tsumo: null, riichi: [], ankan: [], kakan: [] };
    if (this.riichi[s]) o.discard = [this.justDrew];
    else {
      o.discard = h.filter((id) => !this.kuikae.includes(kindOf(id)));
      if (!o.discard.length) o.discard = h.slice();
    }
    if (!this.afterCall && this.justDrew != null) {
      o.tsumo = this._canWin(s, kindOf(this.justDrew), true);
    }
    const menzen = this.melds[s].every((m) => m.type === 'ankan');
    if (!this.afterCall && !this.riichi[s] && menzen && this.points[s] >= 1000 && this.live.length >= 4) {
      const seen = new Set();
      for (const id of h) {
        const k = kindOf(id);
        if (seen.has(k)) continue;
        seen.add(k);
        c[k]--;
        if (waitsOf(c, mc).length) o.riichi.push(k);
        c[k]++;
      }
    }
    const canKan = !this.afterCall && this.kanCount < 4 && this.live.length > 0;
    if (canKan) {
      for (let k = 0; k < 34; k++) {
        if (c[k] !== 4) continue;
        if (this.riichi[s]) {
          if (kindOf(this.justDrew) !== k) continue;
          const before = c.slice(); before[kindOf(this.justDrew)]--;
          const after = c.slice(); after[k] = 0;
          const w1 = waitsOf(before, mc).join(','), w2 = waitsOf(after, mc + 1).join(',');
          if (w1 !== w2) continue;
        }
        o.ankan.push(k);
      }
      if (!this.riichi[s]) for (const m of this.melds[s]) if (m.type === 'pon' && c[m.kind] > 0) o.kakan.push(m.kind);
    }
    return o;
  }

  claimOptions(s) {
    if (this.phase !== 'claim' || !this.claim) return null;
    if (!this.claim.opts[s] || this.claim.resp[s] !== undefined) return null;
    return this.claim.opts[s];
  }

  act(s, a) {
    if (!a || typeof a.type !== 'string') return false;
    if (this.phase === 'play' && this.turn === s) return this._actPlay(s, a);
    if (this.phase === 'claim' && this.claimOptions(s)) return this._actClaim(s, a);
    return false;
  }

  _removeKind(s, k, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      // 優先拿非赤牌，赤牌也一樣計入寶牌
      let idx = this.hands[s].findIndex((id) => kindOf(id) === k && !isRed(id));
      if (idx < 0) idx = this.hands[s].findIndex((id) => kindOf(id) === k);
      out.push(this.hands[s].splice(idx, 1)[0]);
    }
    return out;
  }

  _revealDora() { if (this.doraCount < 5) this.doraCount++; }

  _actPlay(s, a) {
    const o = this.playOptions(s);
    if (a.type === 'seal') return !!this.ab && abi.doSeal(this, s, a.target);
    if (a.type === 'discard') {
      if (!o.discard.includes(a.id)) return false;
      const k = kindOf(a.id);
      if (a.riichi && !o.riichi.includes(k)) return false;
      this.hands[s].splice(this.hands[s].indexOf(a.id), 1);
      this.hands[s] = sortIds(this.hands[s]);
      if (this.riichi[s]) this.ippatsu[s] = false;
      this.discards[s].push({ id: a.id, riichi: !!a.riichi, called: false, n: ++this.discNo }); // n＝這一局的第幾張捨牌
      if (a.riichi) {
        this.pendingRiichi = { seat: s, double: this.firstGo[s] && !this.anyCall };
        if (this.ab && this.ab.ghostOn[s] && !this.ab.sealed[s]) this.ab.hidRiichi[s] = true; // 薄影：不宣告
        else this._say(s, '立直', `${this.nameOf(s)} 立直`);
      }
      this.firstGo[s] = false;
      this.justDrew = null;
      this.afterCall = false;
      this.kuikae = [];
      this.lastDiscard = { id: a.id, from: s };
      abi.onDiscard(this, s, a.id);
      this._openClaims(a.id, s, 'discard');
      return true;
    }
    if (a.type === 'tsumo') {
      if (!o.tsumo) return false;
      this._win(s, { tsumo: true, id: this.justDrew });
      return true;
    }
    if (a.type === 'ankan') {
      if (!o.ankan.includes(a.kind)) return false;
      const tiles = this._removeKind(s, a.kind, 4);
      this.melds[s].push({ type: 'ankan', kind: a.kind, tiles, from: s });
      this._afterKan(s, '暗槓');
      return true;
    }
    if (a.type === 'kakan') {
      if (!o.kakan.includes(a.kind)) return false;
      const id = this.hands[s].find((x) => kindOf(x) === a.kind);
      this._say(s, '加槓');
      this._openClaims(id, s, 'chankan');
      return true;
    }
    return false;
  }

  _afterKan(s, text) {
    this.kanCount++;
    this.anyCall = true;
    this.ippatsu = [false, false, false, false];
    abi.onCall(this, s, text !== '暗槓');
    this._revealDora();
    this._say(s, '槓', `${this.nameOf(s)} ${text}`);
    this._draw(s, true);
  }

  _doKakan(s, k) {
    const id = this._removeKind(s, k, 1)[0];
    const m = this.melds[s].find((x) => x.type === 'pon' && x.kind === k);
    m.type = 'kakan';
    m.tiles.push(id);
    this._afterKan(s, '加槓');
  }

  _openClaims(id, from, kind) {
    const k = kindOf(id);
    const opts = {};
    const shapeWin = [];
    for (let i = 1; i < 4; i++) {
      const s = (from + i) % 4;
      const c = countsOf(this.hands[s]);
      const o = {};
      c[k]++;
      const shape = isAgariShape(c, this.melds[s].length);
      c[k]--;
      if (shape) {
        shapeWin.push(s);
        const furiten = this.tempFuriten[s] || this.riichiFuriten[s] || this._discardFuriten(s);
        if (!furiten) {
          const r = this._canWin(s, k, false, { ronId: id, chankan: kind === 'chankan' });
          if (r) o.ron = r;
        }
      }
      if (kind === 'discard' && this.live.length > 0 && !this.riichi[s]) {
        if (c[k] >= 2) o.pon = true;
        if (c[k] >= 3 && this.kanCount < 4) o.kan = true;
        if (i === 1 && k < 27) {
          const chi = [];
          const r = k % 9;
          const pick = (kk) => this.hands[s].find((x) => kindOf(x) === kk);
          const combos = [];
          if (r >= 2) combos.push([k - 2, k - 1]);
          if (r >= 1 && r <= 7) combos.push([k - 1, k + 1]);
          if (r <= 6) combos.push([k + 1, k + 2]);
          for (const [a, b] of combos) if (c[a] && c[b]) chi.push([pick(a), pick(b)]);
          if (chi.length) o.chi = chi;
        }
      }
      if (Object.keys(o).length) opts[s] = o;
    }
    this.claim = { id, k, from, kind, opts, resp: {}, shapeWin };
    if (!Object.keys(opts).length) { this._noClaim(); return; }
    this.phase = 'claim';
  }

  _applyFuriten(except) {
    for (const s of this.claim.shapeWin) {
      if (s === except) continue;
      if (this.riichi[s]) this.riichiFuriten[s] = true;
      else this.tempFuriten[s] = true;
    }
  }

  _confirmRiichi() {
    const p = this.pendingRiichi;
    if (!p) return;
    this.pendingRiichi = null;
    this.riichi[p.seat] = p.double ? 2 : 1;
    this.ippatsu[p.seat] = true;
    this.points[p.seat] -= 1000;
    this.sticks++;
  }

  _noClaim() {
    const cl = this.claim;
    this._applyFuriten(-1);
    this.claim = null;
    if (cl.kind === 'discard') {
      this._confirmRiichi();
      this._draw((cl.from + 1) % 4, false);
    } else {
      this._doKakan(cl.from, cl.k);
    }
  }

  _actClaim(s, a) {
    const o = this.claim.opts[s];
    if (a.type === 'pass') this.claim.resp[s] = a;
    else if (a.type === 'ron' && o.ron) this.claim.resp[s] = a;
    else if (a.type === 'pon' && o.pon) this.claim.resp[s] = a;
    else if (a.type === 'kan' && o.kan) this.claim.resp[s] = a;
    else if (a.type === 'chi' && o.chi && Array.isArray(a.ids)) {
      const m = o.chi.find((p) => p[0] === a.ids[0] && p[1] === a.ids[1]);
      if (!m) return false;
      this.claim.resp[s] = { type: 'chi', ids: m };
    } else return false;
    this._resolveClaim();
    return true;
  }

  _resolveClaim() {
    const cl = this.claim;
    const order = [1, 2, 3].map((i) => (cl.from + i) % 4);
    for (const s of order) {
      if (!cl.opts[s]?.ron) continue;
      const r = cl.resp[s];
      if (r === undefined) return;
      if (r.type === 'ron') {
        this._win(s, { tsumo: false, id: cl.id, from: cl.from, chankan: cl.kind === 'chankan' });
        return;
      }
    }
    for (const s of order) {
      const o = cl.opts[s];
      if (!o || !(o.pon || o.kan)) continue;
      const r = cl.resp[s];
      if (r === undefined) return;
      if (r.type === 'pon' || r.type === 'kan') { this._call(s, r); return; }
    }
    const s1 = order[0];
    if (cl.opts[s1]?.chi) {
      const r = cl.resp[s1];
      if (r === undefined) return;
      if (r.type === 'chi') { this._call(s1, r); return; }
    }
    this._noClaim();
  }

  _call(s, r) {
    const cl = this.claim;
    this._applyFuriten(s);
    this._confirmRiichi();
    this.claim = null;
    this.anyCall = true;
    this.ippatsu = [false, false, false, false];
    abi.onCall(this, s, true);
    const disc = this.discards[cl.from];
    disc[disc.length - 1].called = true;
    const k = cl.k;
    this.justDrew = null;
    if (r.type === 'pon') {
      const tiles = this._removeKind(s, k, 2);
      tiles.push(cl.id);
      this.melds[s].push({ type: 'pon', kind: k, tiles, from: cl.from, called: cl.id });
      this._say(s, '碰', `${this.nameOf(s)} 碰 ${kindName(k)}`);
      this.turn = s; this.phase = 'play'; this.afterCall = true; this.kuikae = [k];
    } else if (r.type === 'kan') {
      const tiles = this._removeKind(s, k, 3);
      tiles.push(cl.id);
      this.melds[s].push({ type: 'minkan', kind: k, tiles, from: cl.from, called: cl.id });
      this._afterKan(s, '大明槓');
    } else {
      for (const id of r.ids) this.hands[s].splice(this.hands[s].indexOf(id), 1);
      const tiles = [cl.id, ...r.ids];
      const kinds = tiles.map(kindOf).sort((a, b) => a - b);
      const lo = kinds[0];
      this.melds[s].push({ type: 'chi', kind: lo, tiles, from: cl.from, called: cl.id });
      const kk = [k];
      if (k === lo && lo % 9 <= 5) kk.push(lo + 3);
      if (k === lo + 2 && lo % 9 >= 1) kk.push(lo - 1);
      this._say(s, '吃', `${this.nameOf(s)} 吃 ${kindName(k)}`);
      this.turn = s; this.phase = 'play'; this.afterCall = true; this.kuikae = kk;
    }
  }

  _win(s, info) {
    const k = kindOf(info.id);
    const res = this._agariFor(s, k, info.tsumo, { ronId: info.id, chankan: info.chankan });
    if (!res) throw new Error('win without yaku');
    if (!info.tsumo) {
      if (info.chankan) this.hands[info.from].splice(this.hands[info.from].indexOf(info.id), 1);
      else {
        const d = this.discards[info.from];
        d[d.length - 1].called = true;
      }
      this.pendingRiichi = null; // 立直宣言牌被榮和：立直不成立
    }
    const isDealer = s === this.dealer;
    const p = payments(res.basic, isDealer, info.tsumo);
    const delta = [0, 0, 0, 0];
    if (info.tsumo) {
      for (let i = 0; i < 4; i++) {
        if (i === s) continue;
        const amt = (isDealer ? p.all : i === this.dealer ? p.dealer : p.other) + 100 * this.honba;
        delta[i] -= amt; delta[s] += amt;
      }
    } else {
      const amt = p.ron + 300 * this.honba;
      delta[info.from] -= amt; delta[s] += amt;
    }
    delta[s] += this.sticks * 1000;
    this.sticks = 0;
    for (let i = 0; i < 4; i++) this.points[i] += delta[i];
    this._say(s, info.tsumo ? '自摸' : '榮和', `${this.nameOf(s)} ${info.tsumo ? '自摸' : '榮和'} ${res.label || res.han + '翻' + res.fu + '符'}`);
    this.phase = 'end';
    this.turn = s;
    this.result = {
      type: 'win', winner: s, from: info.tsumo ? null : info.from, tsumo: info.tsumo, winId: info.id,
      chankan: !!info.chankan,
      yaku: res.yaku, han: res.han, fu: res.fu, yakuman: res.yakuman, label: res.label, delta,
      pay: p, honba: this.honba,
      ura: this.riichi[s] ? this.dead.ura.slice(0, this.doraCount) : null,
      renchan: isDealer,
    };
    abi.onHandEnd(this, s);
    this._finishHand();
  }

  _ryuukyoku() {
    const tenpai = [0, 1, 2, 3].map((s) => this._waits(s).length > 0);
    const n = tenpai.filter(Boolean).length;
    const delta = [0, 0, 0, 0];
    if (n > 0 && n < 4) for (let i = 0; i < 4; i++) delta[i] = tenpai[i] ? 3000 / n : -3000 / (4 - n);
    for (let i = 0; i < 4; i++) this.points[i] += delta[i];
    this.phase = 'end';
    this.result = { type: 'draw', tenpai, delta, renchan: tenpai[this.dealer] };
    this._say(null, '流局', '流局');
    abi.onHandEnd(this, null);
    this._finishHand();
  }

  _finishHand() {
    const r = this.result;
    // 預先算出下一局，判斷是否終局
    let dealer = this.dealer, roundWind = this.roundWind;
    if (!r.renchan) {
      dealer = (dealer + 1) % 4;
      if (dealer === this.startDealer) roundWind++;
    }
    r.matchEnd = roundWind >= this.rounds || this.points.some((p) => p < 0);
    if (r.matchEnd) {
      // 供託給第一名
      if (this.sticks) {
        const top = this.ranking()[0];
        this.points[top] += this.sticks * 1000;
        this.sticks = 0;
      }
      r.ranking = this.ranking();
    }
  }

  ranking() {
    // 同分時起家順位優先
    return [0, 1, 2, 3].sort((a, b) => this.points[b] - this.points[a] || ((a - this.startDealer + 4) % 4) - ((b - this.startDealer + 4) % 4));
  }

  nextHand() {
    if (this.phase !== 'end') return false;
    const r = this.result;
    if (r.matchEnd) { this.phase = 'over'; return true; }
    if (r.type === 'draw' || r.renchan) this.honba++;
    else this.honba = 0;
    if (!r.renchan) {
      this.dealer = (this.dealer + 1) % 4;
      if (this.dealer === this.startDealer) this.roundWind++;
    }
    this.startHand();
    return true;
  }

  nameOf(s) { return this.names ? this.names[s] : `P${s + 1}`; }

  viewFor(s) {
    const reveal = this.phase === 'end' || this.phase === 'over';
    const seats = [0, 1, 2, 3].map((i) => ({
      handCount: this.hands[i].length,
      hand: reveal || i === s ? null : undefined,
      melds: this.melds[i].map((m) => ({ type: m.type, tiles: m.tiles, from: m.from, called: m.called })),
      discards: abi.seenDiscards(this, s, i),
      riichi: abi.seenRiichi(this, s, i),
      wind: this.seatWind(i),
    }));
    // 攤牌照一般規則：和牌只亮贏家，流局只亮聽牌的人，其餘蓋著（資料也不送出）
    const r = this.result;
    if (reveal && r) seats.forEach((x, i) => {
      if (i === s || (r.type === 'win' ? r.winner === i : r.tenpai[i])) x.hand = sortIds(this.hands[i]);
    });
    let hand = sortIds(this.hands[s]);
    let drew = null;
    if (this.phase === 'play' && this.turn === s && this.justDrew != null && !reveal) {
      drew = this.justDrew;
      hand.splice(hand.indexOf(drew), 1);
    }
    // 沒被發現的立直：別人看到的點數與供託也維持原樣
    const secret = [0, 1, 2, 3].filter((i) => this.riichi[i] && !abi.seenRiichi(this, s, i));
    const v = {
      you: s,
      phase: this.phase,
      turn: this.turn,
      dealer: this.dealer,
      roundLabel: this.roundLabel(),
      lastHand: this.roundWind === this.rounds - 1 && (this.dealer - this.startDealer + 4) % 4 === 3,
      honba: this.honba,
      sticks: this.sticks - secret.length,
      live: this.live.length,
      dora: this.dead.ind.slice(0, this.doraCount),
      points: this.points.map((p, i) => p + (secret.includes(i) ? 1000 : 0)),
      seats,
      hand,
      drew,
      lastDiscard: this.lastDiscard,
      lastAct: this.lastAct,
      log: this.log.slice(-8),
      play: this.playOptions(s),
      claim: null,
      result: this.result,
      ab: abi.abView(this, s),
    };
    const co = this.claimOptions(s);
    if (co) v.claim = { opts: co, id: this.claim.id, from: this.claim.from, kind: this.claim.kind };
    if (this.phase === 'claim' && this.claim) v.claimTile = { id: this.claim.id, from: this.claim.from };
    // 聽牌提示（非自己回合時的 13 張）
    if (this.hands[s].length % 3 === 1) {
      v.waits = this._waits(s);
      v.furiten = v.waits.length > 0 && (this.tempFuriten[s] || this.riichiFuriten[s] || this._discardFuriten(s));
    }
    return v;
  }
}

// 房主端的房間控制：座位、電腦代打、計時、把各家視角送出去
import { Game } from './engine.js';
import { botThink } from './bot.js';
import { AB, active, randomAbilities } from './abilities.js';

const BOT_NAMES = ['小林', '小鳥', '小狐'];
const PLAY_MS = 45000;
const CLAIM_MS = 15000;
const VOICE_IDS = ['metan', 'sora', 'zunda', 'metan2'];
const SPEED = { slow: 1400, mid: 650, fast: 180 };

export class Room {
  constructor({ hostName, rounds, abilities = false, prefs = null }) {
    this.rounds = rounds;
    this.abilities = !!abilities; // 異能模式
    // seat: { name, kind: 'local'|'remote'|'bot', key, deliver, wasHuman }
    this.seats = [{ name: hostName, kind: 'local', key: 'local', deliver: null, ...this._prefs(prefs) }, null, null, null];
    this.game = null;
    this.timer = null;
    this.deadline = 0;
    this.claimRef = null;
    this.aiLog = [];
    this.aiSeq = 0;
    this.cfg = { open: false, speed: 'mid', think: true };
  }

  // 只有一位真人時（單人或只剩自己），才允許明牌與看 AI 思考，避免連線對局作弊
  spectateOK() { return this.humans().length <= 1; }
  isAuto(s) { const x = this.seats[s]; return x.kind === 'bot' || !!x.auto; }
  botDelay() { return SPEED[this.cfg.speed] || 650; }

  _think(s) {
    const g = this.game;
    const r = botThink(g, s);
    if (!r) return null;
    const ent = { seq: ++this.aiSeq, seat: s, name: this.seats[s].name, why: r.why, round: g.roundLabel() };
    if (r.cands) ent.cands = r.cands.slice(0, 5).map((x) => ({ k: x.k, sh: x.sh, uk: x.uk, safe: x.safe }));
    if (g.phase === 'play') ent.hand = g.hands[s].slice();
    this.aiLog.push(ent);
    if (this.aiLog.length > 40) this.aiLog.shift();
    return r.a;
  }

  // 玩家送來的偏好：pick = 想用的異能（null 為隨機）、voice = 配音
  _prefs(p) {
    p = p || {};
    return { pick: Object.hasOwn(AB, p.ability) ? p.ability : null, voice: VOICE_IDS.includes(p.voice) ? p.voice : null };
  }
  // 開局時分配：玩家選的優先，其餘隨機且盡量不重複
  _assign() {
    const pool = randomAbilities(Math.random, this.seats.map((s) => s.pick).filter(Boolean));
    const used = this.seats.map((s) => s.voice);
    const spare = VOICE_IDS.filter((v) => !used.includes(v));
    for (const s of this.seats) {
      s.ability = this.abilities ? s.pick || pool.shift() : null;
      if (!s.voice) s.voice = spare.shift() || 'metan';
    }
  }

  setLocalDeliver(fn) { this.seats[0].deliver = fn; }
  humans() { return this.seats.filter((s) => s && s.kind !== 'bot'); }
  seatOfKey(key) { return this.seats.findIndex((s) => s && s.key === key && s.kind !== 'bot'); }

  join(name, key, deliver, prefs) {
    name = String(name || '玩家').slice(0, 12);
    let idx = -1;
    if (!this.game) {
      if (this.seats.some((s) => s && s.kind !== 'bot' && s.name === name)) name = name + '2';
      idx = this.seats.findIndex((s) => !s);
    } else {
      // 對局中：接手同名斷線座位 > 任意電腦座位
      // 同名玩家重新整理／換裝置：直接接手（舊連線之後關閉時找不到 key，不影響）
      idx = this.seats.findIndex((s) => s.kind === 'remote' && s.name === name);
      if (idx >= 0) {
        const old = this.seats[idx];
        this.seats[idx] = { ...old, kind: 'bot', wasHuman: name };
      }
      if (idx < 0) idx = this.seats.findIndex((s) => s.kind === 'bot' && s.wasHuman === name);
      if (idx < 0) idx = this.seats.findIndex((s) => s.kind === 'bot');
    }
    if (idx < 0) return { ok: false, reason: '房間已滿' };
    const prev = this.seats[idx];
    const p = this._prefs(prefs);
    this.seats[idx] = { name, kind: 'remote', key, deliver, ...p, voice: p.voice || (prev && prev.voice) || null, ability: prev ? prev.ability : null };
    if (this.game) {
      this.game.names[idx] = name;
      this.game._log(`${name} ${prev && prev.wasHuman === name ? '重新連線' : '加入，接手 ' + prev.name}`);
    }
    return { ok: true, seat: idx };
  }

  leave(key) {
    const idx = this.seatOfKey(key);
    if (idx < 0) return;
    const s = this.seats[idx];
    if (!this.game) { this.seats[idx] = null; this.update(); return; }
    this.seats[idx] = { ...s, auto: false, kind: 'bot', wasHuman: s.name, key: null, deliver: null };
    this.game._log(`${s.name} 斷線，由電腦代打`);
    this.update();
  }

  start() {
    let b = 0;
    for (let i = 0; i < 4; i++) if (!this.seats[i]) this.seats[i] = { name: BOT_NAMES[b++], kind: 'bot' };
    this._assign();
    this.game = new Game({ rounds: this.rounds, names: this.seats.map((s) => s.name), abilities: this.abilities ? this.seats.map((s) => s.ability) : null });
    this.game.startHand();
    this.update();
  }

  restart() {
    // 同一批座位再開一場
    this.game = null;
    this.start();
  }

  action(seat, a) {
    if (seat < 0) return;
    // 等待中或終局後都能改異能與配音，下一場生效
    if (a && a.type === 'pref') {
      Object.assign(this.seats[seat], this._prefs(a));
      if (!this.game) this.update();
      return;
    }
    if (!this.game) return;
    if (a && a.type === 'auto') {
      this.seats[seat].auto = !!a.on;
      this.game._log(`${this.seats[seat].name} ${a.on ? '開啟' : '關閉'}託管`);
      this.update();
      return;
    }
    if (a && a.type === 'cfg') {
      if (seat !== 0) return;
      if (typeof a.open === 'boolean') this.cfg.open = a.open;
      if (SPEED[a.speed]) this.cfg.speed = a.speed;
      if (typeof a.think === 'boolean') this.cfg.think = a.think;
      this.update();
      return;
    }
    if (a && a.type === 'next') {
      if (seat === 0) { this.game.nextHand(); this.update(); }
      return;
    }
    if (a && a.type === 'restart') {
      if (seat === 0 && this.game.phase === 'over') this.restart();
      return;
    }
    if (this.game.act(seat, a)) this.update();
  }

  lobbyMsg() {
    return { t: 'lobby', seats: this.seats.map((s) => (s ? { name: s.name, kind: s.kind, pick: s.pick } : null)), rounds: this.rounds, abilities: this.abilities };
  }

  update() {
    clearTimeout(this.timer);
    this.timer = null;
    const g = this.game;
    if (!g) {
      const m = this.lobbyMsg();
      for (const s of this.seats) if (s && s.deliver) s.deliver(m);
      return;
    }
    const multiHuman = this.humans().length > 1;
    let delay = null, fire = null;
    this.deadline = 0;
    if (g.phase === 'play') {
      const s = g.turn, seat = this.seats[s];
      const o = g.playOptions(s);
      if (this.isAuto(s)) { delay = this.botDelay(); fire = () => this.botMove(s); }
      else if (g.riichi[s] && !o.tsumo && !o.ankan.length) {
        delay = 700; fire = () => this.action(s, { type: 'discard', id: g.justDrew });
      } else if (multiHuman) {
        delay = PLAY_MS; this.deadline = Date.now() + PLAY_MS;
        fire = () => this.action(s, o.tsumo ? { type: 'tsumo' } : { type: 'discard', id: g.justDrew ?? o.discard[o.discard.length - 1] });
      }
      this.claimRef = null;
    } else if (g.phase === 'claim') {
      const pending = [0, 1, 2, 3].filter((s) => g.claimOptions(s));
      const bots = pending.filter((s) => this.isAuto(s));
      if (this.claimRef !== g.claim) { this.claimRef = g.claim; this.claimDeadline = Date.now() + CLAIM_MS; }
      if (bots.length) {
        delay = Math.round(this.botDelay() * 0.55);
        fire = () => {
          for (const s of bots) {
            if (g.phase !== 'claim' || !g.claimOptions(s)) continue;
            g.act(s, this._think(s) || { type: 'pass' });
          }
          this.update();
        };
      } else if (pending.length && multiHuman) {
        this.deadline = this.claimDeadline;
        delay = Math.max(0, this.claimDeadline - Date.now());
        fire = () => {
          for (const s of pending) if (g.phase === 'claim' && g.claimOptions(s)) g.act(s, { type: 'pass' });
          this.update();
        };
      }
    } else if (g.phase === 'end' && this.seats[0].auto) {
      // 房主託管：自動進下一局
      delay = 3500; fire = () => { if (this.game.phase === 'end') { this.game.nextHand(); this.update(); } };
    }
    if (fire) this.timer = setTimeout(fire, delay);
    this.broadcast();
  }

  botMove(s) {
    const g = this.game;
    const a = this._think(s);
    if (a && g.act(s, a)) this.update();
    else console.warn('bot stuck', s, a);
  }

  roomInfo() {
    return {
      names: this.seats.map((s) => s.name),
      kinds: this.seats.map((s) => s.kind),
      voices: this.seats.map((s) => s.voice),
      autos: this.seats.map((s) => !!s.auto),
      rounds: this.rounds,
    };
  }

  broadcast() {
    const info = this.roomInfo();
    const left = this.deadline ? Math.max(0, this.deadline - Date.now()) : 0;
    this.seats.forEach((s, i) => {
      if (!s || !s.deliver || s.kind === 'bot') return;
      const v = this.game.viewFor(i);
      const spec = this.spectateOK();
      if (spec && this.cfg.open) v.seats.forEach((x, j) => { if (j !== i && !x.hand) x.hand = this.game.hands[j].slice().sort((a, b) => a - b); });
      const extra = {
        auto: !!s.auto,
        spectate: spec,
        cfg: this.cfg,
        isHost: i === 0,
        // 看 AI 思考：單人時全部電腦；連線時只看自己託管的那家
        aiLog: (spec && this.cfg.think ? this.aiLog : this.aiLog.filter((e) => e.seat === i)).slice(-14),
      };
      // 牌理至上：輪到自己時提示最有效率的捨牌
      const g = this.game;
      if (active(g, i, 'logic') && g.phase === 'play' && g.turn === i && !g.riichi[i]) {
        const r = botThink(g, i);
        if (r && r.cands) extra.hint = r.cands.slice(0, 3).map((x) => ({ k: x.k, sh: x.sh, uk: x.uk }));
      }
      s.deliver({ t: 'view', v, room: info, timeLeft: left, extra });
    });
  }
}

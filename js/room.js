// 房主端的房間控制：座位、電腦代打、計時、把各家視角送出去
import { Game } from './engine.js';
import { botAct } from './bot.js';

const BOT_NAMES = ['小林', '小鳥', '小狐'];
const PLAY_MS = 45000;
const CLAIM_MS = 15000;

export class Room {
  constructor({ hostName, rounds }) {
    this.rounds = rounds;
    // seat: { name, kind: 'local'|'remote'|'bot', key, deliver, wasHuman }
    this.seats = [{ name: hostName, kind: 'local', key: 'local', deliver: null }, null, null, null];
    this.game = null;
    this.timer = null;
    this.deadline = 0;
    this.claimRef = null;
  }

  setLocalDeliver(fn) { this.seats[0].deliver = fn; }
  humans() { return this.seats.filter((s) => s && s.kind !== 'bot'); }
  seatOfKey(key) { return this.seats.findIndex((s) => s && s.key === key && s.kind !== 'bot'); }

  join(name, key, deliver) {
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
    this.seats[idx] = { name, kind: 'remote', key, deliver };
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
    this.seats[idx] = { name: s.name, kind: 'bot', wasHuman: s.name, key: null, deliver: null };
    this.game._log(`${s.name} 斷線，由電腦代打`);
    this.update();
  }

  start() {
    let b = 0;
    for (let i = 0; i < 4; i++) if (!this.seats[i]) this.seats[i] = { name: BOT_NAMES[b++], kind: 'bot' };
    this.game = new Game({ rounds: this.rounds });
    this.game.names = this.seats.map((s) => s.name);
    this.game.startHand();
    this.update();
  }

  restart() {
    // 同一批座位再開一場
    this.game = null;
    this.start();
  }

  action(seat, a) {
    if (!this.game || seat < 0) return;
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
    return { t: 'lobby', seats: this.seats.map((s) => (s ? { name: s.name, kind: s.kind } : null)), rounds: this.rounds };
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
      if (seat.kind === 'bot') { delay = 650; fire = () => this.botMove(s); }
      else if (g.riichi[s] && !o.tsumo && !o.ankan.length) {
        delay = 700; fire = () => this.action(s, { type: 'discard', id: g.justDrew });
      } else if (multiHuman) {
        delay = PLAY_MS; this.deadline = Date.now() + PLAY_MS;
        fire = () => this.action(s, o.tsumo ? { type: 'tsumo' } : { type: 'discard', id: g.justDrew ?? o.discard[o.discard.length - 1] });
      }
      this.claimRef = null;
    } else if (g.phase === 'claim') {
      const pending = [0, 1, 2, 3].filter((s) => g.claimOptions(s));
      const bots = pending.filter((s) => this.seats[s].kind === 'bot');
      if (this.claimRef !== g.claim) { this.claimRef = g.claim; this.claimDeadline = Date.now() + CLAIM_MS; }
      if (bots.length) {
        delay = 350;
        fire = () => {
          for (const s of bots) {
            if (g.phase !== 'claim' || !g.claimOptions(s)) continue;
            g.act(s, botAct(g, s) || { type: 'pass' });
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
    }
    if (fire) this.timer = setTimeout(fire, delay);
    this.broadcast();
  }

  botMove(s) {
    const g = this.game;
    const a = botAct(g, s);
    if (a && g.act(s, a)) this.update();
    else console.warn('bot stuck', s, a);
  }

  roomInfo() {
    return {
      names: this.seats.map((s) => s.name),
      kinds: this.seats.map((s) => s.kind),
      rounds: this.rounds,
    };
  }

  broadcast() {
    const info = this.roomInfo();
    const left = this.deadline ? Math.max(0, this.deadline - Date.now()) : 0;
    this.seats.forEach((s, i) => {
      if (!s || !s.deliver || s.kind === 'bot') return;
      s.deliver({ t: 'view', v: this.game.viewFor(i), room: info, timeLeft: left });
    });
  }
}

// Sons du jeu (Freesound, voir assets/sfx/CREDITS.md).
// Chaque événement a plusieurs propositions dans assets/sfx/catalogue.json ;
// le choix fait sur sons.html est gardé dans localStorage ('dnr-sfx2'), sinon DEFAULTS.
// Un choix peut être : un id, 0 (aucun son) ou une liste d'ids (tirés au hasard à chaque fois).
import { DEFAULTS } from './sfx_defaults.js';
// Version en un seul fichier (outils/construire-jeu.js) : les sons y sont intégrés, sous leur chemin.
const fichier = (u) => (window.ORLOG_FICHIERS && window.ORLOG_FICHIERS[u]) || u;
export { DEFAULTS };
// volume de base de chaque événement
const GAIN = {
  dice_roll: 0.5, dice_hit: 0.55, keep: 0.6, coin: 0.28, favor: 0.12, summon: 0.35, axe_helmet: 0.7,
  axe_stone: 0.7, arrow_shot: 0.6, arrow_shield: 0.7, stone_break: 0.5, grab: 0.6, thunder: 0.8,
  heal: 0.6, smoke: 0.25, win: 0.7, lose: 0.7, round: 0.6, click: 0.5, ambience: 0.1,
};
// sons à varier (hauteur aléatoire) pour éviter l'effet mitraillette
const VARY = new Set(['dice_hit', 'keep', 'coin', 'summon', 'axe_helmet', 'axe_stone', 'arrow_shot', 'arrow_shield', 'stone_break', 'smoke', 'click', 'grab']);

const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };

class Sfx {
  constructor(base = 'orlog/sfx/') {
    this.actif = false;   // l'ambiance ne joue que pendant une partie de ce jeu
    this.base = base; this.buf = {}; this.last = {}; this.ctx = null;
    this.muted = ls('dnr-mute') === '1';
    this.music = ls('dnr-music') !== '0';
    let pick = {}; try { pick = JSON.parse(ls('dnr-sfx2') || '{}') || {}; } catch (e) {}
    this.pick = { ...DEFAULTS, ...pick };
    this.cat = fetch(fichier(base + 'catalogue.json')).then(r => r.json()).catch(() => ({}));
    // les navigateurs n'autorisent l'audio qu'après un geste de l'utilisateur
    const unlock = () => { if (!this.actif) return; this._ctx(); if (this.ctx.state === 'suspended') this.ctx.resume(); this._startAmb(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(e => window.addEventListener(e, unlock, { passive: true }));
  }
  _ctx() {
    if (this.ctx) return this.ctx;
    const C = window.AudioContext || window.webkitAudioContext;
    this.ctx = new C();
    this.out = this.ctx.createGain(); this.out.gain.value = this.muted ? 0 : 1; this.out.connect(this.ctx.destination);
    Object.entries(this.pick).forEach(([n, v]) => n !== 'ambience' && [].concat(v).forEach(id => this._loadId(id)));
    return this.ctx;
  }
  _load(name) {
    let id = this.pick[name];
    if (Array.isArray(id)) id = id[Math.floor(Math.random() * id.length)];
    if (!id) return Promise.resolve(null);
    return this._loadId(id);
  }
  _loadId(id) {
    if (!id) return Promise.resolve(null);
    const key = id + '';
    if (!this.buf[key]) this.buf[key] = fetch(fichier(this.base + id + '.mp3')).then(r => r.arrayBuffer())
      .then(a => new Promise((ok, ko) => this.ctx.decodeAudioData(a, ok, ko))).catch(() => null);
    return this.buf[key];
  }
  /** Joue un son. vol : multiplicateur (0..1+), delay en ms, rate : vitesse de lecture. */
  async play(name, { vol = 1, delay = 0, rate = 1, gap = 40 } = {}) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    if (now - (this.last[name] || 0) < gap) return;     // anti-rafale
    this.last[name] = now;
    const b = await this._load(name); if (!b) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = b;
    src.playbackRate.value = rate * (VARY.has(name) ? 0.9 + Math.random() * 0.2 : 1);
    g.gain.value = Math.min(1.5, (GAIN[name] ?? 0.6) * vol);
    src.connect(g).connect(this.out);
    src.start(this.ctx.currentTime + delay / 1000);
  }
  async _startAmb() {
    if (this.amb || !this.actif || !this.music || this.muted || !this.pick.ambience) return;
    this.amb = 'loading';
    const b = await this._load('ambience');
    if (!b || !this.actif || !this.music || this.muted) { this.amb = null; return; }
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = b; src.loop = true;
    g.gain.setValueAtTime(0, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(GAIN.ambience, this.ctx.currentTime + 3);
    src.connect(g).connect(this.out); src.start();
    this.amb = { src, g };
  }
  _stopAmb() { if (this.amb && this.amb.src) { const { src, g } = this.amb, t = this.ctx.currentTime; g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.4); src.stop(t + 0.45); } this.amb = null; }
  /** Le jeu est à l'écran (ou ne l'est plus) : ambiance de fond lancée ou coupée. */
  activer(on) {
    this.actif = !!on;
    if (!on) { if (this.amb && this.amb !== 'loading') this._stopAmb(); this.amb = null; return; }
    this._ctx(); if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this._startAmb();
  }
  /** Ambiance de fond seule (les bruitages restent). */
  setMusic(on) {
    this.music = !!on; ls('dnr-music', on ? '1' : '0');
    if (!on) this._stopAmb(); else if (this.ctx) this._startAmb();
  }
  setMuted(m) {
    this.muted = !!m; ls('dnr-mute', m ? '1' : '0');
    if (this.out) this.out.gain.value = m ? 0 : 1;
    if (m) this._stopAmb(); else if (this.ctx) this._startAmb();
  }
}

export const SFX = new Sfx();

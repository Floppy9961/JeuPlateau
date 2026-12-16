// Dés des Neuf Royaumes, sur la table du château : dés gravés (modèles Blender), deux bols en bois,
// vraie physique (cannon-es). Un dé qui ne repose pas entièrement à plat sur le fond du bol part en fumée et est relancé.
// La scène, la caméra et le rendu sont ceux de la table de Cités rivales (Table3D, three.js r128) : tout ce jeu est
// rangé dans un groupe (this.root) réduit à l'échelle de la table et posé sur la nappe ; la physique travaille
// dans le repère de ce groupe (le dessus de la table y est le plan y = 0).
import * as CANNON from './lib/cannon-es.js';

const THREE = window.THREE;
// three.js r128 n'a pas encore removeFromParent
if (!THREE.Object3D.prototype.removeFromParent) {
  THREE.Object3D.prototype.removeFromParent = function () { if (this.parent) this.parent.remove(this); return this; };
}
// Couleur donnée en valeurs linéaires (réglages d'origine, faits pour three r170) -> rendu de la table (sans conversion)
const lin = (r, g, b) => new THREE.Color(r, g, b).convertLinearToSRGB();

const BASE = 'orlog/';
// Version en un seul fichier (outils/construire-jeu.js) : les modèles y sont intégrés, sous leur chemin.
const fichier = (u) => (window.ORLOG_FICHIERS && window.ORLOG_FICHIERS[u]) || u;
// Direction locale (repère glTF) de chaque face du dé, dans l'ordre DIE_FACES du jeu
const FACE_DIR = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map(a => new THREE.Vector3(...a));
// « Haut » du symbole sur chaque face (pour aligner les dés gardés, symbole lisible)
const ICON_UP = [[0, 0, -1], [0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]].map(a => new THREE.Vector3(...a));

export const ECHELLE = 0.49;          // tout le jeu, réduit pour tenir sur la nappe de la table
const BS = 0.95;                      // échelle radiale du bol (BOWL_SCALE dans build_models.py)
// jetons divins : rangée horizontale entre la réserve de pièces et le bol (x du 1er jeton, pas, z du centre, échelle)
const GOD_X = 6.5, GOD_DX = 0.97, GOD_Z = 5.4, GOD_S = 1.38;
export const BOWL_Z = 8.9;
const ROW_Z = 1.6, FLOOR_Y = 0.25, HALF = 0.5;
const FLOOR_R = 3.36 * BS;            // rayon du fond plat
const FLAT_COS = Math.cos(THREE.MathUtils.degToRad(3));   // tolérance « à plat »
const GRAVITY = -42;
const easeIO = k => k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
const easeOut = k => 1 - (1 - k) ** 3;
const easeBack = k => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
// Objets 3D des combats (props_hd.glb) : taille dans le monde de la plus grande dimension (un dé = 1)
const PROP = {
  // roll : couchage pour que la caméra (presque à la verticale) voie le profil ; pitch : inclinaison vers le haut
  axe: { n: 'Obj_axe', size: 2.4, roll: Math.PI / 2 },
  helmet: { n: 'Obj_helmet', size: 1.2, pitch: -0.7 },
  arrow: { n: 'Obj_arrow', size: 2.1, roll: Math.PI / 4, pitch: -0.3 },
  shield: { n: 'Obj_shield', size: 1.25, pitch: -1.05 },
  hand: { n: 'Obj_hand', size: 1.6, pitch: 0.15 },
};
// Tapis de feutrine de chaque joueur (repère du jeu, joueur 0 côté +z ; le joueur 1 en miroir) :
// rangée des dés gardés avec pièces et galets, carré sous le bol, bande des jetons divins.
const TAPIS_J = [
// (les franges débordent d'environ 0,3 : les écarts d'un tapis à l'autre en tiennent compte)
  { nom: 'rangee', x0: -5.8, x1: 6.2, z0: 0.55, z1: 3.15, axe: 'x' },
  { nom: 'bol', x0: -4.85, x1: 4.85, z0: 4.2, z1: 13.75, axe: 'z' },
  { nom: 'dieux', x0: -9.25, x1: -5.85, z0: 4.15, z1: 6.6, axe: 'z' },
];
const COULEURS_TAPIS = [
  { rangee: '#1e3452', bol: '#1f3b4e', dieux: '#2b1a10' },
  { rangee: '#4c1f25', bol: '#4a2a22', dieux: '#2b1a10' },
];

// Environnement de reflets des métaux (RoomEnvironment de three r128, sans module)
function roomEnvironment() {
  const sc = new THREE.Scene(), geo = new THREE.BoxGeometry(); geo.deleteAttribute('uv');
  const roomMat = new THREE.MeshStandardMaterial({ side: THREE.BackSide }), boxMat = new THREE.MeshStandardMaterial();
  const L = new THREE.PointLight(0xffffff, 5.0, 28, 2); L.position.set(0.418, 16.199, 0.3); sc.add(L);
  const box = (m, p, r, s) => { const o = new THREE.Mesh(geo, m); o.position.set(...p); o.rotation.set(0, r, 0); o.scale.set(...s); sc.add(o); };
  box(roomMat, [-0.757, 13.219, 0.717], 0, [31.713, 28.305, 28.591]);
  box(boxMat, [-10.906, 2.009, 1.846], -0.195, [2.328, 7.905, 4.651]);
  box(boxMat, [-5.607, -0.754, -0.758], 0.994, [1.970, 1.534, 3.955]);
  box(boxMat, [6.167, 0.857, 7.803], 0.561, [3.927, 6.285, 3.687]);
  box(boxMat, [-2.017, 0.018, 6.124], 0.333, [2.002, 4.566, 2.064]);
  box(boxMat, [2.291, -0.756, -2.621], -0.286, [1.546, 1.552, 1.496]);
  box(boxMat, [-2.193, -0.369, -5.547], 0.516, [3.875, 3.487, 2.986]);
  const area = (i) => { const m = new THREE.MeshBasicMaterial(); m.color.setScalar(i); return m; };
  box(area(50), [-16.116, 14.37, 8.208], 0, [0.1, 2.428, 2.739]);
  box(area(50), [-16.109, 18.021, -8.207], 0, [0.1, 2.425, 2.751]);
  box(area(17), [14.904, 12.198, -1.832], 0, [0.15, 4.265, 6.331]);
  box(area(43), [-0.462, 8.89, 14.52], 0, [4.38, 5.441, 0.088]);
  box(area(20), [3.235, 11.486, -12.541], 0, [2.5, 2.0, 0.1]);
  box(area(100), [0, 20, 0], 0, [1.0, 0.1, 1.0]);
  return sc;
}

// Les textures des modèles sont lues telles quelles (la table rend sans conversion de couleurs).
function texturesBrutes(root, aniso) {
  root.traverse(m => {
    if (!m.isMesh) return;
    for (const mt of [].concat(m.material)) for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap']) {
      const t = mt[k]; if (!t) continue;
      if (k === 'map' || k === 'emissiveMap') t.encoding = THREE.LinearEncoding;
      t.anisotropy = aniso; t.needsUpdate = true;
    }
  });
}

const chargeur = () => new THREE.GLTFLoader();

export class Table {
  /** api : Table3D.externe (scène, caméra et rendu de la table du château). */
  constructor(api) {
    this.api = api;
    this.scene = api.scene(); this.camera = api.camera(); this.renderer = api.renderer();
    this.canvas = this.renderer.domElement;
    this.root = new THREE.Group(); this.root.scale.setScalar(ECHELLE);
    this.root.position.y = api.Y_TABLE + 0.08;
    this.root.visible = false;
    this.scene.add(this.root);
    this.dice = [[], []];            // [joueur][i] -> {root, mats, body, state, ...}
    this.tweens = []; this.puffs = []; this.anims = []; this.bits = []; this.shakeA = 0;
    this.fxBusy = 0; this.want = null; this.hulls = [];
    this.timeScale = 1; this.actif = false; this.cote = 0;
    this.onTap = null; this.onGodTap = null;
    this.sfx = () => {};             // branché par le jeu : this.sfx(nom, {vol, delay})
    this.rec = null; this.lecture = null;
    this.ready = this._init();
  }

  // ------------------------------------------------------------ initialisation
  async _init() {
    const r = this.renderer;
    // jetons des dieux : gros fichier, chargé en parallèle ; un échec n'empêche pas de jouer
    const godsP = chargeur().loadAsync(fichier(BASE + 'models/gods.glb')).catch(e => { console.warn('gods.glb', e); return null; });
    const gltf = await chargeur().loadAsync(fichier(BASE + 'models/scene.glb'));
    const byName = n => gltf.scene.getObjectByName(n);
    const aniso = r.capabilities.getMaxAnisotropy();
    texturesBrutes(gltf.scene, aniso);
    const prep = o => o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });

    // La table du modèle ne sert que sur téléphone (pas de salle autour)
    // (agrandie pour porter tous les tapis, et un peu abaissée : les tapis se posent dessus, sous les bols)
    const table = byName('Table'); prep(table); table.position.set(0, -0.15, 0); table.scale.multiply(new THREE.Vector3(1.29, 1, 1.12));
    table.visible = !!this.api.MOBILE;
    if (this.api.MOBILE) this.root.add(table);
    const bowlSrc = byName('Bowl'); prep(bowlSrc);
    this.bowls = [BOWL_Z, -BOWL_Z].map(z => { const b = bowlSrc.clone(); b.position.set(0, 0, z); b.rotation.y = Math.random() * 6; this.root.add(b); return b; });

    this._initPhysics();
    for (let p = 0; p < 2; p++) for (let i = 0; i < 6; i++) {
      const root = byName('Die_' + i).clone(true);
      root.position.set(0, -10, 0); root.rotation.set(0, 0, 0);
      const mats = [];
      root.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.material = m.material.clone(); mats.push(m.material); m.userData.die = [p, i]; } });
      // fond des gravures : bois patiné, assombri ici (et non dans la texture, qui baverait de loin)
      mats.forEach(m => { m.userData.baseColor = m.color.clone(); if (/_Grave/.test(m.name)) m.userData.baseColor.copy(lin(0.42, 0.36, 0.30)); });
      root.visible = false; this.root.add(root);
      const cross = this._crossSprite(); cross.visible = false; this.root.add(cross);
      this.dice[p][i] = { p, i, root, mats, body: null, state: 'hidden', sel: false, banned: false, cross, face: -1 };
    }
    this.smokeTex = this._smokeTexture(); this.sparkTex = this._sparkTexture();
    this.splGeo = new THREE.BoxGeometry(0.025, 0.018, 0.14);
    this.splMat = new THREE.MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.9 });
    await this._loadProps();
    if (this.want) this.syncTokens(this.want.hp, this.want.runes);
    this._initGods(await godsP);

    this._resize(); window.addEventListener('resize', () => this._resize());
    new ResizeObserver(() => this._resize()).observe(this.canvas);
    this._bindTap();
    this.acc = 0;
    // la boucle de rendu de la table appelle _frame à chaque image (et quand la page est cachée)
    Table3D.vr.chaqueImage((now, dt) => { if (this.actif) this._frame(now, dt / 1000); });
  }

  _initPhysics() {
    const w = this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, GRAVITY, 0) });
    w.broadphase = new CANNON.SAPBroadphase(w); w.allowSleep = true;
    w.solver.iterations = 14;
    this.mDie = new CANNON.Material('die'); this.mWood = new CANNON.Material('wood');
    w.addContactMaterial(new CANNON.ContactMaterial(this.mDie, this.mWood, { friction: 0.32, restitution: 0.32 }));
    w.addContactMaterial(new CANNON.ContactMaterial(this.mDie, this.mDie, { friction: 0.22, restitution: 0.25 }));
    const table = new CANNON.Body({ mass: 0, material: this.mWood, shape: new CANNON.Plane() });
    table.quaternion.setFromEuler(-Math.PI / 2, 0, 0); w.addBody(table);
    [BOWL_Z, -BOWL_Z].forEach(z => this._bowlCollider(z));
  }

  // Fond plat + paroi inclinée (anneau de boîtes) + rehausse invisible pour garder les dés dans le bol
  _bowlCollider(z) {
    const body = new CANNON.Body({ mass: 0, material: this.mWood });
    body.position.set(0, 0, z);
    body.addShape(new CANNON.Box(new CANNON.Vec3(4.7 * BS, 0.5, 4.7 * BS)), new CANNON.Vec3(0, FLOOR_Y - 0.5, 0));
    const a = [3.614 * BS, 0.428], b = [4.178 * BS, 1.316];             // paroi intérieure (profil Blender)
    const du = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...du); const u = [du[0] / L, du[1] / L];
    const n = [-u[1], u[0]];                                     // normale vers l'intérieur
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], T = 0.3, N = 32;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let k = 0; k < N; k++) {
      const th = (k / N) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const nW = new THREE.Vector3(n[0] * c, n[1], n[0] * s), uW = new THREE.Vector3(u[0] * c, u[1], u[0] * s);
      const tW = new THREE.Vector3().crossVectors(nW, uW);
      m.makeBasis(nW, uW, tW); q.setFromRotationMatrix(m);
      const cen = new CANNON.Vec3((mid[0] - n[0] * T) * c, mid[1] - n[1] * T, (mid[0] - n[0] * T) * s);
      body.addShape(new CANNON.Box(new CANNON.Vec3(T, L / 2 + 0.8, 0.5)), cen, new CANNON.Quaternion(q.x, q.y, q.z, q.w));
      // rehausse verticale invisible au-dessus de la lèvre
      const R = 4.35 * BS + T;
      m.makeRotationY(-th); q.setFromRotationMatrix(m);
      body.addShape(new CANNON.Box(new CANNON.Vec3(T, 3, 0.5)), new CANNON.Vec3(R * c, 4.3, R * s), new CANNON.Quaternion(q.x, q.y, q.z, q.w));
    }
    this.world.addBody(body);
  }

  // ------------------------------------------------------------ entrée et sortie de la table
  /** Le jeu prend la table : ses objets apparaissent, la caméra le cadre (cote : joueur assis devant). */
  async entrer(cote = 0) {
    await this.ready;
    this.cote = cote;
    this.bowls.forEach(b => { b.visible = false; });
    this.actif = true; this.root.visible = true;
    this.api.activer(true);
    this.api.asseoir(cote);
    this.focus = 0; this._resize();
  }

  /** Le jeu rend la table : tout disparaît, la caméra revient à Cités rivales. */
  sortir() {
    this.gen = (this.gen || 0) + 1;
    this.actif = false; this.root.visible = false;
    this.rec = null; this.lecture = null;
    if (this.tapis) { this.api.retirerTapis(this.tapis); this.tapis = null; }
    for (const d of this.dice.flat()) { this._dropBody(d); d.root.visible = false; d.state = 'hidden'; d.cross.visible = false; }
    if (this.fx) this.fx.clear();
    (this.coins || []).flat().forEach(c => c.removeFromParent()); this.coins = [[], []];
    (this.stones || []).flat().forEach(st => { st.alive = false; st.obj.visible = false; });
    for (const t of this.godTokens || []) t.obj.removeFromParent();
    this.godTokens = []; this.godsShown = null; this.wantGods = null; this.want = null;
    this.puffs.forEach(s => this.root.remove(s.sp)); this.puffs = [];
    this.tweens = []; this.anims = []; this.bits = []; this.fxBusy = 0;
    this.api.activer(false);
  }

  /**
   * Installation du plateau, en cascade : les tapis se déroulent, les bols tombent, puis les galets de vie,
   * les jetons des dieux et enfin les dés, qui roulent au fond de leur bol.
   */
  async installer(gods, hp = 15, couleurs = null) {
    await this.ready;
    // table nette : plus de pièces, de galets ni de jetons d'une partie précédente
    this.want = null;
    (this.coins || []).flat().forEach(c => c.removeFromParent()); this.coins = [[], []];
    this.stones.flat().forEach(st => { st.alive = false; st.obj.visible = false; });
    for (const t of this.godTokens || []) t.obj.removeFromParent();
    this.godTokens = []; this.godsShown = null;
    this.resetRound();
    const gen = this.gen;
    this.bowls.forEach(b => { b.visible = false; });
    // tapis : repère du jeu -> monde (échelle, et miroir pour le joueur d'en face)
    if (this.tapis) this.api.retirerTapis(this.tapis);
    // au-dessus de la nappe : son décalage de profondeur l'emporte sur un petit écart, surtout de loin
    const S = ECHELLE, y = this.api.Y_TABLE + 0.07;
    const defs = [];
    [0, 1].forEach(p => TAPIS_J.forEach(t => {
      const sg = p === 0 ? 1 : -1;
      const cx = (t.x0 + t.x1) / 2 * S * sg, cz = (t.z0 + t.z1) / 2 * S * sg;
      // le tapis se déroule depuis le côté du joueur (rangée) ou vers lui (bol, dieux)
      defs.push({ x: cx, z: cz, y, l: (t.x1 - t.x0) * S, p: (t.z1 - t.z0) * S, couleur: (couleurs && couleurs[p] && t.nom !== 'dieux') ? couleurs[p] : COULEURS_TAPIS[p][t.nom],
        axe: t.axe, sens: t.axe === 'x' ? sg * (t.nom === 'rangee' ? -1 : 1) : -sg });
    }));
    // ordre de la cascade : les deux rangées, les deux bols, les bandes des dieux
    const ordre = [0, 3, 1, 4, 2, 5].map(i => defs[i]);
    this.tapis = this.api.tapis(ordre);
    // la nappe et le grand tapis de Cités sont transparents : nos tapis se dessinent après eux
    this.tapis.forEach(t => { t.mesh.renderOrder = 3; });
    await this.api.deroulerTapis(this.tapis, 160);
    if (gen !== this.gen) return;

    // les bols tombent sur leur tapis
    await Promise.all(this.bowls.map((b, k) => this._fall(b, 9, 700, 250 * k, () => {
      this.sfx('bowl'); this._shake(0.05);
      this._smoke(new THREE.Vector3(b.position.x + 3.6, 0.15, b.position.z), 5, 0.8);
      this._smoke(new THREE.Vector3(b.position.x - 3.6, 0.15, b.position.z), 5, 0.8);
    })));
    if (gen !== this.gen) return;

    // galets de vie : une pluie de jade, colonne par colonne
    const pierres = [];
    for (let p = 0; p < 2; p++) {
      const L = this.stones[p];
      for (let k = 0; k < hp && k < L.length; k++) {
        const st = L[k]; st.alive = true; this._rollStone(st);
        const g = st.obj; g.visible = true; g.scale.setScalar(st.s);
        const ry = g.rotation.y, d = 40 * (st.col * 3 + st.row) + 90 * p;
        pierres.push(this._fall(g, 4.5 + Math.random() * 1.5, 420, d, () => this.sfx('pebble', { gap: 15 }),
          t => { g.rotation.set((1 - t) * 3, ry + (1 - t) * 2, (1 - t) * 1.5); }));
      }
    }
    this.want = { hp: [hp, hp], runes: [0, 0] };
    await Promise.all(pierres);
    if (gen !== this.gen) return;

    // jetons des dieux : ils tombent en tournoyant et brillent un instant en se posant
    this.wantGods = gods.map(l => l.slice());
    if (this.godSrc) this._placeGods();
    await Promise.all((this.godTokens || []).map((t, k) => {
      const ry = t.obj.rotation.y;
      return this._fall(t.obj, 6, 620, 140 * k, () => { this.sfx('token', { gap: 20 }); t.flash = 1; },
        u => { t.obj.rotation.set(0, ry + (1 - u) * Math.PI * 3, (1 - u) * Math.PI * 2); });
    }));
    if (gen !== this.gen) return;

    // les dés pleuvent dans les bols
    for (let p = 0; p < 2; p++) {
      const dice = this.dice[p];
      dice.forEach((d, j) => {
        this._dropBody(d);
        const zc = p === 0 ? BOWL_Z : -BOWL_Z, a = j / 6 * Math.PI * 2 + Math.random() * 0.5;
        const body = this._dieBody();
        body.position.set(Math.cos(a) * 1.6, 7 + j * 0.9 + p * 0.5, zc + Math.sin(a) * 1.6);
        body.velocity.set((Math.random() - 0.5) * 2, -4, (Math.random() - 0.5) * 2);
        body.angularVelocity.set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
        this.world.addBody(body); d.body = body;
        d.root.position.copy(body.position); d.root.quaternion.copy(body.quaternion);
        d.root.visible = true; d.state = 'bowl'; d.face = -1;
      });
    }
    this.sfx('dice_roll', { vol: 0.8 });
    await this._settle(this.dice.flat(), 3500);
    if (gen !== this.gen) return;
    this.dice.flat().forEach(d => { if (d.body) d.body.sleep(); });
  }

  /** Chute d'un objet sur sa place : il tombe de `h`, touche (onHit), rebondit à peine. spin(t) : rotation pendant la chute. */
  _fall(obj, h, dur, delay, onHit, spin) {
    const y = obj.position.y;
    obj.position.y = y + h; obj.visible = false;
    let touche = false;
    return this._anim(dur, t => {
      obj.visible = true;
      const k = 0.74;
      if (t < k) obj.position.y = y + h * (1 - (t / k) ** 2);
      else {
        if (!touche) { touche = true; onHit && onHit(); }
        obj.position.y = y + 0.1 * h / 6 * Math.sin(((t - k) / (1 - k)) * Math.PI);
      }
      if (spin) spin(Math.min(1, t / k));
    }, delay, true).then(() => { obj.position.y = y; if (spin) spin(1); });
  }

  // ------------------------------------------------------------ boucle
  _frame(now, dtIn) {
    const dt = Math.min(dtIn, 0.05);
    if (this.camera.aspect !== this._aspect) { this._aspect = this.camera.aspect; this._resize(); }
    this.world.step(1 / 120, dt * this.timeScale, 6);
    if (this.lecture) this._lire(dt * 1000);
    for (const row of this.dice) for (const d of row) {
      if (d.body) { d.root.position.copy(d.body.position); d.root.quaternion.copy(d.body.quaternion); }
      const pulse = d.sel ? 0.10 + 0.06 * Math.sin(now / 160) : 0;
      d.mats.forEach(m => {
        m.emissive.setRGB(pulse * 2.2, pulse * 1.6, pulse * 0.5);
        m.color.copy(m.userData.baseColor).multiplyScalar(d.banned ? 0.35 : 1);
      });
      if (d.cross.visible) d.cross.position.set(d.root.position.x, d.root.position.y + 0.9, d.root.position.z);
    }
    if (this.rec) this._enregistrer(now);
    this._godFrame(now, dt);
    this.tweens = this.tweens.filter(t => {
      const k = Math.min(1, (now - t.t0) / t.dur), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      t.obj.position.lerpVectors(t.p0, t.p1, e); t.obj.position.y += Math.sin(Math.PI * e) * t.arc;
      t.obj.quaternion.slerpQuaternions(t.q0, t.q1, e);
      if (t.scale) t.obj.scale.setScalar(t.scale[0] + (t.scale[1] - t.scale[0]) * e);
      if (k >= 1) { t.done && t.done(); return false; }
      return true;
    });
    this.anims = this.anims.filter(a => {
      if (now < a.t0) return true;
      const k = Math.min(1, (now - a.t0) / a.dur); a.f(k);
      if (k >= 1) { a.res(); return false; }
      return true;
    });
    this.puffs = this.puffs.filter(s => {
      const k = (now - s.t0) / s.dur;
      if (k >= 1) { this.root.remove(s.sp); s.sp.material.dispose(); return false; }
      s.sp.position.addScaledVector(s.v, dt); s.v.multiplyScalar(0.96); s.v.y += dt * 0.6;
      const sz = s.s0 + (s.s1 - s.s0) * Math.sqrt(k); s.sp.scale.set(sz, sz, 1);
      s.sp.material.opacity = s.a * (1 - k) * Math.min(1, k * 6); s.sp.material.rotation += s.rot * dt;
      return true;
    });
    this.bits = this.bits.filter(o => {
      const b = o.userData.bit, k = (now - b.t0) / b.life;
      if (k >= 1) { o.removeFromParent(); if (o.isSprite) o.material.dispose(); return false; }
      const st = dt * this.timeScale;
      b.v.y -= (b.g || 14) * st; o.position.addScaledVector(b.v, st);
      if (o.position.y < b.floor) { o.position.y = b.floor; b.v.y = Math.abs(b.v.y) * 0.3; b.v.x *= 0.5; b.v.z *= 0.5; if (b.w) b.w.multiplyScalar(0.4); }
      if (b.w) { o.rotation.x += b.w.x * st; o.rotation.y += b.w.y * st; o.rotation.z += b.w.z * st; }
      if (b.fade) o.material.opacity = 1 - k;
      else if (k > 0.75) o.scale.multiplyScalar(0.9);
      return true;
    });
    // tremblement : la caméra est replacée par la table à chaque image, on ne fait que la décaler pour celle-ci
    if (this.shakeA > 0.002) {
      const a = this.shakeA * ECHELLE;
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * a, (Math.random() - 0.5) * a * 0.5, (Math.random() - 0.5) * a));
      this.shakeA *= Math.exp(-dt * 10);
    } else this.shakeA = 0;
    return true;
  }

  // ------------------------------------------------------------ caméra
  /** Point du jeu (repère local) -> monde. */
  _w(x, y, z) { return new THREE.Vector3(x, y, z).multiplyScalar(ECHELLE).add(this.root.position); }

  _resize() {
    if (!this.camera || !this.canvas.clientWidth) return;
    const cam = this.camera.clone();
    // distance qui fait tenir tous les points à l'écran (dichotomie), pour une inclinaison pol donnée
    const fit = (pts, pol, vise) => {
      let lo = 2, hi = 60;
      for (let i = 0; i < 24; i++) {
        const R = (lo + hi) / 2;
        cam.position.set(vise.x, R * Math.cos(pol), vise.z + R * Math.sin(pol)); cam.lookAt(vise);
        cam.updateMatrixWorld(); cam.updateProjectionMatrix();
        // en bas, la place du bouton d'action ; en haut, celle du bandeau des joueurs
        const ok = pts.every(p => { const v = p.clone().project(cam); return Math.abs(v.x) < 0.97 && v.y > -0.74 && v.y < 0.84 && v.z < 1; });
        if (ok) hi = R; else lo = R;
      }
      return { vise: vise.clone(), R: hi, pol };
    };
    const box = (xs, zs, ys) => { const o = []; for (const x of xs) for (const z of zs) for (const y of ys) o.push(this._w(x, y, z)); return o; };
    // plan de combat : les rangées, les jetons et la hauteur où volent les objets
    this.camFight = fit(box([-6.2, 6.2], [-3.8, 3.8], [0, 2.6]), 0.5, this._w(0, 0, 0.35).setY(0));
    // plan général : les deux bols, les rangées et les jetons des dieux
    // (tous les tapis des deux joueurs, en entier, et le haut des bols)
    const tapis = [1, -1].flatMap(sg => TAPIS_J.flatMap(t => [[t.x0, t.z0], [t.x0, t.z1], [t.x1, t.z0], [t.x1, t.z1]]
      .map(([x, z]) => this._w(sg * x, 0, sg * z))));
    this.camBase = fit(box([-4.6, 4.6], [-BOWL_Z - 4.3, BOWL_Z + 4.3], [0, 1.2]).concat(tapis), 0.42, this._w(0, 0, 0.4).setY(0));
    this._applyCam();
  }

  /** Interpolation entre le plan général et le plan de combat (this.focus de 0 à 1). */
  _applyCam() {
    if (!this.camBase || !this.actif) return;
    const f = easeIO(Math.max(0, Math.min(1, this.focus || 0))), A = this.camBase, B = this.camFight;
    this.api.vue({ vise: new THREE.Vector3().lerpVectors(A.vise, B.vise, f), R: A.R + (B.R - A.R) * f, pol: A.pol + (B.pol - A.pol) * f });
  }

  /** Rapproche (on) ou éloigne la caméra pour les combats. */
  _zoomFight(on) {
    const f0 = this.focus || 0, f1 = on ? 1 : 0;
    if (f0 === f1) return Promise.resolve();
    return this._anim(700, t => { this.focus = f0 + (f1 - f0) * t; this._applyCam(); }, 0, true);
  }

  // ------------------------------------------------------------ toucher
  _bindTap() {
    const ray = new THREE.Raycaster(), v = new THREE.Vector2();
    let appui = null;
    this.canvas.addEventListener('pointerdown', ev => { appui = ev.button === 0 ? { x: ev.clientX, y: ev.clientY } : null; });
    this.canvas.addEventListener('pointerup', ev => {
      if (!this.actif || !appui || ev.button !== 0) return;
      const bouge = Math.hypot(ev.clientX - appui.x, ev.clientY - appui.y); appui = null;
      if (bouge > 8) return;
      const rc = this.canvas.getBoundingClientRect();
      v.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(v, this.camera);
      // jeton divin touché ?
      if (this.onGodTap && this.godTokens && this.godTokens.length) {
        const gh = ray.intersectObjects(this.godTokens.map(t => t.mesh), false)[0];
        const tok = gh && this.godTokens.find(t => t.mesh === gh.object);
        if (tok) { this.onGodTap(tok.p, tok.id, ev.clientX, ev.clientY); return; }
        this.onGodTap(null);
      }
      if (!this.onTap) return;
      const roots = this.dice.flat().filter(d => d.root.visible).map(d => d.root);
      const hit = ray.intersectObjects(roots, true)[0];
      let die = null;
      if (hit) { let o = hit.object; while (o && !o.userData.die) o = o.parent; if (o) die = o.userData.die; }
      if (!die) {   // tolérance : dé le plus proche du doigt
        let best = 0.09;
        const w = new THREE.Vector3();
        for (const d of this.dice.flat()) if (d.root.visible) {
          const p = d.root.getWorldPosition(w).project(this.camera), dd = Math.hypot(p.x - v.x, (p.y - v.y) * rc.height / rc.width);
          if (dd < best) { best = dd; die = [d.p, d.i]; }
        }
      }
      if (die) this.onTap(die[0], die[1]);
    });
  }

  // ------------------------------------------------------------ API pour le jeu
  /** Remet tous les dés « en main » (invisibles), au début d'une manche. garder : laisse les dés de l'installation dans les bols. */
  resetRound(garder = false) {
    this.gen = (this.gen || 0) + 1;
    for (const d of this.dice.flat()) {
      d.sel = false; d.banned = false; d.cross.visible = false; d.face = -1;
      if (garder && d.state === 'bowl' && d.root.visible) continue;
      this._dropBody(d); d.root.visible = false; d.root.scale.setScalar(1); d.state = 'hidden';
    }
    this.tweens = [];
    this.anims = this.anims.filter(a => a.keep);
    this.hulls.forEach(h => h.removeFromParent()); this.hulls = [];
    this.bits = []; this.shakeA = 0; this.focus = 0; this._applyCam();
    this.rec = null; this.lecture = null;
    if (this.fx) {
      this.fx.clear();
      if (this.fxBusy) {   // animation de combat interrompue : jetons remis à plat
        this.coins.flat().forEach(c => c.removeFromParent()); this.coins = [[], []];
        this.stones.flat().forEach(st => { st.alive = false; st.obj.visible = false; });
      }
    }
    this.fxBusy = 0;
    if (this.want) this.syncTokens(this.want.hp, this.want.runes);
    for (const g of this.godTokens || []) g.glow = 0;
  }

  setSelected(p, i, v) { this.dice[p][i].sel = !!v; }
  setBanned(p, i, v) { const d = this.dice[p][i]; d.banned = !!v; d.cross.visible = !!v && d.root.visible; }

  /**
   * Lance les dés `idx` du joueur p dans son bol. Résout avec l'indice de face (0..5) de chaque dé.
   * onChunk(frames) : le lancer est enregistré (positions des dés ~30 fois par seconde) pour être rejoué chez l'adversaire.
   */
  async throwDice(p, idx, onChunk = null) {
    await this.ready;
    const gen = this.gen;
    this._zoomFight(false);
    const dice = idx.map(i => this.dice[p][i]);
    if (onChunk) this.rec = { dice, t0: performance.now(), last: -1e9, sent: performance.now(), frames: [], onChunk };
    // dés encore dans le bol (installation) : on les ramasse avant de les lancer
    const vis = dice.filter(d => d.root.visible);
    if (vis.length) await this._scoop(p, vis);
    if (gen !== this.gen) return null;
    dice.forEach(d => this._dropBody(d));
    this.sfx('dice_roll', { vol: Math.min(1, 0.5 + idx.length * 0.1) });
    let todo = dice.slice(), guard = 0, spots = null;
    while (todo.length) {
      this._launch(p, todo, spots);
      await this._settle(dice, 7000);
      if (gen !== this.gen) return null;      // partie abandonnée pendant le lancer
      // tous les dés du bol (y compris ceux déjà posés qui ont pu être bousculés)
      const bad = dice.filter(d => !this._isFlat(d, p));
      if (++guard > 7 && bad.length) { bad.forEach(d => this._snapFlat(d, p)); break; }
      if (bad.length) await Promise.all(bad.map(d => this._vanish(d)));
      if (gen !== this.gen) return null;
      todo = bad;
      // les dés relancés visent les places vides du fond, loin des dés déjà posés
      spots = this._freeSpots(p, dice.filter(d => d.body).map(d => d.body.position), bad.length);
    }
    dice.forEach(d => { d.face = this._upFace(d); if (d.body) d.body.sleep(); });
    if (this.rec && this.rec.dice === dice) { this._enregistrer(performance.now(), true); this._envoyer(); this.rec = null; }
    return dice.map(d => d.face);
  }

  /** Les dés encore posés dans le bol sont ramassés vers le bord du joueur, puis disparaissent dans sa main. */
  _scoop(p, list) {
    const zc = p === 0 ? BOWL_Z : -BOWL_Z, s = p === 0 ? 1 : -1;
    return Promise.all(list.map((d, j) => new Promise(res => {
      this._dropBody(d);
      const p1 = new THREE.Vector3(((j % 3) - 1) * 0.9, 3.2, zc + s * 2.2);
      this.tweens.push({ obj: d.root, p0: d.root.position.clone(), p1, q0: d.root.quaternion.clone(), q1: d.root.quaternion.clone(),
        t0: performance.now() + 40 * j, dur: 320 / this.timeScale, arc: 0.6, done: () => { d.root.visible = false; res(); } });
    })));
  }

  // ----- lancer enregistré et rejoué (jeu en ligne)
  _enregistrer(now, force = false) {
    const R = this.rec;
    if (!force && now - R.last < 33) return;
    R.last = now;
    const f = [Math.round(now - R.t0)];
    for (const d of R.dice) {
      const o = d.root, q = o.quaternion, ps = o.position;
      f.push(+ps.x.toFixed(3), +ps.y.toFixed(3), +ps.z.toFixed(3), +q.x.toFixed(4), +q.y.toFixed(4), +q.z.toFixed(4), +q.w.toFixed(4),
        o.visible ? +o.scale.x.toFixed(2) : 0);
    }
    R.frames.push(f);
    if (now - R.sent > 300) this._envoyer();
  }
  _envoyer() {
    const R = this.rec; if (!R || !R.frames.length) return;
    R.sent = performance.now();
    const fr = R.frames; R.frames = [];
    R.onChunk(fr);
  }

  /**
   * Rejoue le lancer de l'adversaire : flux = { frames: [], fin: false, faces: null }, rempli au fil des messages.
   * Résout avec les faces quand le flux est terminé et entièrement joué.
   */
  playThrow(p, idx, flux) {
    const dice = idx.map(i => this.dice[p][i]);
    dice.forEach(d => this._dropBody(d));
    this._zoomFight(false);
    this.sfx('dice_roll', { vol: Math.min(1, 0.5 + idx.length * 0.1) });
    return new Promise(res => { this.lecture = { dice, flux, t: 0, i: 0, res, vis: dice.map(d => d.root.visible), vit: dice.map(() => 0), gen: this.gen }; });
  }
  _lire(dtMs) {
    const L = this.lecture, F = L.flux.frames;
    if (L.gen !== this.gen) { this.lecture = null; return; }
    if (!F.length) return;
    // l'horloge de lecture avance, sans dépasser ce qui est arrivé
    const last = F[F.length - 1][0];
    L.t = Math.min(L.t + dtMs * this.timeScale, last);
    while (L.i < F.length - 2 && F[L.i + 1][0] <= L.t) L.i++;
    const a = F[L.i], b = F[Math.min(L.i + 1, F.length - 1)];
    const k = b[0] > a[0] ? Math.max(0, Math.min(1, (L.t - a[0]) / (b[0] - a[0]))) : 1;
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    L.dice.forEach((d, j) => {
      const o = 1 + j * 8, sa = a[o + 7], sb = b[o + 7];
      const vis = (k < 0.5 ? sa : sb) > 0;
      if (L.vis[j] && !vis) { this._smoke(d.root.position.clone()); this.sfx('smoke', { gap: 60 }); }
      L.vis[j] = vis; d.root.visible = vis;
      if (!vis) return;
      const x = a[o] + (b[o] - a[o]) * k, y = a[o + 1] + (b[o + 1] - a[o + 1]) * k, z = a[o + 2] + (b[o + 2] - a[o + 2]) * k;
      // choc : la vitesse verticale s'inverse -> petit bruit de dé
      const vy = (y - d.root.position.y) / Math.max(1e-3, dtMs);
      if (L.vit[j] < -0.004 && vy > -0.0005 && y < 2) this.sfx('dice_hit', { vol: Math.min(1, -L.vit[j] * 120), gap: 25 });
      L.vit[j] = vy;
      d.root.position.set(x, y, z);
      qa.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]); qb.set(b[o + 3], b[o + 4], b[o + 5], b[o + 6]);
      d.root.quaternion.slerpQuaternions(qa, qb, k);
      d.root.scale.setScalar(sa > 0 && sb > 0 ? sa + (sb - sa) * k : Math.max(sa, sb));
      d.state = 'bowl'; d.cross.visible = false;
    });
    if (L.flux.fin && L.t >= last) {
      this.lecture = null;
      L.dice.forEach((d, j) => { d.face = L.flux.faces[j]; d.root.visible = true; d.root.scale.setScalar(1); });
      L.res(L.flux.faces);
    }
  }

  /** Déplace les dés gardés hors du bol, alignés en rangée, symbole lisible. */
  keep(p, idx) {
    return Promise.all(idx.map(i => new Promise(res => {
      const d = this.dice[p][i];
      if (d.state === 'kept') return res();
      this._dropBody(d); d.state = 'kept'; d.root.visible = true;
      const face = d.face >= 0 ? d.face : this._upFace(d);
      const zr = p === 0 ? ROW_Z : -ROW_Z;
      const p1 = new THREE.Vector3((i - 2.5) * 1.22, HALF, zr);
      this.tweens.push({ obj: d.root, p0: d.root.position.clone(), p1, q0: d.root.quaternion.clone(),
        q1: this._uprightQuat(face), t0: performance.now(), dur: 520 / this.timeScale, arc: 1.4, done: () => { this.sfx('keep', { gap: 30 }); res(); } });
    })));
  }

  // ------------------------------------------------------------ jetons des dieux
  /** Pose les 3 jetons divins de chaque joueur à plat sur la table, au bout de sa réserve de pièces. */
  async setGods(lists) {
    this.wantGods = lists.map(l => l.slice());
    await this.ready;
    if (!this.godSrc || this.wantGods !== this.godsShown) this._placeGods();
  }

  /** Lumière d'un jeton : 0 éteint, 1 invoqué (lueur douce), 2 en action (embrasé, jusqu'à la fin de la manche). */
  setGodGlow(p, id, level) {
    const g = (this.godTokens || []).find(t => t.p === p && t.id === id);
    if (g) g.glow = level;
  }

  /** Images (dataURL) des 6 dés du joueur p, face obtenue tournée vers la caméra ; null si pas encore lancé. */
  async diceImages(p) {
    await this.ready;
    const R = this._shot || this._initShot();
    return this.dice[p].map((d, i) => {
      const f = d.face; if (f < 0) return null;
      const key = i + '_' + f;
      if (!R.cache[key]) {
        R.die.forEach((o, k) => { o.visible = k === i; });
        R.die[i].quaternion.copy(this._uprightQuat(f));
        R.r.render(R.scene, R.cam);
        R.cache[key] = R.r.domElement.toDataURL('image/png');
      }
      return R.cache[key];
    });
  }

  // petit rendu à part (fond transparent) : mêmes modèles, matériaux remis à leur teinte de base
  _initShot() {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const r = new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffe3c0, 0x3a2414, 0.9));
    const key = new THREE.DirectionalLight(0xffdcb0, 0.9); key.position.set(-3, 8, 5); scene.add(key);
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
    cam.position.set(0, 3.7, 1.15); cam.lookAt(0, 0, 0);   // la face du dessus vers l'objectif, un peu d'angle pour le relief
    const die = this.dice[0].map(d => {
      const o = d.root.clone(true);
      o.traverse(m => {
        if (!m.isMesh) return;
        const bc = m.material.userData.baseColor;
        m.material = m.material.clone();
        if (bc) m.material.color.copy(bc);
        if (m.material.emissive) m.material.emissive.setRGB(0, 0, 0);
      });
      o.position.set(0, 0, 0); o.scale.setScalar(1); o.visible = false; scene.add(o);
      return o;
    });
    return this._shot = { r, scene, cam, die, cache: {} };
  }

  _initGods(gltf) {
    this.godTokens = [];
    if (!gltf) return;
    texturesBrutes(gltf.scene, this.renderer.capabilities.getMaxAnisotropy());
    this.godSrc = {};
    gltf.scene.traverse(m => { if (m.isMesh && /^God_/.test(m.name)) this.godSrc[m.name.slice(4)] = m; });
    // halo : disque radial additif posé sous le jeton
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,220,140,1)'); gr.addColorStop(0.35, 'rgba(255,170,60,0.55)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.haloTex = new THREE.CanvasTexture(c);
    // une lumière par joueur, déplacée sur le jeton qui brille
    this.godLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffb050, 0, 4.5 * ECHELLE, 1.6); this.root.add(l); return l; });
    if (this.wantGods) this._placeGods();
  }

  _placeGods() {
    for (const t of this.godTokens) t.obj.removeFromParent();
    this.godTokens = [];
    const lists = this.godsShown = this.wantGods;
    if (!lists || !this.godSrc) return;
    const S = GOD_S;
    lists.forEach((ids, p) => ids.forEach((id, k) => {
      const src = this.godSrc[id]; if (!src) return;
      const mesh = new THREE.Mesh(src.geometry, src.material.clone());
      mesh.castShadow = true; mesh.receiveShadow = true;
      const mt = mesh.material;
      mt.emissive = lin(1.0, 0.55, 0.16); mt.emissiveMap = mt.map || null; mt.emissiveIntensity = 0;
      // couché sur le dos, face sculptée vers le ciel, tête vers le fond de la table (lisible à l'écran)
      mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.05 * S; mesh.scale.setScalar(S);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), new THREE.MeshBasicMaterial({
        map: this.haloTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.rotation.x = -Math.PI / 2; halo.position.set(0, 0.012, -0.7 * S); halo.scale.setScalar(S / 0.8);
      const obj = new THREE.Group(); obj.add(halo, mesh);
      // colonne au bout des pièces : à gauche pour le joueur du bas, à droite (miroir) pour celui du haut
      const x = GOD_X + k * GOD_DX, z = GOD_Z, c = 0.7 * S;
      obj.position.set(p === 0 ? -x : x, 0, p === 0 ? z + c : -z + c);
      obj.rotation.y = (Math.random() - 0.5) * 0.06;
      this.root.add(obj);
      this.godTokens.push({ p, id, obj, mesh, halo, glow: 0, g: 0, flash: 0, ph: Math.random() * 6 });
    }));
  }

  _godFrame(now, dt) {
    if (!this.godTokens || !this.godTokens.length) return;
    const best = [null, null];
    for (const t of this.godTokens) {
      t.flash = Math.max(0, (t.flash || 0) - dt * 1.4);
      const goal = Math.max(t.glow, t.flash);
      t.g += (goal - t.g) * Math.min(1, dt * 5);
      const pulse = 0.82 + 0.18 * Math.sin(now / (t.glow > 1 ? 190 : 420) + t.ph);
      const e = t.g * pulse;
      t.mesh.material.emissiveIntensity = 0.55 * e;
      t.halo.material.opacity = Math.min(1, 0.55 * e);
      t.halo.scale.setScalar((GOD_S / 0.8) * (1 + 0.12 * t.g));
      t.mesh.position.y = 0.04 + 0.12 * Math.max(0, t.g - 1);   // le jeton se soulève quand il agit
      if (t.g > 0.02 && (!best[t.p] || t.g > best[t.p].g)) best[t.p] = t;
    }
    best.forEach((t, p) => {
      const L = this.godLights[p];
      if (!t) { L.intensity = 0; return; }
      L.position.copy(t.obj.position); L.position.y = 1.2;
      L.position.z += -0.7 * GOD_S * Math.cos(t.obj.rotation.y);
      L.intensity = 1.6 * t.g * (0.85 + 0.15 * Math.sin(now / 150 + t.ph));
    });
  }

  // ------------------------------------------------------------ jetons : galets de vie et pièces de faveur
  /** Met les galets (PV) et les pièces (jetons de faveur) de chaque joueur au bon nombre. */
  syncTokens(hp, runes) {
    this.want = { hp: hp.slice(), runes: runes.slice() };
    if (!this.props || this.fxBusy || !this.actif) return;
    for (let p = 0; p < 2; p++) { this._setStones(p, hp[p]); this._setCoins(p, runes[p]); }
  }

  /** Faces dorées : contour doré qui pulse, puis une pièce s'envole de chaque dé vers la réserve du joueur. */
  async revealGilded(p, idx) {
    await this.ready; const gen = this.gen; this.fxBusy++;
    await this._zoomFight(true);
    const hulls = idx.map(i => this._hull(this.dice[p][i]));
    await this._anim(500, k => hulls.forEach(h => h.userData.mats.forEach(m => { m.opacity = 0.9 * easeOut(k); })));
    if (gen !== this.gen) return;
    await Promise.all(idx.map((i, k) => {
      const d = this.dice[p][i], c = this._coin(), j = this.coins[p].length;
      this.coins[p].push(c);
      const p0 = d.root.position.clone().add(new THREE.Vector3(0, 0.75, 0)), p1 = this._coinSlot(p, j);
      c.position.copy(p0); c.scale.setScalar(0.001);
      // la pièce jaillit du dé en tournoyant, retombe au-dessus de la réserve puis se pose avec un tintement
      const p1h = p1.clone().add(new THREE.Vector3(0, 0.7, 0));
      return this._anim(820, t => {
        const e = easeIO(t);
        c.scale.setScalar(Math.min(1, t * 5));
        c.position.lerpVectors(p0, p1h, e); c.position.y += Math.sin(Math.PI * e) * 2.2;
        c.rotation.x = (1 - e) * Math.PI * 4;
      }, 160 * k).then(() => this._coinDrop(c, p1));
    }));
    if (gen !== this.gen) return;
    await this._anim(400, k => hulls.forEach(h => h.userData.mats.forEach(m => { m.opacity = 0.9 * (1 - k); })));
    hulls.forEach(h => h.removeFromParent());
    this.fxBusy--;
  }

  /**
   * Combat : `kind` = 'melee' (haches contre casques) ou 'ranged' (flèches contre boucliers).
   * a : attaquant ; atk/def : indices des dés ; nAtk/nDef : nombres effectifs (faveurs comprises).
   * Règle : chaque bloqueur arrête UNE arme (1 pour 1) ; seules les armes restantes frappent les PV adverses.
   */
  async clash(kind, a, atk, nAtk, def, nDef) {
    await this.ready; const gen = this.gen; this.fxBusy++;
    await this._zoomFight(true);
    const o = 1 - a, dz = a === 0 ? -1 : 1;
    const [wk, bk] = kind === 'melee' ? ['axe', 'helmet'] : ['arrow', 'shield'];
    const Bl = this._summon(o, def, nDef, bk, -dz);
    if (Bl.length) await this._wait(260);
    const W = this._summon(a, atk, nAtk, wk, dz);
    await this._wait(720);
    if (gen !== this.gen) return;
    const hit = (w, b) => gen === this.gen && (kind === 'melee' ? this._axeHit(w, b, o) : this._arrowHit(w, b, o));
    const pairs = Math.min(W.length, Bl.length);
    // 1) armes bloquées, une par bloqueur
    await Promise.all(W.slice(0, pairs).map((w, k) => this._wait(420 * k).then(() => hit(w, Bl[k]))));
    if (gen !== this.gen) return;
    // bloqueurs en trop : ils n'ont rien eu à arrêter
    await Promise.all(Bl.slice(pairs).map((b, k) => this._wait(60 * k).then(() => this._dismiss(b.g))));
    // 2) armes restantes : elles vont droit sur les galets de vie adverses
    await Promise.all(W.slice(pairs).map((w, k) => this._wait(300 * k).then(() => hit(w, null))));
    if (gen !== this.gen) return;
    const used = [...W.map(w => w.die), ...Bl.slice(0, pairs).map(b => b.die)].filter(d => d && d.root.visible);
    await Promise.all(used.map(d => this._vanish(d)));
    this.fxBusy--;
  }

  /** Vol : des mains vont chercher `n` pièces dans la réserve adverse et les rapportent. */
  async steal(a, idx, nHands, n) {
    await this.ready; const gen = this.gen; this.fxBusy++;
    await this._zoomFight(true);
    const o = 1 - a, dz = a === 0 ? -1 : 1, up = new THREE.Vector3(0, 1, 0);
    const H = this._summon(a, idx, nHands, 'hand', dz);
    await this._wait(700);
    if (gen !== this.gen) return;
    await Promise.all(H.map((h, k) => this._wait(380 * k).then(async () => {
      if (gen !== this.gen) return;
      const coin = k < n ? this.coins[o].pop() : null;
      if (!coin) { await this._dismiss(h.g); return; }
      const slot = this._coinSlot(a, this.coins[a].length); this.coins[a].push(coin);
      const g = h.g, palm = 0.34 * g.userData.s;
      // approche en courbe, la main penche dans le virage
      const above = coin.position.clone().addScaledVector(up, palm + 0.55);
      await this._move(g, above, 680, { arc: 1.1, face: above, bank: 0.35 });
      // petite prise d'élan vers le haut, puis la main plonge et se referme sur la pièce
      await this._move(g, above.clone().addScaledVector(up, 0.18), 120, { pitch: 0.25 });
      await this._move(g, coin.position.clone().addScaledVector(up, palm), 130, { pitch: 0.25 });
      this._shake(0.025); this.sfx('grab', { gap: 0 });
      const s0 = g.scale.x;
      await this._anim(110, t => g.scale.set(s0 * (1 + 0.05 * Math.sin(Math.PI * t)), s0 * (1 - 0.07 * Math.sin(Math.PI * t)), s0));
      g.attach(coin);
      await this._move(g, above.clone().addScaledVector(up, 0.25), 220, {});
      const back = slot.clone().addScaledVector(up, palm + 0.75);
      await this._move(g, back, 760, { arc: 1.1, face: back, bank: 0.35 });
      // la main s'ouvre au-dessus de la pile : la pièce tombe, rebondit et tournoie avant de se poser
      this.root.attach(coin);
      this._coinDrop(coin, slot);
      await this._move(g, back.clone().addScaledVector(up, 0.3), 220, { pitch: -0.3 });
      await this._dismiss(g);
    })));
    if (gen !== this.gen) return;
    await this._wait(300);
    const used = H.map(h => h.die).filter(d => d && d.root.visible);
    await Promise.all(used.map(d => this._vanish(d)));
    this.fxBusy--;
  }

  // ------------------------------------------------------------ animations des objets
  _anim(dur, f, delay = 0, keep = false) {
    return new Promise(res => this.anims.push({ t0: performance.now() + delay / this.timeScale, dur: dur / this.timeScale, f, res, keep }));
  }
  _wait(ms) { return this._anim(ms, () => {}); }
  _shake(a) { this.shakeA = Math.max(this.shakeA || 0, a); }

  _prop(kind) {
    const P = PROP[kind], src = this.props[P.n], g = new THREE.Group();
    const inner = src.clone(true); inner.position.copy(src.userData.off); g.add(inner);
    g.userData.s = P.size / src.userData.dim; g.userData.box = src.userData.box; g.scale.setScalar(0.001);
    this.fx.add(g); return g;
  }

  /** Pose de repos d'un objet en (x, y, z), tourné vers dz (±1 en z). */
  _restQuat(kind, dz, x = 0, y = 0, z = 0) {
    const t = new THREE.Object3D(); t.position.set(x, y, z); t.lookAt(x, y, z + dz);
    if (PROP[kind].pitch) t.rotateX(PROP[kind].pitch);
    if (PROP[kind].roll) t.rotateZ(PROP[kind].roll);
    return t.quaternion;
  }

  /** Fait sortir n objets des dés idx du joueur p : ils s'élèvent en pivotant puis se stabilisent en vol. */
  _summon(p, idx, n, kind, dz) {
    const out = [], zr = p === 0 ? ROW_Z : -ROW_Z;
    for (let k = 0; k < n; k++) {
      const d = idx.length ? this.dice[p][idx[k % idx.length]] : null, lvl = idx.length ? Math.floor(k / idx.length) : 0;
      const x = d ? d.root.position.x : (k - (n - 1) / 2) * 1.22, z = d ? d.root.position.z : zr;
      const g = this._prop(kind), y1 = 2.0 + lvl * 1.25, s = g.userData.s;
      const q = this._restQuat(kind, dz, x, y1, z), spin = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
      g.position.set(x, 0.6, z); g.quaternion.copy(q);
      this._anim(620, t => {
        const e = easeOut(t), b = easeBack(Math.min(1, t * 1.25));
        g.scale.setScalar(s * Math.max(0.001, 0.25 + 0.75 * b));
        g.position.y = 0.6 + (y1 - 0.6) * e + Math.sin(Math.PI * t) * 0.25;
        spin.setFromAxisAngle(Y, (1 - e) * 2.4 * (k % 2 ? -1 : 1)); g.quaternion.copy(spin).multiply(q);
      }, 110 * k);
      this.sfx('summon', { delay: 110 * k / this.timeScale, gap: 0, vol: 0.8 });
      out.push({ g, die: lvl === 0 ? d : null, kind });
    }
    return out;
  }

  /** Déplacement en arc ; face : se tourne (lacet) vers ce point ; pitch : incline l'objet ; bank : penche dans le virage. */
  _move(g, p1, dur, { arc = 0, face = null, pitch = 0, bank = 0 } = {}) {
    const p0 = g.position.clone(), q0 = g.quaternion.clone();
    let q1 = q0;
    if (face || pitch) {
      const tmp = new THREE.Object3D(); tmp.position.copy(p0); tmp.quaternion.copy(q0);
      if (face) { const f = face.clone(); f.y = p0.y; if (f.distanceTo(p0) > 0.05) tmp.lookAt(f); }
      if (pitch) { tmp.rotateX(pitch); }
      q1 = tmp.quaternion.clone();
    }
    const dir = p1.clone().sub(p0); dir.y = 0; const L = dir.length(); if (L > 1e-4) dir.divideScalar(L);
    const bq = new THREE.Quaternion();
    return this._anim(dur, t => {
      const e = easeIO(t);
      g.position.lerpVectors(p0, p1, e); g.position.y += Math.sin(Math.PI * e) * arc;
      g.quaternion.slerpQuaternions(q0, q1, Math.min(1, t * 2.2));
      if (bank && L > 0.3) { bq.setFromAxisAngle(dir, bank * Math.sin(Math.PI * t)); g.quaternion.premultiply(bq); }
    });
  }

  /** L'objet se rétracte et part en fumée. */
  _dismiss(g, smoke = true) {
    const s0 = g.scale.x, p0 = g.position.clone();
    return this._anim(280, t => { g.scale.setScalar(Math.max(0.001, s0 * (1 - easeIO(t)))); g.position.y = p0.y + 0.3 * t; })
      .then(() => { if (smoke) this._smoke(g.position.clone(), 8, 0.6); g.removeFromParent(); });
  }

  /** Point du modèle (repère centré du modèle) -> repère du jeu, pour une pose (pos, quat) donnée de son groupe. */
  _pt(g, local, pos = g.position, quat = g.quaternion) {
    return local.clone().multiplyScalar(g.userData.s).applyQuaternion(quat).add(pos);
  }

  /** Chute libre avec rebonds sur la table et rotation (casque arraché, etc.). */
  _tumble(obj, v, w, dur, floor) {
    let last = 0; const ax = new THREE.Vector3();
    return this._anim(dur, t => {
      const dt = (t - last) * dur / 1000; last = t;
      v.y -= 16 * dt; obj.position.addScaledVector(v, dt);
      if (obj.position.y < floor) {
        obj.position.y = floor; v.y = Math.abs(v.y) * 0.36; v.x *= 0.62; v.z *= 0.62; w.multiplyScalar(0.55);
        if (v.y > 1.2) this._dust(obj.position.clone().setY(0.05), 4);
      }
      const wl = w.length(); if (wl > 1e-3) obj.rotateOnWorldAxis(ax.copy(w).divideScalar(wl), wl * dt);
    });
  }

  /** Hache contre casque : élan en arrière, coup de taille à plat qui fauche le casque, ou lancer sur un galet. */
  async _axeHit(w, b, o) {
    if (!b) return this._axeThrow(w, o);
    const g = w.g, P0 = g.position.clone(), Q0 = g.quaternion.clone(), bx = g.userData.box, Y = new THREE.Vector3(0, 1, 0);
    const hg = b.g, H = hg.position.clone();
    const A = H.clone().sub(P0).setY(0).normalize();
    // pose finale : fer face au casque, tranchant au contact de son flanc
    const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(Q0).setY(0).normalize();
    const Qf = new THREE.Quaternion().setFromUnitVectors(fw, A).multiply(Q0);
    const edge = new THREE.Vector3(0, bx.max.y - 0.1, bx.max.z - 0.02), grip = new THREE.Vector3(0, bx.min.y + 0.22, bx.min.z + 0.05);
    const O = new THREE.Vector3();
    const eOff = this._pt(g, edge, O, Qf), gOff = this._pt(g, grip, O, Qf);
    const rH = 0.5 * (hg.userData.box.max.x - hg.userData.box.min.x) * hg.userData.s;
    const Pf = H.clone().addScaledVector(A, -rH * 0.85).add(new THREE.Vector3(0, 0.08, 0)).sub(eOff);
    const piv = Pf.clone().add(gOff), arm = eOff.clone().sub(gOff);
    const BACK = 1.75, sg = arm.clone().applyAxisAngle(Y, BACK).dot(A) < arm.clone().applyAxisAngle(Y, -BACK).dot(A) ? 1 : -1;
    const R = new THREE.Quaternion();
    const pose = (th, lift) => {
      R.setFromAxisAngle(Y, th);
      g.position.copy(Pf).sub(piv).applyQuaternion(R).add(piv); g.position.y += lift;
      g.quaternion.copy(R).multiply(Qf);
    };
    // 1) élan : la hache recule, se lève et se tord vers l'arrière
    const tmp = new THREE.Object3D(); pose(sg * BACK, 0.9); tmp.position.copy(g.position); tmp.quaternion.copy(g.quaternion);
    g.position.copy(P0); g.quaternion.copy(Q0);
    await this._anim(430, t => { const e = easeIO(t); g.position.lerpVectors(P0, tmp.position, e); g.quaternion.slerpQuaternions(Q0, tmp.quaternion, e); });
    await this._anim(90, t => pose(sg * (BACK + 0.06 * Math.sin(Math.PI * t)), 0.9));
    // 2) coup : accélération jusqu'à l'impact
    await this._anim(170, t => { const e = t * t; pose(sg * BACK * (1 - e), 0.9 * (1 - e)); });
    const hit = this._pt(g, edge);
    this._sparks(hit, 22, A); this._shake(0.16); this.sfx('axe_helmet', { gap: 0 });
    // le casque est arraché dans le sens du coup, retombe sur la table, rebondit et roule
    const tang = arm.clone().applyAxisAngle(Y, Math.PI / 2 * -sg).setY(0).normalize();
    const kick = A.clone().multiplyScalar(5.5).addScaledVector(tang, tang.dot(A) < 0 ? -2 : 2); kick.y = 3.2;
    const spinAx = new THREE.Vector3().crossVectors(Y, kick).normalize().multiplyScalar(9);
    const floor = 0.5 * (hg.userData.box.max.y - hg.userData.box.min.y) * hg.userData.s;
    await this._wait(80);            // arrêt sur image à l'impact
    this._tumble(hg, kick, spinAx, 1300, floor).then(() => this._dismiss(hg));
    // 3) la hache suit le mouvement puis disparaît
    await this._anim(240, t => pose(-sg * 0.45 * easeOut(t), -0.1 * easeOut(t)));
    await this._wait(120);
    await this._dismiss(g);
  }

  /** Hache sans casque en face : lancée en tournoyant, elle se plante dans un galet de vie qui vole en éclats. */
  async _axeThrow(w, o) {
    const g = w.g, p0 = g.position.clone(), q0 = g.quaternion.clone(), bx = g.userData.box;
    const stone = this._takeStone(o);
    const tgt = stone ? stone.obj.position.clone() : new THREE.Vector3(p0.x, 0, o === 0 ? BOWL_Z - 3 : -BOWL_Z + 3);
    const dir = tgt.clone().sub(p0).setY(0).normalize();
    const look = new THREE.Object3D(); look.position.copy(p0); look.lookAt(p0.clone().add(dir));
    const qy = look.quaternion.clone(), side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    // l'axe de rotation passe par le centre de gravité (près du fer)
    const cg = new THREE.Vector3(0, bx.max.y - 0.35, 0);
    const base = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    base.premultiply(qy);
    const R = new THREE.Quaternion();
    const pose = (c, ang) => {
      R.setFromAxisAngle(side, ang); g.quaternion.copy(R).multiply(base);
      g.position.copy(c).sub(this._pt(g, cg, new THREE.Vector3(), g.quaternion));
    };
    // élan : recule et se lève
    const c0 = this._pt(g, cg), cA = c0.clone().addScaledVector(dir, -0.4).add(new THREE.Vector3(0, 0.5, 0));
    const tmp = new THREE.Object3D(); pose(cA, -0.9); tmp.position.copy(g.position); tmp.quaternion.copy(g.quaternion);
    g.position.copy(p0); g.quaternion.copy(q0);
    await this._anim(360, t => { const e = easeIO(t); g.position.lerpVectors(p0, tmp.position, e); g.quaternion.slerpQuaternions(q0, tmp.quaternion, e); });
    // vol tournoyant, le fer finit planté vers le bas
    const end = tgt.clone().add(new THREE.Vector3(0, 0.35 * g.userData.s, 0)).addScaledVector(dir, -0.25);
    this.sfx('summon', { gap: 0, rate: 0.8 });
    const turns = 3 * Math.PI * 2, finalAng = turns + 1.1, dur = 760, c = new THREE.Vector3();
    await this._anim(dur, t => {
      c.lerpVectors(cA, end, t); c.y += Math.sin(Math.PI * t) * 1.5;
      pose(c, -0.9 + (finalAng + 0.9) * t);
    });
    this.sfx('axe_stone', { gap: 0 });
    if (stone) { this._breakStone(stone); this._shake(0.13); }
    this._dust(tgt.clone().setY(0.05), 6);
    // planté : il vibre puis disparaît
    await this._anim(420, t => pose(end, finalAng + 0.12 * Math.sin(t * 34) * Math.exp(-5 * t)));
    await this._dismiss(g);
  }

  /** Flèche : l'archer bande, la flèche file (avec l'ondulation du tir) et se plante dans le bouclier ou un galet. */
  async _arrowHit(w, b, o) {
    const g = w.g, p0 = g.position.clone(), q0 = g.quaternion.clone(), bx = g.userData.box, s = g.userData.s;
    const tipL = bx.max.z * s, Y = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q0);
    // armer : la flèche recule en tremblant
    await this._anim(260, t => { g.position.copy(p0).addScaledVector(fwd, -0.38 * easeOut(t)); });
    await this._anim(140, () => { g.position.copy(p0).addScaledVector(fwd, -0.38).add(new THREE.Vector3((Math.random() - 0.5) * 0.012, 0, (Math.random() - 0.5) * 0.012)); });
    const tip0 = g.position.clone().addScaledVector(fwd, tipL);
    this.sfx('arrow_shot', { gap: 0 });
    let stone = null, I, dn;
    if (b) {
      // point d'impact sur la face du bouclier (un peu décentré)
      const sb = b.g.userData.box, r = 0.5 * (sb.max.x - sb.min.x);
      I = this._pt(b.g, new THREE.Vector3((Math.random() - 0.5) * r * 0.7, (Math.random() - 0.5) * r * 0.7, sb.max.z - 0.01));
      dn = new THREE.Vector3(0, 0, 1).applyQuaternion(b.g.quaternion);
    } else {
      stone = this._takeStone(o);
      I = stone ? stone.obj.position.clone().add(new THREE.Vector3(0, 0.1, 0)) : new THREE.Vector3(p0.x, 0.02, o === 0 ? BOWL_Z - 3 : -BOWL_Z + 3);
    }
    const D = I.clone().sub(tip0), dist = D.length(), h = b ? 0.35 + dist * 0.05 : 1.4 + dist * 0.06;
    const penDir = D.clone().add(new THREE.Vector3(0, -4 * h, 0)).normalize();
    const T1 = I.clone().addScaledVector(penDir, b ? 0.14 : 0.22);
    const dur = (b ? 200 : 380) + dist * 32, tan = new THREE.Vector3(), tip = new THREE.Vector3(), roll = PROP.arrow.roll || 0;
    // la flèche vise dans le repère du jeu : lookAt travaille dans le monde, on y convertit la pointe
    const tipMonde = new THREE.Vector3();
    const at = (t, wob) => {
      tip.lerpVectors(tip0, T1, t); tip.y += 4 * h * t * (1 - t);
      tan.copy(T1).sub(tip0); tan.y += 4 * h * (1 - 2 * t); tan.normalize();
      g.position.copy(tip).addScaledVector(tan, -tipL);
      g.updateMatrixWorld(); g.lookAt(this.root.localToWorld(tipMonde.copy(tip)));
      g.rotateZ(roll + t * 5); if (wob) g.rotateY(wob);
    };
    // vol : vitesse constante, ondulation qui s'amortit
    await this._anim(dur, t => at(t, 0.09 * Math.sin(t * 38) * (1 - t)));
    const tipW = tip.clone();
    if (b) {
      const sh = b.g, sh0 = sh.position.clone(), sq = sh.quaternion.clone();
      this._splinters(tipW, 12, penDir.clone().negate()); this._shake(0.07); this.sfx('arrow_shield', { gap: 0 });
      sh.attach(g);
      // la flèche vibre autour de sa pointe plantée ; le bouclier encaisse et oscille
      const tipS = sh.worldToLocal(this.root.localToWorld(tipW.clone())), gp = g.position.clone(), gq = g.quaternion.clone();
      const ad = new THREE.Vector3(0, 0, 1).applyQuaternion(gq), ax = new THREE.Vector3().crossVectors(ad, Y);
      if (ax.lengthSq() < 1e-4) ax.set(1, 0, 0); ax.normalize();
      const R = new THREE.Quaternion(), push = penDir.clone().setY(0).normalize(), rk = new THREE.Vector3().crossVectors(Y, push).normalize(), RQ = new THREE.Quaternion();
      await this._anim(700, t => {
        const a = 0.16 * Math.sin(t * 46) * Math.exp(-4.5 * t);
        R.setFromAxisAngle(ax, a); g.quaternion.copy(R).multiply(gq);
        g.position.copy(gp).sub(tipS).applyQuaternion(R).add(tipS);
        const k = Math.sin(t * 18) * Math.exp(-5 * t);
        sh.position.copy(sh0).addScaledVector(push, 0.22 * Math.min(1, t * 8) * Math.exp(-3 * t) + 0.04 * k);
        RQ.setFromAxisAngle(rk, 0.22 * k); sh.quaternion.copy(RQ).multiply(sq);
      });
      await this._dismiss(sh);
    } else {
      this.sfx('arrow_shield', { gap: 0, vol: 0.6 });
      if (stone) { this._breakStone(stone); this._shake(0.08); }
      this._dust(I.clone().setY(0.05), 5);
      const q1 = g.quaternion.clone(), ax = new THREE.Vector3().crossVectors(penDir, Y).normalize(), R = new THREE.Quaternion(), gp = g.position.clone();
      await this._anim(560, t => {
        R.setFromAxisAngle(ax, 0.14 * Math.sin(t * 44) * Math.exp(-4.5 * t));
        g.quaternion.copy(R).multiply(q1); g.position.copy(gp).sub(tipW).applyQuaternion(R).add(tipW);
      });
      await this._dismiss(g);
    }
  }

  /** Pièce lâchée au-dessus de sa pile : chute, rebond, puis elle tourne sur la tranche avant de se poser à plat. */
  _coinDrop(c, slot) {
    const y0 = c.position.y, x0 = c.position.x, z0 = c.position.z, yaw = Math.random() * 6.3, tilt0 = 0.6 + Math.random() * 0.3;
    const fall = Math.sqrt(Math.max(0.01, y0 - slot.y) / 8);   // durée de chute (s)
    const dur = fall * 1000 + 650;
    this.sfx('coin', { delay: fall * 1000 / this.timeScale, gap: 0 });
    return this._anim(dur, t => {
      const ms = t * dur;
      if (ms < fall * 1000) {
        const u = ms / (fall * 1000);
        c.position.set(x0 + (slot.x - x0) * u, y0 - (y0 - slot.y) * u * u, z0 + (slot.z - z0) * u);
        c.rotation.set(tilt0 * u, yaw + u * 3, 0);
      } else {
        const u = (ms - fall * 1000) / 650, a = tilt0 * 0.55 * Math.exp(-5 * u) * (1 - u), ph = u * 34;
        c.position.set(slot.x, slot.y + Math.abs(Math.sin(u * Math.PI * 2.2)) * 0.12 * Math.exp(-6 * u) + Math.abs(a) * 0.12, slot.z);
        c.rotation.set(a * Math.cos(ph), yaw + 3, a * Math.sin(ph));
      }
    });
  }

  // ------------------------------------------------------------ particules d'impact
  _bit(o, v, w, life, floor = 0.03, opts = {}) {
    o.userData.bit = { v, w, t0: performance.now(), life: life / this.timeScale, floor, ...opts };
    this.fx.add(o); this.bits.push(o);
  }

  /** Gerbe d'étincelles (fer contre fer). */
  _sparks(pos, n, dir) {
    for (let k = 0; k < n; k++) {
      const m = new THREE.SpriteMaterial({ map: this.sparkTex, color: new THREE.Color(1, 0.55 + Math.random() * 0.3, 0.2), transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(m), s = 0.07 + Math.random() * 0.08; sp.scale.set(s, s, 1); sp.position.copy(pos);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(7).addScaledVector(dir, -2 - Math.random() * 3);
      this._bit(sp, v, null, 260 + Math.random() * 280, 0.02, { g: 22, fade: true });
    }
  }

  /** Éclats de bois (flèche dans le bouclier). */
  _splinters(pos, n, dir) {
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(this.splGeo, this.splMat);
      m.scale.set(0.5 + Math.random(), 0.5 + Math.random(), 0.6 + Math.random() * 1.4); m.position.copy(pos);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(4).addScaledVector(dir, 2 + Math.random() * 2);
      this._bit(m, v, new THREE.Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20), 900 + Math.random() * 500);
    }
  }

  /** Petite poussière au sol. */
  _dust(pos, n) { this._smoke(pos, n, 0.35); }

  /** Contour doré (coque inversée) autour d'un dé. */
  _hull(d) {
    const g = new THREE.Group(), mats = [];
    const meshes = []; d.root.traverse(m => { if (m.isMesh) meshes.push(m); });
    for (const m of meshes) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffb830, side: THREE.BackSide, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false });
      const h = new THREE.Mesh(m.geometry, mat); h.scale.setScalar(1.09); m.add(h); mats.push(mat);
      this.hulls.push(h);
    }
    g.userData.mats = mats;
    g.removeFromParent = () => meshes.forEach((m) => m.children.filter(c => c.material && mats.includes(c.material)).forEach(c => m.remove(c)));
    return g;
  }

  // ------------------------------------------------------------ accessoires (props.glb)
  async _loadProps() {
    const ld = chargeur();
    const [gl, hd] = await Promise.all([ld.loadAsync(fichier(BASE + 'models/props.glb')), ld.loadAsync(fichier(BASE + 'models/props_hd.glb'))]);
    const pm = new THREE.PMREMGenerator(this.renderer);
    const env = pm.fromScene(roomEnvironment(), 0.04).texture; pm.dispose();
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    texturesBrutes(gl.scene, aniso); texturesBrutes(hd.scene, aniso);
    gl.scene.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const mt = m.material; mt.envMap = env; mt.envMapIntensity = mt.metalness > 0.5 ? 0.6 : 0.2;
      // métaux un peu plus sombres et saturés : sous la lumière de torche ils blanchissaient
      const tone = { OrPiece: [0.80, 0.52, 0.17], OrMain: [0.80, 0.52, 0.17], Acier: [0.42, 0.42, 0.44],
        AcierPoli: [0.62, 0.62, 0.64], Bronze: [0.62, 0.37, 0.15] }[mt.name.replace(/\.\d+$/, '')];
      if (tone) mt.color.copy(lin(...tone));
    });
    // objets de combat HD (textures PBR cuites : couleur, rugosité/métal, normales)
    hd.scene.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const mt = m.material; mt.envMap = env; mt.envMapIntensity = 0.8;
    });
    const P = {};
    { const o = gl.scene.getObjectByName('Coin'); o.removeFromParent(); o.position.set(0, 0, 0); P.Coin = o; }
    for (const n of ['Obj_axe', 'Obj_arrow', 'Obj_helmet', 'Obj_shield', 'Obj_hand']) {
      const o = hd.scene.getObjectByName(n); o.removeFromParent(); o.position.set(0, 0, 0); o.updateMatrixWorld(true);
      // boîte englobante dans le repère du modèle, recentrée : sert d'échelle et de repères (pointe, fer, face…)
      const bb = new THREE.Box3().setFromObject(o), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
      o.userData.off = c.clone().negate(); o.userData.dim = Math.max(sz.x, sz.y, sz.z);
      o.userData.box = { min: bb.min.clone().sub(c), max: bb.max.clone().sub(c) };
      P[n] = o;
    }
    // les anciens galets du GLB ne servent plus : ils sont générés ici (voir _pebbleGeo)
    for (let k = 0; ; k++) { const o = gl.scene.getObjectByName('Pebble_' + k); if (!o) break; o.removeFromParent(); }
    this.jadeMat = new THREE.MeshPhysicalMaterial({
      color: lin(0.55, 0.55, 0.55), vertexColors: true, roughness: 0.35, metalness: 0,
      clearcoat: 0.6, clearcoatRoughness: 0.14,
      emissive: lin(0.01, 0.03, 0.015), envMap: env, envMapIntensity: 0.5,
    });
    const cb = new THREE.Box3().setFromObject(P.Coin); this.coinH = cb.max.y - cb.min.y; this.coinY0 = -cb.min.y;
    this.fx = new THREE.Group(); this.root.add(this.fx);
    this.coins = [[], []];
    // réserves de pièces : 6 piles par joueur, à gauche de sa rangée (miroir pour l'adversaire)
    this.coinBase = [0, 1].map(p => {
      const out = [];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
        const x = -(4.2 + c * 0.82) + (Math.random() - 0.5) * 0.1, z = 1.05 + r * 0.8 + (Math.random() - 0.5) * 0.1;
        out.push(p === 0 ? new THREE.Vector3(x, 0, z) : new THREE.Vector3(-x, 0, -z));
      }
      return out;
    });
    // galets de jade : 15 par joueur sur 5 colonnes × 3 rangées, un peu de travers ;
    // forme, taille, teinte et décalage sont retirés à chaque réapparition (_rollStone)
    this.stones = [0, 1].map(p => Array.from({ length: 15 }, (_, k) => {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.jadeMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const g = new THREE.Group(); g.add(mesh); g.visible = false; this.root.add(g);
      const st = { obj: g, p, col: k % 5, row: Math.floor(k / 5), s: 1, alive: false, home: new THREE.Vector3() };
      this._rollStone(st);
      return st;
    }));
    this.props = P;
  }

  /** Nouveau tirage pour un galet : géométrie, place dans sa case (avec jeu), orientation, taille. */
  _rollStone(st) {
    const mesh = st.obj.children[0];
    mesh.geometry.dispose(); mesh.geometry = this._pebbleGeo();
    const x = 3.9 + st.col * 0.42 + (Math.random() - 0.5) * 0.1;
    const z = 1.02 + st.row * 0.74 + (Math.random() - 0.5) * 0.16 + (st.col % 2 ? 0.04 : -0.04) * Math.random();
    st.home.set(st.p === 0 ? x : -x, 0, st.p === 0 ? z : -z);
    st.obj.position.copy(st.home);
    // grand axe à peu près dans le sens des rangées (plus de place), avec une petite inclinaison
    st.obj.rotation.set(0, Math.PI / 2 + (Math.random() - 0.5) * 0.9 + (Math.random() < 0.5 ? 0 : Math.PI), 0);
    st.s = 0.94 + Math.random() * 0.12;
  }

  /** Galet de jade : ellipsoïde doux déformé par du bruit lisse, dessous aplati, marbrures en couleurs de sommets. */
  _pebbleGeo() {
    const R = Math.random, geo = new THREE.IcosahedronGeometry(1, 5);
    const pos = geo.attributes.position, n = pos.count;
    // bruit lisse : somme de quelques ondes 3D à directions et phases aléatoires
    const waves = (cnt, f) => Array.from({ length: cnt }, () => {
      const d = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize().multiplyScalar(f * (0.7 + R() * 0.6));
      return [d, R() * 6.28];
    });
    const field = (w, v) => w.reduce((a, [d, ph]) => a + Math.sin(d.dot(v) + ph), 0) / w.length;
    const shapeW = waves(5, 1.6), detailW = waves(6, 3.4), cloudW = waves(6, 2.6), veinW = waves(5, 5.5);
    const sx = 1, sy = 0.42 + R() * 0.12, sz = 0.62 + R() * 0.16;   // long, épaisseur, largeur
    const egg = (R() - 0.5) * 0.18;                                   // un bout un peu plus large que l'autre
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      const bulge = 1 + 0.09 * field(shapeW, v) + 0.025 * field(detailW, v);
      const w = 1 + egg * v.x;
      pos.setXYZ(i, v.x * sx * bulge, v.y * sy * bulge * w, v.z * sz * bulge * w);
    }
    // dessous aplati en douceur pour que le galet tienne posé
    let ymin = Infinity; for (let i = 0; i < n; i++) ymin = Math.min(ymin, pos.getY(i));
    const flat = sy * 0.32;
    for (let i = 0; i < n; i++) { const y = pos.getY(i); if (y < ymin + flat) pos.setY(i, ymin + flat - (ymin + flat - y) * 0.3); }
    geo.computeBoundingBox();
    const bb = geo.boundingBox, len = bb.max.x - bb.min.x, k = 0.36 / len, y0 = bb.min.y;
    // teinte : chaque galet tire une nuance légère de jade (teinte, saturation, clarté) puis un peu de hasard
    const JADE = [
      [0.36, 0.42, 0.56], [0.42, 0.40, 0.56], [0.46, 0.34, 0.58], [0.30, 0.42, 0.56],
      [0.26, 0.36, 0.58], [0.38, 0.20, 0.62], [0.34, 0.24, 0.48], [0.40, 0.46, 0.46],
    ];
    const [h0, s0, l0] = JADE[Math.floor(R() * JADE.length)];
    const base = new THREE.Color().setHSL(h0 + (R() - 0.5) * 0.03, s0 * (1.35 + R() * 0.25), l0 + (R() - 0.5) * 0.05);
    const light = base.clone().lerp(new THREE.Color(0.86, 0.95, 0.86), 0.3), dark = base.clone().multiplyScalar(0.62);
    const col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i);
      const u = v.clone().multiplyScalar(1.6);
      const cloud = 0.5 + 0.5 * field(cloudW, u);
      const vein = Math.max(0, 0.16 - Math.abs(field(veinW, u))) / 0.16;
      c.copy(base).lerp(light, cloud * cloud * 0.8).lerp(dark, vein * 0.35);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      pos.setXYZ(i, v.x * k, (v.y - y0) * k, v.z * k);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    return geo;
  }

  _coinSlot(p, j) {
    const b = this.coinBase[p][j % 6], lv = Math.floor(j / 6);
    return new THREE.Vector3(b.x + Math.sin(j * 2.3) * 0.03, this.coinY0 + lv * this.coinH * 0.97, b.z + Math.cos(j * 1.7) * 0.03);
  }

  _coin() { const c = this.props.Coin.clone(true); c.rotation.y = Math.random() * 6.3; this.root.add(c); return c; }

  _setCoins(p, n) {
    const L = this.coins[p];
    let k = 0;
    while (L.length < n) {
      const c = this._coin(), s = this._coinSlot(p, L.length); L.push(c);
      c.position.set(s.x, s.y + 1.4, s.z); c.scale.setScalar(0.001);
      this._anim(380, t => { c.scale.setScalar(Math.max(0.001, Math.min(1, t * 3))); c.position.y = s.y + 1.4 * (1 - t * t); }, 70 * k++, true);
    }
    while (L.length > n) {
      const c = L.pop(), y0 = c.position.y;
      this._anim(360, t => { c.position.y = y0 + 0.8 * easeOut(t); c.scale.setScalar(Math.max(0.001, 1 - t)); c.rotation.y += 0.2; }, 60 * k++, true)
        .then(() => c.removeFromParent());
    }
  }

  _setStones(p, n) {
    const L = this.stones[p];
    let alive = L.filter(st => st.alive).length, k = 0;
    for (const st of L) {
      if (alive >= n) break;
      if (st.alive) continue;
      st.alive = true; alive++;
      this._rollStone(st);
      const g = st.obj, h = st.home; g.visible = true; g.scale.setScalar(0.001);
      this._anim(420, t => { g.scale.setScalar(st.s * Math.max(0.001, easeBack(t))); g.position.set(h.x, 0.9 * (1 - easeOut(t)), h.z); }, 45 * k++, true);
    }
    for (let i = L.length - 1; i >= 0 && alive > n; i--) if (L[i].alive) { this._takeStone(p, L[i]); this._breakStone(L[i]); alive--; }
  }

  _takeStone(p, st = null) {
    st = st || [...this.stones[p]].reverse().find(s => s.alive);
    if (st) st.alive = false;
    return st;
  }

  /** Le galet est frappé : il saute, se brise en petits éclats et disparaît. */
  _breakStone(st) {
    const g = st.obj, h = st.home;
    this.sfx('stone_break', { gap: 30 });
    this._smoke(h.clone().add(new THREE.Vector3(0, 0.2, 0)), 7, 0.5);
    const bits = [];
    for (let k = 0; k < 6; k++) {
      const b = g.children[0].clone(true); b.scale.setScalar(0.35 + Math.random() * 0.2);
      const v = new THREE.Vector3(Math.random() - 0.5, 1.2 + Math.random(), Math.random() - 0.5).multiplyScalar(2.2);
      const sp = new THREE.Vector3(Math.random() * 9, Math.random() * 9, 0);
      b.position.set(h.x, 0.12, h.z); this.fx.add(b); bits.push({ b, v, sp });
    }
    g.visible = false;
    this._anim(650, t => bits.forEach(({ b, v, sp }) => {
      b.position.set(h.x + v.x * t, Math.max(0.03, 0.12 + v.y * t - 5.5 * t * t), h.z + v.z * t);
      b.rotation.set(sp.x * t, sp.y * t, 0); b.scale.setScalar(Math.max(0.001, b.scale.x * (t > 0.7 ? 0.9 : 1)));
    }), 0, true).then(() => bits.forEach(({ b }) => b.removeFromParent()));
  }

  // ------------------------------------------------------------ interne
  _dropBody(d) { if (d.body) { this.world.removeBody(d.body); d.body = null; } }

  _dieBody() {
    const body = new CANNON.Body({ mass: 1, material: this.mDie, shape: new CANNON.Box(new CANNON.Vec3(HALF * 0.985, HALF * 0.985, HALF * 0.985)),
      linearDamping: 0.12, angularDamping: 0.2, allowSleep: true, sleepSpeedLimit: 0.2, sleepTimeLimit: 0.25 });
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
    body.quaternion.set(q.x, q.y, q.z, q.w);
    body.addEventListener('collide', e => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v > 1.2) this.sfx('dice_hit', { vol: Math.min(1, v / 7), gap: 25 });
    });
    return body;
  }

  /** Points libres du fond du bol, le plus loin possible des dés déjà posés et les uns des autres. */
  _freeSpots(p, occupied, n) {
    const zc = p === 0 ? BOWL_Z : -BOWL_Z, lim = FLOOR_R - 0.95, taken = occupied.map(v => [v.x, v.z - zc]), out = [];
    const cand = [];
    for (let x = -lim; x <= lim; x += 0.2) for (let z = -lim; z <= lim; z += 0.2) if (Math.hypot(x, z) <= lim) cand.push([x, z]);
    for (let k = 0; k < n; k++) {
      let best = cand[0], bd = -1;
      for (const c of cand) {
        // distance au dé le plus proche, avec un léger bruit pour varier les points d'impact
        const dmin = taken.length ? Math.min(...taken.map(t => Math.hypot(c[0] - t[0], c[1] - t[1]))) : 9;
        const sc = Math.min(dmin, 2.2) + Math.random() * 0.15 - Math.hypot(c[0], c[1]) * 0.03;
        if (sc > bd) { bd = sc; best = c; }
      }
      taken.push(best); out.push(new THREE.Vector3(best[0], 0, best[1] + zc));
    }
    return out;
  }

  /** Lance la liste de dés. `spots` : si fourni (relance), chaque dé est lâché au-dessus d'une zone libre. */
  _launch(p, list, spots = null) {
    const zc = p === 0 ? BOWL_Z : -BOWL_Z, s = p === 0 ? 1 : -1;   // on lance depuis le bord du joueur
    const R = () => Math.random() - 0.5;
    list.forEach((d, j) => {
      const row = j >= 3 ? 1 : 0, col = (j % 3) - 1;
      const body = this._dieBody();
      if (spots) {
        // relance douce : lâché juste au-dessus d'une place vide, petit élan et rotation pour qu'il roule quand même
        const t = spots[j];
        body.position.set(t.x + R() * 0.2, FLOOR_Y + 2.0 + j * 0.6, t.z + R() * 0.2);
        body.velocity.set(R() * 0.6, -2, R() * 0.6);
        body.angularVelocity.set(R() * 14, R() * 14, R() * 14);
      } else {
        body.position.set(col * 1.2 + R() * 0.25, 3.0 + row * 1.25 + Math.random() * 0.4, zc + s * (1.2 + row * 1.1));
        body.velocity.set(R() * 3 - col * 0.8, -1.5 - Math.random() * 2, -s * (3.5 + Math.random() * 2.5));
        body.angularVelocity.set(R() * 30, R() * 30, R() * 30);
      }
      this.world.addBody(body); d.body = body;
      d.root.position.copy(body.position); d.root.quaternion.copy(body.quaternion);
      d.root.scale.setScalar(1); d.root.visible = true; d.state = 'bowl'; d.cross.visible = false;
    });
  }

  _settle(dice, timeout) {
    const t0 = performance.now();
    return new Promise(res => {
      let calm = 0;
      const tick = () => {
        const moving = dice.some(d => d.body && d.body.sleepState !== CANNON.Body.SLEEPING &&
          (d.body.velocity.length() > 0.1 || d.body.angularVelocity.length() > 0.2));
        calm = moving ? 0 : calm + 1;
        if (calm >= 4 || performance.now() - t0 > timeout / this.timeScale) return res();
        setTimeout(tick, 50);
      };
      setTimeout(tick, 400);
    });
  }

  _upFace(d) {
    const q = d.root.quaternion; let best = 0, bv = -2;
    FACE_DIR.forEach((v, k) => { const y = v.clone().applyQuaternion(q).y; if (y > bv) { bv = y; best = k; } });
    return best;
  }

  /** Vrai si le dé repose entièrement face contre le fond plat de son bol. */
  _isFlat(d, p) {
    if (!d.body) return false;
    const q = d.root.quaternion; let bv = -2;
    FACE_DIR.forEach(v => { bv = Math.max(bv, v.clone().applyQuaternion(q).y); });
    const pos = d.body.position, zc = p === 0 ? BOWL_Z : -BOWL_Z;
    const onFloor = Math.abs(pos.y - (FLOOR_Y + HALF)) < 0.04;
    const r = Math.hypot(pos.x, pos.z - zc);
    // (la pente de la paroi suffit à faire pencher un dé posé contre le bord)
    return bv >= FLAT_COS && onFloor && r < FLOOR_R;
  }

  _snapFlat(d, p) {   // sécurité après trop d'essais : pose le dé à plat au centre du bol
    this._dropBody(d);
    const face = this._upFace(d), zc = p === 0 ? BOWL_Z : -BOWL_Z;
    d.root.quaternion.copy(this._uprightQuat(face)); d.root.position.set((Math.random() - 0.5) * 2, FLOOR_Y + HALF, zc + (Math.random() - 0.5) * 2);
  }

  _uprightQuat(face) {
    const n = FACE_DIR[face], u = ICON_UP[face], r = new THREE.Vector3().crossVectors(u, n);
    const ml = new THREE.Matrix4().makeBasis(r, u, n);
    const mw = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0));
    return new THREE.Quaternion().setFromRotationMatrix(mw.multiply(ml.transpose()));
  }

  /** Le dé part en fumée. */
  _vanish(d) {
    const pos = d.root.position.clone();
    this.sfx('smoke', { gap: 60 });
    this._dropBody(d);
    this._smoke(pos);
    return new Promise(res => {
      this.tweens.push({ obj: d.root, p0: pos, p1: pos.clone().add(new THREE.Vector3(0, 0.3, 0)), q0: d.root.quaternion.clone(),
        q1: d.root.quaternion.clone(), t0: performance.now(), dur: 260, arc: 0, scale: [1, 0.05],
        done: () => { d.root.visible = false; d.root.scale.setScalar(1); setTimeout(res, 380 / this.timeScale); } });
    });
  }

  _smoke(pos, n = 18, size = 1) {
    for (let k = 0; k < n; k++) {
      const g = 0.55 + Math.random() * 0.3;
      const mat = new THREE.SpriteMaterial({ map: this.smokeTex, color: new THREE.Color(g, g * 0.97, g * 0.93), transparent: true, depthWrite: false, opacity: 0 });
      mat.rotation = Math.random() * 6.3;
      const sp = new THREE.Sprite(mat);
      const a = Math.random() * Math.PI * 2, sp0 = 0.6 + Math.random() * 1.8;
      sp.position.copy(pos).add(new THREE.Vector3(Math.cos(a) * 0.2, Math.random() * 0.3, Math.sin(a) * 0.2));
      this.root.add(sp);
      this.puffs.push({ sp, t0: performance.now(), dur: 900 + Math.random() * 600, s0: 0.5 * size, s1: (1.6 + Math.random() * 1.4) * size,
        a: 0.75, rot: (Math.random() - 0.5) * 2, v: new THREE.Vector3(Math.cos(a) * sp0, 1 + Math.random() * 1.6, Math.sin(a) * sp0) });
    }
  }

  _smokeTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    for (let k = 0; k < 9; k++) {
      const x = 64 + (Math.random() - 0.5) * 34, y = 64 + (Math.random() - 0.5) * 34, r = 26 + Math.random() * 20;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(c);
  }

  _sparkTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.3, 'rgba(255,200,120,.8)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }

  _crossSprite() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.strokeStyle = '#d02010'; g.lineWidth = 9; g.lineCap = 'round'; g.shadowColor = '#000'; g.shadowBlur = 6;
    g.beginPath(); g.moveTo(14, 14); g.lineTo(50, 50); g.moveTo(50, 14); g.lineTo(14, 50); g.stroke();
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    sp.scale.set(0.9, 0.9, 1); sp.renderOrder = 10; return sp;
  }
}

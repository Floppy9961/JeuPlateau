// Trésor d'un joueur, posé à côté de sa cité. Un tas de pièces grossit avec son or, et à chaque
// palier un nouvel objet vient s'y poser en vrac, sans que les précédents disparaissent :
//   1-9   le tas se forme
//   10-19 petit sac qui grossit, puis s'ouvre et déborde
//   20-29 coupe en or, renversée sur le tas, qui se remplit
//   30-39 coffre en bois ouvert, enfoncé dans le tas, qui se remplit
//   40-49 couronne au sommet, qui se couvre de gemmes
//   50-59 gemmes (rubis, saphirs, émeraudes) semées sur le tas
//   60-69 lingots plantés dans le tas, un toutes les 2 pièces (5 au plus)
//   70-150 un second tas déborde dans le coin, entre la cité et le bord (détail plus bas)
// Repère local : x vers la droite du joueur, +z vers lui ; le fond (−z) est côté centre du plateau.
// Le tas principal tient dans x ∈ [−0.62, 0.62], z ∈ [−1.4, 1.4] ; le coin dans x ∈ [−1.7, −0.55], z ∈ [−1.8, 2.05].
const Tresor = (() => {
  let M = null;   // matériaux et géométries partagés, créés au premier appel (THREE chargé)
  function init() {
    if (M) return M;
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6, ...o });
    const DS = THREE.DoubleSide;
    // L'or brille un peu de lui-même : sans carte d'environnement, le métal seul paraît terne.
    const dore = (color, lueur, o = {}) => std(color, { metalness: 0.35, roughness: 0.32, emissive: lueur, emissiveIntensity: 0.4, ...o });
    const tranche = dore(0xa8721c, 0x3a2200);
    const face = dore(0xf7c948, 0x6b4600);
    M = {
      or: face,
      orDouble: dore(0xf7c948, 0x6b4600, { side: DS }),
      orTas: dore(0xb57e1f, 0x2e1c00, { roughness: 0.55 }),   // plus sombre que les pièces : donne du relief
      orLingot: dore(0xffd25a, 0x8a5c00, { metalness: 0.45, roughness: 0.22, emissiveIntensity: 0.5 }),
      orPiece: [tranche, face, face],
      orLisse: new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.45, roughness: 0.25, emissive: 0x6b4600, emissiveIntensity: 0.4 }),
      cuir: std(0x5a2a18, { roughness: 0.8 }),
      perle: new THREE.MeshStandardMaterial({ color: 0xf6f1e7, roughness: 0.18, metalness: 0.1, emissive: 0x3a3630, emissiveIntensity: 0.5 }),
      diamant: std(0xd6ecff, { metalness: 0.2, roughness: 0.03, emissive: 0x4a7ab8, emissiveIntensity: 0.5 }),
      bois: std(0x6e3f1f, { roughness: 0.85 }),
      boisClair: std(0x8a5530, { roughness: 0.85, side: DS }),
      rainure: std(0x3e2210, { roughness: 1 }),
      fer: std(0x3f3a38, { metalness: 0.5, roughness: 0.45 }),
      toile: std(0xb68c56, { roughness: 0.95, side: DS }),
      corde: std(0x7a2e1e, { roughness: 0.9 }),
      gemmes: [0xe0193f, 0x2563f0, 0x12b860].map((c) =>
        std(c, { metalness: 0.1, roughness: 0.08, emissive: c, emissiveIntensity: 0.35 })),
      piece: new THREE.CylinderGeometry(0.07, 0.07, 0.018, 14),
      boule: new THREE.SphereGeometry(1, 8, 6),
      // Gemme taillée : table plate en haut, pavillon en pointe dessous.
      gemmeHaut: new THREE.CylinderGeometry(0.6, 1, 0.35, 8).translate(0, 0.175, 0),
      gemmeBas: new THREE.ConeGeometry(1, 0.9, 8).rotateX(Math.PI).translate(0, -0.45, 0),
    };
    return M;
  }

  function mesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const lathe = (pts, seg = 10) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  // Hasard fixe par indice : un même montant d'or donne toujours le même tas.
  const aleaBase = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const alea = aleaBase;
  const piece = (parent, x, y, z, rx = 0, rz = 0) => mesh(parent, M.piece, M.orPiece, x, y + 0.009, z, rx, x * 40 + z * 17, rz);
  function gemme(parent, x, y, z, r, i) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.set(0.25 * (i % 3) - 0.2, i * 0.7, 0.3 * ((i + 1) % 2) - 0.15);
    g.scale.setScalar(r);
    mesh(g, M.gemmeHaut, M.gemmes[i % 3]);
    mesh(g, M.gemmeBas, M.gemmes[i % 3]);
    parent.add(g);
    return g;
  }
  // Bosse de pièces (demi-sphère aplatie) avec quelques pièces posées de travers dessus.
  function bosse(parent, x, y, z, rx, ry, rz, pieces = []) {
    mesh(parent, M.boule, M.orTas, x, y, z).scale.set(rx, ry, rz);
    pieces.forEach(([px, pz, a], i) =>
      mesh(parent, M.piece, M.orPiece, x + px, y + ry * 0.75, z + pz, 0.35 * Math.sin(a), a, 0.3 * Math.cos(a + i)));
  }

  // ---------- Le tas ----------
  // Ellipse (plus profonde que large) centrée en (cx, cz), qui s'étale et monte avec l'or ;
  // profil en dôme h = H (1 − d²). Le tas principal plafonne à 70 ; au-delà, le tas déborde dans le coin,
  // entre la cité et le bord du plateau, et grossit jusqu'à 150. Les deux bosses et un « pont » entre elles
  // forment alors un seul relief (T.parties : la hauteur est le maximum des trois dômes).
  const croissance = (n, debut, fin) => Math.pow(Math.min(1, Math.max(0, (n - debut) / (fin - debut))), 0.6);
  function dimensions(n) {
    const t = croissance(n, 5, 70);
    return { cx: 0, cz: 0, rx: 0.12 + 0.46 * t, rz: 0.12 + 0.98 * t, H: 0.05 + 0.3 * t,
      boite: [-0.6, 0.6, -1.36, 1.36] };
  }
  function dimensionsCoin(n) {
    const t = croissance(n, 69, 150);
    return { cx: -1.12, cz: 0.2, rx: 0.15 + 0.33 * t, rz: 0.3 + 1.25 * t, H: 0.05 + 0.25 * t,
      boite: [-1.68, -0.56, -1.75, 1.75] };
  }
  // Dôme qui comble le creux entre les deux tas, pour qu'on ne voie pas où l'un finit et l'autre commence.
  function dimensionsPont(n) {
    const t = croissance(n, 69, 115);
    return { cx: -0.72, cz: 0.08, rx: 0.36 + 0.14 * t, rz: 0.6 + 0.75 * t, H: 0.18 + 0.12 * t,
      boite: [-1.2, -0.25, -1.4, 1.5] };
  }
  const dome = (T, x, z) => Math.max(0, T.H * (1 - ((x - T.cx) / T.rx) ** 2 - ((z - T.cz) / T.rz) ** 2));
  const hauteur = (T, x, z) => (T.parties ? Math.max(...T.parties.map((P) => dome(P, x, z))) : dome(T, x, z));
  const HAUT = new THREE.Vector3(0, 1, 0);
  function normale(T, x, z) {
    if (hauteur(T, x, z) <= 0) return HAUT.clone();
    if (T.parties) {
      const e = 0.01;
      return new THREE.Vector3(hauteur(T, x - e, z) - hauteur(T, x + e, z), 2 * e, hauteur(T, x, z - e) - hauteur(T, x, z + e)).normalize();
    }
    return new THREE.Vector3(2 * T.H * (x - T.cx) / T.rx ** 2, 1, 2 * T.H * (z - T.cz) / T.rz ** 2).normalize();
  }
  const surTas = (T, u, v) => [T.cx + u * T.rx, T.cz + v * T.rz];
  // Pose un objet sur le tas en (u, v) relatifs à sa taille : il suit la pente (en partie), s'y enfonce,
  // et prend une inclinaison propre pour faire désordre.
  function poser(parent, obj, T, u, v, { enfonce = 0, suivre = 0.7, rx = 0, ry = 0, rz = 0 } = {}) {
    const [x, z] = surTas(T, u, v);
    obj.position.set(x, hauteur(T, x, z) - enfonce, z);
    const n = HAUT.clone().lerp(normale(T, x, z), suivre).normalize();
    obj.quaternion.setFromUnitVectors(HAUT, n).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)));
    parent.add(obj);
    return obj;
  }

  function monticule(parent, T) {
    const geo = new THREE.SphereGeometry(1, 22, 7, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = T.cx + p.getX(i) * T.rx, z = T.cz + p.getZ(i) * T.rz;
      // Bosses irrégulières, nulles au bord pour rester posé à plat.
      const bord = 1 - ((x - T.cx) / T.rx) ** 2 - ((z - T.cz) / T.rz) ** 2;
      const bosses = 0.12 * T.H * Math.sin(x * 19 + 1) * Math.sin(z * 13 + 2) * Math.max(0, bord);
      p.setXYZ(i, x, hauteur(T, x, z) + bosses - 0.006, z);
    }
    geo.computeVertexNormals();
    mesh(parent, geo, M.orTas);
  }
  // Relief d'un seul tenant pour plusieurs dômes : une grille déformée par la hauteur combinée.
  // Hors du tas, les sommets passent sous le plateau.
  function reliefFusionne(parent, T) {
    const x0 = Math.min(...T.parties.map((P) => P.cx - P.rx)), x1 = Math.max(...T.parties.map((P) => P.cx + P.rx));
    const z0 = Math.min(...T.parties.map((P) => P.cz - P.rz)), z1 = Math.max(...T.parties.map((P) => P.cz + P.rz));
    const pas = 0.03;
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / pas), Math.ceil((z1 - z0) / pas));
    geo.rotateX(-Math.PI / 2);
    geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const h = hauteur(T, x, z);
      const bosses = 0.4 * h * 0.12 * Math.sin(x * 19 + 1) * Math.sin(z * 13 + 2);
      p.setY(i, h > 0 ? h + bosses - 0.006 : -0.03);
    }
    geo.computeVertexNormals();
    mesh(parent, geo, M.orTas);
  }

  // Pièces éparpillées sur le tas (penchées selon la pente, quelques-unes sur la tranche)
  // et d'autres qui ont roulé au pied.
  function piecesDuTas(parent, T, surTas, auSol, graine = 0) {
    const alea = (i) => aleaBase(i + graine);
    const [x0, x1, z0, z1] = T.boite;
    const im = new THREE.InstancedMesh(M.piece, M.orPiece, surTas + auSol);
    const o = new THREE.Object3D();
    const q = new THREE.Quaternion();
    for (let i = 0; i < surTas; i++) {
      const r = Math.sqrt(alea(i * 3 + 1)) * 0.96, a = alea(i * 3 + 2) * Math.PI * 2;
      const x = T.cx + Math.cos(a) * r * T.rx, z = T.cz + Math.sin(a) * r * T.rz;
      const debout = i % 11 === 5;
      o.position.set(x, hauteur(T, x, z) + (debout ? 0.05 : 0.004), z);
      o.quaternion.setFromUnitVectors(HAUT, normale(T, x, z));
      const b = alea(i * 3 + 3);
      o.quaternion.multiply(q.setFromEuler(new THREE.Euler(debout ? 1.35 : (b - 0.5) * 0.9, b * 6.3, (alea(i + 0.5) - 0.5) * 0.8)));
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    }
    for (let j = 0; j < auSol; j++) {
      const a = alea(j * 5 + 7) * Math.PI * 2, d = 1.02 + alea(j * 5 + 8) * 0.32;
      const x = Math.max(x0, Math.min(x1, T.cx + Math.cos(a) * d * T.rx));
      const z = Math.max(z0, Math.min(z1, T.cz + Math.sin(a) * d * T.rz));
      const appuyee = j % 6 === 2;   // adossée au pied du tas
      o.position.set(x, hauteur(T, x, z) + (appuyee ? 0.04 : 0.009 + (j % 3) * 0.004), z);
      o.rotation.set(appuyee ? 1.1 : (alea(j) - 0.5) * 0.12, a + Math.PI / 2, appuyee ? 0 : (alea(j + 3) - 0.5) * 0.12);
      o.updateMatrix();
      im.setMatrixAt(surTas + j, o.matrix);
    }
    im.castShadow = true;
    parent.add(im);
  }

  // 1-5 pièces : pas encore de tas, juste quelques pièces empilées.
  const PETIT_TAS = [[0, 0, 0, 0.05, 0.02], [0.11, 0, 0.04, -0.06, 0.05], [-0.09, 0, 0.08, 0.05, -0.07], [-0.04, 0, -0.1, 0.08, 0.03], [0.03, 1, 0.03, 0.14, -0.06]];
  function petitTas(parent, n) {
    PETIT_TAS.slice(0, n).forEach(([x, c, z, rx, rz], i) => piece(parent, x, c * 0.02 + i * 0.0015, z, rx, rz));
  }

  // ---------- 10-19 : sac ----------
  // Plis de toile : le rayon ondule autour de l'axe, plus fort au milieu du sac et dans la fronce.
  function plis(geo) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const f = 1 + (y < 0.21 ? 0.07 * Math.sin(Math.PI * y / 0.21) : 0.12) * Math.sin(a * 7);
      p.setX(i, x * f);
      p.setZ(i, z * f);
    }
    geo.computeVertexNormals();
    return geo;
  }
  // Cordelette nouée autour du col, avec un bout qui pend.
  function lien(g, r, y) {
    mesh(g, new THREE.TorusGeometry(r, 0.015, 5, 12), M.corde, 0, y, 0, Math.PI / 2);
    mesh(g, new THREE.CylinderGeometry(0.011, 0.011, 0.11, 5), M.corde, r + 0.01, y - 0.045, 0.02, 0.2, 0, 0.35);
    mesh(g, M.boule, M.corde, r + 0.03, y - 0.1, 0.03).scale.setScalar(0.02);
  }
  function sac(k) {
    const g = new THREE.Group();
    g.scale.setScalar(0.7 + 0.06 * Math.min(k, 5));
    // Sac affaissé : large en bas, plis verticaux dans la toile.
    const corps = [[0.001, 0], [0.14, 0.004], [0.185, 0.04], [0.185, 0.09], [0.155, 0.15], [0.1, 0.2]];
    if (k < 5) {
      // Fermé, noué, avec la toile froncée qui s'évase au-dessus du lien.
      mesh(g, plis(lathe([...corps, [0.05, 0.235], [0.045, 0.25], [0.08, 0.275], [0.115, 0.31], [0.095, 0.322], [0.04, 0.3], [0.001, 0.29]], 14)), M.toile);
      lien(g, 0.052, 0.245);
      return g;
    }
    // Ouvert et débordant : le col s'évase, une bosse de pièces dépasse, des pièces glissent le long.
    mesh(g, plis(lathe([...corps, [0.085, 0.235], [0.1, 0.262], [0.14, 0.285]], 14)), M.toile);
    lien(g, 0.09, 0.24);
    bosse(g, 0, 0.265, 0, 0.12, 0.065, 0.12, [[0.03, 0.02, 0.4], [-0.04, -0.01, 2.1]]);
    const COULEE = [[0.15, 0.2, 0.08, 0.9, -0.5], [0.12, 0.12, 0.16, 1.1, -0.2], [0.17, 0.05, 0.13, 1.3, 0.1], [0.08, 0.27, 0.12, 0.5, -0.3]];
    COULEE.slice(0, k - 5).forEach(([x, y, z, rx, rz]) => piece(g, x, y, z, rx, rz));
    return g;
  }

  // ---------- 20-29 : coupe ----------
  // Rayon intérieur du calice en fonction de la hauteur (suit le profil ci-dessous).
  const CALICE = [[0.205, 0], [0.23, 0.08], [0.3, 0.12], [0.38, 0.13]];
  function rayonCalice(y) {
    for (let i = 1; i < CALICE.length; i++) {
      const [y0, r0] = CALICE[i - 1], [y1, r1] = CALICE[i];
      if (y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
    }
    return CALICE[CALICE.length - 1][1];
  }
  function coupe(k) {
    const g = new THREE.Group();
    mesh(g, lathe([
      [0.001, 0], [0.1, 0], [0.1, 0.02], [0.035, 0.04], [0.02, 0.08], [0.02, 0.15], [0.05, 0.168], [0.03, 0.19],
      [0.09, 0.225], [0.135, 0.3], [0.145, 0.38], [0.13, 0.385],
      [0.12, 0.3], [0.08, 0.23], [0.001, 0.205],
    ], 12), M.orDouble);
    // Couronne de rubis sertis autour du calice
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      gemme(g, Math.sin(a) * 0.128, 0.28, Math.cos(a) * 0.128, 0.022, 0);
    }
    // Niveau de pièces dans le calice : de 1/10 à ras bord, puis une bosse qui dépasse.
    const f = (k + 1) / 10;
    const y = 0.205 + f * 0.17;
    const h = y - 0.205;
    mesh(g, new THREE.CylinderGeometry(rayonCalice(y) * 0.97, 0.01, h, 12), M.orTas, 0, 0.205 + h / 2, 0);
    if (k >= 9) bosse(g, 0, 0.375, 0, 0.125, 0.05, 0.125, [[0.03, 0.03, 0.8], [-0.05, 0, 2.6], [0.02, -0.05, 4.2]]);
    else if (k >= 3) piece(g, 0.02, y - 0.012, 0.01, 0.2, 0.1);
    return g;
  }

  // ---------- 30-39 : coffre ----------
  function coffre(k) {
    const g = new THREE.Group();
    const W = 0.74, D = 0.42, H = 0.27, t = 0.032;
    mesh(g, new THREE.BoxGeometry(W, t, D), M.bois, 0, t / 2, 0);
    for (const sz of [-1, 1]) {
      mesh(g, new THREE.BoxGeometry(W, H, t), M.bois, 0, H / 2, sz * (D / 2 - t / 2));
      // Planches : rainures horizontales
      for (const y of [0.09, 0.18]) mesh(g, new THREE.BoxGeometry(W - 0.01, 0.006, 0.004), M.rainure, 0, y, sz * (D / 2 + 0.001));
    }
    for (const sx of [-1, 1]) {
      mesh(g, new THREE.BoxGeometry(t, H, D - 2 * t), M.bois, sx * (W / 2 - t / 2), H / 2, 0);
      // Ferrures verticales, cerclage du haut et coins dorés
      for (const sz of [-1, 1]) {
        mesh(g, new THREE.BoxGeometry(0.045, H + 0.006, 0.012), M.fer, sx * 0.22, H / 2, sz * (D / 2 + 0.006));
        mesh(g, new THREE.BoxGeometry(0.05, H + 0.012, 0.05), M.or, sx * (W / 2 - 0.02), H / 2, sz * (D / 2 - 0.02));
      }
    }
    mesh(g, new THREE.BoxGeometry(W + 0.012, 0.022, 0.012), M.fer, 0, H - 0.011, D / 2 + 0.006);
    // Serrure
    mesh(g, new THREE.BoxGeometry(0.09, 0.1, 0.016), M.or, 0, H - 0.07, D / 2 + 0.01);
    mesh(g, new THREE.BoxGeometry(0.016, 0.035, 0.01), M.rainure, 0, H - 0.075, D / 2 + 0.02);

    // Couvercle bombé, ouvert vers l'arrière autour de la charnière.
    const charniere = new THREE.Group();
    charniere.position.set(0, H, -D / 2);
    charniere.rotation.x = -1.95;
    g.add(charniere);
    // Demi-cylindre couché selon x ; scale.x aplatit sa hauteur.
    const dome = (rayon, larg, mat, x = 0) =>
      mesh(charniere, new THREE.CylinderGeometry(rayon, rayon, larg, 9, 1, false, 0, Math.PI), mat, x, 0, D / 2, 0, 0, Math.PI / 2);
    dome(D / 2, W, M.boisClair).scale.set(0.55, 1, 1);
    for (const sx of [-1, 1]) dome(D / 2 + 0.006, 0.045, M.fer, sx * 0.22).scale.set(0.57, 1, 1.02);

    // Pièces à l'intérieur : le niveau monte jusqu'au bord, puis une bosse déborde.
    const f = (k + 1) / 10;
    const h = 0.02 + f * (H - t - 0.02);
    mesh(g, new THREE.BoxGeometry(W - 2 * t, h, D - 2 * t), M.orTas, 0, t + h / 2, 0);
    const SURFACE = [[-0.2, 0.05, 0.5], [0.13, -0.06, 1.9], [0.24, 0.07, 3.1], [-0.05, -0.09, 4.4]];
    if (k >= 9) bosse(g, 0, H, 0, 0.31, 0.07, 0.17, [[-0.16, 0.02, 0.6], [0.1, -0.04, 2.2], [0.2, 0.05, 3.5], [-0.02, 0.06, 5.1]]);
    else SURFACE.slice(0, 1 + Math.floor(k / 3)).forEach(([x, z, a]) => piece(g, x, t + h - 0.008, z, 0.15 * Math.sin(a), 0.15 * Math.cos(a)));
    return g;
  }

  // ---------- 40-49 : couronne ----------
  function couronne(nGemmes) {
    const c = new THREE.Group();
    c.scale.setScalar(1.3);
    mesh(c, new THREE.CylinderGeometry(0.13, 0.115, 0.075, 10, 1, true), M.orDouble, 0, 0.0375, 0);
    mesh(c, new THREE.TorusGeometry(0.117, 0.012, 4, 10), M.or, 0, 0.004, 0, Math.PI / 2);
    mesh(c, new THREE.TorusGeometry(0.131, 0.01, 4, 10), M.or, 0, 0.074, 0, Math.PI / 2);
    // 10 emplacements de gemmes : 5 serties dans le bandeau, puis 5 au bout des pointes.
    const slots = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const [sa, ca] = [Math.sin(a), Math.cos(a)];
      mesh(c, new THREE.ConeGeometry(0.04, 0.1, 4), M.or, sa * 0.128, 0.12, ca * 0.128, 0, a + Math.PI / 4, 0);
      slots[i] = [sa * 0.132, 0.037, ca * 0.132, 0.024];
      slots[5 + i] = [sa * 0.128, 0.19, ca * 0.128, 0.024];
    }
    slots.forEach(([x, y, z, r], i) => {
      if (i < nGemmes) gemme(c, x, y, z, r, i);
      else if (i >= 5) mesh(c, M.boule, M.or, x, y - 0.006, z).scale.setScalar(0.014);
    });
    return c;
  }

  // ---------- Ce qui se pose sur le tas, en (u, v) relatifs à sa taille ----------
  const SEMIS = [[-0.2, -0.05], [0.4, 0.05], [-0.45, 0.55], [0.15, 0.62], [-0.08, 0.3], [0.62, 0.5], [-0.72, -0.1], [0.35, -0.3], [-0.25, 0.82], [0.5, 0.82]];
  // [u, v, lacet, inclinaison]
  const LINGOTS = [[-0.3, 0.6, 0.3, 0.7], [0.3, 0.72, -0.5, -0.75], [-0.62, -0.2, 1.2, 0.8], [0.6, -0.1, -1.0, -0.7], [0.0, 0.42, 1.6, 0.55]];
  let geoLingot = null;

  // ---------- 70-150 : le trésor déborde dans le coin ----------
  //   70-79   un second tas se forme dans le coin et grossit jusqu'à 150
  //   80-89   colonnes de pièces empilées le long du bord, une par point
  //   90-99   épée plantée dans le tas, une gemme de plus sur la garde à chaque point
  //   100-109 colliers de perles drapés sur les tas, un toutes les 2 pièces
  //   110-119 pile de lingots sur le second tas, un toutes les 2 pièces
  //   120-129 globe crucigère (120), puis sceptre (125)
  //   130-139 bouclier d'or adossé au tas, une gemme de plus sur le pourtour à chaque point
  //   140-150 gros diamant qui grossit jusqu'à 150

  // Colonnes de pièces : rangée devant la cité, hauteurs irrégulières, pièces un peu décalées.
  function colonnes(parent, nb) {
    for (let i = 0; i < nb; i++) {
      const x = -1.5 + i * 0.19, z = 1.98 + (i % 2) * 0.05;
      const hauteurCol = 4 + ((i * 5) % 7);
      for (let k = 0; k < hauteurCol; k++) {
        const m = mesh(parent, M.piece, M.orPiece, x + (alea(i * 31 + k) - 0.5) * 0.02, 0.009 + k * 0.019, z + (alea(i * 17 + k) - 0.5) * 0.02, 0, k * 0.7, 0);
        if (k === hauteurCol - 1 && i % 3 === 1) m.rotation.x = 0.25;   // la dernière glisse
      }
    }
  }

  // Épée (pointe en bas, le long de +y) :
  //   lame biseautée qui s'effile en pointe, gorge creusée sur les deux faces ;
  //   garde aux quillons recourbés vers la lame, terminés par des boules ;
  //   fusée gainée de cuir avec un fil d'or enroulé en hélice, bagues aux deux bouts ;
  //   pommeau en disque. Jusqu'à 9 gemmes serties sur la garde et le pommeau.
  function epee(nGemmes) {
    const g = new THREE.Group();
    const acier = new THREE.MeshStandardMaterial({ color: 0xe4e9ef, metalness: 0.35, roughness: 0.22, flatShading: true, emissive: 0x3a4048, emissiveIntensity: 0.5 });
    const gorge = new THREE.MeshStandardMaterial({ color: 0x7d8792, metalness: 0.3, roughness: 0.4 });
    const BASE = 0.6;   // talon de la lame, sous la garde

    // Lame : profil extrudé, biseau sur tout le pourtour (le fil), pointe en ogive.
    const profil = new THREE.Shape();
    profil.moveTo(-0.02, BASE);
    profil.lineTo(0.02, BASE);
    profil.lineTo(0.016, 0.1);
    profil.quadraticCurveTo(0.011, 0.0, 0, -0.06);
    profil.quadraticCurveTo(-0.011, 0.0, -0.016, 0.1);
    profil.closePath();
    const lame = new THREE.ExtrudeGeometry(profil, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.011, bevelSegments: 1, curveSegments: 8 });
    lame.translate(0, 0, -0.002);
    mesh(g, lame, acier);
    for (const sz of [-1, 1]) mesh(g, new THREE.BoxGeometry(0.009, 0.4, 0.002), gorge, 0, BASE - 0.22, sz * 0.0072);
    // Ricasso doré qui coiffe le talon de la lame
    mesh(g, new THREE.BoxGeometry(0.05, 0.03, 0.024), M.orLisse, 0, BASE - 0.005, 0);

    // Garde : quillons recourbés vers la lame (tube le long d'une courbe), boules aux extrémités.
    const courbe = new THREE.QuadraticBezierCurve3(V3(-0.16, BASE - 0.03, 0), V3(0, BASE + 0.06, 0), V3(0.16, BASE - 0.03, 0));
    mesh(g, new THREE.TubeGeometry(courbe, 24, 0.012, 8), M.orLisse);
    for (const sx of [-1, 1]) mesh(g, new THREE.SphereGeometry(0.02, 12, 8), M.orLisse, sx * 0.16, BASE - 0.03, 0);
    mesh(g, new THREE.BoxGeometry(0.064, 0.04, 0.036), M.orLisse, 0, BASE + 0.03, 0);

    // Fusée : cuir légèrement renflé, fil d'or en hélice, bagues.
    const y0 = BASE + 0.05, y1 = BASE + 0.19;
    const rFusee = (t) => 0.0165 + 0.003 * Math.sin(Math.PI * t);
    mesh(g, new THREE.LatheGeometry([0, 0.25, 0.5, 0.75, 1].map((t) => new THREE.Vector2(rFusee(t), y0 + t * (y1 - y0))), 14), M.cuir);
    const helice = new THREE.Curve();
    helice.getPoint = (t) => {
      const a = t * Math.PI * 2 * 6, r = rFusee(t) + 0.0015;
      return V3(Math.cos(a) * r, y0 + t * (y1 - y0), Math.sin(a) * r);
    };
    mesh(g, new THREE.TubeGeometry(helice, 120, 0.0022, 4), M.orLisse);
    for (const y of [y0, y1]) mesh(g, new THREE.TorusGeometry(0.018, 0.005, 6, 16), M.orLisse, 0, y, 0, Math.PI / 2);

    // Pommeau en disque, face tournée vers l'avant (+z)
    const pommeau = new THREE.LatheGeometry([[0, -0.016], [0.03, -0.014], [0.042, -0.006], [0.042, 0.006], [0.03, 0.014], [0, 0.016]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 20);
    pommeau.rotateX(Math.PI / 2);
    mesh(g, pommeau, M.orLisse, 0, y1 + 0.045, 0);
    mesh(g, new THREE.SphereGeometry(0.012, 10, 6), M.orLisse, 0, y1 + 0.093, 0);

    const SERTIS = [
      [0, y1 + 0.045, 0.018, 0.022], [0, BASE + 0.03, 0.02, 0.018], [0, y1 + 0.045, -0.018, 0.02], [0, BASE + 0.03, -0.02, 0.016],
      [-0.16, BASE - 0.03, 0.017, 0.013], [0.16, BASE - 0.03, 0.017, 0.013],
      [-0.08, BASE + 0.012, 0.012, 0.011], [0.08, BASE + 0.012, 0.012, 0.011], [0, y1 + 0.1, 0, 0.012],
    ];
    SERTIS.slice(0, nGemmes).forEach(([x, y, z, r], i) => gemme(g, x, y, z, r, i).rotation.set(Math.PI / 2, 0, 0));
    return g;
  }

  // Collier de perles posé sur un tas, en arc qui épouse sa surface, avec un pendentif.
  // [tas (0 principal, 1 coin), u, v du centre, rayon relatif, angle de début, angle de fin]
  const COLLIERS = [[1, -0.1, 0.05, 0.55, 0.3, 2.6], [0, 0.0, -0.1, 0.62, 3.3, 5.6], [1, 0.1, 0.4, 0.4, 3.6, 6.0],
    [0, 0.1, 0.35, 0.45, 0.5, 2.5], [1, -0.05, -0.45, 0.4, 2.5, 5.2]];
  function collier(parent, T, [_, u, v, r, a0, a1], i) {
    const nb = 26;
    let milieu = null;
    for (let k = 0; k <= nb; k++) {
      const a = a0 + ((a1 - a0) * k) / nb;
      const [x, z] = surTas(T, u + Math.cos(a) * r, v + Math.sin(a) * r);
      const y = hauteur(T, x, z) + 0.016;
      mesh(parent, M.boule, M.perle, x, y, z).scale.setScalar(0.017);
      if (k === nb / 2) milieu = [x, y, z];
    }
    gemme(parent, milieu[0], milieu[1] + 0.01, milieu[2], 0.032, i);
  }

  // Pile de lingots bien rangée (3 dessous, 2 dessus), posée sur le second tas.
  function pileLingots(nb) {
    const g = new THREE.Group();
    [[-0.27, 0], [0, 0], [0.27, 0], [-0.135, 1], [0.135, 1]].slice(0, nb).forEach(([x, c]) =>
      mesh(g, geoLingot, M.orLingot, x, 0.03 + c * 0.06, 0));
    g.scale.setScalar(0.9);
    return g;
  }

  // Globe crucigère : sphère d'or ceinturée, croix au sommet, rubis sur la ceinture.
  function globe() {
    const g = new THREE.Group();
    const lisse = M.orLisse;
    mesh(g, new THREE.SphereGeometry(0.09, 20, 14), lisse, 0, 0.09, 0);
    mesh(g, new THREE.TorusGeometry(0.091, 0.008, 6, 28), M.or, 0, 0.09, 0, Math.PI / 2);
    mesh(g, new THREE.TorusGeometry(0.091, 0.008, 6, 28), M.or, 0, 0.09, 0);
    mesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6), M.or, 0, 0.215, 0);
    mesh(g, new THREE.BoxGeometry(0.06, 0.014, 0.014), M.or, 0, 0.225, 0);
    for (let k = 0; k < 4; k++) gemme(g, Math.sin(k * 1.57) * 0.097, 0.09, Math.cos(k * 1.57) * 0.097, 0.014, 0);
    return g;
  }
  // Sceptre couché : tige d'or à bagues, fleuron, gros saphir au bout.
  function sceptre() {
    const g = new THREE.Group();
    mesh(g, new THREE.CylinderGeometry(0.014, 0.018, 0.62, 10), M.orLisse, 0, 0, 0, 0, 0, Math.PI / 2);
    [-0.25, -0.05, 0.15, 0.27].forEach((x) => mesh(g, new THREE.TorusGeometry(0.02, 0.007, 6, 14), M.or, x, 0, 0, 0, Math.PI / 2));
    for (let k = 0; k < 4; k++) mesh(g, new THREE.ConeGeometry(0.015, 0.06, 5), M.or, 0.34, Math.sin(k * 1.57) * 0.03, Math.cos(k * 1.57) * 0.03, Math.cos(k * 1.57) * 0.8, 0, -Math.PI / 2 - Math.sin(k * 1.57) * 0.8);
    gemme(g, 0.37, 0, 0, 0.04, 1).rotation.z = -Math.PI / 2;
    mesh(g, M.boule, M.or, -0.32, 0, 0).scale.setScalar(0.025);
    return g;
  }

  // Bouclier rond en or : umbo central, rebord, rayons ciselés ; jusqu'à 10 gemmes sur le pourtour.
  function bouclier(nGemmes) {
    const g = new THREE.Group();
    const R = 0.24;
    mesh(g, new THREE.CylinderGeometry(R, R, 0.025, 28), M.orLisse, 0, 0, 0);
    mesh(g, new THREE.TorusGeometry(R, 0.014, 6, 32), M.or, 0, 0.012, 0, Math.PI / 2);
    mesh(g, new THREE.SphereGeometry(0.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.or, 0, 0.012, 0);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      mesh(g, new THREE.BoxGeometry(0.11, 0.006, 0.012), M.or, Math.cos(a) * 0.13, 0.014, Math.sin(a) * 0.13, 0, -a, 0);
    }
    for (let k = 0; k < nGemmes; k++) {
      const a = (k / 10) * Math.PI * 2;
      gemme(g, Math.cos(a) * (R - 0.04), 0.022, Math.sin(a) * (R - 0.04), 0.022, k);
    }
    gemme(g, 0, 0.085, 0, 0.03, 0);
    return g;
  }

  // Tm : le relief fusionné, vu depuis le tas principal ; T : le même, repéré sur la bosse du coin.
  function coin(g, n, Tm) {
    const [, coinT, pontT] = Tm.parties;
    const T = { ...coinT, parties: Tm.parties };
    piecesDuTas(g, T, Math.min(150, Math.round(12 + (n - 70) * 1.7)), Math.min(30, Math.floor((n - 69) * 0.4)), 5000);
    piecesDuTas(g, { ...pontT, parties: Tm.parties }, Math.min(60, Math.round(8 + (n - 70) * 0.8)), 0, 9000);
    if (n >= 80) colonnes(g, Math.min(n - 79, 10));
    if (n >= 90) poser(g, epee(Math.min(n - 90, 9)), T, 0.3, -0.45, { enfonce: 0.28, suivre: 0.2, rx: -0.35, ry: 0.5, rz: 0.25 });
    if (n >= 100) COLLIERS.slice(0, Math.min(Math.floor((n - 100) / 2) + 1, 5)).forEach((c, i) =>
      collier(g, c[0] === 1 ? T : Tm, c, i));
    if (n >= 110) poser(g, pileLingots(Math.min(Math.floor((n - 110) / 2) + 1, 5)), T, -0.05, 0.62, { enfonce: 0.02, suivre: 0.5, ry: 1.45 });
    if (n >= 120) poser(g, globe(), T, -0.25, 0.08, { enfonce: 0.03, suivre: 0.6 });
    if (n >= 125) poser(g, sceptre(), T, 0.25, 0.25, { enfonce: 0.0, suivre: 0.9, ry: 1.35, rx: 0.1 });
    if (n >= 130) poser(g, bouclier(Math.min(n - 129, 10)), T, 0.0, -0.85, { enfonce: -0.12, suivre: 0, rx: 1.15, ry: 0.15 });
    if (n >= 140) {
      // Le diamant trône sur un petit présentoir d'or.
      const d = new THREE.Group();
      const r = 0.05 + Math.min(n - 140, 10) * 0.008;
      mesh(d, new THREE.CylinderGeometry(0.035, 0.05, 0.04, 12), M.orLisse, 0, 0.02, 0);
      const pierre = new THREE.Group();
      pierre.position.y = 0.04 + r * 0.9;
      pierre.scale.setScalar(r);
      mesh(pierre, M.gemmeHaut, M.diamant);
      mesh(pierre, M.gemmeBas, M.diamant);
      d.add(pierre);
      poser(g, d, T, -0.35, -0.42, { enfonce: 0.01, suivre: 0.3 });
    }
  }

  function construire(n) {
    init();
    const g = new THREE.Group();
    if (n >= 1 && n < 6) petitTas(g, n);
    if (n >= 6) {
      const T1 = dimensions(n);
      const T = n >= 70 ? { ...T1, parties: [T1, dimensionsCoin(n), dimensionsPont(n)] } : T1;
      if (T.parties) reliefFusionne(g, T);
      else monticule(g, T);
      piecesDuTas(g, T, Math.min(170, Math.round(12 + (n - 6) * 2.4)), Math.min(40, Math.floor((n - 4) * 0.65)));
      if (n >= 30) poser(g, coffre(Math.min(n - 30, 9)), T, 0.02, -0.5, { enfonce: 0.08, suivre: 0.45, rx: 0.08, ry: 0.14, rz: -0.07 });
      if (n >= 10) poser(g, sac(Math.min(n - 10, 9)), T, -0.52, 0.3, { enfonce: 0, suivre: 0.55, ry: 0.4, rz: 0.15 });
      if (n >= 20) poser(g, coupe(Math.min(n - 20, 9)), T, 0.45, 0.28, { enfonce: 0.05, suivre: 0.7, ry: -0.6, rz: -0.32 });
      if (n >= 40) poser(g, couronne(Math.min(n - 39, 10)), T, 0.12, 0.12, { enfonce: -0.03, suivre: 0.3, rx: -0.3, ry: 0.6, rz: 0.12 });
      if (n >= 50) SEMIS.slice(0, Math.min(n - 49, 10)).forEach(([u, v], i) => {
        const [x, z] = surTas(T, u, v);
        gemme(g, x, hauteur(T, x, z) + 0.02, z, 0.045, i + 1);
      });
      if (n >= 60) {
        if (!geoLingot) {
          geoLingot = new THREE.CylinderGeometry(0.06, 0.085, 0.06, 4);
          geoLingot.rotateY(Math.PI / 4);
          geoLingot.scale(2, 1, 1);
        }
        LINGOTS.slice(0, Math.min(Math.floor((n - 60) / 2) + 1, 5)).forEach(([u, v, lacet, incl]) =>
          // Plantés de biais dans le tas : un bout dépasse nettement.
          poser(g, new THREE.Mesh(geoLingot, M.orLingot), T, u, v, { enfonce: -0.04, suivre: 0.5, ry: lacet, rz: incl, rx: incl * 0.3 }).scale.setScalar(1.15));
      }
      if (n >= 70) coin(g, n, T);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  return { construire };
})();

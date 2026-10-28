// Modèles 3D lowpoly des cartes, construits en code avec Three.js.
// Chaque modèle est posé sur un socle peint à la couleur de sa catégorie (repérable d'un coup d'œil),
// dont la forme indique le tier (Âge) de la carte :
//   T1 : 1 marche, liseré bronze, 1 rivet
//   T2 : 2 marches, liseré argent, 2 rivets
//   T3 : 3 marches, liseré or, 3 rivets + fleurons dorés
const Modeles = (() => {
  const TAILLE = 320;
  const TIERS = {
    1: { marches: 1, lisere: 0xb8793a },
    2: { marches: 2, lisere: 0xd5dde4 },
    3: { marches: 3, lisere: 0xe8b53c },
  };
  // Couleur des marches par catégorie (mêmes teintes que les cartes, un peu plus vives pour ressortir sur le plateau).
  const COULEUR_CAT = {
    marron: 0x8a5228, gris: 0x8c9098, bleu: 0x2f74c4, vert: 0x2f9a52,
    jaune: 0xd9a51f, rouge: 0xc23a30, violet: 0x7a45b0,
  };
  const TIER_AGE = { I: 1, II: 2, III: 3 };

  let renderer = null;
  let camera = null;
  const cache = new Map();

  const dispo = () => typeof THREE !== 'undefined';

  const mat = (color, opts = {}) =>
    new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...opts });

  function mesh(geo, materiau, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, materiau);
    m.position.set(x, y, z);
    return m;
  }

  // Petit générateur pseudo-aléatoire : un même modèle est identique à chaque rendu.
  function hasard(graine) {
    let s = graine;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  function init() {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(TAILLE, TAILLE);
    camera = new THREE.PerspectiveCamera(29, 1, 0.1, 50);
    camera.position.set(0, 3.0, 4.9);
    camera.lookAt(0, 0.4, 0);
  }

  function nouvelleScene() {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff4dd, 0x4a3c2c, 0.6));
    const soleil = new THREE.DirectionalLight(0xfff2e0, 0.75);
    soleil.position.set(3, 5, 4);
    scene.add(soleil);
    const contre = new THREE.DirectionalLight(0x9fc4ff, 0.25);
    contre.position.set(-4, 2, -3);
    scene.add(contre);
    return scene;
  }

  // ---------- Socle de tier ----------

  // Hexagone avec une face (et non un coin) tournée vers la caméra.
  const hexa = (rHaut, rBas, h) => new THREE.CylinderGeometry(rHaut, rBas, h, 6, 1, false, Math.PI / 6);

  function socle(tier, dessus, categorie) {
    const t = TIERS[tier];
    const couleur = new THREE.Color(COULEUR_CAT[categorie] ?? 0x8a6440);
    const g = new THREE.Group();
    const h = 0.14;
    let y = 0;
    let r = 1.25 + t.marches * 0.12;
    const rivetsY = h / 2;
    const rivetsZ = (r + 0.04) * Math.cos(Math.PI / 6) + 0.01;
    for (let i = 0; i < t.marches; i++) {
      // Marches de plus en plus claires vers le haut : les étages se distinguent même de la même couleur.
      const teinte = couleur.clone().offsetHSL(0, 0, (i - (t.marches - 1)) * 0.06);
      g.add(mesh(hexa(r, r + 0.04, h), mat(teinte), 0, y + h / 2, 0));
      y += h;
      r -= 0.12;
    }
    // Liseré de métal sous le dessus
    const metal = mat(t.lisere, { metalness: 0.2, roughness: 0.35, emissive: t.lisere, emissiveIntensity: 0.25 });
    g.add(mesh(hexa(r + 0.07, r + 0.07, 0.05), metal, 0, y + 0.025, 0));
    y += 0.05;
    g.add(mesh(hexa(r, r + 0.02, 0.08), mat(dessus), 0, y + 0.04, 0));
    y += 0.08;

    // Rivets en façade de la marche du bas : autant que le tier
    for (let i = 0; i < tier; i++) {
      const x = (i - (tier - 1) / 2) * 0.24;
      g.add(mesh(new THREE.OctahedronGeometry(0.07), metal, x, rivetsY, rivetsZ));
    }
    // Fleurons dorés aux coins du T3
    if (tier === 3) {
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i / 6) * Math.PI * 2;
        g.add(mesh(new THREE.ConeGeometry(0.06, 0.2, 4), metal, Math.sin(a) * (r + 0.03), y + 0.1, Math.cos(a) * (r + 0.03)));
      }
    }
    return { groupe: g, y };
  }

  // ---------- Éléments réutilisables ----------

  const BOIS = { ecorce: 0x6b4423, coeur: 0xe2b77a, manche: 0xa8743f };

  function sapin(taille, alea) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 5), mat(BOIS.ecorce), 0, 0.15, 0));
    const verts = [0x2f6b3a, 0x3a7d44, 0x48904f];
    [[0.46, 0.5, 0.42], [0.36, 0.44, 0.72], [0.24, 0.38, 0.98]].forEach(([r, h, y], i) => {
      const cone = mesh(new THREE.ConeGeometry(r, h, 6), mat(verts[i]), 0, y, 0);
      cone.rotation.y = alea() * Math.PI;
      g.add(cone);
    });
    g.scale.setScalar(taille);
    return g;
  }

  // Bûche couchée : écorce sur le côté, bois clair aux extrémités.
  function buche(longueur, rayon) {
    const m = mesh(new THREE.CylinderGeometry(rayon, rayon, longueur, 7), [mat(BOIS.ecorce), mat(BOIS.coeur), mat(BOIS.coeur)]);
    m.rotation.z = Math.PI / 2;
    return m;
  }

  function souche() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.28, 7), [mat(BOIS.ecorce), mat(BOIS.coeur), mat(BOIS.coeur)], 0, 0.14, 0));
    // Cerne plus foncé sur la coupe
    g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 7), mat(0xc4975c), 0, 0.285, 0));
    return g;
  }

  function hache() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.62, 5), mat(BOIS.manche), 0, 0.31, 0));
    const lame = mesh(new THREE.BoxGeometry(0.22, 0.15, 0.04), mat(0x9aa3ab, { metalness: 0.3, roughness: 0.3 }), 0.08, 0.03, 0);
    g.add(lame);
    const fil = mesh(new THREE.BoxGeometry(0.04, 0.19, 0.045), mat(0xe6ebef, { metalness: 0.3, roughness: 0.2 }), 0.2, 0.03, 0);
    g.add(fil);
    return g;
  }

  // Rocher facetté : icosaèdre dont les sommets sont légèrement déformés.
  function rocher(rayon, couleur, alea, aplatir = 0.75) {
    const geo = new THREE.IcosahedronGeometry(rayon, 0);
    const p = geo.attributes.position;
    const decalages = new Map();
    for (let i = 0; i < p.count; i++) {
      const cle = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!decalages.has(cle)) decalages.set(cle, 0.82 + alea() * 0.3);
      const f = decalages.get(cle);
      p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * aplatir, p.getZ(i) * f);
    }
    geo.computeVertexNormals();
    const m = mesh(geo, mat(couleur));
    m.rotation.y = alea() * Math.PI;
    return m;
  }

  function touffe(alea) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const brin = mesh(new THREE.ConeGeometry(0.03, 0.16 + alea() * 0.08, 3), mat(i % 2 ? 0x4f8f3a : 0x67a548), (i - 1) * 0.04, 0.09, (alea() - 0.5) * 0.05);
      brin.rotation.z = (i - 1) * 0.35;
      g.add(brin);
    }
    return g;
  }

  function pelle() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.6, 5), mat(BOIS.manche), 0, 0.3, 0));
    g.add(mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), mat(BOIS.manche), 0, 0.6, 0));
    g.add(mesh(new THREE.BoxGeometry(0.15, 0.18, 0.025), mat(0x9aa3ab, { metalness: 0.3, roughness: 0.35 }), 0, -0.07, 0));
    return g;
  }

  function pioche() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.62, 5), mat(BOIS.manche), 0, 0.31, 0));
    const fer = mat(0xc3cad0, { metalness: 0.25, roughness: 0.3 });
    [-1, 1].forEach((sens) => {
      // Pointes tournées vers l'extérieur et légèrement vers le bas, comme une vraie pioche.
      const pointe = mesh(new THREE.ConeGeometry(0.035, 0.24, 4), fer, sens * 0.12, 0.58, 0);
      pointe.rotation.z = -sens * (Math.PI / 2 + 0.3);
      g.add(pointe);
    });
    g.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), fer, 0, 0.6, 0));
    return g;
  }

  // Bloc de pierre taillée, avec un liseré plus clair sur le dessus.
  function bloc(l, h, p, couleur = 0xc9c3b6) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(l, h, p), mat(couleur), 0, h / 2, 0));
    g.add(mesh(new THREE.BoxGeometry(l * 0.92, 0.012, p * 0.92), mat(0xe2ddd2), 0, h + 0.006, 0));
    return g;
  }

  const PIERRE = 0xcfc6b4;
  const PLATRE = 0xe6d9bd;
  const TUILE = 0xb5523a;
  const CHAUME = 0xc9a75a;
  const EAU = () => mat(0x5fa8cf, { roughness: 0.15, metalness: 0.1, emissive: 0x1a4a6a, emissiveIntensity: 0.25 });
  const FER = () => mat(0x9aa3ab, { metalness: 0.3, roughness: 0.35 });
  const OMBRE = 0x2a1d14;   // ouvertures (portes, fenêtres)

  // Toit à deux pans : prisme triangulaire couché selon x.
  function toit(l, p, h, couleur) {
    const forme = new THREE.Shape();
    forme.moveTo(-p / 2, 0);
    forme.lineTo(p / 2, 0);
    forme.lineTo(0, h);
    forme.closePath();
    const geo = new THREE.ExtrudeGeometry(forme, { depth: l, bevelEnabled: false });
    geo.translate(0, 0, -l / 2);
    geo.rotateY(Math.PI / 2);
    return mesh(geo, mat(couleur));
  }

  // Maison : murs, toit qui déborde, porte et fenêtres en façade (+z).
  function maison(l, p, h, { mur = PLATRE, couleurToit = TUILE, hToit = 0.3, fenetres = 1 } = {}) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(l, h, p), mat(mur), 0, h / 2, 0));
    const t = toit(l + 0.08, p + 0.1, hToit, couleurToit);
    t.position.y = h;
    g.add(t);
    g.add(mesh(new THREE.BoxGeometry(0.12, 0.2, 0.02), mat(OMBRE), 0, 0.1, p / 2 + 0.005));
    for (let i = 0; i < fenetres; i++) {
      const x = (i % 2 ? 1 : -1) * l * 0.3;
      g.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), mat(0xf0c46a, { emissive: 0x8a5a10, emissiveIntensity: 0.4 }), x, h * 0.62, p / 2 + 0.005));
    }
    return g;
  }

  // Arbre feuillu : tronc et houppier en boules facettées.
  function arbre(taille, alea) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.38, 5), mat(BOIS.ecorce), 0, 0.19, 0));
    const verts = [0x3f8a44, 0x4f9a4b, 0x5ea852];
    [[0, 0.52, 0, 0.26], [0.12, 0.46, 0.08, 0.18], [-0.11, 0.48, -0.06, 0.19]].forEach(([x, y, z, r], i) => {
      const b = mesh(new THREE.IcosahedronGeometry(r, 0), mat(verts[i]), x, y, z);
      b.rotation.set(alea() * 3, alea() * 3, 0);
      g.add(b);
    });
    g.scale.setScalar(taille);
    return g;
  }

  // Tonneau cerclé
  function tonneau(r = 0.11, h = 0.26) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.LatheGeometry([[0, 0], [r * 0.85, 0], [r, h / 2], [r * 0.85, h], [0, h]].map(([a, b]) => new THREE.Vector2(a, b)), 8), mat(0x8a5a30)));
    [0.18, 0.82].forEach((f) => {
      const c = mesh(new THREE.TorusGeometry(r * (0.85 + 0.15 * Math.sin(Math.PI * f)) + 0.004, 0.01, 4, 8), FER(), 0, h * f, 0);
      c.rotation.x = Math.PI / 2;
      g.add(c);
    });
    return g;
  }

  // Caisse en planches
  function caisse(c = 0.2) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(c, c, c), mat(0xa8743f), 0, c / 2, 0));
    [-1, 1].forEach((s) => g.add(mesh(new THREE.BoxGeometry(c + 0.01, 0.025, c + 0.01), mat(0x7a5028), 0, c / 2 + s * c * 0.32, 0)));
    return g;
  }

  // Mât et fanion
  function drapeau(couleur, h = 0.9) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.015, 0.02, h, 5), mat(BOIS.manche), 0, h / 2, 0));
    const f = new THREE.Shape();
    f.moveTo(0, 0); f.lineTo(0.28, -0.05); f.lineTo(0.2, -0.1); f.lineTo(0.28, -0.16); f.lineTo(0, -0.2);
    g.add(mesh(new THREE.ShapeGeometry(f), mat(couleur, { side: THREE.DoubleSide }), 0.01, h - 0.02, 0));
    return g;
  }

  // Étal de marché : 4 poteaux, comptoir, auvent rayé incliné vers l'avant.
  function etal(l, p, couleurs) {
    const g = new THREE.Group();
    const bois = mat(BOIS.manche);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, sz < 0 ? 0.7 : 0.58, 5), bois, sx * (l / 2 - 0.03), sz < 0 ? 0.35 : 0.29, sz * (p / 2 - 0.03))));
    g.add(mesh(new THREE.BoxGeometry(l, 0.05, p * 0.55), mat(0x8a5a30), 0, 0.3, p * 0.2));
    g.add(mesh(new THREE.BoxGeometry(l - 0.06, 0.28, 0.03), mat(0x7a5028), 0, 0.15, p / 2 - 0.05));
    const bandes = 6;
    const auvent = new THREE.Group();
    for (let i = 0; i < bandes; i++) {
      auvent.add(mesh(new THREE.BoxGeometry(l / bandes + 0.002, 0.015, p + 0.1), mat(couleurs[i % 2]), -l / 2 + (i + 0.5) * (l / bandes), 0, 0));
    }
    auvent.position.y = 0.66;
    auvent.rotation.x = 0.22;
    g.add(auvent);
    return g;
  }

  // Amphore / jarre tournée
  function amphore(couleur, h = 0.3) {
    const pts = [[0, 0], [0.04, 0], [0.09, 0.08], [0.11, 0.17], [0.08, 0.25], [0.04, 0.28], [0.045, 0.3], [0.05, 0.31], [0.035, 0.31], [0.03, 0.29]];
    const m = mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * h / 0.31, b * h / 0.31)), 9), mat(couleur, { side: THREE.DoubleSide }));
    return m;
  }

  // Colonne : base, fût cannelé (octogonal), chapiteau.
  function colonne(h, r = 0.07, couleur = PIERRE) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(r * 3, 0.04, r * 3), mat(couleur), 0, 0.02, 0));
    g.add(mesh(new THREE.CylinderGeometry(r * 0.9, r, h - 0.08, 8), mat(couleur), 0, h / 2, 0));
    g.add(mesh(new THREE.BoxGeometry(r * 3, 0.04, r * 3), mat(couleur), 0, h - 0.02, 0));
    return g;
  }

  // Bocal / fiole de verre colorée
  function fiole(couleur, h = 0.14) {
    const g = new THREE.Group();
    const verre = mat(couleur, { roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.8, emissive: couleur, emissiveIntensity: 0.25 });
    g.add(mesh(new THREE.LatheGeometry([[0, 0], [0.05, 0], [0.055, h * 0.45], [0.02, h * 0.7], [0.02, h], [0, h]].map(([a, b]) => new THREE.Vector2(a, b)), 8), verre));
    return g;
  }

  // Engrenage : disque + dents
  function engrenage(r, dents, couleur = 0xb08a3a, ep = 0.04) {
    const g = new THREE.Group();
    const m = mat(couleur, { metalness: 0.4, roughness: 0.35 });
    g.add(mesh(new THREE.CylinderGeometry(r, r, ep, dents * 2), m));
    for (let i = 0; i < dents; i++) {
      const a = (i / dents) * Math.PI * 2;
      const d = mesh(new THREE.BoxGeometry(r * 0.3, ep, r * 0.28), m, Math.cos(a) * (r + r * 0.12), 0, Math.sin(a) * (r + r * 0.12));
      d.rotation.y = -a;
      g.add(d);
    }
    g.add(mesh(new THREE.CylinderGeometry(r * 0.25, r * 0.25, ep + 0.01, 8), mat(0x5a4630)));
    return g;
  }

  // Palissade de pieux pointus, alignée selon x
  function palissade(longueur, h = 0.4) {
    const g = new THREE.Group();
    const n = Math.round(longueur / 0.09);
    for (let i = 0; i < n; i++) {
      const hh = h * (0.9 + ((i * 7) % 3) * 0.05);
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.045, hh, 5), mat(BOIS.ecorce), -longueur / 2 + (i + 0.5) * (longueur / n), hh / 2, 0));
      g.add(mesh(new THREE.ConeGeometry(0.04, 0.08, 5), mat(BOIS.manche), -longueur / 2 + (i + 0.5) * (longueur / n), hh + 0.04, 0));
    }
    g.add(mesh(new THREE.BoxGeometry(longueur, 0.04, 0.03), mat(0x5a3a1c), 0, h * 0.6, 0.045));
    return g;
  }

  function place(parent, obj, x, y, z, ry = 0) {
    obj.position.set(x, y, z);
    obj.rotation.y = ry;
    parent.add(obj);
    return obj;
  }

  // Balance de marchand : pied, fléau, deux plateaux suspendus.
  function balance() {
    const g = new THREE.Group();
    const laiton = mat(0xc9a24c, { metalness: 0.4, roughness: 0.35 });
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.02, 8), laiton, 0, 0.01, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 5), laiton, 0, 0.13, 0));
    g.add(mesh(new THREE.BoxGeometry(0.3, 0.012, 0.012), laiton, 0, 0.26, 0));
    [-0.14, 0.14].forEach((x) => {
      g.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 3), laiton, x, 0.2, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.02, 8), laiton, x, 0.14, 0));
    });
    return g;
  }

  // Botte de foin
  const botte = () => mesh(new THREE.BoxGeometry(0.3, 0.16, 0.18), mat(0xd9b65a));

  // Tente conique avec mât
  function tente(r, h, couleur) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.ConeGeometry(r, h, 8), mat(couleur), 0, h / 2, 0));
    g.add(mesh(new THREE.BoxGeometry(0.12, 0.2, 0.02), mat(OMBRE), 0, 0.1, r * 0.82));
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 4), mat(BOIS.manche), 0, h + 0.05, 0));
    return g;
  }

  // Lance : hampe et fer
  function lance(l = 0.9) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.014, l, 5), mat(BOIS.manche), 0, l / 2, 0));
    g.add(mesh(new THREE.ConeGeometry(0.03, 0.12, 4), FER(), 0, l + 0.06, 0));
    return g;
  }

  // Bouclier rond peint avec umbo
  function bouclier(couleur, r = 0.16) {
    const g = new THREE.Group();
    const d = mesh(new THREE.CylinderGeometry(r, r, 0.03, 10), mat(couleur));
    d.rotation.x = Math.PI / 2;
    g.add(d);
    const u = mesh(new THREE.SphereGeometry(r * 0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), FER(), 0, 0, 0.015);
    u.rotation.x = Math.PI / 2;
    g.add(u);
    const bord = mesh(new THREE.TorusGeometry(r, 0.012, 4, 12), FER());
    g.add(bord);
    return g;
  }

  // Pavés : dalles irrégulières posées à plat
  function paves(parent, y, rayon, alea, couleur = 0xbdb39c) {
    for (let i = 0; i < 22; i++) {
      const a = alea() * Math.PI * 2, r = Math.sqrt(alea()) * rayon;
      // Chaque dalle a sa propre épaisseur : deux dalles qui se chevauchent n'ont jamais le dessus au même niveau.
      const h = 0.014 + i * 0.0012;
      const d = mesh(new THREE.CylinderGeometry(0.07 + alea() * 0.04, 0.08 + alea() * 0.04, h, 5), mat(couleur), Math.cos(a) * r, y + h / 2, Math.sin(a) * r);
      d.rotation.y = alea() * 3;
      parent.add(d);
    }
  }

  // ---------- Éléments de l'Âge II : pierre taillée, métal, animaux, gens ----------
  // L'Âge II passe du bois au bâti en pierre : murs appareillés, créneaux, dômes, vitraux qui luisent.

  const PIERRE_CLAIRE = 0xddd3bf;
  const GRES = 0xd9b98a;            // grès des bâtiments « des sables »
  const LUEUR = (c = 0xffb347) => mat(c, { emissive: c, emissiveIntensity: 0.9 });

  // Mur de pierre avec assises marquées (rainures horizontales sur la façade avant).
  function murPierre(l, h, p, couleur = PIERRE_CLAIRE) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(l, h, p), mat(couleur), 0, h / 2, 0));
    for (let y = 0.08; y < h - 0.03; y += 0.08) g.add(mesh(new THREE.BoxGeometry(l + 0.004, 0.006, p + 0.004), mat(0xa89e8a), 0, y, 0));
    return g;
  }

  // Créneaux sur le pourtour d'un rectangle (l × p) posé à la hauteur y.
  function creneaux(g, l, p, y, couleur = PIERRE_CLAIRE) {
    const m = mat(couleur);
    for (let x = -l / 2 + 0.04; x <= l / 2 - 0.03; x += 0.1) {
      [-1, 1].forEach((s) => g.add(mesh(new THREE.BoxGeometry(0.06, 0.07, 0.05), m, x, y + 0.035, s * (p / 2 - 0.025))));
    }
    for (let z = -p / 2 + 0.12; z <= p / 2 - 0.1; z += 0.1) {
      [-1, 1].forEach((s) => g.add(mesh(new THREE.BoxGeometry(0.05, 0.07, 0.06), m, s * (l / 2 - 0.025), y + 0.035, z)));
    }
  }

  // Tour ronde en pierre : fût, chemin de ronde crénelé, meurtrières, toit conique (optionnel).
  function tourPierre(r, h, toitCouleur = null) {
    const g = new THREE.Group();
    const pierre = mat(PIERRE_CLAIRE);
    g.add(mesh(new THREE.CylinderGeometry(r, r * 1.1, h, 10), pierre, 0, h / 2, 0));
    g.add(mesh(new THREE.CylinderGeometry(r * 1.18, r * 1.05, 0.07, 10), pierre, 0, h + 0.035, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const c = mesh(new THREE.BoxGeometry(0.06, 0.08, 0.05), pierre, Math.sin(a) * r * 1.12, h + 0.11, Math.cos(a) * r * 1.12);
      c.rotation.y = a;
      g.add(c);
    }
    [0.35, 0.65].forEach((f, i) => {
      const a = i * 0.9;
      const m = mesh(new THREE.BoxGeometry(0.025, 0.09, 0.02), mat(OMBRE), Math.sin(a) * r * 1.02, h * f, Math.cos(a) * r * 1.02);
      m.rotation.y = a;
      g.add(m);
    });
    if (toitCouleur !== null) g.add(mesh(new THREE.ConeGeometry(r * 1.15, r * 1.6, 10), mat(toitCouleur), 0, h + 0.07 + r * 0.8, 0));
    return g;
  }

  // Petit personnage : tunique conique, tête, bras simplifiés.
  function personnage(couleur, teint = 0xe0b48a) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.ConeGeometry(0.06, 0.18, 6), mat(couleur), 0, 0.09, 0));
    g.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), mat(teint), 0, 0.21, 0));
    return g;
  }

  // Cheval : corps, encolure, tête, 4 jambes, queue.
  function cheval(couleur, criniere = 0x2a1d14) {
    const g = new THREE.Group();
    const robe = mat(couleur);
    g.add(mesh(new THREE.BoxGeometry(0.34, 0.14, 0.12), robe, 0, 0.27, 0));
    const cou = mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), robe, 0.17, 0.37, 0);
    cou.rotation.z = -0.5;
    g.add(cou);
    const tete = mesh(new THREE.BoxGeometry(0.14, 0.06, 0.07), robe, 0.25, 0.44, 0);
    tete.rotation.z = -0.4;
    g.add(tete);
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.04, 0.03), mat(criniere), 0.15, 0.45, 0));
    [[-0.12, -0.04], [-0.12, 0.04], [0.12, -0.04], [0.12, 0.04]].forEach(([x, z]) => g.add(mesh(new THREE.BoxGeometry(0.035, 0.22, 0.035), robe, x, 0.11, z)));
    const queue = mesh(new THREE.BoxGeometry(0.03, 0.14, 0.03), mat(criniere), -0.19, 0.25, 0);
    queue.rotation.z = 0.4;
    g.add(queue);
    return g;
  }

  // Chameau bâté : corps, bosse, long cou, sacoches de couleur.
  function chameau(sacoche = 0xc23a30) {
    const g = new THREE.Group();
    const robe = mat(0xc9a06a);
    g.add(mesh(new THREE.BoxGeometry(0.34, 0.13, 0.13), robe, 0, 0.32, 0));
    g.add(mesh(new THREE.SphereGeometry(0.08, 6, 4), robe, -0.02, 0.4, 0));
    const cou = mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), robe, 0.2, 0.42, 0);
    cou.rotation.z = -0.35;
    g.add(cou);
    g.add(mesh(new THREE.BoxGeometry(0.12, 0.06, 0.06), robe, 0.27, 0.52, 0));
    [[-0.12, -0.045], [-0.12, 0.045], [0.12, -0.045], [0.12, 0.045]].forEach(([x, z]) => g.add(mesh(new THREE.BoxGeometry(0.03, 0.27, 0.03), robe, x, 0.135, z)));
    [-1, 1].forEach((s) => g.add(mesh(new THREE.BoxGeometry(0.14, 0.1, 0.05), mat(sacoche), -0.02, 0.32, s * 0.09)));
    return g;
  }

  // Bateau : coque, mât et voile carrée.
  function bateau(voile = 0xf0e6cc) {
    const g = new THREE.Group();
    const coque = new THREE.Shape();
    coque.moveTo(-0.38, 0.1); coque.lineTo(0.42, 0.1); coque.lineTo(0.3, -0.02); coque.lineTo(-0.3, -0.02); coque.closePath();
    const geo = new THREE.ExtrudeGeometry(coque, { depth: 0.2, bevelEnabled: false });
    geo.translate(0, 0, -0.1);
    g.add(mesh(geo, mat(0x7a4a26)));
    g.add(mesh(new THREE.BoxGeometry(0.66, 0.015, 0.17), mat(BOIS.manche), 0, 0.1, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.6, 5), mat(BOIS.ecorce), 0, 0.4, 0));
    const v = mesh(new THREE.BoxGeometry(0.01, 0.3, 0.32), mat(voile), 0.01, 0.48, 0);
    g.add(v);
    g.add(mesh(new THREE.BoxGeometry(0.012, 0.012, 0.36), mat(BOIS.ecorce), 0.015, 0.64, 0));
    return g;
  }

  function palmier(alea, h = 0.7) {
    const g = new THREE.Group();
    const tronc = mesh(new THREE.CylinderGeometry(0.03, 0.05, h, 5), mat(0x8a6a40), 0, h / 2, 0);
    tronc.rotation.z = 0.12;
    g.add(tronc);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + alea();
      const f = mesh(new THREE.BoxGeometry(0.3, 0.015, 0.07), mat(i % 2 ? 0x3f8a44 : 0x55a04a), 0.06 + Math.cos(a) * 0.13, h + 0.02, Math.sin(a) * 0.13);
      f.rotation.set(0, -a, -0.35);
      g.add(f);
    }
    return g;
  }

  // Fumée : boules grises qui montent en s'écartant.
  function fumee(n = 4) {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      g.add(mesh(new THREE.IcosahedronGeometry(0.06 + i * 0.02, 0), mat(0xb8b2aa, { transparent: true, opacity: 0.75 - i * 0.12 }), i * 0.04, i * 0.11, 0));
    }
    return g;
  }

  // Dôme sur tambour
  function dome(r, couleur) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, r * 0.3, 12), mat(PIERRE_CLAIRE), 0, r * 0.15, 0));
    g.add(mesh(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(couleur), 0, r * 0.3, 0));
    return g;
  }

  // Escalier de façade (marches selon z, montant vers −z)
  function escalier(l, n, h = 0.04, p = 0.06, couleur = PIERRE_CLAIRE) {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) g.add(mesh(new THREE.BoxGeometry(l, h * (i + 1), p), mat(couleur), 0, (h * (i + 1)) / 2, -i * p));
    return g;
  }

  // Fenêtre en arc (vitrail lumineux) posée sur une façade
  function vitrail(l, h, couleur = 0x6fb0e0) {
    const g = new THREE.Group();
    const verre = mat(couleur, { emissive: couleur, emissiveIntensity: 0.55 });
    g.add(mesh(new THREE.BoxGeometry(l, h, 0.012), verre, 0, h / 2, 0));
    const haut = mesh(new THREE.CylinderGeometry(l / 2, l / 2, 0.012, 10, 1, false, -Math.PI / 2, Math.PI), verre, 0, h, 0);
    haut.rotation.x = -Math.PI / 2;   // demi-disque tourné vers le haut
    g.add(haut);
    return g;
  }

  // Bannière verticale pendue à une traverse
  function banniere(couleur, h = 0.3) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.015, 0.015), mat(BOIS.ecorce), 0, h, 0));
    const forme = new THREE.Shape();
    forme.moveTo(-0.06, 0); forme.lineTo(0.06, 0); forme.lineTo(0.06, -h + 0.05); forme.lineTo(0, -h); forme.lineTo(-0.06, -h + 0.05); forme.closePath();
    g.add(mesh(new THREE.ShapeGeometry(forme), mat(couleur, { side: THREE.DoubleSide }), 0, h - 0.01, 0.01));
    g.add(mesh(new THREE.CircleGeometry(0.025, 8), mat(0xe8c050, { side: THREE.DoubleSide }), 0, h - 0.1, 0.012));
    return g;
  }

  // ---------- Éléments de l'Âge III : marbre, or, grands édifices ----------
  // L'Âge III passe à la monumentalité : marbre blanc, corniches et dômes dorés, statues, foules et étendards.

  const MARBRE = 0xf2ede2;
  const MARBRE_OMBRE = 0xd8d0c0;
  const ORD = () => mat(0xe8b53c, { metalness: 0.45, roughness: 0.3, emissive: 0x6a4a00, emissiveIntensity: 0.35 });

  // Bâtiment de marbre : mur à assises, corniche dorée, socle mouluré.
  function batimentMarbre(l, h, p) {
    const g = murPierre(l, h, p, MARBRE);
    g.add(mesh(new THREE.BoxGeometry(l + 0.06, 0.05, p + 0.06), mat(MARBRE_OMBRE), 0, 0.025, 0));
    g.add(mesh(new THREE.BoxGeometry(l + 0.05, 0.04, p + 0.05), ORD(), 0, h + 0.02, 0));
    return g;
  }

  // Portique : rangée de colonnes de marbre, entablement et fronton aux acrotères dorés.
  function portique(n, h = 0.45, espacement = 0.17, profondeur = 0.24) {
    const g = new THREE.Group();
    const l = (n - 1) * espacement;
    for (let i = 0; i < n; i++) { const c = colonne(h, 0.032, MARBRE); c.position.set(-l / 2 + i * espacement, 0, 0); g.add(c); }
    g.add(mesh(new THREE.BoxGeometry(l + 0.12, 0.06, profondeur), mat(MARBRE), 0, h + 0.03, -profondeur / 2 + 0.05));
    g.add(mesh(new THREE.BoxGeometry(l + 0.13, 0.015, profondeur + 0.01), ORD(), 0, h + 0.065, -profondeur / 2 + 0.05));
    const f = toit(l + 0.14, profondeur + 0.02, 0.15, MARBRE_OMBRE);
    f.position.set(0, h + 0.07, -profondeur / 2 + 0.05);
    g.add(f);
    [-1, 0, 1].forEach((s) => g.add(mesh(new THREE.ConeGeometry(0.025, 0.07, 4), ORD(), s * (l / 2 + 0.06), h + (s ? 0.1 : 0.25), 0.05)));
    return g;
  }

  // Dôme doré sur tambour à fenêtres, lanterne au sommet.
  function domeDore(r) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.05, r * 0.4, 16), mat(MARBRE), 0, r * 0.2, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const f = mesh(new THREE.BoxGeometry(r * 0.15, r * 0.22, 0.01), mat(OMBRE), Math.sin(a) * r * 1.06, r * 0.2, Math.cos(a) * r * 1.06);
      f.rotation.y = a;
      g.add(f);
    }
    g.add(mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), ORD(), 0, r * 0.4, 0));
    g.add(mesh(new THREE.CylinderGeometry(r * 0.15, r * 0.18, r * 0.25, 8), mat(MARBRE), 0, r * 1.5, 0));
    g.add(mesh(new THREE.ConeGeometry(r * 0.17, r * 0.3, 8), ORD(), 0, r * 1.77, 0));
    return g;
  }

  function obelisque(h) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.16), mat(MARBRE_OMBRE), 0, 0.03, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.055, h, 4, 1, false, Math.PI / 4), mat(MARBRE), 0, 0.06 + h / 2, 0));
    g.add(mesh(new THREE.ConeGeometry(0.035 * Math.SQRT2, 0.07, 4, 1, false, Math.PI / 4), ORD(), 0, 0.06 + h + 0.035, 0));
    return g;
  }

  // Statue dorée sur piédestal de marbre
  function statueDoree(echelle = 1.6) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18), mat(MARBRE), 0, 0.11, 0));
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.03, 0.2), mat(MARBRE_OMBRE), 0, 0.235, 0));
    const s = new THREE.Group();
    s.add(mesh(new THREE.ConeGeometry(0.06, 0.18, 6), ORD(), 0, 0.09, 0));
    s.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), ORD(), 0, 0.21, 0));
    const bras = mesh(new THREE.BoxGeometry(0.02, 0.12, 0.02), ORD(), 0.045, 0.2, 0);
    bras.rotation.z = -0.5;
    s.add(bras);
    s.scale.setScalar(echelle);
    s.position.y = 0.25;
    g.add(s);
    return g;
  }

  // Soldat : personnage, bouclier de la couleur de la légion, lance.
  function soldat(couleur) {
    const g = personnage(couleur);
    g.add(mesh(new THREE.SphereGeometry(0.038, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), FER(), 0, 0.22, 0));
    const b = mesh(new THREE.BoxGeometry(0.1, 0.13, 0.015), mat(couleur), 0, 0.1, 0.06);
    g.add(b);
    g.add(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.016), ORD(), 0, 0.1, 0.068));
    const l = lance(0.32);
    l.position.set(0.07, 0, 0);
    g.add(l);
    return g;
  }

  // Coffre ouvert débordant d'or
  function coffreOr(l = 0.24) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(l, l * 0.5, l * 0.6), mat(0x6e3f1f), 0, l * 0.25, 0));
    g.add(mesh(new THREE.BoxGeometry(l + 0.01, 0.015, l * 0.6 + 0.01), ORD(), 0, l * 0.5, 0));
    const tas = mesh(new THREE.SphereGeometry(l * 0.42, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), ORD(), 0, l * 0.5, 0);
    tas.scale.set(1, 0.45, 0.62);
    g.add(tas);
    const couvercle = mesh(new THREE.BoxGeometry(l, 0.03, l * 0.6), mat(0x6e3f1f), 0, l * 0.5 + l * 0.28, -l * 0.32);
    couvercle.rotation.x = -1.3;
    g.add(couvercle);
    return g;
  }

  // Flambeau sur pied, flamme qui luit
  function flambeau(h = 0.4) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.035, h, 6), ORD(), 0, h / 2, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.03, 0.05, 8), ORD(), 0, h + 0.02, 0));
    g.add(mesh(new THREE.ConeGeometry(0.04, 0.11, 6), LUEUR(0xff9a2a), 0, h + 0.1, 0));
    return g;
  }

  // Étendard : mât doré, longue bannière, aigle doré au sommet
  function etendard(couleur, h = 0.85) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.015, h, 5), ORD(), 0, h / 2, 0));
    const b = banniere(couleur, 0.32);
    b.position.y = h - 0.36;
    g.add(b);
    const aigle = new THREE.Group();
    aigle.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), ORD()));
    [-1, 1].forEach((s) => { const aile = mesh(new THREE.BoxGeometry(0.08, 0.04, 0.01), ORD(), s * 0.05, 0.02, 0); aile.rotation.z = s * 0.5; aigle.add(aile); });
    aigle.position.y = h + 0.03;
    g.add(aigle);
    return g;
  }

  // Petit bassin carré avec jet d'eau (jardins, cours)
  function bassinJet(c = 0.4) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.LatheGeometry([[0, 0], [c * 0.7, 0], [c * 0.7, 0.08], [c * 0.62, 0.08], [c * 0.62, 0.03], [0, 0.03]].map(([a, b]) => new THREE.Vector2(a, b)), 4), mat(MARBRE)));
    g.add(mesh(new THREE.CylinderGeometry(c * 0.62, c * 0.62, 0.01, 4), EAU(), 0, 0.06, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.2, 5), mat(0x8fd0f0, { transparent: true, opacity: 0.75, emissive: 0x2a6a9a, emissiveIntensity: 0.3 }), 0, 0.16, 0));
    g.rotation.y = Math.PI / 4;
    return g;
  }

  // Arbre taillé en cône (jardins à la française)
  function ifTaille(h = 0.35) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), mat(MARBRE_OMBRE), 0, 0.04, 0));
    g.add(mesh(new THREE.ConeGeometry(0.08, h, 8), mat(0x2f6b3a), 0, 0.08 + h / 2, 0));
    return g;
  }

  // ---------- Modèles des cartes ----------

  const CONSTRUCTEURS = {
    // Âge I — petit camp de bûcherons : sapins, souche avec hache plantée, tas de bûches.
    'Bûcheronnage'(scene, y) {
      const alea = hasard(7);
      const pos = [[-0.62, -0.5, 1.05], [0.15, -0.72, 1.25], [0.78, -0.25, 0.85], [-0.95, 0.25, 0.7]];
      pos.forEach(([x, z, s]) => {
        const a = sapin(s, alea);
        a.position.set(x, y, z);
        scene.add(a);
      });

      const s = souche();
      s.position.set(-0.3, y, 0.42);
      scene.add(s);
      const h = hache();
      h.position.set(-0.36, y + 0.27, 0.42);
      h.rotation.set(0.15, 0.4, -0.55);
      scene.add(h);

      const tas = new THREE.Group();
      [[-0.11, 0.09], [0.11, 0.09], [0, 0.26]].forEach(([z, yy]) => {
        const b = buche(0.62, 0.09);
        b.position.set(0, yy, z);
        tas.add(b);
      });
      tas.position.set(0.5, y, 0.45);
      tas.rotation.y = -0.5;
      scene.add(tas);

      // Copeaux au sol
      for (let i = 0; i < 6; i++) {
        const c = mesh(new THREE.BoxGeometry(0.07, 0.015, 0.035), mat(BOIS.coeur), -0.3 + (alea() - 0.5) * 0.7, y + 0.01, 0.75 + (alea() - 0.5) * 0.3);
        c.rotation.y = alea() * Math.PI;
        scene.add(c);
      }
    },

    // Âge I — fosse d'argile humide, pelle plantée, briques crues qui sèchent sur une planche.
    'Glaisière'(scene, y) {
      const alea = hasard(11);
      const ARGILE = { claire: 0xc8693a, humide: 0xa4502b, fond: 0x7c3a1e };

      // La fosse : bord d'argile, fond plus sombre, flaque d'eau.
      const fosse = new THREE.Group();
      fosse.add(mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.05, 9), mat(ARGILE.humide), 0, 0.025, 0));
      fosse.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.056, 9), mat(ARGILE.fond), 0, 0.028, 0));
      fosse.add(mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.06, 7), mat(0x6fa9c6, { roughness: 0.2 }), 0.12, 0.03, 0.06));
      fosse.position.set(-0.25, y, -0.2);
      scene.add(fosse);

      // Tas d'argile extraite autour de la fosse
      [[-0.85, -0.35, 0.22], [0.35, -0.7, 0.18], [-0.6, 0.3, 0.2]].forEach(([x, z, r]) => {
        const t = rocher(r, ARGILE.claire, alea, 0.55);
        t.position.set(x, y + r * 0.3, z);
        scene.add(t);
      });
      const p = pelle();
      p.position.set(-0.62, y + 0.12, 0.3);
      p.rotation.set(-0.2, 0.5, 0.35);
      scene.add(p);

      // Planche de séchage avec 2 rangées de briques
      const sechoir = new THREE.Group();
      sechoir.add(mesh(new THREE.BoxGeometry(0.62, 0.04, 0.36), mat(BOIS.manche), 0, 0.02, 0));
      for (let rangee = 0; rangee < 2; rangee++) {
        for (let i = 0; i < 3; i++) {
          sechoir.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.1), mat(rangee ? ARGILE.claire : 0xd27a4b), (i - 1) * 0.19, 0.07, (rangee - 0.5) * 0.17));
        }
      }
      sechoir.position.set(0.5, y, 0.35);
      sechoir.rotation.y = -0.4;
      scene.add(sechoir);

      // Petite pile de briques sèches
      const pile = new THREE.Group();
      [[-0.09, 0], [0.09, 0], [0, 1]].forEach(([x, niveau]) => {
        pile.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.1), mat(0xd98a5a), x, 0.03 + niveau * 0.06, 0));
      });
      pile.position.set(0.75, y, -0.25);
      pile.rotation.y = 0.6;
      scene.add(pile);

      // Seau rempli d'argile
      const seau = new THREE.Group();
      seau.add(mesh(new THREE.CylinderGeometry(0.12, 0.095, 0.17, 8), mat(BOIS.ecorce), 0, 0.085, 0));
      seau.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 8), mat(ARGILE.humide), 0, 0.165, 0));
      seau.add(mesh(new THREE.TorusGeometry(0.122, 0.012, 4, 8), mat(0x8e979f), 0, 0.12, 0));
      seau.children[2].rotation.x = Math.PI / 2;
      seau.position.set(0.05, y, 0.7);
      scene.add(seau);

      // Roseaux au bord de la flaque
      [[-0.9, 0.05], [-0.95, -0.15], [0.05, -0.75]].forEach(([x, z]) => {
        const t = touffe(alea);
        t.position.set(x, y, z);
        scene.add(t);
      });
    },

    // Âge I — berge argileuse : rivière, rive d'argile entaillée, ponton, moule à briques et panier de glaise.
    'Berge argileuse'(scene, y) {
      const alea = hasard(653);
      const ARGILE = { claire: 0xc8693a, humide: 0xa4502b };
      // Rivière à l'arrière, rive d'argile humide en bordure
      scene.add(mesh(new THREE.BoxGeometry(1.9, 0.03, 0.5), EAU(), 0, y + 0.015, -0.62));
      scene.add(mesh(new THREE.BoxGeometry(1.7, 0.05, 0.28), mat(ARGILE.humide), 0, y + 0.025, -0.24));
      [[-0.7, -0.25, 0.2], [-0.2, -0.3, 0.16], [0.3, -0.22, 0.18]].forEach(([x, z, r]) => {
        const t = rocher(r, ARGILE.claire, alea, 0.5);
        t.position.set(x, y + r * 0.3, z);
        scene.add(t);
      });

      // Ponton de planches qui avance sur l'eau
      const ponton = new THREE.Group();
      for (let i = 0; i < 5; i++) ponton.add(mesh(new THREE.BoxGeometry(0.3, 0.025, 0.09), mat(i % 2 ? BOIS.manche : 0x9a6838), 0, 0.1, -i * 0.1));
      [[-0.13, -0.05], [0.13, -0.05], [-0.13, -0.38], [0.13, -0.38]].forEach(([x, z]) =>
        ponton.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 5), mat(BOIS.ecorce), x, 0.05, z)));
      place(scene, ponton, 0.72, y, -0.3, 0.15);

      // Moule à briques en bois rempli de glaise
      const moule = new THREE.Group();
      [-1, 1].forEach((s) => moule.add(mesh(new THREE.BoxGeometry(0.42, 0.06, 0.02), mat(BOIS.manche), 0, 0.03, s * 0.07)));
      for (let i = 0; i < 4; i++) moule.add(mesh(new THREE.BoxGeometry(0.02, 0.06, 0.16), mat(BOIS.manche), -0.2 + i * 0.133, 0.03, 0));
      for (let i = 0; i < 3; i++) moule.add(mesh(new THREE.BoxGeometry(0.11, 0.045, 0.12), mat(ARGILE.humide), -0.133 + i * 0.133, 0.0225, 0));
      place(scene, moule, -0.35, y, 0.3, 0.2);

      // Briques démoulées qui sèchent au soleil
      for (let i = 0; i < 4; i++) scene.add(mesh(new THREE.BoxGeometry(0.15, 0.06, 0.09), mat(i % 2 ? 0xd27a4b : ARGILE.claire), 0.05 + i * 0.18, y + 0.03, 0.4));

      // Panier de glaise
      const panier = new THREE.Group();
      panier.add(mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.15, 8), mat(CHAUME), 0, 0.075, 0));
      panier.add(mesh(new THREE.SphereGeometry(0.11, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(ARGILE.humide), 0, 0.14, 0));
      place(scene, panier, -0.78, y, 0.25);

      // Ouvrier qui puise la glaise, pelle à la main
      place(scene, personnage(0x8a5228), 0.15, y, 0.05);
      const p = pelle();
      p.position.set(0.27, y + 0.12, 0.05);
      p.rotation.set(0.1, 0, -0.4);
      scene.add(p);

      // Roseaux le long de l'eau
      [[-0.9, -0.38], [-0.45, -0.42], [0.25, -0.42]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — affleurement rocheux entamé : blocs taillés, pioche, éclats de pierre.
    'Taille de roc'(scene, y) {
      const alea = hasard(23);
      const GRIS = [0x8d9196, 0x7a7f86, 0x9fa3a7, 0x868b91];

      // Falaise de rochers à l'arrière
      [[-0.5, -0.5, 0.5], [0.2, -0.68, 0.6], [0.75, -0.3, 0.38], [-0.95, -0.05, 0.3], [-0.1, -0.2, 0.28]].forEach(([x, z, r], i) => {
        const roc = rocher(r, GRIS[i % GRIS.length], alea, 0.9);
        roc.position.set(x, y + r * 0.45, z);
        scene.add(roc);
      });

      // Bloc en cours de taille avec la pioche appuyée dessus
      const enCours = bloc(0.34, 0.24, 0.28, 0xb9b4a8);
      enCours.position.set(-0.4, y, 0.15);
      enCours.rotation.y = 0.3;
      scene.add(enCours);
      // Pioche couchée sur l'herbe, tête vers l'avant
      const pi = pioche();
      pi.rotation.x = Math.PI / 2;
      pi.position.set(0, 0.04, -0.15);
      const piAuSol = new THREE.Group();
      piAuSol.add(pi);
      piAuSol.position.set(-0.15, y, 0.4);
      piAuSol.rotation.y = 0.3;
      scene.add(piAuSol);

      // Pile de blocs prêts
      const pile = new THREE.Group();
      [[-0.15, 0, 0], [0.15, 0, 0], [0, 0.2, 0.02]].forEach(([x, yy, z]) => {
        const b = bloc(0.28, 0.2, 0.22);
        b.position.set(x, yy, z);
        pile.add(b);
      });
      pile.position.set(0.5, y, 0.38);
      pile.rotation.y = -0.35;
      scene.add(pile);

      // Éclats de pierre au sol
      for (let i = 0; i < 8; i++) {
        const e = mesh(new THREE.TetrahedronGeometry(0.035 + alea() * 0.03), mat(GRIS[i % GRIS.length]), (alea() - 0.5) * 1.1, y + 0.02, 0.15 + alea() * 0.65);
        e.rotation.set(alea() * 3, alea() * 3, 0);
        scene.add(e);
      }

      [[0.95, 0.2], [-0.95, 0.45], [-0.7, 0.8]].forEach(([x, z]) => {
        const t = touffe(alea);
        t.position.set(x, y, z);
        scene.add(t);
      });
    },

    // Âge I — chemin de terre entre les arbres, charrette chargée de bûches et de mottes d'argile, poteau indicateur.
    'Sentier forestier'(scene, y) {
      const alea = hasard(31);
      // Le chemin serpente de l'avant vers l'arrière
      [[0.15, 0.75, 0.3], [0.05, 0.45, 0.2], [-0.05, 0.12, -0.2], [0.05, -0.2, 0.3], [0.2, -0.52, 0.5]].forEach(([x, z, r], i) => {
        const h = 0.01 + i * 0.003;   // hauteurs distinctes : pas de scintillement là où les plaques se chevauchent
        const d = mesh(new THREE.CylinderGeometry(0.24, 0.24, h, 8), mat(0xb08a5a), x, y + h / 2, z);
        d.scale.z = 1.3;
        d.rotation.y = r;
        scene.add(d);
      });
      [[-0.75, -0.55, 1.0], [-0.6, 0.35, 0.8], [0.75, 0.15, 0.85], [0.55, -0.75, 0.75]].forEach(([x, z, s], i) =>
        place(scene, i % 2 ? arbre(s, alea) : sapin(s * 0.9, alea), x, y, z));
      // Charrette
      const ch = new THREE.Group();
      ch.add(mesh(new THREE.BoxGeometry(0.5, 0.05, 0.32), mat(BOIS.manche), 0, 0.17, 0));
      [-1, 1].forEach((s) => ch.add(mesh(new THREE.BoxGeometry(0.5, 0.1, 0.02), mat(0x8a5a30), 0, 0.24, s * 0.16)));
      [-1, 1].forEach((s) => {
        const roue = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 8), mat(0x6b4423), 0, 0.13, s * 0.19);
        roue.rotation.x = Math.PI / 2;
        ch.add(roue);
      });
      const brancard = mesh(new THREE.BoxGeometry(0.4, 0.03, 0.03), mat(BOIS.manche), 0.42, 0.12, 0);
      brancard.rotation.z = 0.35;
      ch.add(brancard);
      [[-0.1, 0.08], [0.1, 0.08], [0, 0.18]].forEach(([z, yy]) => { const b = buche(0.22, 0.05); b.position.set(-0.1, 0.24 + yy * 0.6, z); ch.add(b); });
      [[0.14, 0.05], [0.12, -0.08]].forEach(([x, z]) => ch.add(mesh(new THREE.DodecahedronGeometry(0.07), mat(0xc0602f), x, 0.27, z)));
      place(scene, ch, -0.35, y, 0.55, 0.5);
      // Poteau indicateur à deux flèches
      const poteau = new THREE.Group();
      poteau.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.62, 5), mat(BOIS.ecorce), 0, 0.31, 0));
      [[0.5, 0.15, 0x7b4f2a], [0.38, -0.12, 0xc0602f]].forEach(([yy, x, c], i) => {
        const fl = mesh(new THREE.BoxGeometry(0.3, 0.07, 0.025), mat(c), x, yy, 0);
        fl.rotation.y = i ? 0.6 : -0.3;
        poteau.add(fl);
      });
      place(scene, poteau, 0.5, y, 0.6);
      [[0.95, 0.5], [-0.95, -0.05]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — éboulis au pied d'une pente : rochers dévalés, veine d'argile, brouette et barrière cassée.
    'Éboulis'(scene, y) {
      const alea = hasard(37);
      // Pente rocheuse à l'arrière
      const pente = mesh(new THREE.ConeGeometry(0.62, 0.7, 7), mat(0x8d8a80), -0.1, y + 0.35, -0.45);
      pente.scale.set(1.15, 1, 0.6);
      scene.add(pente);
      [[-0.55, -0.35, 0.22], [0.3, -0.4, 0.26], [0.65, -0.1, 0.18], [-0.1, 0.05, 0.15], [0.35, 0.25, 0.12], [-0.45, 0.3, 0.1]].forEach(([x, z, r], i) => {
        const roc = rocher(r, [0x8d9196, 0x7a7f86, 0x9fa3a7][i % 3], alea, 0.8);
        roc.position.set(x, y + r * 0.45, z);
        scene.add(roc);
      });
      // Veine et tas d'argile
      [[-0.75, 0.15, 0.2], [-0.6, 0.45, 0.14]].forEach(([x, z, r]) => {
        const t = rocher(r, 0xc0602f, alea, 0.5);
        t.position.set(x, y + r * 0.25, z);
        scene.add(t);
      });
      // Brouette chargée de pierres
      const br = new THREE.Group();
      const caisseBr = mesh(new THREE.BoxGeometry(0.34, 0.12, 0.24), mat(BOIS.manche), 0, 0.2, 0);
      br.add(caisseBr);
      const roue = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 8), mat(0x6b4423), 0.22, 0.09, 0);
      roue.rotation.x = Math.PI / 2;
      br.add(roue);
      [-1, 1].forEach((s) => {
        const b = mesh(new THREE.BoxGeometry(0.4, 0.025, 0.025), mat(BOIS.manche), -0.2, 0.17, s * 0.1);
        b.rotation.z = -0.25;
        br.add(b);
      });
      for (let i = 0; i < 3; i++) br.add(mesh(new THREE.DodecahedronGeometry(0.06), mat(0x9fa3a7), (i - 1) * 0.09, 0.29, (alea() - 0.5) * 0.1));
      place(scene, br, 0.45, y, 0.6, -0.4);
      // Barrière renversée par les rochers
      const barriere = new THREE.Group();
      [-0.25, 0.25].forEach((x) => barriere.add(mesh(new THREE.BoxGeometry(0.04, 0.3, 0.04), mat(BOIS.ecorce), x, 0.15, 0)));
      const planche = mesh(new THREE.BoxGeometry(0.6, 0.04, 0.03), mat(BOIS.manche), 0, 0.2, 0);
      planche.rotation.z = 0.35;
      barriere.add(planche);
      place(scene, barriere, -0.2, y, 0.65, 0.2);
      for (let i = 0; i < 7; i++) {
        const e = mesh(new THREE.TetrahedronGeometry(0.03 + alea() * 0.03), mat(0x8d9196), (alea() - 0.5) * 1.3, y + 0.02, 0.1 + alea() * 0.7);
        e.rotation.set(alea() * 3, alea() * 3, 0);
        scene.add(e);
      }
    },

    // Âge I — souffleur de verre : four en dôme rougeoyant, établi chargé de fioles colorées, canne et tas de sable.
    'Souffleur'(scene, y) {
      const alea = hasard(41);
      paves(scene, y, 0.95, alea, 0xb7aa92);
      // Four en briques
      const four = new THREE.Group();
      four.add(mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.3, 10), mat(0xa8583a), 0, 0.15, 0));
      four.add(mesh(new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xb8653f), 0, 0.3, 0));
      four.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 6), mat(0x8a4a30), 0.12, 0.8, -0.1));
      const bouche = mesh(new THREE.CircleGeometry(0.13, 10), mat(0xffa640, { emissive: 0xff7a1a, emissiveIntensity: 1 }), 0, 0.3, 0.43);
      four.add(bouche);
      place(scene, four, -0.35, y, -0.35);
      // Établi avec fioles
      const etabli = new THREE.Group();
      etabli.add(mesh(new THREE.BoxGeometry(0.7, 0.05, 0.3), mat(BOIS.manche), 0, 0.32, 0));
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => etabli.add(mesh(new THREE.BoxGeometry(0.04, 0.32, 0.04), mat(0x7a5028), sx * 0.31, 0.16, sz * 0.12)));
      [[0x3aa9bd, -0.24, 0.16], [0x5fc06a, -0.08, 0.12], [0x3a6fd0, 0.07, 0.17], [0xd04a8a, 0.22, 0.13]].forEach(([c, x, h]) => {
        const f = fiole(c, h);
        f.position.set(x, 0.345, (alea() - 0.5) * 0.12);
        etabli.add(f);
      });
      place(scene, etabli, 0.42, y, 0.25, -0.5);
      // Canne à souffler appuyée, une bulle de verre au bout qui rougeoie
      const canne = new THREE.Group();
      canne.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 5), FER(), 0, 0.4, 0));
      canne.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(0xffb060, { emissive: 0xff8020, emissiveIntensity: 0.8 }), 0, 0.04, 0));
      place(scene, canne, 0.15, y, -0.1).rotation.z = 0.5;
      // Tas de sable
      const sable = mesh(new THREE.ConeGeometry(0.22, 0.16, 8), mat(0xe2c38a), -0.6, y + 0.08, 0.5);
      scene.add(sable);
      place(scene, tonneau(0.09, 0.22), -0.2, y, 0.6);
    },

    // Âge I — papeterie : roseaux de papyrus au bord de l'eau, feuilles qui sèchent sur des claies, rouleaux prêts.
    'Papeterie'(scene, y) {
      const alea = hasard(43);
      const mare = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 10), EAU(), -0.35, y + 0.01, -0.35);
      mare.scale.z = 0.75;
      scene.add(mare);
      // Papyrus : tiges fines terminées par une ombelle
      for (let i = 0; i < 9; i++) {
        const a = alea() * Math.PI * 2, r = 0.3 + alea() * 0.25;
        const x = -0.35 + Math.cos(a) * r * 1.1, z = -0.35 + Math.sin(a) * r * 0.75;
        const h = 0.45 + alea() * 0.3;
        const tige = new THREE.Group();
        tige.add(mesh(new THREE.CylinderGeometry(0.01, 0.014, h, 3), mat(0x5e9a3a), 0, h / 2, 0));
        tige.add(mesh(new THREE.ConeGeometry(0.07, 0.08, 6), mat(0x7ab84a), 0, h + 0.02, 0));
        tige.rotation.z = (alea() - 0.5) * 0.3;
        place(scene, tige, x, y, z);
      }
      // Claies de séchage avec feuilles crème
      [[0.45, -0.15], [0.45, 0.3]].forEach(([x, z], k) => {
        const c = new THREE.Group();
        [-0.28, 0.28].forEach((px) => c.add(mesh(new THREE.BoxGeometry(0.03, 0.4, 0.03), mat(BOIS.ecorce), px, 0.2, 0)));
        c.add(mesh(new THREE.BoxGeometry(0.6, 0.02, 0.02), mat(BOIS.manche), 0, 0.38, 0));
        for (let i = 0; i < 3; i++) {
          const f = mesh(new THREE.BoxGeometry(0.15, 0.2, 0.005), mat(0xe8d9a8), -0.18 + i * 0.18, 0.27, 0.012);
          f.rotation.y = (alea() - 0.5) * 0.3;
          c.add(f);
        }
        place(scene, c, x, y, z, -0.25 + k * 0.1);
      });
      // Pile de rouleaux
      [[-0.2, 0.62, 0], [0.0, 0.62, 0], [-0.1, 0.62, 1]].forEach(([x, z, n]) => {
        const r = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 8), mat(0xe8d9a8), x, y + 0.06 + n * 0.1, z);
        r.rotation.x = Math.PI / 2;
        scene.add(r);
      });
      place(scene, caisse(0.18), -0.65, y, 0.45, 0.4);
    },

    // Âge I — tour de guet en bois sur pilotis : plateforme, toit pointu, échelle, fanion rouge.
    'Vigie'(scene, y) {
      const alea = hasard(47);
      const t = new THREE.Group();
      const H = 0.95;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const p = mesh(new THREE.CylinderGeometry(0.035, 0.045, H, 5), mat(BOIS.ecorce), sx * 0.2, H / 2, sz * 0.2);
        p.rotation.set(sz * 0.06, 0, -sx * 0.06);
        t.add(p);
      });
      // Croisillons
      [-1, 1].forEach((s) => {
        const c = mesh(new THREE.BoxGeometry(0.5, 0.03, 0.03), mat(BOIS.manche), 0, H * 0.45, s * 0.21);
        c.rotation.z = 0.6 * s;
        t.add(c);
      });
      t.add(mesh(new THREE.BoxGeometry(0.58, 0.05, 0.58), mat(BOIS.manche), 0, H, 0));
      // Garde-corps
      [[0, 0.28, 0.58, 0.03], [0, -0.28, 0.58, 0.03]].forEach(([x, z, l, p]) => t.add(mesh(new THREE.BoxGeometry(l, 0.16, p), mat(0x8a5a30), x, H + 0.1, z)));
      [-0.28, 0.28].forEach((x) => t.add(mesh(new THREE.BoxGeometry(0.03, 0.16, 0.58), mat(0x8a5a30), x, H + 0.1, 0)));
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => t.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 4), mat(BOIS.ecorce), sx * 0.26, H + 0.17, sz * 0.26)));
      const toitVigie = mesh(new THREE.ConeGeometry(0.46, 0.3, 4), mat(0xa8452f), 0, H + 0.47, 0);
      toitVigie.rotation.y = Math.PI / 4;
      t.add(toitVigie);
      const f = drapeau(0xc23a30, 0.35);
      f.position.set(0, H + 0.6, 0);
      t.add(f);
      // Échelle
      const ech = new THREE.Group();
      [-0.08, 0.08].forEach((x) => ech.add(mesh(new THREE.BoxGeometry(0.025, 1.0, 0.025), mat(BOIS.manche), x, 0.5, 0)));
      for (let i = 0; i < 7; i++) ech.add(mesh(new THREE.BoxGeometry(0.16, 0.02, 0.02), mat(BOIS.manche), 0, 0.1 + i * 0.13, 0));
      ech.position.set(0, 0, 0.36);
      ech.rotation.x = -0.25;
      t.add(ech);
      place(scene, t, -0.15, y, -0.15, 0.3);
      place(scene, botte(), 0.55, y + 0.08, 0.45, 0.4);
      place(scene, tonneau(), 0.65, y, 0.0);
      [[-0.75, 0.5], [0.85, -0.5], [-0.8, -0.45]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — champ de tir : cibles à anneaux sur chevalets, flèches plantées, râtelier d'arcs, bottes de foin.
    'Archers'(scene, y) {
      const alea = hasard(53);
      const cible = () => {
        const c = new THREE.Group();
        [[0.03, -0.1], [0.03, 0.1]].forEach(([, z]) => {
          const pied = mesh(new THREE.BoxGeometry(0.03, 0.55, 0.03), mat(BOIS.ecorce), 0, 0.26, z);
          pied.rotation.x = z > 0 ? 0.25 : -0.25;
          c.add(pied);
        });
        const anneaux = [[0.2, 0xf2ead2], [0.15, 0x2a2a2a], [0.1, 0x3a6fd0], [0.05, 0xc23a30]];
        anneaux.forEach(([r, col], i) => {
          const d = mesh(new THREE.CylinderGeometry(r, r, 0.04 + i * 0.006, 14), mat(col), 0, 0.45, 0.03 + i * 0.003);
          d.rotation.x = Math.PI / 2;
          c.add(d);
        });
        // Flèches plantées
        for (let i = 0; i < 2; i++) {
          const f = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 3), mat(BOIS.manche), (alea() - 0.5) * 0.12, 0.45 + (alea() - 0.5) * 0.12, 0.2);
          f.rotation.x = Math.PI / 2 + (alea() - 0.5) * 0.3;
          c.add(f);
        }
        return c;
      };
      place(scene, cible(), -0.5, y, -0.45, 0.25);
      place(scene, cible(), 0.35, y, -0.55, -0.15);
      // Râtelier d'arcs
      const rat = new THREE.Group();
      [-0.25, 0.25].forEach((x) => rat.add(mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), mat(BOIS.ecorce), x, 0.22, 0)));
      rat.add(mesh(new THREE.BoxGeometry(0.56, 0.035, 0.04), mat(BOIS.manche), 0, 0.42, 0));
      for (let i = 0; i < 3; i++) {
        const arc = mesh(new THREE.TorusGeometry(0.2, 0.012, 4, 10, Math.PI * 0.9), mat(0x7a4a26), -0.15 + i * 0.15, 0.22, 0.03);
        arc.rotation.z = Math.PI / 2 + 0.15;
        rat.add(arc);
      }
      place(scene, rat, 0.45, y, 0.35, -0.6);
      // Carquois plein de flèches
      const carq = new THREE.Group();
      carq.add(mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.3, 7), mat(0x6e3a1e), 0, 0.15, 0));
      for (let i = 0; i < 5; i++) carq.add(mesh(new THREE.ConeGeometry(0.018, 0.06, 3), mat(0xe8e0d0), (i - 2) * 0.02, 0.34, (i % 2) * 0.02));
      place(scene, carq, -0.3, y, 0.5).rotation.z = 0.2;
      place(scene, botte(), -0.65, y + 0.08, 0.2, 0.5);
      place(scene, botte(), -0.62, y + 0.24, 0.2, 0.3);
      [[0.85, -0.1], [-0.05, 0.8]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — fossé défensif rempli d'eau au pied d'une palissade, avec un petit pont-levis de planches.
    'Fossé'(scene, y) {
      const alea = hasard(59);
      // Fossé : tranchée sombre et eau
      const fosse = mesh(new THREE.BoxGeometry(2.0, 0.03, 0.42), mat(0x6a4a2a), 0, y + 0.002, 0.1);
      scene.add(fosse);
      scene.add(mesh(new THREE.BoxGeometry(1.95, 0.03, 0.34), EAU(), 0, y + 0.01, 0.1));
      // Talus de terre de part et d'autre
      [-0.18, 0.38].forEach((z) => scene.add(mesh(new THREE.BoxGeometry(2.0, 0.06, 0.08), mat(0x8a6a3a), 0, y + 0.03, z)));
      // Palissade derrière
      const pal = palissade(1.7, 0.55);
      place(scene, pal, 0, y, -0.4);
      // Petit pont de planches
      const pont = new THREE.Group();
      for (let i = 0; i < 5; i++) pont.add(mesh(new THREE.BoxGeometry(0.06, 0.03, 0.62), mat(i % 2 ? BOIS.manche : 0x9a6a38), -0.13 + i * 0.065, 0.06, 0));
      [-1, 1].forEach((s) => pont.add(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.62), mat(BOIS.ecorce), s * 0.17, 0.12, 0)));
      place(scene, pont, 0.2, y, 0.1);
      // Pieux plantés devant le fossé
      for (let i = 0; i < 4; i++) {
        const p = mesh(new THREE.ConeGeometry(0.035, 0.3, 4), mat(BOIS.manche), -0.8 + i * 0.22 + (i > 1 ? 0.6 : 0), y + 0.12, 0.55);
        p.rotation.x = -0.5;
        scene.add(p);
      }
      [[0.9, 0.8], [-0.9, 0.8]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — camp de lanciers : râtelier de lances, tente rayée, boucliers adossés, bannière.
    'Lanciers'(scene, y) {
      const alea = hasard(61);
      place(scene, tente(0.42, 0.7, 0xd9cfb4), -0.4, y, -0.35);
      const bande = mesh(new THREE.CylinderGeometry(0.33, 0.39, 0.08, 8, 1, true), mat(0xc23a30, { side: THREE.DoubleSide }), -0.4, y + 0.18, -0.35);
      scene.add(bande);
      // Râtelier de lances
      const rat = new THREE.Group();
      [-0.3, 0.3].forEach((x) => rat.add(mesh(new THREE.BoxGeometry(0.04, 0.4, 0.04), mat(BOIS.ecorce), x, 0.2, 0)));
      rat.add(mesh(new THREE.BoxGeometry(0.66, 0.035, 0.05), mat(BOIS.manche), 0, 0.36, 0));
      for (let i = 0; i < 5; i++) {
        const l = lance(0.95);
        l.position.set(-0.24 + i * 0.12, 0, -0.06);
        l.rotation.x = 0.18;
        rat.add(l);
      }
      place(scene, rat, 0.4, y, -0.25, -0.35);
      // Boucliers adossés à un tonneau
      place(scene, tonneau(), -0.15, y, 0.45);
      [[0.15, 0.5, 0xc23a30], [0.4, 0.42, 0x2f74c4]].forEach(([x, z, c], i) => {
        const b = bouclier(c);
        b.position.set(x, y + 0.16, z);
        b.rotation.set(-0.35, i ? -0.4 : 0.2, 0);
        scene.add(b);
      });
      place(scene, drapeau(0xc23a30, 0.95), 0.75, y, 0.35);
      [[-0.85, 0.4], [0.9, -0.45]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — observatoire de fortune : plateforme de planches, lunette sur trépied, table aux cartes du ciel, cabane.
    'Observatoire de fortune'(scene, y) {
      const alea = hasard(67);
      place(scene, maison(0.5, 0.42, 0.38, { mur: 0xa8743f, couleurToit: 0x6b4423, hToit: 0.22 }), -0.55, y, -0.45, 0.3);
      // Plateforme surélevée
      const pf = new THREE.Group();
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => pf.add(mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), mat(BOIS.ecorce), sx * 0.3, 0.11, sz * 0.25)));
      pf.add(mesh(new THREE.BoxGeometry(0.7, 0.04, 0.6), mat(BOIS.manche), 0, 0.24, 0));
      // Lunette sur trépied, pointée vers le ciel
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const p = mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.42, 4), mat(0x5a3418), Math.cos(a) * 0.08, 0.44, Math.sin(a) * 0.08);
        p.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
        pf.add(p);
      }
      const lunette = new THREE.Group();
      lunette.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.55, 8), mat(0xb08a3a, { metalness: 0.4, roughness: 0.35 })));
      [0.18, -0.12].forEach((yy) => {
        const b = mesh(new THREE.TorusGeometry(0.048, 0.008, 4, 10), mat(0x6a4a1a), 0, yy, 0);
        b.rotation.x = Math.PI / 2;
        lunette.add(b);
      });
      lunette.position.set(0, 0.7, 0);
      lunette.rotation.set(-0.5, 0, -0.6);
      pf.add(lunette);
      place(scene, pf, 0.3, y, -0.2, -0.3);
      // Table avec la carte des étoiles
      const table = new THREE.Group();
      table.add(mesh(new THREE.BoxGeometry(0.44, 0.04, 0.3), mat(0x8a5a30), 0, 0.26, 0));
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => table.add(mesh(new THREE.BoxGeometry(0.03, 0.26, 0.03), mat(0x6b4423), sx * 0.19, 0.13, sz * 0.12)));
      table.add(mesh(new THREE.BoxGeometry(0.32, 0.005, 0.22), mat(0x1f2f5a), 0, 0.283, 0));
      for (let i = 0; i < 6; i++) table.add(mesh(new THREE.OctahedronGeometry(0.012), mat(0xffe08a, { emissive: 0xffc040, emissiveIntensity: 0.8 }), (alea() - 0.5) * 0.28, 0.29, (alea() - 0.5) * 0.18));
      place(scene, table, -0.25, y, 0.45, 0.2);
      [[0.85, 0.5], [-0.9, 0.2]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — herboristerie : carrés de plantes médicinales, cabane aux herbes qui sèchent, table de fioles.
    'Herboristerie'(scene, y) {
      const alea = hasard(71);
      place(scene, maison(0.55, 0.45, 0.4, { mur: PLATRE, couleurToit: CHAUME, hToit: 0.28 }), -0.45, y, -0.5, 0.25);
      // Bouquets qui sèchent sous l'avant-toit
      for (let i = 0; i < 4; i++) {
        const b = mesh(new THREE.ConeGeometry(0.035, 0.12, 4), mat([0x6fa04a, 0x9a7ab8, 0xc9b04a][i % 3]), -0.62 + i * 0.12, y + 0.32, -0.2);
        b.rotation.x = Math.PI;
        scene.add(b);
      }
      // Carrés de culture bordés de planches
      [[0.35, -0.35], [0.45, 0.2], [-0.1, 0.25]].forEach(([x, z], k) => {
        const c = new THREE.Group();
        c.add(mesh(new THREE.BoxGeometry(0.44, 0.06, 0.32), mat(0x7a5028), 0, 0.03, 0));
        c.add(mesh(new THREE.BoxGeometry(0.4, 0.065, 0.28), mat(0x5a3a22), 0, 0.03, 0));
        for (let i = 0; i < 6; i++) {
          const fleur = [0xb06ad0, 0xe8c840, 0xe86a6a][k];
          const plante = new THREE.Group();
          plante.add(mesh(new THREE.IcosahedronGeometry(0.05, 0), mat(0x4f9a4b), 0, 0.05, 0));
          plante.add(mesh(new THREE.OctahedronGeometry(0.022), mat(fleur), 0, 0.1, 0));
          plante.position.set(-0.13 + (i % 3) * 0.13, 0.06, i < 3 ? -0.07 : 0.07);
          c.add(plante);
        }
        place(scene, c, x, y, z, (alea() - 0.5) * 0.3);
      });
      // Petite table avec fioles et mortier
      const table = new THREE.Group();
      table.add(mesh(new THREE.BoxGeometry(0.34, 0.04, 0.22), mat(0x8a5a30), 0, 0.24, 0));
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => table.add(mesh(new THREE.BoxGeometry(0.03, 0.24, 0.03), mat(0x6b4423), sx * 0.14, 0.12, sz * 0.08)));
      [[0x5fc06a, -0.1], [0xd04a8a, 0.0]].forEach(([c, x]) => { const f = fiole(c, 0.12); f.position.set(x, 0.26, 0); table.add(f); });
      table.add(mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.06, 8), mat(0x9a9488), 0.11, 0.29, 0));
      place(scene, table, -0.55, y, 0.45, 0.3);
    },

    // Âge I — atelier d'horloger : établi couvert d'engrenages, horloge à balancier, rouages géants adossés.
    "Atelier d'horloger"(scene, y) {
      const alea = hasard(73);
      paves(scene, y, 0.95, alea, 0xb7aa92);
      // Horloge de parquet
      const h = new THREE.Group();
      h.add(mesh(new THREE.BoxGeometry(0.3, 0.9, 0.2), mat(0x6e3f1f), 0, 0.45, 0));
      h.add(mesh(new THREE.BoxGeometry(0.34, 0.06, 0.24), mat(0x5a3418), 0, 0.93, 0));
      const cadran = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), mat(0xf2ead2), 0, 0.75, 0.105);
      cadran.rotation.x = Math.PI / 2;
      h.add(cadran);
      [[0, 0.04, 0.6], [0.03, 0.025, -0.7]].forEach(([, l, a]) => {
        const aiguille = mesh(new THREE.BoxGeometry(0.008, 0.07 + l, 0.005), mat(0x2a2a2a), 0, 0.75, 0.118);
        aiguille.rotation.z = a;
        h.add(aiguille);
      });
      h.add(mesh(new THREE.BoxGeometry(0.16, 0.42, 0.01), mat(0x2a1d14), 0, 0.38, 0.101));
      const balancier = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 10), mat(0xd9b04a, { metalness: 0.4 }), 0.03, 0.24, 0.11);
      balancier.rotation.x = Math.PI / 2;
      h.add(balancier);
      place(scene, h, -0.55, y, -0.45, 0.35);
      // Grands rouages adossés
      [[0.25, -0.6, 0.28, 12, 0xb08a3a], [0.62, -0.42, 0.18, 9, 0x9a9a9a]].forEach(([x, z, r, d, c]) => {
        const e = engrenage(r, d, c);
        e.rotation.x = Math.PI / 2 - 0.25;
        e.position.set(x, y + r + 0.03, z);
        scene.add(e);
      });
      // Établi avec petits rouages et outils
      const et = new THREE.Group();
      et.add(mesh(new THREE.BoxGeometry(0.75, 0.05, 0.32), mat(BOIS.manche), 0, 0.32, 0));
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => et.add(mesh(new THREE.BoxGeometry(0.04, 0.32, 0.04), mat(0x7a5028), sx * 0.33, 0.16, sz * 0.13)));
      [[-0.22, 0.06, 8], [0.0, 0.09, 10], [0.2, 0.05, 7]].forEach(([x, r, d]) => {
        const e = engrenage(r, d, 0xd9b04a, 0.02);
        e.position.set(x, 0.36, (alea() - 0.5) * 0.12);
        et.add(e);
      });
      place(scene, et, 0.3, y, 0.35, -0.3);
    },

    // Âge I — cartographe : grande table avec carte déployée et compas, globe, rouleaux, tente de toile.
    'Cartographe'(scene, y) {
      const alea = hasard(79);
      place(scene, tente(0.45, 0.75, 0xd9cfb4), -0.5, y, -0.45);
      // Table et carte
      const t = new THREE.Group();
      t.add(mesh(new THREE.BoxGeometry(0.8, 0.05, 0.5), mat(0x8a5a30), 0, 0.32, 0));
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => t.add(mesh(new THREE.BoxGeometry(0.04, 0.32, 0.04), mat(0x6b4423), sx * 0.36, 0.16, sz * 0.21)));
      t.add(mesh(new THREE.BoxGeometry(0.62, 0.005, 0.4), mat(0xe8d6a0), 0, 0.348, 0));
      // Terres et mer sur la carte
      [[-0.12, -0.05, 0.12], [0.15, 0.08, 0.09], [0.05, -0.1, 0.06]].forEach(([x, z, r]) => t.add(mesh(new THREE.CylinderGeometry(r, r, 0.004, 6), mat(0x8fb070), x, 0.352, z)));
      t.add(mesh(new THREE.BoxGeometry(0.18, 0.003, 0.004), mat(0xc23a30), 0.0, 0.354, 0.05));
      // Compas ouvert
      [-0.25, 0.25].forEach((a) => {
        const b = mesh(new THREE.BoxGeometry(0.008, 0.008, 0.16), mat(0xb0b8c0, { metalness: 0.4 }), 0.2 + a * 0.15, 0.36, -0.08);
        b.rotation.y = a;
        t.add(b);
      });
      place(scene, t, 0.25, y, 0.15, -0.25);
      // Globe sur pied
      const g = new THREE.Group();
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.08, 0.25, 6), mat(0x6b4423), 0, 0.125, 0));
      g.add(mesh(new THREE.SphereGeometry(0.15, 10, 8), mat(0x4f8ac0), 0, 0.42, 0));
      [[0.05, 0.08], [-0.06, -0.03]].forEach(([x, z]) => g.add(mesh(new THREE.SphereGeometry(0.07, 6, 4), mat(0x8fb070), x, 0.44, z)));
      const anneau = mesh(new THREE.TorusGeometry(0.17, 0.01, 4, 16), mat(0xd9b04a, { metalness: 0.4 }), 0, 0.42, 0);
      anneau.rotation.y = 0.5;
      g.add(anneau);
      place(scene, g, 0.65, y, -0.45);
      // Rouleaux dans un panier
      const panier = new THREE.Group();
      panier.add(mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.2, 8, 1, true), mat(0xb08a4a, { side: THREE.DoubleSide }), 0, 0.1, 0));
      for (let i = 0; i < 4; i++) panier.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 6), mat(0xe8d9a8), (i % 2 - 0.5) * 0.08, 0.2, (i < 2 ? -1 : 1) * 0.035));
      place(scene, panier, -0.55, y, 0.45);
    },

    // Âge I — comptoir de pierre : étal à l'auvent gris, blocs taillés à vendre, balance.
    'Comptoir de pierre'(scene, y) {
      const alea = hasard(83);
      paves(scene, y, 0.95, alea, 0xc4b89e);
      place(scene, etal(0.9, 0.55, [0xd9a51f, 0xf0e2b8]), -0.1, y, -0.35);
      [[-0.35, -0.24], [-0.15, -0.24]].forEach(([x, z]) => { const b = bloc(0.16, 0.1, 0.14); b.position.set(x, y + 0.325, z + 0.1); scene.add(b); });
      place(scene, balance(), 0.2, y + 0.325, -0.18);
      // Pile de blocs devant
      [[-0.2, 0, 0], [0.12, 0, 0], [-0.04, 0.2, 0]].forEach(([x, yy]) => { const b = bloc(0.28, 0.2, 0.22); b.position.set(0.45 + x, y + yy, 0.45); b.rotation.y = -0.3; scene.add(b); });
      place(scene, rocher(0.2, 0x8d9196, alea, 0.8), -0.6, y + 0.08, 0.4);
    },

    // Âge I — comptoir de bois : étal à l'auvent vert, piles de bûches et de planches, charrette à bras.
    'Comptoir de bois'(scene, y) {
      const alea = hasard(89);
      paves(scene, y, 0.95, alea, 0xc4b89e);
      place(scene, etal(0.9, 0.55, [0xd9a51f, 0x6fa651]), -0.1, y, -0.35);
      [[-0.3, 0], [-0.1, 0], [-0.2, 1]].forEach(([x, n]) => { const b = buche(0.3, 0.05); b.rotation.y = Math.PI / 2; b.position.set(x, y + 0.38 + n * 0.08, -0.15); scene.add(b); });
      // Pile de bûches en pyramide
      const tas = new THREE.Group();
      [[-0.12, 0], [0, 0], [0.12, 0], [-0.06, 1], [0.06, 1], [0, 2]].forEach(([z, n]) => { const b = buche(0.55, 0.06); b.position.set(0, 0.06 + n * 0.1, z); tas.add(b); });
      place(scene, tas, 0.5, y, 0.4, -0.5);
      // Planches empilées
      for (let i = 0; i < 4; i++) scene.add(mesh(new THREE.BoxGeometry(0.6, 0.03, 0.14), mat(i % 2 ? BOIS.coeur : 0xd6a868), -0.4, y + 0.015 + i * 0.03, 0.45));
      place(scene, hache(), -0.05, y + 0.02, 0.6).rotation.z = Math.PI / 2;
    },

    // Âge I — halle aux argiles : halle couverte sur poteaux, jarres et amphores, briques empilées.
    'Halle aux argiles'(scene, y) {
      const alea = hasard(97);
      paves(scene, y, 0.95, alea, 0xc4b89e);
      const halle = new THREE.Group();
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => halle.add(mesh(new THREE.BoxGeometry(0.06, 0.6, 0.06), mat(BOIS.ecorce), sx * 0.45, 0.3, sz * 0.3)));
      const t = toit(1.05, 0.8, 0.3, TUILE);
      t.position.y = 0.6;
      halle.add(t);
      [0xc0602f, 0xa8502b, 0xd27a4b, 0xb5603a].forEach((c, i) => {
        const a = amphore(c, 0.26 + (i % 2) * 0.06);
        a.position.set(-0.3 + i * 0.2, 0, (i % 2) * 0.1 - 0.05);
        halle.add(a);
      });
      place(scene, halle, -0.15, y, -0.35, 0.15);
      // Briques empilées
      const pile = new THREE.Group();
      for (let n = 0; n < 3; n++) for (let i = 0; i < 3 - n; i++) pile.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.1), mat(n % 2 ? 0xd98a5a : 0xc0602f), (i - (2 - n) / 2) * 0.17, 0.03 + n * 0.06, 0));
      place(scene, pile, 0.45, y, 0.45, -0.3);
      [[-0.45, 0.45], [-0.25, 0.55]].forEach(([x, z], i) => place(scene, amphore(0xc0602f, 0.24 - i * 0.04), x, y, z));
    },

    // Âge I — auberge : maison à colombages, enseigne pendue, tonneaux, table et bancs dehors.
    'Auberge'(scene, y) {
      const alea = hasard(101);
      const m = maison(0.85, 0.55, 0.55, { mur: PLATRE, couleurToit: TUILE, hToit: 0.35, fenetres: 2 });
      // Colombages
      [-0.3, 0, 0.3].forEach((x) => m.add(mesh(new THREE.BoxGeometry(0.03, 0.55, 0.01), mat(0x5a3418), x + 0.12, 0.275, 0.28)));
      m.add(mesh(new THREE.BoxGeometry(0.85, 0.03, 0.01), mat(0x5a3418), 0, 0.3, 0.28));
      m.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.35, 5), mat(0x8a8478), 0.28, 0.85, -0.1));
      place(scene, m, -0.15, y, -0.4, 0.15);
      // Enseigne pendue à une potence
      const ens = new THREE.Group();
      ens.add(mesh(new THREE.BoxGeometry(0.25, 0.025, 0.025), mat(0x3a2a1a), 0.12, 0, 0));
      ens.add(mesh(new THREE.BoxGeometry(0.16, 0.12, 0.02), mat(0xd9a51f), 0.18, -0.08, 0));
      ens.add(mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.05, 6), mat(0x8a5a30), 0.18, -0.08, 0.015));
      place(scene, ens, 0.28, y + 0.45, -0.08, 0.15);
      // Tonneaux
      [[0.55, -0.1], [0.7, 0.1], [0.62, 0.0, 1]].forEach(([x, z, h]) => place(scene, tonneau(), x, y + (h ? 0.26 : 0), z));
      // Table et bancs
      const t = new THREE.Group();
      t.add(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.24), mat(0x8a5a30), 0, 0.22, 0));
      [-0.2, 0.2].forEach((x) => t.add(mesh(new THREE.BoxGeometry(0.04, 0.22, 0.2), mat(0x6b4423), x, 0.11, 0)));
      [-0.2, 0.2].forEach((z) => t.add(mesh(new THREE.BoxGeometry(0.46, 0.03, 0.08), mat(0x7a5028), 0, 0.12, z)));
      t.add(mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.07, 6), mat(0xc9a24c), -0.08, 0.275, 0));
      t.add(mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.07, 6), mat(0xc9a24c), 0.1, 0.275, 0.03));
      place(scene, t, -0.15, y, 0.45, -0.1);
    },

    // Âge I — échoppe : petite boutique à l'auvent rayé, paniers de fruits, rouleaux de tissu, bourse d'or.
    'Échoppe'(scene, y) {
      const alea = hasard(103);
      paves(scene, y, 0.95, alea, 0xc4b89e);
      place(scene, etal(0.95, 0.6, [0xc23a30, 0xf0e2b8]), 0, y, -0.3);
      // Marchandises sur le comptoir
      [[0xe8c840, -0.3], [0xe86a3a, -0.1], [0x7ab84a, 0.1]].forEach(([c, x]) => {
        const p = new THREE.Group();
        p.add(mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.06, 8), mat(0xb08a4a), 0, 0.03, 0));
        for (let i = 0; i < 4; i++) p.add(mesh(new THREE.IcosahedronGeometry(0.03, 0), mat(c), (i % 2 - 0.5) * 0.05, 0.07, (i < 2 ? -1 : 1) * 0.025));
        place(scene, p, x, y + 0.325, -0.18);
      });
      // Rouleaux de tissu
      [[0x3a6fd0, 0.3], [0x9a5ab8, 0.38]].forEach(([c, x], i) => {
        const r = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 8), mat(c), x, y + 0.37 + i * 0.07, -0.2);
        r.rotation.x = Math.PI / 2;
        scene.add(r);
      });
      // Caisses et sacs devant
      place(scene, caisse(0.2), 0.5, y, 0.45, 0.3);
      place(scene, caisse(0.15), 0.52, y + 0.2, 0.45, 0.6);
      const sac = mesh(new THREE.SphereGeometry(0.13, 7, 6), mat(0xc9a86a), -0.45, y + 0.1, 0.45);
      sac.scale.y = 0.8;
      scene.add(sac);
      // Pièces d'or sur le comptoir
      for (let i = 0; i < 4; i++) scene.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 8), mat(0xf2c24e, { metalness: 0.4, emissive: 0x4a3000, emissiveIntensity: 0.4 }), -0.42 + (i % 2) * 0.03, y + 0.33 + i * 0.01, -0.12));
    },

    // Âge I — fontaine de place : bassin octogonal, colonne centrale, vasque et filets d'eau, pavés.
    'Fontaine'(scene, y) {
      const alea = hasard(107);
      paves(scene, y, 1.0, alea, 0xc4b89e);
      const f = new THREE.Group();
      // Bassin et vasque sont creux : l'eau est nettement sous le rebord, jamais au même niveau que la pierre.
      const creux = (pts) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 8);
      f.add(mesh(creux([[0, 0], [0.66, 0], [0.62, 0.18], [0.53, 0.18], [0.53, 0.05], [0, 0.05]]), mat(PIERRE)));
      f.add(mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.01, 8), EAU(), 0, 0.135, 0));
      f.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.55, 8), mat(PIERRE), 0, 0.33, 0));
      f.add(mesh(creux([[0, 0.6], [0.1, 0.6], [0.26, 0.72], [0.22, 0.73], [0.09, 0.66], [0, 0.66]]), mat(PIERRE)));
      f.add(mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.01, 8), EAU(), 0, 0.7, 0));
      f.add(mesh(new THREE.ConeGeometry(0.06, 0.18, 6), mat(PIERRE), 0, 0.8, 0));
      // Filets d'eau qui retombent de la vasque
      const filet = mat(0x8fd0f0, { transparent: true, opacity: 0.7, emissive: 0x2a6a9a, emissiveIntensity: 0.3 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const courbe = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(c * 0.25, 0.71, s * 0.25), new THREE.Vector3(c * 0.42, 0.74, s * 0.42), new THREE.Vector3(c * 0.46, 0.17, s * 0.46));
        f.add(mesh(new THREE.TubeGeometry(courbe, 10, 0.014, 4), filet));
      }
      // Jet central qui jaillit de la pointe
      f.add(mesh(new THREE.CylinderGeometry(0.01, 0.018, 0.22, 5), filet, 0, 0.98, 0));
      place(scene, f, 0, y, -0.1);
      [[-0.8, 0.5], [0.8, 0.5]].forEach(([x, z]) => place(scene, arbre(0.55, alea), x, y, z));
    },

    // Âge I — sanctuaire : petit temple à colonnes sur un podium, autel où brûle une flamme.
    'Sanctuaire'(scene, y) {
      const alea = hasard(109);
      const t = new THREE.Group();
      // Podium à deux marches
      t.add(mesh(new THREE.BoxGeometry(1.1, 0.08, 0.85), mat(PIERRE), 0, 0.04, 0));
      t.add(mesh(new THREE.BoxGeometry(0.95, 0.08, 0.7), mat(0xd9d0be), 0, 0.12, 0));
      // Colonnes
      [-0.36, -0.12, 0.12, 0.36].forEach((x) => [-0.25, 0.25].forEach((z) => {
        const c = colonne(0.55, 0.045);
        c.position.set(x, 0.16, z);
        t.add(c);
      }));
      // Entablement et fronton
      t.add(mesh(new THREE.BoxGeometry(0.95, 0.07, 0.68), mat(0xd9d0be), 0, 0.745, 0));
      const fronton = toit(0.98, 0.72, 0.22, 0xc9bfa8);
      fronton.position.y = 0.78;
      t.add(fronton);
      // Autel et flamme au centre
      t.add(mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), mat(0xc4b89e), 0, 0.24, 0));
      t.add(mesh(new THREE.ConeGeometry(0.05, 0.14, 6), mat(0xffa640, { emissive: 0xff7a1a, emissiveIntensity: 1 }), 0, 0.39, 0));
      place(scene, t, 0, y, -0.25);
      [[-0.75, 0.55], [0.75, 0.55]].forEach(([x, z]) => {
        const b = new THREE.Group();
        b.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.3, 6), mat(PIERRE), 0, 0.15, 0));
        b.add(mesh(new THREE.CylinderGeometry(0.1, 0.06, 0.06, 6), mat(0xc4b89e), 0, 0.33, 0));
        b.add(mesh(new THREE.ConeGeometry(0.04, 0.1, 5), mat(0xffa640, { emissive: 0xff7a1a, emissiveIntensity: 1 }), 0, 0.41, 0));
        place(scene, b, x, y, z);
      });
      [[0.9, -0.3], [-0.9, -0.3]].forEach(([x, z]) => place(scene, touffe(alea), x, y, z));
    },

    // Âge I — amphithéâtre : gradins en demi-cercle autour d'une scène, arche d'entrée.
    'Amphithéâtre'(scene, y) {
      const alea = hasard(113);
      const a = new THREE.Group();
      // Gradins : anneaux partiels de plus en plus hauts vers l'arrière
      for (let i = 0; i < 4; i++) {
        const r0 = 0.36 + i * 0.13, r1 = r0 + 0.13;
        const forme = new THREE.Shape();
        forme.absarc(0, 0, r1, 0, Math.PI, false);
        forme.lineTo(-r0, 0);
        forme.absarc(0, 0, r0, Math.PI, 0, true);
        forme.closePath();
        const geo = new THREE.ExtrudeGeometry(forme, { depth: 0.09 + i * 0.09, bevelEnabled: false, curveSegments: 10 });
        const g = mesh(geo, mat(i % 2 ? 0xd9d0be : PIERRE));
        g.rotation.x = Math.PI / 2;
        g.position.y = 0.09 + i * 0.09;
        a.add(g);
      }
      // Scène en arc et sol de sable
      a.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 16, 1, false, -Math.PI / 2, Math.PI), mat(0xe2c38a), 0, 0.02, 0));
      a.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.16), mat(0xc4b89e), 0, 0.04, 0.08));
      // Gradins au fond, scène ouverte vers l'avant
      place(scene, a, 0, y, -0.1, Math.PI);
      // Arches d'entrée de part et d'autre
      [-0.88, 0.88].forEach((x) => {
        const arche = new THREE.Group();
        [-0.1, 0.1].forEach((dx) => arche.add(mesh(new THREE.BoxGeometry(0.06, 0.35, 0.08), mat(PIERRE), dx, 0.175, 0)));
        arche.add(mesh(new THREE.BoxGeometry(0.28, 0.06, 0.08), mat(0xd9d0be), 0, 0.38, 0));
        place(scene, arche, x, y, 0.1);
      });
      [[-0.6, 0.65], [0.6, 0.65]].forEach(([x, z]) => place(scene, drapeau(0x2f74c4, 0.6), x, y, z));
    },

    // ---------- Âge II ----------

    // Âge II — grande scierie : moulin à colombages entraîné par une roue à aubes sur un ruisseau,
    // scie circulaire, troncs en attente, planches empilées, ouvrier.
    'Grande scierie'(scene, y) {
      const alea = hasard(211);
      const ruisseau = mesh(new THREE.BoxGeometry(0.3, 0.02, 1.2), EAU(), -0.72, y + 0.01, -0.05);
      scene.add(ruisseau);
      const m = maison(0.75, 0.55, 0.5, { mur: PLATRE, couleurToit: 0x7a4a2a, hToit: 0.32, fenetres: 2 });
      [-0.25, 0.05, 0.3].forEach((x) => m.add(mesh(new THREE.BoxGeometry(0.03, 0.5, 0.01), mat(0x5a3418), x, 0.25, 0.28)));
      m.add(mesh(new THREE.BoxGeometry(0.03, 0.5, 0.56), mat(0x5a3418), -0.37, 0.25, 0));
      place(scene, m, -0.15, y, -0.4);
      // Roue à aubes contre le pignon, dans le ruisseau
      const roue = new THREE.Group();
      roue.add(mesh(new THREE.TorusGeometry(0.28, 0.025, 4, 14), mat(0x6b4423)));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const pale = mesh(new THREE.BoxGeometry(0.08, 0.02, 0.12), mat(BOIS.manche), Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0);
        pale.rotation.z = a;
        roue.add(pale);
        const rayon = mesh(new THREE.BoxGeometry(0.28, 0.015, 0.015), mat(0x6b4423), Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0);
        rayon.rotation.z = a;
        roue.add(rayon);
      }
      roue.rotation.y = Math.PI / 2;
      place(scene, roue, -0.6, y + 0.3, -0.35, Math.PI / 2);
      // Banc de sciage avec scie circulaire et tronc engagé
      const banc = new THREE.Group();
      banc.add(mesh(new THREE.BoxGeometry(0.7, 0.06, 0.22), mat(0x8a5a30), 0, 0.22, 0));
      [-0.3, 0.3].forEach((x) => banc.add(mesh(new THREE.BoxGeometry(0.05, 0.22, 0.2), mat(0x6b4423), x, 0.11, 0)));
      const lame = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.01, 16), FER(), 0.05, 0.28, 0);
      lame.rotation.x = Math.PI / 2;
      banc.add(lame);
      const tronc = buche(0.5, 0.06);
      tronc.position.set(-0.15, 0.31, 0);
      banc.add(tronc);
      place(scene, banc, 0.35, y, 0.15, -0.3);
      // Planches et troncs
      for (let i = 0; i < 5; i++) scene.add(mesh(new THREE.BoxGeometry(0.55, 0.025, 0.12), mat(i % 2 ? BOIS.coeur : 0xd6a868), 0.45, y + 0.0125 + i * 0.026, 0.6));
      const tas = new THREE.Group();
      [[-0.1, 0], [0.1, 0], [0, 1]].forEach(([z, n]) => { const b = buche(0.6, 0.075); b.position.set(0, 0.075 + n * 0.13, z); tas.add(b); });
      place(scene, tas, -0.25, y, 0.5, 0.4);
      place(scene, personnage(0x5a7a3a), 0.05, y, 0.3);
    },

    // Âge II — fours à briques : deux fours en dôme fumants, briques cuites sur palettes, brouette.
    'Fours à briques'(scene, y) {
      const alea = hasard(223);
      paves(scene, y, 0.95, alea, 0xb39a80);
      [[-0.45, -0.4, 0.38], [0.35, -0.5, 0.3]].forEach(([x, z, r]) => {
        const f = new THREE.Group();
        f.add(mesh(new THREE.CylinderGeometry(r, r * 1.08, 0.2, 12), mat(0xa04a2a), 0, 0.1, 0));
        f.add(mesh(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xb5573a), 0, 0.2, 0));
        // Rangs de briques sur le dôme
        for (let k = 1; k <= 3; k++) {
          const a = (k / 4) * (Math.PI / 2);
          const c = mesh(new THREE.TorusGeometry(Math.cos(a) * r + 0.004, 0.006, 3, 16), mat(0x7a3420), 0, 0.2 + Math.sin(a) * r, 0);
          c.rotation.x = Math.PI / 2;
          f.add(c);
        }
        f.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.3, 6), mat(0x8a3a22), 0, 0.2 + r + 0.1, 0));
        const fu = fumee(4);
        fu.position.set(0, 0.2 + r + 0.3, 0);
        f.add(fu);
        f.add(mesh(new THREE.CircleGeometry(0.1, 10, 0, Math.PI), LUEUR(0xff8a2a), 0, 0.02, r * 1.05));
        place(scene, f, x, y, z);
      });
      // Palettes de briques cuites
      [[0.45, 0.25], [0.6, 0.55], [-0.05, 0.35]].forEach(([x, z], k) => {
        const p = new THREE.Group();
        p.add(mesh(new THREE.BoxGeometry(0.4, 0.04, 0.26), mat(BOIS.manche), 0, 0.02, 0));
        for (let n = 0; n < 2 + (k % 2); n++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          p.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.1), mat(n % 2 ? 0xc0602f : 0xb04f28), (i - 0.5) * 0.18, 0.07 + n * 0.062, (j - 0.5) * 0.11));
        }
        place(scene, p, x, y, z, k * 0.4 - 0.3);
      });
      place(scene, personnage(0x8a5a3a), -0.45, y, 0.35);
      place(scene, tonneau(0.09, 0.2), -0.7, y, 0.1);
    },

    // Âge II — carrière profonde : paroi taillée en gradins, grue à roue de cage qui hisse un bloc, chariot chargé.
    'Carrière profonde'(scene, y) {
      const alea = hasard(227);
      const GRIS = [0x8d9196, 0x9fa3a7, 0x7f848a];
      // Paroi en gradins à l'arrière
      [[1.6, 0.22, 0.45, -0.6], [1.3, 0.44, 0.32, -0.72], [0.95, 0.66, 0.22, -0.8]].forEach(([l, h, p, z], i) => {
        scene.add(mesh(new THREE.BoxGeometry(l, h, p), mat(GRIS[i]), 0, y + h / 2, z));
      });
      [[-0.55, -0.4], [0.5, -0.35]].forEach(([x, z]) => { const r = rocher(0.14, 0x8d9196, alea, 0.7); r.position.set(x, y + 0.27, z); scene.add(r); });
      // Grue à roue de cage
      const grue = new THREE.Group();
      grue.add(mesh(new THREE.BoxGeometry(0.06, 0.8, 0.06), mat(BOIS.ecorce), 0, 0.4, 0));
      const fleche = mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), mat(BOIS.manche), 0.22, 0.82, 0);
      fleche.rotation.z = 0.35;
      grue.add(fleche);
      const roueCage = mesh(new THREE.TorusGeometry(0.2, 0.02, 4, 14), mat(0x6b4423), -0.15, 0.25, 0.1);
      grue.add(roueCage);
      grue.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.5, 3), mat(0x3a2a1a), 0.48, 0.67, 0));
      const blocHisse = bloc(0.16, 0.12, 0.14);
      blocHisse.position.set(0.48, 0.36, 0);
      grue.add(blocHisse);
      place(scene, grue, -0.15, y, 0.05, -0.2);
      // Chariot de blocs sur rails de bois
      const ch = new THREE.Group();
      ch.add(mesh(new THREE.BoxGeometry(0.42, 0.06, 0.26), mat(BOIS.manche), 0, 0.12, 0));
      [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => {
        const r = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8), mat(0x4a3a2a), sx * 0.14, 0.06, sz * 0.14);
        r.rotation.x = Math.PI / 2;
        ch.add(r);
      }));
      [[-0.1, 0], [0.1, 0], [0, 1]].forEach(([x, n]) => { const b = bloc(0.17, 0.11, 0.18); b.position.set(x, 0.15 + n * 0.11, 0); ch.add(b); });
      place(scene, ch, 0.45, y, 0.5, -0.4);
      place(scene, personnage(0x6a6a7a), -0.35, y, 0.5);
      place(scene, pioche(), -0.6, y + 0.03, 0.55).rotation.z = Math.PI / 2;
    },

    // Âge II — verrerie royale : atelier en pierre, haute cheminée, vitrail coloré, four rougeoyant,
    // caisses de flacons et bannière violette.
    'Verrerie royale'(scene, y) {
      const alea = hasard(229);
      paves(scene, y, 0.95, alea, 0xc4b89e);
      const b = new THREE.Group();
      b.add(murPierre(0.8, 0.55, 0.5));
      const t = toit(0.86, 0.58, 0.28, 0x5a6a8a);
      t.position.y = 0.55;
      b.add(t);
      const v = vitrail(0.18, 0.2, 0x7a5ad0);
      v.position.set(-0.18, 0.2, 0.256);
      b.add(v);
      const v2 = vitrail(0.18, 0.2, 0x3aa9bd);
      v2.position.set(0.18, 0.2, 0.256);
      b.add(v2);
      b.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.6, 8), mat(0x8a7a6a), 0.28, 0.85, -0.1));
      const fu = fumee(3);
      fu.position.set(0.28, 1.2, -0.1);
      b.add(fu);
      place(scene, b, -0.1, y, -0.4);
      // Four extérieur ouvert
      const four = new THREE.Group();
      four.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 8), mat(0x9a4a2a), 0, 0.15, 0));
      four.add(mesh(new THREE.CircleGeometry(0.08, 10), LUEUR(0xff8a2a), 0, 0.15, 0.205));
      place(scene, four, -0.6, y, 0.25);
      // Établi avec flacons de toutes couleurs
      const et = new THREE.Group();
      et.add(mesh(new THREE.BoxGeometry(0.6, 0.04, 0.24), mat(0x6e3f1f), 0, 0.3, 0));
      [-0.26, 0.26].forEach((x) => et.add(mesh(new THREE.BoxGeometry(0.04, 0.3, 0.2), mat(0x5a3418), x, 0.15, 0)));
      [0x7a5ad0, 0x3aa9bd, 0xd04a8a, 0x5fc06a, 0xe8c040].forEach((c, i) => { const f = fiole(c, 0.1 + (i % 2) * 0.05); f.position.set(-0.22 + i * 0.11, 0.32, (i % 2) * 0.05 - 0.03); et.add(f); });
      place(scene, et, 0.2, y, 0.3, -0.25);
      place(scene, banniere(0x6e3fa0, 0.45), 0.7, y + 0.35, -0.05, -0.5);
      place(scene, personnage(0x6e3fa0), -0.3, y, 0.45);
    },

    // Âge II — atelier de copistes : scriptorium en pierre aux fenêtres en arc, pupitres avec livres ouverts,
    // étagère à rouleaux, chandelles.
    'Atelier de copistes'(scene, y) {
      const alea = hasard(233);
      paves(scene, y, 0.95, alea, 0xc4b89e);
      const b = new THREE.Group();
      b.add(murPierre(0.9, 0.5, 0.45));
      const t = toit(0.96, 0.52, 0.3, TUILE);
      t.position.y = 0.5;
      b.add(t);
      [-0.28, 0, 0.28].forEach((x) => { const v = vitrail(0.12, 0.18, 0xf0c46a); v.position.set(x, 0.17, 0.231); b.add(v); });
      place(scene, b, 0, y, -0.45);
      // Pupitres et livres ouverts
      [[-0.4, 0.2], [0.05, 0.3]].forEach(([x, z], i) => {
        const p = new THREE.Group();
        p.add(mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.3, 6), mat(0x5a3418), 0, 0.15, 0));
        const plateau = mesh(new THREE.BoxGeometry(0.24, 0.02, 0.18), mat(0x6e3f1f), 0, 0.31, 0);
        plateau.rotation.x = 0.35;
        p.add(plateau);
        [-1, 1].forEach((s) => {
          const page = mesh(new THREE.BoxGeometry(0.1, 0.008, 0.14), mat(0xf2e6c4), s * 0.052, 0.33, 0.005);
          page.rotation.set(0.35, 0, s * 0.12);
          p.add(page);
        });
        place(scene, p, x, y, z, 0.2 - i * 0.4);
        if (i === 0) place(scene, personnage(0x3a4a7a), x - 0.02, y, z - 0.17);
      });
      // Étagère à rouleaux
      const et = new THREE.Group();
      et.add(mesh(new THREE.BoxGeometry(0.4, 0.5, 0.14), mat(0x6e3f1f), 0, 0.25, 0));
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
        const ro = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6), mat(0xe8d9a8), -0.135 + i * 0.09, 0.1 + r * 0.15, 0.06);
        ro.rotation.x = Math.PI / 2;
        et.add(ro);
      }
      place(scene, et, 0.55, y, 0.2, -0.6);
      // Chandelle allumée sur un tabouret
      const ch = new THREE.Group();
      ch.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 8), mat(0x6e3f1f), 0, 0.1, 0));
      ch.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6), mat(0xf3e8cc), 0, 0.25, 0));
      ch.add(mesh(new THREE.ConeGeometry(0.015, 0.04, 6), LUEUR(), 0, 0.32, 0));
      place(scene, ch, -0.05, y, 0.65);
    },

    // Âge II — tour d'archers : haute tour de pierre crénelée, archers aux créneaux, bannières, palissade et cible.
    "Tour d'archers"(scene, y) {
      const alea = hasard(239);
      const t = tourPierre(0.3, 0.95, null);
      [0, 2.1, 4.2].forEach((a) => {
        const archer = personnage(0x2f6a3a);
        archer.position.set(Math.sin(a) * 0.25, 1.02, Math.cos(a) * 0.25);
        t.add(archer);
      });
      t.add(mesh(new THREE.BoxGeometry(0.13, 0.22, 0.02), mat(OMBRE), 0, 0.11, 0.31));
      place(scene, t, -0.1, y, -0.25);
      const b = banniere(0xc23a30, 0.4);
      b.position.set(-0.1, y + 0.55, 0.08);
      scene.add(b);
      // Palissade en arc devant la tour
      const pal = palissade(0.9, 0.3);
      place(scene, pal, -0.15, y, 0.4);
      // Cible et râtelier
      const cible = new THREE.Group();
      [[0.2, 0xf2ead2], [0.14, 0x2a2a2a], [0.08, 0xc23a30]].forEach(([r, c], i) => {
        const d = mesh(new THREE.CylinderGeometry(r, r, 0.04 + i * 0.006, 14), mat(c), 0, 0.35, i * 0.003);
        d.rotation.x = Math.PI / 2;
        cible.add(d);
      });
      cible.add(mesh(new THREE.BoxGeometry(0.03, 0.3, 0.03), mat(BOIS.ecorce), 0, 0.15, -0.04));
      place(scene, cible, 0.65, y, -0.2, -0.5);
      place(scene, botte(), 0.6, y + 0.08, 0.45, 0.3);
      place(scene, personnage(0x2f6a3a), 0.35, y, 0.6);
    },

    // Âge II — caserne fortifiée : enceinte crénelée avec porte, bâtiment de garnison, mannequins d'entraînement.
    'Caserne fortifiée'(scene, y) {
      const alea = hasard(241);
      // Enceinte (3 côtés, ouverte vers l'avant avec une porte)
      const enceinte = new THREE.Group();
      const L = 1.5, P = 1.1, H = 0.3;
      const fond = murPierre(L, H, 0.1);
      fond.position.z = -P / 2;
      enceinte.add(fond);
      [-1, 1].forEach((s) => {
        const cote = murPierre(0.1, H, P);
        cote.position.x = s * L / 2;
        enceinte.add(cote);
        const avant = murPierre(0.5, H, 0.1);
        avant.position.set(s * 0.5, 0, P / 2);
        enceinte.add(avant);
        enceinte.add(tourPierre(0.12, 0.42, 0xa8452f).translateX(s * L / 2).translateZ(P / 2));
      });
      for (let x = -L / 2 + 0.05; x < L / 2; x += 0.12) enceinte.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.1), mat(PIERRE_CLAIRE), x, H + 0.03, -P / 2));
      // Porte : arc de pierre et vantaux
      enceinte.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.12), mat(PIERRE_CLAIRE), 0, H + 0.08, P / 2));
      place(scene, enceinte, 0, y, -0.1);
      // Bâtiment de garnison
      place(scene, maison(0.6, 0.35, 0.32, { mur: PIERRE_CLAIRE, couleurToit: 0x8a3a2a, hToit: 0.22, fenetres: 2 }), -0.2, y, -0.4);
      // Mannequins d'entraînement
      [[0.35, -0.1], [0.45, 0.2]].forEach(([x, z]) => {
        const m = new THREE.Group();
        m.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 4), mat(BOIS.ecorce), 0, 0.2, 0));
        m.add(mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.16, 6), mat(0xd9b65a), 0, 0.3, 0));
        m.add(mesh(new THREE.BoxGeometry(0.24, 0.025, 0.025), mat(BOIS.ecorce), 0, 0.32, 0));
        m.add(mesh(new THREE.SphereGeometry(0.04, 6, 4), mat(0xd9b65a), 0, 0.42, 0));
        place(scene, m, x, y, z);
      });
      place(scene, personnage(0xc23a30), -0.35, y, 0.15);
      place(scene, personnage(0xc23a30), -0.15, y, 0.2);
      const l = lance(0.6);
      l.rotation.z = 0.1;
      place(scene, l, -0.1, y, 0.2);
      place(scene, drapeau(0xc23a30, 0.8), 0.68, y + 0.42, 0.45);
    },

    // Âge II — cavaliers : écurie en pierre et bois, enclos à barrières, deux chevaux, abreuvoir et foin.
    'Cavaliers'(scene, y) {
      const alea = hasard(251);
      const ecurie = maison(0.8, 0.45, 0.38, { mur: PIERRE_CLAIRE, couleurToit: 0x7a4a2a, hToit: 0.25, fenetres: 0 });
      [-0.24, 0.24].forEach((x) => ecurie.add(mesh(new THREE.BoxGeometry(0.2, 0.22, 0.02), mat(0x6b4423), x, 0.11, 0.231)));
      place(scene, ecurie, -0.15, y, -0.5);
      // Enclos
      const enclos = new THREE.Group();
      const barriere = (l, x, z, rot) => {
        const b = new THREE.Group();
        for (let i = 0; i <= Math.round(l / 0.25); i++) b.add(mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), mat(BOIS.ecorce), -l / 2 + i * (l / Math.round(l / 0.25)), 0.1, 0));
        [0.08, 0.16].forEach((h) => b.add(mesh(new THREE.BoxGeometry(l, 0.02, 0.02), mat(BOIS.manche), 0, h, 0)));
        b.position.set(x, 0, z);
        b.rotation.y = rot;
        enclos.add(b);
      };
      barriere(1.2, 0, 0.62, 0);
      barriere(0.7, -0.6, 0.27, Math.PI / 2);
      barriere(0.7, 0.6, 0.27, Math.PI / 2);
      place(scene, enclos, 0.05, y, 0);
      place(scene, cheval(0x7a4a2a), -0.15, y, 0.2, 0.4);
      place(scene, cheval(0xe8e0d0, 0x8a8478), 0.3, y, 0.35, 2.6);
      // Cheval sellé avec cavalier
      const c = cheval(0x3a2a1a);
      c.add(mesh(new THREE.BoxGeometry(0.12, 0.03, 0.14), mat(0xc23a30), -0.02, 0.35, 0));
      const cav = personnage(0x2f74c4);
      cav.position.set(-0.02, 0.33, 0);
      c.add(cav);
      place(scene, c, 0.55, y, -0.25, -0.6);
      // Abreuvoir et foin
      const ab = new THREE.Group();
      ab.add(mesh(new THREE.BoxGeometry(0.4, 0.12, 0.14), mat(0x6b4423), 0, 0.06, 0));
      ab.add(mesh(new THREE.BoxGeometry(0.34, 0.01, 0.09), EAU(), 0, 0.115, 0));
      place(scene, ab, -0.55, y, 0.1, 0.3);
      place(scene, botte(), 0.1, y + 0.08, -0.15, 0.2);
    },

    // Âge II — catapultes : catapulte armée (bâti, bras, cuillère chargée), boulets empilés, tente d'état-major.
    'Catapultes'(scene, y) {
      const alea = hasard(257);
      const cat = new THREE.Group();
      [-1, 1].forEach((s) => {
        cat.add(mesh(new THREE.BoxGeometry(0.7, 0.06, 0.06), mat(0x6b4423), 0, 0.08, s * 0.18));
        const montant = mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), mat(0x6b4423), -0.05, 0.28, s * 0.18);
        montant.rotation.z = 0.25;
        cat.add(montant);
        [-0.25, 0.25].forEach((x) => {
          const r = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 10), mat(0x4a3a2a), x, 0.09, s * 0.22);
          r.rotation.x = Math.PI / 2;
          cat.add(r);
        });
      });
      cat.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.42), mat(0x5a3418), -0.1, 0.45, 0));
      const bras = new THREE.Group();
      bras.add(mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), mat(BOIS.manche), 0, 0.31, 0));
      bras.add(mesh(new THREE.SphereGeometry(0.08, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x5a3418), 0, 0.62, 0.0));
      bras.add(mesh(new THREE.DodecahedronGeometry(0.07), mat(0x8d9196), 0, 0.68, 0));
      bras.position.set(0.2, 0.12, 0);
      bras.rotation.z = 0.75;
      cat.add(bras);
      cat.add(mesh(new THREE.BoxGeometry(0.12, 0.1, 0.3), mat(0x4a3a2a), 0.27, 0.15, 0));
      place(scene, cat, 0, y, 0.0, 0.35);
      // Boulets empilés
      [[0, 0, 0], [0.13, 0, 0], [0.065, 0, 0.11], [0.065, 0.1, 0.04]].forEach(([x, yy, z]) =>
        scene.add(mesh(new THREE.DodecahedronGeometry(0.07), mat(0x8d9196), 0.45 + x, y + 0.07 + yy, 0.45 + z)));
      place(scene, tente(0.35, 0.6, 0xd9cfb4), -0.55, y, -0.45);
      place(scene, drapeau(0xc23a30, 0.7), -0.25, y, -0.6);
      place(scene, personnage(0xc23a30), -0.45, y, 0.4);
      place(scene, personnage(0x6a6a7a), 0.25, y, -0.45);
    },

    // Âge II — place d'armes : cour pavée, soldats en rang, mannequin d'entraînement, râtelier de lances, corps de garde.
    "Place d'armes"(scene, y) {
      const alea = hasard(659);
      paves(scene, y, 0.95, alea, 0xb8ae9a);
      place(scene, maison(0.75, 0.38, 0.36, { mur: PIERRE_CLAIRE, couleurToit: 0x8a3a2a, hToit: 0.22, fenetres: 2 }), -0.3, y, -0.6);
      place(scene, drapeau(0xc23a30, 0.85), 0.35, y, -0.6);

      // Deux rangs de soldats à l'exercice, l'officier face à eux
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) place(scene, soldat(0xc23a30), -0.45 + c * 0.17, y, -0.08 + r * 0.2);
      place(scene, personnage(0xe8b53c), -0.28, y, 0.5);

      // Mannequin de paille sur poteau, bouclier accroché
      const mannequin = new THREE.Group();
      mannequin.add(mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.42, 5), mat(BOIS.ecorce), 0, 0.21, 0));
      mannequin.add(mesh(new THREE.BoxGeometry(0.3, 0.03, 0.03), mat(BOIS.manche), 0, 0.32, 0));
      mannequin.add(mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.16, 7), mat(0xd9b65a), 0, 0.3, 0));
      mannequin.add(mesh(new THREE.SphereGeometry(0.05, 7, 5), mat(0xd9b65a), 0, 0.44, 0));
      const b = bouclier(0xc23a30, 0.09);
      b.position.set(0, 0.3, 0.07);
      mannequin.add(b);
      place(scene, mannequin, 0.45, y, 0.25, -0.4);

      // Râtelier de lances
      const rat = new THREE.Group();
      [-0.18, 0.18].forEach((x) => rat.add(mesh(new THREE.BoxGeometry(0.04, 0.36, 0.04), mat(BOIS.ecorce), x, 0.18, 0)));
      rat.add(mesh(new THREE.BoxGeometry(0.42, 0.035, 0.05), mat(BOIS.manche), 0, 0.3, 0));
      for (let i = 0; i < 3; i++) {
        const l = lance(0.7);
        l.position.set(-0.1 + i * 0.1, 0, -0.04);
        l.rotation.x = 0.15;
        rat.add(l);
      }
      place(scene, rat, 0.6, y, -0.25, -0.5);

      // Boucliers adossés au mur
      [[-0.75, 0.3], [-0.68, 0.45]].forEach(([x, z], i) => {
        const bo = bouclier(i ? 0xe8b53c : 0xc23a30, 0.12);
        bo.position.set(x, y + 0.12, z);
        bo.rotation.set(-0.3, 0.6, 0);
        scene.add(bo);
      });
    },

    // Âge II — grand observatoire : tour de pierre coiffée d'un dôme fendu, grande lunette, sphère armillaire.
    'Grand observatoire'(scene, y) {
      const alea = hasard(263);
      const t = new THREE.Group();
      t.add(mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.6, 12), mat(PIERRE_CLAIRE), 0, 0.3, 0));
      [0.15, 0.3, 0.45].forEach((h) => t.add(mesh(new THREE.CylinderGeometry(0.405 - h * 0.07, 0.405 - h * 0.07, 0.008, 12), mat(0xa89e8a), 0, h, 0)));
      t.add(mesh(new THREE.SphereGeometry(0.37, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x3a6a9a, { metalness: 0.3, roughness: 0.4 }), 0, 0.6, 0));
      t.add(mesh(new THREE.BoxGeometry(0.1, 0.36, 0.3), mat(OMBRE), 0, 0.78, 0.22));
      const lunette = mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.55, 10), mat(0xc9a24c, { metalness: 0.5, roughness: 0.3 }), 0, 0.98, 0.3);
      lunette.rotation.x = 0.7;
      t.add(lunette);
      t.add(mesh(new THREE.BoxGeometry(0.12, 0.2, 0.02), mat(OMBRE), 0, 0.1, 0.395));
      [0.8, -0.8].forEach((a) => { const v = vitrail(0.08, 0.12, 0xf0c46a); v.position.set(Math.sin(a) * 0.385, 0.32, Math.cos(a) * 0.385); v.rotation.y = a; t.add(v); });
      place(scene, t, -0.2, y, -0.3);
      // Sphère armillaire sur socle
      const s = new THREE.Group();
      s.add(mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.25, 8), mat(PIERRE_CLAIRE), 0, 0.125, 0));
      const laiton = mat(0xd9b04a, { metalness: 0.5, roughness: 0.3 });
      [[0, 0, 0], [Math.PI / 2, 0, 0], [0.4, 0, 1.1]].forEach(([rx, ry, rz]) => {
        const a = mesh(new THREE.TorusGeometry(0.14, 0.008, 4, 20), laiton, 0, 0.4, 0);
        a.rotation.set(rx, ry, rz);
        s.add(a);
      });
      s.add(mesh(new THREE.SphereGeometry(0.04, 8, 6), mat(0x4f8ac0), 0, 0.4, 0));
      place(scene, s, 0.55, y, 0.25);
      place(scene, personnage(0x2f4a7a), 0.25, y, 0.5);
      [[-0.75, 0.5], [0.8, -0.45]].forEach(([x, z]) => place(scene, arbre(0.5, alea), x, y, z));
    },

    // Âge II — hospice : long bâtiment à arcades, puits couvert, carrés de plantes médicinales, sœur soignante.
    'Hospice'(scene, y) {
      const alea = hasard(269);
      const b = new THREE.Group();
      b.add(murPierre(1.1, 0.42, 0.42));
      const t = toit(1.16, 0.5, 0.26, TUILE);
      t.position.y = 0.42;
      b.add(t);
      // Galerie à arcades devant la façade
      for (let i = 0; i < 5; i++) {
        const c = colonne(0.3, 0.03, PIERRE_CLAIRE);
        c.position.set(-0.44 + i * 0.22, 0, 0.3);
        b.add(c);
      }
      b.add(mesh(new THREE.BoxGeometry(1.1, 0.04, 0.18), mat(PIERRE_CLAIRE), 0, 0.32, 0.29));
      [-0.33, -0.11, 0.11, 0.33].forEach((x) => { const v = vitrail(0.08, 0.1, 0xf0c46a); v.position.set(x, 0.14, 0.215); b.add(v); });
      place(scene, b, 0, y, -0.45);
      // Puits couvert
      const puits = new THREE.Group();
      puits.add(mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.18, 10), mat(PIERRE), 0, 0.09, 0));
      puits.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.01, 10), EAU(), 0, 0.15, 0));
      [-0.13, 0.13].forEach((x) => puits.add(mesh(new THREE.BoxGeometry(0.03, 0.32, 0.03), mat(BOIS.ecorce), x, 0.3, 0)));
      const tp = toit(0.36, 0.28, 0.12, TUILE);
      tp.position.y = 0.46;
      puits.add(tp);
      place(scene, puits, -0.55, y, 0.35);
      // Carrés de plantes
      [[0.2, 0.35, 0xb06ad0], [0.55, 0.45, 0xe8c840]].forEach(([x, z, fleur]) => {
        const c = new THREE.Group();
        c.add(mesh(new THREE.BoxGeometry(0.3, 0.05, 0.22), mat(0x5a3a22), 0, 0.025, 0));
        for (let i = 0; i < 4; i++) {
          c.add(mesh(new THREE.IcosahedronGeometry(0.045, 0), mat(0x4f9a4b), -0.08 + (i % 2) * 0.16, 0.08, i < 2 ? -0.05 : 0.05));
          c.add(mesh(new THREE.OctahedronGeometry(0.02), mat(fleur), -0.08 + (i % 2) * 0.16, 0.13, i < 2 ? -0.05 : 0.05));
        }
        place(scene, c, x, y, z, 0.2);
      });
      place(scene, personnage(0xf0ece0), -0.15, y, 0.3);
    },

    // Âge II — fonderie savante : forge en pierre à grande cheminée, creuset de métal en fusion, enclume, rouages.
    'Fonderie savante'(scene, y) {
      const alea = hasard(271);
      paves(scene, y, 0.95, alea, 0xa89a88);
      const b = new THREE.Group();
      b.add(murPierre(0.7, 0.45, 0.45, 0xb8ae9a));
      const t = toit(0.76, 0.5, 0.24, 0x4a4a52);
      t.position.y = 0.45;
      b.add(t);
      b.add(mesh(new THREE.BoxGeometry(0.16, 0.75, 0.16), mat(0x8a7a6a), 0.22, 0.55, -0.08));
      const fu = fumee(4);
      fu.position.set(0.22, 1.02, -0.08);
      b.add(fu);
      b.add(mesh(new THREE.BoxGeometry(0.24, 0.2, 0.02), LUEUR(0xff7a1a), -0.12, 0.12, 0.231));
      place(scene, b, -0.25, y, -0.4);
      // Creuset suspendu qui verse du métal en fusion dans un moule
      const c = new THREE.Group();
      [-0.18, 0.18].forEach((x) => c.add(mesh(new THREE.BoxGeometry(0.04, 0.5, 0.04), mat(0x3a3a3a), x, 0.25, 0)));
      c.add(mesh(new THREE.BoxGeometry(0.42, 0.04, 0.04), mat(0x3a3a3a), 0, 0.5, 0));
      const creuset = mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.12, 8), mat(0x5a5a5a), 0, 0.33, 0);
      creuset.rotation.z = 0.6;
      c.add(creuset);
      c.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 8), LUEUR(0xffa020), -0.03, 0.385, 0));
      c.add(mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.22, 5), LUEUR(0xffa020), -0.07, 0.18, 0));
      c.add(mesh(new THREE.BoxGeometry(0.2, 0.05, 0.14), mat(0x6a6a6a), -0.07, 0.025, 0));
      c.add(mesh(new THREE.BoxGeometry(0.16, 0.01, 0.1), LUEUR(0xff8a2a), -0.07, 0.052, 0));
      place(scene, c, 0.45, y, -0.1, -0.4);
      // Enclume sur billot
      const e = new THREE.Group();
      e.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 8), mat(BOIS.ecorce), 0, 0.1, 0));
      e.add(mesh(new THREE.BoxGeometry(0.2, 0.08, 0.09), mat(0x4a4a52, { metalness: 0.4 }), 0, 0.24, 0));
      const bigorne = mesh(new THREE.ConeGeometry(0.04, 0.1, 4), mat(0x4a4a52, { metalness: 0.4 }), 0.14, 0.25, 0);
      bigorne.rotation.z = -Math.PI / 2;
      e.add(bigorne);
      place(scene, e, -0.1, y, 0.4, 0.3);
      // Grands rouages et engrenages en cours
      const r1 = engrenage(0.2, 10, 0xb08a3a);
      r1.rotation.x = Math.PI / 2 - 0.3;
      r1.position.set(0.5, y + 0.23, 0.5);
      scene.add(r1);
      const r2 = engrenage(0.12, 8, 0x9a9a9a);
      r2.rotation.x = Math.PI / 2 - 0.3;
      r2.position.set(0.25, y + 0.15, 0.58);
      scene.add(r2);
      place(scene, personnage(0x4a4a52), -0.4, y, 0.25);
    },

    // Âge II — bibliothèque des sables : édifice en grès à dôme et colonnes, palmiers, rouleaux en présentoir.
    'Bibliothèque des sables'(scene, y) {
      const alea = hasard(277);
      const b = new THREE.Group();
      b.add(murPierre(0.9, 0.45, 0.55, GRES));
      const d = dome(0.26, 0x3a8a8a);
      d.position.y = 0.45;
      b.add(d);
      b.add(mesh(new THREE.ConeGeometry(0.03, 0.12, 6), mat(0xd9b04a, { metalness: 0.4 }), 0, 0.84, 0));
      [-0.33, -0.11, 0.11, 0.33].forEach((x) => { const c = colonne(0.42, 0.035, 0xe8d0a0); c.position.set(x, 0, 0.33); b.add(c); });
      b.add(mesh(new THREE.BoxGeometry(0.9, 0.05, 0.14), mat(0xe8d0a0), 0, 0.445, 0.32));
      b.add(mesh(new THREE.BoxGeometry(0.16, 0.26, 0.02), mat(OMBRE), 0, 0.13, 0.28));
      const esc = escalier(0.5, 2, 0.03, 0.06, 0xe8d0a0);
      esc.position.set(0, 0, 0.5);
      b.add(esc);
      place(scene, b, 0, y, -0.4);
      [[-0.7, 0.3], [0.7, 0.25], [-0.55, -0.6]].forEach(([x, z], i) => place(scene, palmier(alea, 0.6 + i * 0.08), x, y, z));
      // Présentoir à rouleaux
      const p = new THREE.Group();
      p.add(mesh(new THREE.BoxGeometry(0.3, 0.18, 0.16), mat(0x8a5a30), 0, 0.09, 0));
      for (let i = 0; i < 3; i++) { const r = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), mat(0xe8d9a8), -0.08 + i * 0.08, 0.21, 0); r.rotation.z = Math.PI / 2; p.add(r); }
      place(scene, p, 0.2, y, 0.55, -0.2);
      place(scene, personnage(0xe8d9a8, 0xb08060), -0.2, y, 0.5);
    },

    // Âge II — tribunal des savants : palais à colonnade sur perron, fronton, grande balance dorée devant.
    'Tribunal des savants'(scene, y) {
      const alea = hasard(281);
      const b = new THREE.Group();
      b.add(mesh(new THREE.BoxGeometry(1.1, 0.12, 0.7), mat(PIERRE), 0, 0.06, 0));
      b.add(murPierre(0.9, 0.42, 0.4));
      b.children[1].position.set(0, 0.12, -0.1);
      for (let i = 0; i < 6; i++) { const c = colonne(0.44, 0.035, PIERRE_CLAIRE); c.position.set(-0.45 + i * 0.18, 0.12, 0.22); b.add(c); }
      b.add(mesh(new THREE.BoxGeometry(1.0, 0.06, 0.66), mat(PIERRE_CLAIRE), 0, 0.59, 0.02));
      const f = toit(1.02, 0.68, 0.2, 0xd9d0be);
      f.position.set(0, 0.62, 0.02);
      b.add(f);
      const esc = escalier(0.6, 3, 0.04, 0.06);
      esc.position.set(0, 0, 0.47);
      b.add(esc);
      place(scene, b, 0, y, -0.4);
      // Grande balance dorée sur piédestal
      const p = new THREE.Group();
      p.add(mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mat(PIERRE_CLAIRE), 0, 0.1, 0));
      const bal = balance();
      bal.scale.setScalar(1.6);
      bal.position.y = 0.2;
      p.add(bal);
      place(scene, p, 0.45, y, 0.45, -0.3);
      place(scene, personnage(0x6a3a8a), -0.3, y, 0.5);
      place(scene, personnage(0x2f6a3a), -0.12, y, 0.55);
    },

    // Âge II — caravane : file de chameaux bâtés, chariot bâché, tente, caisses et jarres.
    'Caravane'(scene, y) {
      const alea = hasard(283);
      place(scene, chameau(0xc23a30), -0.3, y, 0.25, 0.3).scale.setScalar(1.3);
      place(scene, chameau(0x2f74c4), 0.2, y, 0.42, 0.3).scale.setScalar(1.3);
      // Chariot bâché
      const ch = new THREE.Group();
      ch.add(mesh(new THREE.BoxGeometry(0.55, 0.08, 0.3), mat(BOIS.manche), 0, 0.17, 0));
      [-0.18, 0.18].forEach((x) => [-1, 1].forEach((s) => {
        const r = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 10), mat(0x4a3a2a), x, 0.11, s * 0.17);
        r.rotation.x = Math.PI / 2;
        ch.add(r);
      }));
      const bache = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 10, 1, false, -Math.PI / 2, Math.PI), mat(0xe8dcc0, { side: THREE.DoubleSide }), 0, 0.21, 0);
      bache.rotation.z = Math.PI / 2;
      ch.add(bache);
      place(scene, ch, 0.45, y, -0.35, -0.3);
      place(scene, tente(0.3, 0.5, 0xc9a06a), -0.55, y, -0.5);
      [[0.6, 0.35], [0.72, 0.15]].forEach(([x, z], i) => place(scene, caisse(0.16), x, y, z, i * 0.5));
      [[-0.65, 0.5], [-0.5, 0.6]].forEach(([x, z]) => place(scene, amphore(0xc0602f, 0.24), x, y, z));
      place(scene, personnage(0xe8d9a8, 0xb08060), -0.1, y, -0.05);
    },

    // Âge II — bazar : place couverte d'étals aux auvents de couleurs, tapis étalés, jarres, foule.
    'Bazar'(scene, y) {
      const alea = hasard(293);
      paves(scene, y, 0.95, alea, 0xd0c09c);
      [[-0.5, -0.45, [0xc23a30, 0xf0e2b8], 0.4], [0.35, -0.5, [0x2f74c4, 0xf0e2b8], -0.3], [0.6, 0.15, [0x6fa651, 0xf0e2b8], -1.2]].forEach(([x, z, c, r]) =>
        place(scene, etal(0.6, 0.45, c), x, y, z, r));
      // Marchandises : tissus et épices
      [[-0.55, -0.35, 0xe8a040], [0.32, -0.4, 0x9a5ab8]].forEach(([x, z, c]) => {
        for (let i = 0; i < 3; i++) scene.add(mesh(new THREE.ConeGeometry(0.05, 0.07, 6), mat([c, 0xc23a30, 0xe8c840][i]), x + (i - 1) * 0.11, y + 0.36, z));
      });
      // Tapis étalés au sol
      [[-0.2, 0.35, 0xa8302a, 0.2], [0.15, 0.55, 0x2f4a8a, -0.3]].forEach(([x, z, c, r], i) => {
        const t = mesh(new THREE.BoxGeometry(0.44, 0.012 + i * 0.004, 0.28), mat(c), x, y + 0.02 + i * 0.004, z);
        t.rotation.y = r;
        scene.add(t);
        const bord = mesh(new THREE.BoxGeometry(0.36, 0.014 + i * 0.004, 0.2), mat(0xe8c050), x, y + 0.022 + i * 0.004, z);
        bord.rotation.y = r;
        scene.add(bord);
      });
      [[-0.65, 0.3], [-0.6, 0.5]].forEach(([x, z]) => place(scene, amphore(0xb5603a, 0.24), x, y, z));
      [[0.0, 0.0, 0xc23a30], [0.2, 0.1, 0x2f74c4], [-0.2, 0.05, 0x6fa651]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
    },

    // Âge II — port fluvial : rivière, quai de planches sur pilotis, bateau à voile amarré, grue de quai, marchandises.
    'Port fluvial'(scene, y) {
      const alea = hasard(307);
      scene.add(mesh(new THREE.BoxGeometry(1.5, 0.02, 0.7), EAU(), 0, y + 0.01, -0.42));
      // Quai
      const quai = new THREE.Group();
      quai.add(mesh(new THREE.BoxGeometry(1.1, 0.05, 0.3), mat(BOIS.manche), 0, 0.09, 0));
      for (let x = -0.5; x <= 0.5; x += 0.125) quai.add(mesh(new THREE.BoxGeometry(0.004, 0.052, 0.3), mat(0x7a5028), x, 0.09, 0));
      [-0.45, -0.15, 0.15, 0.45].forEach((x) => quai.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 6), mat(BOIS.ecorce), x, 0.07, -0.15)));
      place(scene, quai, 0.05, y, 0.15);
      place(scene, bateau(0xf0e6cc), -0.2, y + 0.02, -0.45, 0.05);
      // Grue de quai qui charge une caisse
      const grue = new THREE.Group();
      grue.add(mesh(new THREE.BoxGeometry(0.05, 0.65, 0.05), mat(BOIS.ecorce), 0, 0.33, 0));
      const fl = mesh(new THREE.BoxGeometry(0.45, 0.04, 0.04), mat(BOIS.manche), 0.15, 0.64, 0);
      fl.rotation.z = 0.25;
      grue.add(fl);
      grue.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.3, 3), mat(0x3a2a1a), 0.35, 0.55, 0));
      const c = caisse(0.12);
      c.position.set(0.35, 0.33, 0);
      grue.add(c);
      place(scene, grue, 0.45, y + 0.11, 0.05, Math.PI / 2 + 0.3);
      [[0.25, 0.55], [0.42, 0.6]].forEach(([x, z], i) => place(scene, tonneau(), x, y, z, i));
      place(scene, caisse(0.2), -0.45, y, 0.55, 0.3);
      place(scene, personnage(0x5a7a9a), -0.15, y + 0.11, 0.15);
    },

    // Âge II — grenier : grand grenier sur pilotis au toit de chaume, échelle, sacs de grain, gerbes de blé.
    'Grenier'(scene, y) {
      const alea = hasard(311);
      const g = new THREE.Group();
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.25, 6), mat(PIERRE), sx * 0.3, 0.125, sz * 0.22));
        g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 8), mat(PIERRE_CLAIRE), sx * 0.3, 0.26, sz * 0.22));
      });
      g.add(mesh(new THREE.BoxGeometry(0.75, 0.42, 0.55), mat(0xa8743f), 0, 0.485, 0));
      for (let x = -0.3; x <= 0.3; x += 0.15) g.add(mesh(new THREE.BoxGeometry(0.02, 0.42, 0.56), mat(0x7a5028), x, 0.485, 0));
      const t = toit(0.85, 0.7, 0.42, CHAUME);
      t.position.y = 0.695;
      g.add(t);
      g.add(mesh(new THREE.BoxGeometry(0.16, 0.2, 0.02), mat(OMBRE), 0, 0.42, 0.281));
      place(scene, g, -0.2, y, -0.35);
      const ech = new THREE.Group();
      [-0.07, 0.07].forEach((x) => ech.add(mesh(new THREE.BoxGeometry(0.02, 0.45, 0.02), mat(BOIS.manche), x, 0.22, 0)));
      for (let i = 0; i < 4; i++) ech.add(mesh(new THREE.BoxGeometry(0.14, 0.015, 0.015), mat(BOIS.manche), 0, 0.08 + i * 0.11, 0));
      ech.rotation.x = -0.35;
      place(scene, ech, -0.2, y, 0.05);
      // Sacs de grain
      [[0.35, 0.3], [0.5, 0.4], [0.42, 0.22, 1]].forEach(([x, z, h]) => {
        const s = mesh(new THREE.SphereGeometry(0.1, 7, 5), mat(0xd9c08a), x, y + 0.08 + (h ? 0.14 : 0), z);
        s.scale.y = 0.85;
        scene.add(s);
      });
      // Gerbes de blé
      [[0.55, -0.35], [0.7, -0.15], [-0.6, 0.45]].forEach(([x, z]) => {
        const ge = new THREE.Group();
        ge.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.25, 7), mat(0xe2c05a), 0, 0.125, 0));
        ge.add(mesh(new THREE.ConeGeometry(0.09, 0.12, 7), mat(0xd9b04a), 0, 0.3, 0));
        const lien = mesh(new THREE.TorusGeometry(0.055, 0.01, 4, 8), mat(0x8a6a30), 0, 0.15, 0);
        lien.rotation.x = Math.PI / 2;
        ge.add(lien);
        place(scene, ge, x, y, z);
      });
      place(scene, personnage(0x8a6a3a), 0.15, y, 0.55);
    },

    // Âge II — thermes : bâtiment à colonnes, grand bassin d'eau chaude fumante, statue, dallage.
    'Thermes'(scene, y) {
      const alea = hasard(313);
      const b = new THREE.Group();
      b.add(murPierre(1.0, 0.4, 0.3, PIERRE_CLAIRE));
      const d = dome(0.22, 0xb5523a);
      d.position.set(0, 0.4, 0);
      b.add(d);
      [-0.3, 0.3].forEach((x) => { const v = vitrail(0.1, 0.14, 0x6fb0e0); v.position.set(x, 0.12, 0.156); b.add(v); });
      b.add(mesh(new THREE.BoxGeometry(0.16, 0.24, 0.02), mat(OMBRE), 0, 0.12, 0.155));
      place(scene, b, 0, y, -0.55);
      // Bassin creux avec margelle
      const bassin = new THREE.Group();
      bassin.add(mesh(new THREE.BoxGeometry(1.05, 0.1, 0.62), mat(PIERRE_CLAIRE), 0, 0.05, 0));
      bassin.add(mesh(new THREE.BoxGeometry(0.93, 0.02, 0.5), EAU(), 0, 0.085, 0));
      [-1, 1].forEach((s) => {
        bassin.add(mesh(new THREE.BoxGeometry(1.05, 0.04, 0.06), mat(PIERRE), 0, 0.12, s * 0.28));
        bassin.add(mesh(new THREE.BoxGeometry(0.06, 0.04, 0.5), mat(PIERRE), s * 0.495, 0.12, 0));
      });
      const vapeur = fumee(3);
      vapeur.position.set(-0.15, 0.2, 0);
      bassin.add(vapeur);
      const vapeur2 = fumee(3);
      vapeur2.position.set(0.25, 0.18, 0.08);
      bassin.add(vapeur2);
      place(scene, bassin, 0, y, 0.15);
      // Colonnes aux angles du bassin
      [[-0.6, 0.55], [0.6, 0.55]].forEach(([x, z]) => place(scene, colonne(0.45, 0.04, PIERRE_CLAIRE), x, y, z));
      place(scene, personnage(0xf0ece0), -0.35, y + 0.14, 0.42);
    },

    // Âge II — temple solaire : temple sur haut perron, colonnes, disque solaire doré qui luit au sommet, braseros.
    'Temple solaire'(scene, y) {
      const alea = hasard(317);
      const t = new THREE.Group();
      t.add(mesh(new THREE.BoxGeometry(1.0, 0.1, 0.78), mat(PIERRE), 0, 0.05, 0));
      t.add(mesh(new THREE.BoxGeometry(0.86, 0.1, 0.64), mat(PIERRE_CLAIRE), 0, 0.15, 0));
      [-0.33, -0.11, 0.11, 0.33].forEach((x) => [-0.22, 0.22].forEach((z) => { const c = colonne(0.5, 0.04, 0xf0e6cc); c.position.set(x, 0.2, z); t.add(c); }));
      t.add(mesh(new THREE.BoxGeometry(0.86, 0.07, 0.58), mat(0xe8d9b8), 0, 0.735, 0));
      const f = toit(0.88, 0.6, 0.2, 0xd9b04a);
      f.position.y = 0.77;
      t.add(f);
      // Disque solaire et rayons
      const soleil = new THREE.Group();
      const orSoleil = mat(0xf2c24e, { metalness: 0.4, roughness: 0.3, emissive: 0xc08010, emissiveIntensity: 0.6 });
      const disque = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 16), orSoleil);
      disque.rotation.x = Math.PI / 2;
      soleil.add(disque);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = mesh(new THREE.ConeGeometry(0.025, 0.09, 4), orSoleil, Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0);
        r.rotation.z = a - Math.PI / 2;
        soleil.add(r);
      }
      soleil.position.set(0, 1.17, 0);
      t.add(soleil);
      const esc = escalier(0.4, 2, 0.1, 0.07);
      esc.position.set(0, 0, 0.46);
      t.add(esc);
      place(scene, t, 0, y, -0.25);
      [[-0.6, 0.55], [0.6, 0.55]].forEach(([x, z]) => {
        const br = new THREE.Group();
        br.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.3, 6), mat(0xd9b04a, { metalness: 0.4 }), 0, 0.15, 0));
        br.add(mesh(new THREE.CylinderGeometry(0.1, 0.05, 0.06, 8), mat(0xd9b04a, { metalness: 0.4 }), 0, 0.33, 0));
        br.add(mesh(new THREE.ConeGeometry(0.06, 0.14, 6), LUEUR(0xff8a1a), 0, 0.43, 0));
        place(scene, br, x, y, z);
      });
      place(scene, personnage(0xf2e6c4), 0.25, y, 0.55);
    },

    // Âge II — colisée : arène ovale à deux étages d'arcades, piste de sable, vélum rayé, bannières.
    'Colisée'(scene, y) {
      const alea = hasard(331);
      const c = new THREE.Group();
      const R = 0.8, OUVERTURE = Math.PI * 0.45;   // l'arène est ouverte vers l'avant pour qu'on voie la piste
      const debut = OUVERTURE / 2, longueur = Math.PI * 2 - OUVERTURE;
      // Mur extérieur plein, sur deux étages, avec arcades sombres et corniches
      [[0, 0.24, PIERRE_CLAIRE], [0.24, 0.2, 0xd9d0be]].forEach(([y0, h, couleur], etage) => {
        const mur = mesh(new THREE.CylinderGeometry(R - etage * 0.03, R - etage * 0.03, h, 32, 1, true, debut, longueur), mat(couleur, { side: THREE.DoubleSide }), 0, y0 + h / 2, 0);
        mur.scale.z = 0.75;
        c.add(mur);
        const corniche = mesh(new THREE.CylinderGeometry(R + 0.02 - etage * 0.03, R + 0.02 - etage * 0.03, 0.03, 32, 1, true, debut, longueur), mat(PIERRE, { side: THREE.DoubleSide }), 0, y0 + h, 0);
        corniche.scale.z = 0.75;
        c.add(corniche);
        const n = 14;
        for (let i = 0; i < n; i++) {
          const a = debut + ((i + 0.5) / n) * longueur;
          const r = R - etage * 0.03 + 0.005;
          const arc = mesh(new THREE.BoxGeometry(0.07, h * 0.62, 0.01), mat(OMBRE), Math.sin(a) * r, y0 + h * 0.42, Math.cos(a) * r * 0.75);
          arc.rotation.y = a;
          c.add(arc);
        }
      });
      // Gradins intérieurs en anneaux qui montent vers le mur
      for (let i = 0; i < 3; i++) {
        const r = R - 0.1 - i * 0.1, h = 0.36 - i * 0.1;
        const g = mesh(new THREE.CylinderGeometry(r, r, h, 28, 1, false, debut, longueur), mat(i % 2 ? 0xd9d0be : PIERRE), 0, h / 2, 0);
        g.scale.z = 0.75;
        c.add(g);
      }
      // Piste de sable
      const piste = mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 20), mat(0xe2c38a), 0, 0.02, 0.0);
      piste.scale.z = 0.72;
      c.add(piste);
      place(scene, c, 0, y, -0.1);
      [[-0.55, -0.55], [0.55, -0.55]].forEach(([x, z]) => place(scene, drapeau(0x2f74c4, 0.85), x, y, z));
      [[-0.12, 0.0, 0xc23a30], [0.12, 0.06, 0x2f74c4]].forEach(([x, z, col]) => place(scene, personnage(col), x, y, z));
    },

    // Âge II — forum civique : place dallée bordée de portiques, tribune, statue sur piédestal, citoyens.
    'Forum civique'(scene, y) {
      const alea = hasard(337);
      paves(scene, y, 0.95, alea, 0xd0c6b0);
      // Portique du fond et portique latéral
      const portique = (n) => {
        const g = new THREE.Group();
        for (let i = 0; i < n; i++) { const c = colonne(0.42, 0.032, PIERRE_CLAIRE); c.position.set(-(n - 1) * 0.09 + i * 0.18, 0, 0); g.add(c); }
        g.add(mesh(new THREE.BoxGeometry(n * 0.18, 0.05, 0.22), mat(PIERRE_CLAIRE), 0, 0.445, -0.06));
        const t = toit(n * 0.18 + 0.04, 0.26, 0.12, TUILE);
        t.position.set(0, 0.47, -0.06);
        g.add(t);
        g.add(mesh(new THREE.BoxGeometry(n * 0.18, 0.42, 0.04), mat(0xc9bfa8), 0, 0.21, -0.15));
        return g;
      };
      place(scene, portique(7), 0, y, -0.6);
      place(scene, portique(4), -0.72, y, 0.0, Math.PI / 2);
      // Tribune aux harangues
      const tri = new THREE.Group();
      tri.add(mesh(new THREE.BoxGeometry(0.4, 0.16, 0.25), mat(PIERRE), 0, 0.08, 0));
      tri.add(escalier(0.16, 3, 0.05, 0.05).translateZ(0.18).translateX(0));
      tri.add(personnage(0xf2e6c4).translateY(0.16));
      place(scene, tri, 0.35, y, -0.2, -0.3);
      // Statue sur piédestal
      const s = new THREE.Group();
      s.add(mesh(new THREE.BoxGeometry(0.18, 0.24, 0.18), mat(PIERRE_CLAIRE), 0, 0.12, 0));
      const statue = personnage(0xc9bfa8, 0xc9bfa8);
      statue.scale.setScalar(1.6);
      statue.position.y = 0.24;
      s.add(statue);
      place(scene, s, -0.15, y, 0.3);
      [[0.3, 0.35, 0xc23a30], [0.5, 0.2, 0x2f74c4], [0.15, 0.55, 0x6fa651]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
    },

    // Âge II — jardins suspendus : terrasses en gradins couvertes de verdure, arbres, cascade qui descend les étages.
    'Jardins suspendus'(scene, y) {
      const alea = hasard(347);
      const j = new THREE.Group();
      [[1.3, 0.9, 0.18], [1.0, 0.68, 0.18], [0.7, 0.46, 0.18]].forEach(([l, p, h], i) => {
        const yy = i * h;
        j.add(mesh(new THREE.BoxGeometry(l, h, p), mat(i % 2 ? GRES : 0xe0c49a), 0, yy + h / 2, -i * 0.08));
        j.add(mesh(new THREE.BoxGeometry(l - 0.06, 0.03, p - 0.06), mat(0x5ea852), 0, yy + h + 0.015, -i * 0.08));
        // Feuillage qui retombe sur la façade
        for (let k = 0; k < 6; k++) j.add(mesh(new THREE.IcosahedronGeometry(0.05, 0), mat(0x4f9a4b), -l / 2 + 0.1 + k * (l - 0.2) / 5, yy + h - 0.02, -i * 0.08 + p / 2));
        // Arbres sur la terrasse
        for (let k = 0; k < 3 - i; k++) {
          const a = arbre(0.35, alea);
          a.position.set(-l / 2 + 0.2 + k * ((l - 0.4) / Math.max(1, 2 - i)), yy + h + 0.03, -i * 0.08 - p / 4);
          j.add(a);
        }
      });
      // Cascade qui descend les terrasses, bassin au pied
      const cascade = mat(0x8fd0f0, { transparent: true, opacity: 0.8, emissive: 0x2a6a9a, emissiveIntensity: 0.3 });
      j.add(mesh(new THREE.BoxGeometry(0.1, 0.56, 0.02), cascade, 0.18, 0.28, 0.46 - 0.02));
      j.add(mesh(new THREE.BoxGeometry(0.3, 0.02, 0.16), EAU(), 0.18, 0.012, 0.55));
      place(scene, j, 0, y, -0.15);
      [[-0.65, 0.55], [0.65, 0.5]].forEach(([x, z]) => place(scene, palmier(alea, 0.55), x, y, z));
      place(scene, personnage(0xc23a30), -0.25, y, 0.5);
    },

    // ---------- Âge III ----------

    // Âge III — machines de siège : tour de siège sur roues avec pont-levis, trébuchet à contrepoids, servants.
    'Machines de siège'(scene, y) {
      const alea = hasard(401);
      // Tour de siège : trois étages bardés de cuir, roues pleines, pont abaissé vers l'avant
      const t = new THREE.Group();
      const H = 1.0;
      t.add(mesh(new THREE.BoxGeometry(0.42, H, 0.42), mat(0x7a4a26), 0, 0.08 + H / 2, 0));
      [0.36, 0.7].forEach((h) => t.add(mesh(new THREE.BoxGeometry(0.44, 0.03, 0.44), mat(0x5a3418), 0, 0.08 + h, 0)));
      [-1, 1].forEach((s) => t.add(mesh(new THREE.BoxGeometry(0.43, 0.28, 0.01), mat(0x9a6a3a), 0, 0.3, s * 0.215)));
      [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => {
        const r = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10), mat(0x4a3a2a), sx * 0.16, 0.1, sz * 0.23);
        r.rotation.x = Math.PI / 2;
        t.add(r);
      }));
      const pont = mesh(new THREE.BoxGeometry(0.3, 0.03, 0.34), mat(BOIS.manche), 0, 0.08 + H - 0.05, 0.36);
      pont.rotation.x = 0.5;
      t.add(pont);
      creneaux(t, 0.42, 0.42, 0.08 + H, 0x7a4a26);
      const b = banniere(0xc23a30, 0.3);
      b.position.set(0, 0.55, 0.22);
      t.add(b);
      place(scene, t, -0.4, y, -0.25, 0.25);
      // Trébuchet
      const tr = new THREE.Group();
      [-1, 1].forEach((s) => {
        const a = mesh(new THREE.BoxGeometry(0.05, 0.62, 0.05), mat(0x6b4423), -0.1, 0.3, s * 0.13);
        a.rotation.z = -0.3;
        tr.add(a);
        const b2 = mesh(new THREE.BoxGeometry(0.05, 0.62, 0.05), mat(0x6b4423), 0.1, 0.3, s * 0.13);
        b2.rotation.z = 0.3;
        tr.add(b2);
        tr.add(mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), mat(0x5a3418), 0, 0.03, s * 0.13));
      });
      const axe = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.32, 6), FER(), 0, 0.58, 0);
      axe.rotation.x = Math.PI / 2;
      tr.add(axe);
      const bras = mesh(new THREE.BoxGeometry(0.9, 0.04, 0.04), mat(BOIS.manche), 0.08, 0.66, 0);
      bras.rotation.z = -0.35;
      tr.add(bras);
      tr.add(mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), mat(0x4a3a2a), -0.3, 0.68, 0));
      tr.add(mesh(new THREE.DodecahedronGeometry(0.06), mat(0x8d9196), 0.5, 0.48, 0));
      place(scene, tr, 0.42, y, -0.15, -0.5);
      // Boulets et servants
      [[0.2, 0.5], [0.33, 0.55], [0.26, 0.62]].forEach(([x, z]) => scene.add(mesh(new THREE.DodecahedronGeometry(0.06), mat(0x8d9196), x, y + 0.06, z)));
      [[-0.15, 0.5], [0.6, 0.35]].forEach(([x, z]) => place(scene, soldat(0xc23a30), x, y, z));
    },

    // Âge III — citadelle : éperon rocheux portant une enceinte à quatre tours, donjon central et étendards.
    'Citadelle'(scene, y) {
      const alea = hasard(409);
      const roc = mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.22, 8), mat(0x8a8780), 0, y + 0.11, -0.05);
      scene.add(roc);
      [[-0.75, 0.45], [0.7, 0.5], [0.0, 0.75]].forEach(([x, z]) => { const r = rocher(0.16, 0x7a7f86, alea, 0.7); r.position.set(x, y + 0.08, z); scene.add(r); });
      const c = new THREE.Group();
      const L = 1.0, P = 0.8, H = 0.32;
      [[0, -P / 2, L, 0.08], [0, P / 2, L, 0.08]].forEach(([x, z, l, p]) => { const m = murPierre(l, H, p); m.position.set(x, 0, z); c.add(m); });
      [[-L / 2, 0], [L / 2, 0]].forEach(([x, z]) => { const m = murPierre(0.08, H, P); m.position.set(x, 0, z); c.add(m); });
      creneaux(c, L, P, H);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { const t = tourPierre(0.13, 0.48, 0x2f5a9a); t.position.set(sx * L / 2, 0, sz * P / 2); c.add(t); });
      c.add(mesh(new THREE.BoxGeometry(0.16, 0.22, 0.02), mat(OMBRE), 0, 0.11, P / 2 + 0.045));
      // Donjon
      const donjon = batimentMarbre(0.36, 0.6, 0.32);
      creneaux(donjon, 0.36, 0.32, 0.6, MARBRE);
      c.add(donjon);
      const tc = tourPierre(0.09, 0.85, 0x2f5a9a);
      tc.position.set(0.14, 0, -0.12);
      c.add(tc);
      const e = etendard(0xc23a30, 0.4);
      e.position.set(-0.1, 0.6, 0.05);
      c.add(e);
      place(scene, c, 0, y + 0.22, -0.1);
      place(scene, soldat(0xc23a30), -0.35, y, 0.6);
    },

    // Âge III — légion : cohorte de soldats en rangs serrés, aigle doré, tentes du camp, centurion à cheval.
    'Légion'(scene, y) {
      const alea = hasard(419);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) place(scene, soldat(0xb8302a), -0.4 + i * 0.17, y, -0.05 + r * 0.17);
      place(scene, etendard(0xb8302a, 0.75), 0.33, y, 0.05);
      const c = cheval(0x3a2a1a);
      c.add(mesh(new THREE.BoxGeometry(0.12, 0.03, 0.14), mat(0xb8302a), -0.02, 0.35, 0));
      const centurion = soldat(0xb8302a);
      centurion.position.set(-0.02, 0.33, 0);
      centurion.add(mesh(new THREE.BoxGeometry(0.02, 0.05, 0.08), mat(0xc23a30), 0, 0.27, 0));
      c.add(centurion);
      place(scene, c, 0.55, y, 0.35, -2.3);
      [[-0.55, -0.55], [-0.1, -0.62], [0.35, -0.55]].forEach(([x, z]) => {
        const t = new THREE.Group();
        t.add(mesh(new THREE.BoxGeometry(0.28, 0.02, 0.32), mat(0xd9cfb4), 0, 0.01, 0));
        const toile = toit(0.3, 0.32, 0.24, 0xe2d6b8);
        t.add(toile);
        t.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.01), mat(OMBRE), 0, 0.06, 0.155));
        place(scene, t, x, y, z);
      });
    },

    // Âge III — remparts : haute muraille crénelée avec porte fortifiée entre deux tours, sentinelles, étendards.
    'Remparts'(scene, y) {
      const alea = hasard(421);
      const m = new THREE.Group();
      [-1, 1].forEach((s) => {
        const pan = murPierre(0.55, 0.45, 0.22);
        pan.position.x = s * 0.5;
        m.add(pan);
        creneaux(pan, 0.55, 0.22, 0.45);
        const t = tourPierre(0.16, 0.62, 0xa8452f);
        t.position.set(s * 0.17, 0, 0.03);
        m.add(t);
        const sentinelle = soldat(0xc23a30);
        sentinelle.position.set(s * 0.55, 0.45, 0);
        m.add(sentinelle);
      });
      // Porte : arc et herse
      m.add(mesh(new THREE.BoxGeometry(0.2, 0.3, 0.2), mat(OMBRE), 0, 0.15, 0.02));
      for (let x = -0.08; x <= 0.08; x += 0.04) m.add(mesh(new THREE.BoxGeometry(0.008, 0.28, 0.008), FER(), x, 0.14, 0.12));
      m.add(mesh(new THREE.BoxGeometry(0.22, 0.12, 0.22), mat(PIERRE_CLAIRE), 0, 0.36, 0));
      place(scene, m, 0, y, -0.25);
      [[-0.45, 0.25], [0.45, 0.25]].forEach(([x, z]) => place(scene, etendard(0xc23a30, 0.7), x, y, z));
      // Chemin vers la porte
      for (let i = 0; i < 4; i++) scene.add(mesh(new THREE.BoxGeometry(0.22, 0.012 + i * 0.002, 0.13), mat(0xbdb39c), 0, y + 0.006 + i * 0.001, 0.0 + i * 0.16));
      place(scene, soldat(0xc23a30), 0.18, y, 0.55);
      place(scene, soldat(0xc23a30), -0.18, y, 0.55);
    },

    // Âge III — cirque : piste allongée, spina centrale à obélisque, chars lancés au galop, gradins et loge dorée.
    'Cirque'(scene, y) {
      const alea = hasard(661);
      const c = new THREE.Group();
      const piste = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 24), mat(0xe2c38a), 0, 0.015, 0);
      piste.scale.set(1.7, 1, 0.75);
      c.add(piste);

      // Spina : muret de marbre, bornes dorées aux deux bouts, obélisque au milieu
      c.add(mesh(new THREE.BoxGeometry(0.9, 0.06, 0.08), mat(MARBRE), 0, 0.06, 0));
      [-1, 1].forEach((s) => c.add(mesh(new THREE.ConeGeometry(0.045, 0.16, 6), ORD(), s * 0.47, 0.11, 0)));
      const o = obelisque(0.35);
      o.position.y = 0.03;
      c.add(o);

      // Gradins en long à l'arrière, spectateurs, loge d'honneur au centre
      for (let i = 0; i < 3; i++) {
        const h = 0.1 + i * 0.1;
        c.add(mesh(new THREE.BoxGeometry(1.55 - i * 0.04, h, 0.1), mat(i % 2 ? 0xd9d0be : PIERRE), 0, h / 2, -0.44 - i * 0.1));
        for (let k = 0; k < 6; k++) {
          const x = -0.65 + k * 0.26 + i * 0.05;
          if ((i + k) % 2 || (i === 2 && Math.abs(x) < 0.25)) continue;
          const p = personnage([0xc23a30, 0x2f74c4, 0xf2e6c4, 0x6fa651][(i + k + Math.floor(alea() * 4)) % 4]);
          p.scale.setScalar(0.6);
          p.position.set(x, h, -0.44 - i * 0.1);
          c.add(p);
        }
      }
      const loge = portique(3, 0.2, 0.12, 0.14);
      loge.position.set(0, 0.3, -0.64);
      c.add(loge);

      // Chars : caisse peinte, roues, aurige, deux chevaux au galop vers +x
      const char = (couleur) => {
        const q = new THREE.Group();
        q.add(mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), mat(couleur), 0, 0.14, 0));
        q.add(mesh(new THREE.BoxGeometry(0.02, 0.1, 0.14), ORD(), 0.07, 0.14, 0));
        [-1, 1].forEach((s) => {
          const r = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 10), mat(0x4a3a2a), 0, 0.08, s * 0.09);
          r.rotation.x = Math.PI / 2;
          q.add(r);
        });
        q.add(mesh(new THREE.BoxGeometry(0.16, 0.02, 0.02), mat(BOIS.ecorce), 0.15, 0.12, 0));
        const aurige = personnage(couleur);
        aurige.scale.setScalar(0.8);
        aurige.position.y = 0.09;
        q.add(aurige);
        [-0.05, 0.05].forEach((z, i) => {
          const ch = cheval(i ? 0xe8e0d0 : 0x3a2a1a);
          ch.scale.setScalar(0.62);
          ch.position.set(0.3, 0, z);
          q.add(ch);
        });
        return q;
      };
      place(c, char(0xc23a30), -0.45, 0.03, 0.22);
      place(c, char(0x2f74c4), 0.18, 0.03, 0.2);
      place(scene, c, 0, y, 0.08);
      [[-0.8, -0.3], [0.8, -0.3]].forEach(([x, z]) => place(scene, etendard(0xc23a30, 0.75), x, y, z));
    },

    // Âge III — académie : édifice de marbre à dôme doré et portique, grand compas doré sur obélisque, élèves.
    'Académie'(scene, y) {
      const alea = hasard(431);
      paves(scene, y, 0.95, alea, 0xe0d8c6);
      const b = batimentMarbre(0.9, 0.42, 0.5);
      const d = domeDore(0.22);
      d.position.y = 0.44;
      b.add(d);
      const p = portique(5, 0.42, 0.2, 0.2);
      p.position.set(0, 0, 0.35);
      b.add(p);
      place(scene, b, 0, y, -0.4);
      // Compas monumental
      const comp = new THREE.Group();
      comp.add(mesh(new THREE.BoxGeometry(0.16, 0.18, 0.16), mat(MARBRE), 0, 0.09, 0));
      [-1, 1].forEach((s) => {
        const branche = mesh(new THREE.BoxGeometry(0.025, 0.4, 0.025), ORD(), s * 0.07, 0.36, 0);
        branche.rotation.z = s * 0.3;
        comp.add(branche);
      });
      comp.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), ORD(), 0, 0.55, 0));
      place(scene, comp, 0.55, y, 0.4);
      [[-0.3, 0.4, 0x2f6a3a], [-0.1, 0.5, 0x3a4a7a], [0.15, 0.42, 0xf2e6c4]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
      place(scene, ifTaille(), -0.7, y, 0.3);
      place(scene, ifTaille(), 0.75, y, -0.15);
    },

    // Âge III — archives royales : salle voûtée en marbre aux portes dorées, gardes, chariots de rouleaux.
    'Archives royales'(scene, y) {
      const alea = hasard(433);
      paves(scene, y, 0.95, alea, 0xe0d8c6);
      const b = batimentMarbre(1.0, 0.5, 0.5);
      const voute = mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.0, 16, 1, false, -Math.PI / 2, Math.PI), mat(0x5a6a8a), 0, 0.52, 0);
      voute.rotation.z = Math.PI / 2;
      voute.scale.set(1, 1, 0.9);
      b.add(voute);
      b.add(mesh(new THREE.BoxGeometry(0.22, 0.32, 0.02), ORD(), 0, 0.16, 0.255));
      b.add(mesh(new THREE.BoxGeometry(0.004, 0.3, 0.025), mat(0x8a6a20), 0, 0.16, 0.26));
      [-0.35, 0.35].forEach((x) => { const v = vitrail(0.1, 0.18, 0xf0c46a); v.position.set(x, 0.18, 0.256); b.add(v); });
      place(scene, b, 0, y, -0.4);
      const esc = escalier(0.4, 2, 0.04, 0.06, MARBRE);
      place(scene, esc, 0, y, 0.0);
      [[-0.2, 0.05], [0.2, 0.05]].forEach(([x, z]) => place(scene, soldat(0x6e3fa0), x, y, z));
      // Chariots de rouleaux scellés
      [[-0.5, 0.45], [0.5, 0.45]].forEach(([x, z], k) => {
        const ch = new THREE.Group();
        ch.add(mesh(new THREE.BoxGeometry(0.34, 0.1, 0.22), mat(0x6e3f1f), 0, 0.12, 0));
        for (let i = 0; i < 6; i++) {
          const r = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), mat(0xe8d9a8), -0.12 + (i % 3) * 0.12, 0.2 + Math.floor(i / 3) * 0.05, 0);
          r.rotation.x = Math.PI / 2;
          ch.add(r);
          const sceau = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 6), mat(0xb8302a), -0.12 + (i % 3) * 0.12, 0.2 + Math.floor(i / 3) * 0.05, 0.1);
          sceau.rotation.x = Math.PI / 2;
          ch.add(sceau);
        }
        [-1, 1].forEach((s) => { const r = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 10), mat(0x4a3a2a), 0, 0.07, s * 0.12); r.rotation.x = Math.PI / 2; ch.add(r); });
        place(scene, ch, x, y, z, k ? -0.3 : 0.3);
      });
    },

    // Âge III — cour des sages : rotonde à colonnes (tholos) au toit doré, bancs en cercle, sages, balance d'or.
    'Cour des sages'(scene, y) {
      const alea = hasard(439);
      const t = new THREE.Group();
      t.add(mesh(new THREE.CylinderGeometry(0.7, 0.74, 0.08, 20), mat(MARBRE_OMBRE), 0, 0.04, 0));
      t.add(mesh(new THREE.CylinderGeometry(0.64, 0.66, 0.06, 20), mat(MARBRE), 0, 0.11, 0));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const c = colonne(0.5, 0.03, MARBRE);
        c.position.set(Math.sin(a) * 0.56, 0.14, Math.cos(a) * 0.56);
        t.add(c);
      }
      t.add(mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.06, 20), mat(MARBRE), 0, 0.67, 0));
      t.add(mesh(new THREE.ConeGeometry(0.68, 0.28, 20), ORD(), 0, 0.84, 0));
      // Bancs en arc et sages
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * 0.75 + (i / 4) * Math.PI * 0.5;
        const banc = mesh(new THREE.BoxGeometry(0.16, 0.05, 0.07), mat(MARBRE_OMBRE), Math.sin(a) * 0.38, 0.165, Math.cos(a) * 0.38);
        banc.rotation.y = a;
        t.add(banc);
        const sage = personnage([0xf2e6c4, 0x6a3a8a, 0x2f4a7a][i % 3]);
        sage.position.set(Math.sin(a) * 0.4, 0.14, Math.cos(a) * 0.4);
        t.add(sage);
      }
      const bal = balance();
      bal.scale.setScalar(1.5);
      bal.position.set(0, 0.14, 0.1);
      bal.traverse((o) => { if (o.isMesh) o.material = ORD(); });
      t.add(bal);
      place(scene, t, 0, y, -0.15);
      [[-0.75, 0.55], [0.75, 0.55]].forEach(([x, z]) => place(scene, flambeau(0.35), x, y, z));
    },

    // Âge III — laboratoire alchimique : tour d'alchimiste, chaudron vert bouillonnant, alambics et fioles lumineuses.
    'Laboratoire alchimique'(scene, y) {
      const alea = hasard(443);
      paves(scene, y, 0.95, alea, 0x9a9488);
      const t = tourPierre(0.28, 0.75, 0x4a2a6a);
      [0.3, 0.55].forEach((h, i) => { const v = vitrail(0.08, 0.12, i ? 0x6ae070 : 0xb06ad0); v.position.set(0, h, 0.29); t.add(v); });
      place(scene, t, -0.45, y, -0.35);
      // Chaudron sur trépied, liquide vert qui luit, vapeurs colorées
      const ch = new THREE.Group();
      [0, 2.1, 4.2].forEach((a) => { const p = mesh(new THREE.BoxGeometry(0.02, 0.18, 0.02), mat(0x2a2a2a), Math.sin(a) * 0.12, 0.09, Math.cos(a) * 0.12); p.rotation.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3); ch.add(p); });
      ch.add(mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.7), mat(0x2a2a2a, { side: THREE.DoubleSide }), 0, 0.27, 0));
      ch.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.01, 12), LUEUR(0x5fe070), 0, 0.36, 0));
      ch.add(mesh(new THREE.ConeGeometry(0.05, 0.1, 6), LUEUR(0xff7a1a), 0, 0.05, 0));
      [0x8aff8a, 0xc08aff, 0x8affff].forEach((c, i) => ch.add(mesh(new THREE.IcosahedronGeometry(0.05 + i * 0.015, 0), mat(c, { transparent: true, opacity: 0.6, emissive: c, emissiveIntensity: 0.5 }), i * 0.04 - 0.03, 0.46 + i * 0.1, 0)));
      place(scene, ch, 0.15, y, 0.1);
      // Établi : alambic et fioles
      const et = new THREE.Group();
      et.add(mesh(new THREE.BoxGeometry(0.62, 0.04, 0.24), mat(0x5a3418), 0, 0.3, 0));
      [-0.27, 0.27].forEach((x) => et.add(mesh(new THREE.BoxGeometry(0.04, 0.3, 0.2), mat(0x4a2a14), x, 0.15, 0)));
      et.add(mesh(new THREE.SphereGeometry(0.08, 10, 8), mat(0xc87a3a, { metalness: 0.5, roughness: 0.3 }), -0.15, 0.4, 0));
      const tube = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 5), mat(0xc87a3a, { metalness: 0.5 }), -0.02, 0.48, 0);
      tube.rotation.z = -1.1;
      et.add(tube);
      [0x5fe070, 0xd04a8a, 0x3aa9bd, 0xe8c040].forEach((c, i) => { const f = fiole(c, 0.12); f.position.set(0.08 + i * 0.06, 0.32, (i % 2) * 0.06 - 0.03); et.add(f); });
      place(scene, et, 0.45, y, -0.35, -0.4);
      place(scene, personnage(0x4a2a6a), -0.15, y, 0.45);
      [[0.55, 0.45], [0.7, 0.3]].forEach(([x, z], i) => place(scene, tonneau(0.08, 0.2), x, y, z, i));
    },

    // Âge III — université : grand collège de marbre autour d'une tour d'horloge, cour, arbres et étudiants.
    'Université'(scene, y) {
      const alea = hasard(449);
      const u = new THREE.Group();
      const fond = batimentMarbre(1.1, 0.42, 0.3);
      fond.position.z = -0.25;
      u.add(fond);
      const tf = toit(1.14, 0.34, 0.2, 0x4a5a7a);
      tf.position.set(0, 0.44, -0.25);
      u.add(tf);
      [-1, 1].forEach((s) => {
        const aile = batimentMarbre(0.28, 0.36, 0.5);
        aile.position.set(s * 0.42, 0, 0.15);
        u.add(aile);
        const ta = toit(0.3, 0.52, 0.16, 0x4a5a7a);
        ta.rotation.y = Math.PI / 2;
        ta.position.set(s * 0.42, 0.38, 0.15);
        u.add(ta);
      });
      [-0.3, -0.1, 0.1, 0.3].forEach((x) => { const v = vitrail(0.08, 0.14, 0xf0c46a); v.position.set(x, 0.14, -0.095); u.add(v); });
      // Tour d'horloge
      const tour = batimentMarbre(0.22, 0.85, 0.22);
      tour.position.set(0, 0, -0.25);
      const cadran = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 16), ORD(), 0, 0.68, -0.135 + 0.25);
      cadran.rotation.x = Math.PI / 2;
      tour.add(cadran);
      const fleche = mesh(new THREE.ConeGeometry(0.17, 0.3, 4), mat(0x4a5a7a), 0, 1.04, 0);
      fleche.rotation.y = Math.PI / 4;
      tour.add(fleche);
      u.add(tour);
      place(scene, u, 0, y, -0.25);
      place(scene, arbre(0.45, alea), -0.15, y, 0.15);
      [[0.15, 0.3, 0x2f6a3a], [0.3, 0.2, 0x3a4a7a], [-0.35, 0.45, 0x6a3a8a]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
      place(scene, statueDoree(1.2), 0.15, y, 0.6);
    },

    // Âge III — grand marché : longue halle de marbre à arcades et toit doré, étals sous les arches, foule, fontaine.
    'Grand marché'(scene, y) {
      const alea = hasard(457);
      paves(scene, y, 0.95, alea, 0xe0d8c6);
      const h = new THREE.Group();
      const n = 6;
      for (let i = 0; i < n; i++) {
        const x = -0.6 + i * 0.24;
        [-0.22, 0.22].forEach((z) => { const c = colonne(0.4, 0.03, MARBRE); c.position.set(x, 0, z); h.add(c); });
      }
      h.add(mesh(new THREE.BoxGeometry(1.32, 0.06, 0.52), mat(MARBRE), 0, 0.43, 0));
      const t = toit(1.36, 0.6, 0.24, 0xe8b53c);
      t.position.y = 0.46;
      h.add(t);
      [[0xc23a30, -0.48], [0x2f74c4, -0.24], [0x6fa651, 0], [0x9a5ab8, 0.24], [0xe8a040, 0.48]].forEach(([c, x]) => {
        h.add(mesh(new THREE.BoxGeometry(0.18, 0.12, 0.14), mat(0x8a5a30), x, 0.06, 0));
        for (let k = 0; k < 3; k++) h.add(mesh(new THREE.IcosahedronGeometry(0.025, 0), mat(c), x - 0.05 + k * 0.05, 0.14, 0));
      });
      place(scene, h, 0, y, -0.4);
      place(scene, bassinJet(0.32), -0.45, y, 0.35);
      [[0.0, 0.3, 0xc23a30], [0.2, 0.4, 0x2f74c4], [0.4, 0.3, 0xf2e6c4], [0.1, 0.55, 0x6fa651], [0.55, 0.5, 0x9a5ab8]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
      place(scene, coffreOr(0.2), 0.65, y, 0.1, -0.4);
    },

    // Âge III — chantier naval : grand navire en construction sur sa cale (couples apparents), échafaudage, grue, eau.
    'Chantier naval'(scene, y) {
      const alea = hasard(461);
      scene.add(mesh(new THREE.BoxGeometry(1.6, 0.02, 0.55), EAU(), 0, y + 0.01, -0.55));
      // Cale inclinée
      const cale = mesh(new THREE.BoxGeometry(1.2, 0.04, 0.5), mat(0x8a6a40), 0.0, y + 0.03, 0.05);
      scene.add(cale);
      // Navire : coque à moitié bordée (bas), membrures nues qui dépassent au-dessus, mât couché à côté
      const n = new THREE.Group();
      const forme = new THREE.Shape();
      forme.moveTo(-0.5, 0.2); forme.lineTo(0.56, 0.2); forme.lineTo(0.4, 0.0); forme.lineTo(-0.42, 0.0); forme.closePath();
      const coque = new THREE.ExtrudeGeometry(forme, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
      coque.translate(0, 0.04, -0.17);
      n.add(mesh(coque, mat(0x8a5a30)));
      for (let k = 0; k < 3; k++) n.add(mesh(new THREE.BoxGeometry(0.98, 0.006, 0.39), mat(0x6b4423), 0.03, 0.09 + k * 0.05, 0));
      for (let i = 0; i < 8; i++) {
        const x = -0.38 + i * 0.11;
        [-1, 1].forEach((s) => {
          const m = mesh(new THREE.BoxGeometry(0.025, 0.22, 0.025), mat(0xc49060), x, 0.34, s * 0.17);
          m.rotation.x = s * 0.15;
          n.add(m);
        });
        n.add(mesh(new THREE.BoxGeometry(0.025, 0.025, 0.36), mat(0xc49060), x, 0.44, 0));
      }
      n.add(mesh(new THREE.BoxGeometry(0.06, 0.3, 0.05), mat(0x5a3418), 0.55, 0.32, 0));
      place(scene, n, -0.05, y + 0.05, 0.05);
      // Échafaudage
      const ech = new THREE.Group();
      [[-0.4, 0.3], [0, 0.3], [0.4, 0.3]].forEach(([x, z]) => ech.add(mesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), mat(BOIS.ecorce), x, 0.25, z)));
      ech.add(mesh(new THREE.BoxGeometry(0.85, 0.02, 0.1), mat(BOIS.manche), 0, 0.3, 0.3));
      [-0.2, 0.25].forEach((x) => { const p = personnage(0x5a7a9a); p.position.set(x, 0.31, 0.3); ech.add(p); });
      place(scene, ech, -0.05, y, 0.05);
      // Grue et bois d'œuvre
      const grue = new THREE.Group();
      grue.add(mesh(new THREE.BoxGeometry(0.05, 0.8, 0.05), mat(BOIS.ecorce), 0, 0.4, 0));
      const fl = mesh(new THREE.BoxGeometry(0.55, 0.04, 0.04), mat(BOIS.manche), -0.2, 0.78, 0);
      fl.rotation.z = -0.2;
      grue.add(fl);
      grue.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.3, 3), mat(0x3a2a1a), -0.42, 0.68, 0));
      const pl = mesh(new THREE.BoxGeometry(0.3, 0.03, 0.06), mat(BOIS.coeur), -0.42, 0.52, 0);
      grue.add(pl);
      place(scene, grue, 0.7, y, 0.2);
      for (let i = 0; i < 4; i++) scene.add(mesh(new THREE.BoxGeometry(0.5, 0.03, 0.1), mat(i % 2 ? BOIS.coeur : 0xd6a868), -0.45, y + 0.015 + i * 0.031, 0.62));
    },

    // Âge III — trésorerie : coffre-fort de marbre au dôme doré, porte blindée, gardes, coffres et piles d'or.
    'Trésorerie'(scene, y) {
      const alea = hasard(463);
      paves(scene, y, 0.95, alea, 0xe0d8c6);
      const b = batimentMarbre(0.8, 0.5, 0.55);
      const d = domeDore(0.24);
      d.position.y = 0.52;
      b.add(d);
      const porte = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16), mat(0x6a6a72, { metalness: 0.6, roughness: 0.3 }), 0, 0.17, 0.28);
      porte.rotation.x = Math.PI / 2;
      b.add(porte);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        b.add(mesh(new THREE.SphereGeometry(0.015, 6, 4), ORD(), Math.cos(a) * 0.08, 0.17 + Math.sin(a) * 0.08, 0.3));
      }
      place(scene, b, 0, y, -0.4);
      [[-0.25, 0.0], [0.25, 0.0]].forEach(([x, z]) => place(scene, soldat(0xe8b53c), x, y, z));
      place(scene, coffreOr(0.24), -0.5, y, 0.45, 0.3);
      place(scene, coffreOr(0.2), 0.5, y, 0.45, -0.3);
      // Piles de pièces
      for (let p = 0; p < 4; p++) for (let k = 0; k < 3 + (p % 3); k++) scene.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 10), ORD(), -0.12 + p * 0.08, y + 0.006 + k * 0.013, 0.5));
    },

    // Âge III — arsenal marchand : entrepôt fortifié, râteliers d'armes, armures sur mannequins, caisses frappées.
    'Arsenal marchand'(scene, y) {
      const alea = hasard(467);
      paves(scene, y, 0.95, alea, 0xb8ae9a);
      const b = new THREE.Group();
      b.add(murPierre(0.95, 0.45, 0.45, 0xc9bfa8));
      const t = toit(1.0, 0.5, 0.25, 0x8a3a2a);
      t.position.y = 0.45;
      b.add(t);
      b.add(mesh(new THREE.BoxGeometry(0.3, 0.3, 0.02), mat(0x5a3418), 0, 0.15, 0.231));
      [-0.075, 0.075].forEach((x) => b.add(mesh(new THREE.BoxGeometry(0.02, 0.3, 0.025), FER(), x, 0.15, 0.235)));
      const ban = banniere(0xe8b53c, 0.3);
      ban.position.set(0.35, 0.12, 0.24);
      b.add(ban);
      place(scene, b, 0, y, -0.45);
      // Râtelier d'armes
      const rat = new THREE.Group();
      [-0.25, 0.25].forEach((x) => rat.add(mesh(new THREE.BoxGeometry(0.04, 0.4, 0.04), mat(BOIS.ecorce), x, 0.2, 0)));
      rat.add(mesh(new THREE.BoxGeometry(0.56, 0.035, 0.05), mat(BOIS.manche), 0, 0.34, 0));
      for (let i = 0; i < 4; i++) { const l = lance(0.8); l.position.set(-0.18 + i * 0.12, 0, -0.05); l.rotation.x = 0.15; rat.add(l); }
      place(scene, rat, -0.5, y, 0.15, 0.6);
      // Armures sur mannequins
      [[0.25, 0.15], [0.48, 0.0]].forEach(([x, z]) => {
        const a = new THREE.Group();
        a.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 4), mat(BOIS.ecorce), 0, 0.1, 0));
        a.add(mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.16, 8), FER(), 0, 0.27, 0));
        a.add(mesh(new THREE.SphereGeometry(0.045, 8, 6), FER(), 0, 0.4, 0));
        a.add(mesh(new THREE.BoxGeometry(0.02, 0.06, 0.08), mat(0xc23a30), 0, 0.46, 0));
        place(scene, a, x, y, z);
      });
      [[0.0, 0.5], [0.22, 0.55], [0.11, 0.5, 1]].forEach(([x, z, h], i) => {
        const c = caisse(0.2);
        c.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.005), ORD(), 0, 0.1, 0.101));
        place(scene, c, x, y + (h ? 0.2 : 0), z, i * 0.3);
      });
      place(scene, personnage(0xe8b53c), -0.25, y, 0.5);
    },

    // Âge III — chambre de commerce : hôtel de marbre au toit doré, grande balance, marchandises des cartes grises
    // (fioles de verre, rouleaux de papyrus), amphores, coffre d'or et négociants.
    'Chambre de commerce'(scene, y) {
      const alea = hasard(673);
      paves(scene, y, 0.95, alea, 0xe0d8c6);
      const b = new THREE.Group();
      b.add(batimentMarbre(0.9, 0.42, 0.4));
      const t = toit(0.94, 0.44, 0.2, 0xe8b53c);
      t.position.y = 0.44;
      b.add(t);
      b.add(mesh(new THREE.BoxGeometry(0.16, 0.24, 0.01), mat(OMBRE), 0, 0.12, 0.205));
      const p = portique(4, 0.4, 0.2, 0.2);
      p.position.z = 0.3;
      b.add(p);
      place(scene, b, 0, y, -0.5);

      // Grande balance dorée sur socle de marbre
      const sb = new THREE.Group();
      sb.add(mesh(new THREE.BoxGeometry(0.2, 0.12, 0.2), mat(MARBRE_OMBRE), 0, 0.06, 0));
      const bal = balance();
      bal.scale.setScalar(1.8);
      bal.position.y = 0.12;
      sb.add(bal);
      place(scene, sb, 0, y, 0.25);

      // Caisse de fioles de verre
      const verres = caisse(0.2);
      [[-0.05, -0.04, 0x6fb0e0], [0.05, -0.04, 0x8fd08a], [0, 0.05, 0x6fb0e0]].forEach(([x, z, c]) => {
        const f = fiole(c, 0.12);
        f.position.set(x, 0.2, z);
        verres.add(f);
      });
      place(scene, verres, -0.55, y, 0.15, 0.3);

      // Pile de rouleaux de papyrus
      const rouleaux = new THREE.Group();
      [[0.035, 0], [0.035, 0.075], [0.1, 0.0375]].forEach(([yy, z]) => {
        const r = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 8), mat(0xf0e2b8), 0, yy, z);
        r.rotation.z = Math.PI / 2;
        rouleaux.add(r);
      });
      place(scene, rouleaux, 0.55, y, 0.2, -0.4);

      [[-0.72, -0.05], [-0.62, 0.42]].forEach(([x, z]) => place(scene, amphore(0x8c9098, 0.28), x, y, z));
      place(scene, coffreOr(0.2), 0.6, y, 0.52, -0.5);
      [[-0.25, 0.48, 0xe8b53c], [0.25, 0.52, 0x8c9098], [0.35, -0.02, 0x2f74c4]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
    },

    // Âge III — sénat : curie de marbre à portique, grand perron, dôme doré, sénateurs en toge, étendards.
    'Sénat'(scene, y) {
      const alea = hasard(479);
      paves(scene, y, 0.95, alea, 0xe8e0d0);
      const b = new THREE.Group();
      b.add(mesh(new THREE.BoxGeometry(1.05, 0.12, 0.8), mat(MARBRE_OMBRE), 0, 0.06, 0));
      const corps = batimentMarbre(0.85, 0.5, 0.45);
      corps.position.set(0, 0.12, -0.12);
      b.add(corps);
      const d = domeDore(0.2);
      d.position.set(0, 0.64, -0.12);
      b.add(d);
      const p = portique(6, 0.48, 0.16, 0.22);
      p.position.set(0, 0.12, 0.25);
      b.add(p);
      const esc = escalier(0.7, 3, 0.04, 0.06, MARBRE);
      esc.position.set(0, 0, 0.52);
      b.add(esc);
      place(scene, b, 0, y, -0.35);
      [[-0.55, 0.45], [0.55, 0.45]].forEach(([x, z]) => place(scene, etendard(0x6e3fa0, 0.75), x, y, z));
      [[-0.2, 0.45], [0.0, 0.55], [0.2, 0.45]].forEach(([x, z]) => {
        const s = personnage(0xf6f0e0);
        s.add(mesh(new THREE.BoxGeometry(0.02, 0.14, 0.13), mat(0x8a2a4a), 0.04, 0.1, 0));
        place(scene, s, x, y, z);
      });
    },

    // Âge III — panthéon céleste : grande rotonde à dôme doré percé d'un oculus, portique à fronton, obélisque.
    'Panthéon céleste'(scene, y) {
      const alea = hasard(487);
      paves(scene, y, 0.95, alea, 0xe8e0d0);
      const p = new THREE.Group();
      p.add(mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.5, 20), mat(MARBRE), 0, 0.25, -0.1));
      [0.16, 0.33].forEach((h) => p.add(mesh(new THREE.CylinderGeometry(0.485, 0.485, 0.012, 20), mat(MARBRE_OMBRE), 0, h, -0.1)));
      p.add(mesh(new THREE.SphereGeometry(0.48, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), ORD(), 0, 0.5, -0.1));
      const oculus = mesh(new THREE.TorusGeometry(0.1, 0.02, 4, 16), mat(MARBRE), 0, 0.97, -0.1);
      oculus.rotation.x = Math.PI / 2;
      p.add(oculus);
      // Étoiles qui luisent autour du dôme
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        p.add(mesh(new THREE.OctahedronGeometry(0.025), LUEUR(0xfff0a0), Math.sin(a) * 0.36, 0.82, -0.1 + Math.cos(a) * 0.36));
      }
      const port = portique(4, 0.45, 0.16, 0.26);
      port.position.set(0, 0, 0.42);
      p.add(port);
      place(scene, p, 0, y, -0.25);
      [[-0.65, 0.45], [0.65, 0.45]].forEach(([x, z]) => place(scene, obelisque(0.55), x, y, z));
      place(scene, personnage(0xf6f0e0), 0.2, y, 0.55);
    },

    // Âge III — palais : corps central à dômes dorés, deux ailes, jardin à la française, bassin et ifs taillés.
    'Palais'(scene, y) {
      const alea = hasard(491);
      const p = new THREE.Group();
      const centre = batimentMarbre(0.5, 0.55, 0.4);
      const d = domeDore(0.18);
      d.position.y = 0.57;
      centre.add(d);
      const port = portique(4, 0.5, 0.13, 0.18);
      port.position.set(0, 0, 0.27);
      centre.add(port);
      p.add(centre);
      [-1, 1].forEach((s) => {
        const aile = batimentMarbre(0.36, 0.4, 0.34);
        aile.position.set(s * 0.45, 0, 0.0);
        p.add(aile);
        const t = toit(0.38, 0.36, 0.16, 0x3a5a8a);
        t.position.set(s * 0.45, 0.42, 0);
        p.add(t);
        const pav = domeDore(0.08);
        pav.position.set(s * 0.62, 0.42, 0.12);
        p.add(pav);
        [-0.08, 0.08].forEach((x) => { const v = vitrail(0.05, 0.1, 0xf0c46a); v.position.set(s * 0.45 + x, 0.16, 0.171); p.add(v); });
      });
      place(scene, p, 0, y, -0.45);
      // Jardin : allée, bassin, ifs
      scene.add(mesh(new THREE.BoxGeometry(0.18, 0.012, 0.7), mat(0xe8dcc0), 0, y + 0.006, 0.35));
      place(scene, bassinJet(0.3), 0, y, 0.35);
      [[-0.35, 0.2], [0.35, 0.2], [-0.35, 0.55], [0.35, 0.55]].forEach(([x, z]) => place(scene, ifTaille(0.3), x, y, z));
      [[-0.65, 0.4], [0.65, 0.4]].forEach(([x, z]) => {
        const parterre = mesh(new THREE.BoxGeometry(0.3, 0.04, 0.4), mat(0x4f9a4b), x, y + 0.02, z);
        scene.add(parterre);
        scene.add(mesh(new THREE.BoxGeometry(0.2, 0.045, 0.3), mat(0xd06a8a), x, y + 0.022, z));
      });
    },

    // Âge III — mausolée : tombeau monumental à degrés, colonnade, pyramide à gradins et quadrige doré au sommet.
    'Mausolée'(scene, y) {
      const alea = hasard(499);
      const m = new THREE.Group();
      m.add(mesh(new THREE.BoxGeometry(1.0, 0.3, 0.85), mat(MARBRE_OMBRE), 0, 0.15, 0));
      m.add(mesh(new THREE.BoxGeometry(1.02, 0.03, 0.87), ORD(), 0, 0.31, 0));
      // Colonnade périphérique
      for (let i = 0; i < 6; i++) [-0.36, 0.36].forEach((z) => { const c = colonne(0.36, 0.028, MARBRE); c.position.set(-0.4 + i * 0.16, 0.32, z); m.add(c); });
      [-0.4, 0.4].forEach((x) => [-0.2, 0, 0.2].forEach((z) => { const c = colonne(0.36, 0.028, MARBRE); c.position.set(x, 0.32, z); m.add(c); }));
      m.add(mesh(new THREE.BoxGeometry(0.66, 0.36, 0.56), mat(MARBRE), 0, 0.5, 0));
      m.add(mesh(new THREE.BoxGeometry(0.92, 0.05, 0.82), mat(MARBRE), 0, 0.705, 0));
      // Pyramide à gradins
      for (let k = 0; k < 4; k++) m.add(mesh(new THREE.BoxGeometry(0.8 - k * 0.16, 0.06, 0.7 - k * 0.14), mat(k % 2 ? MARBRE : MARBRE_OMBRE), 0, 0.76 + k * 0.06, 0));
      // Quadrige doré
      const q = new THREE.Group();
      [-0.05, 0.05].forEach((z) => { const c = cheval(0xe8b53c, 0xc8952c); c.scale.setScalar(0.5); c.position.set(0.04, 0, z); q.add(c); });
      q.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), ORD(), -0.08, 0.06, 0));
      const cocher = personnage(0xe8b53c, 0xe8b53c);
      cocher.scale.setScalar(0.6);
      cocher.position.set(-0.08, 0.08, 0);
      q.add(cocher);
      q.traverse((o) => { if (o.isMesh) o.material = ORD(); });
      q.position.y = 1.0;
      m.add(q);
      place(scene, m, 0, y, -0.2, 0.5);
      [[-0.65, 0.55], [0.65, 0.55]].forEach(([x, z]) => place(scene, flambeau(0.4), x, y, z));
      place(scene, statueDoree(1.2), 0.0, y, 0.6);
    },

    // Âge III — hôtel des cités : hôtel de ville à beffroi et horloge, façade à arcades, place pavoisée, citoyens.
    'Hôtel des cités'(scene, y) {
      const alea = hasard(503);
      paves(scene, y, 0.95, alea, 0xe0d8c6);
      const h = new THREE.Group();
      h.add(batimentMarbre(1.0, 0.45, 0.42));
      const t = toit(1.04, 0.46, 0.24, 0x3a5a8a);
      t.position.y = 0.47;
      h.add(t);
      for (let i = 0; i < 5; i++) {
        const x = -0.36 + i * 0.18;
        h.add(mesh(new THREE.BoxGeometry(0.1, 0.2, 0.01), mat(OMBRE), x, 0.1, 0.212));
        const v = vitrail(0.08, 0.1, 0xf0c46a);
        v.position.set(x, 0.27, 0.212);
        h.add(v);
      }
      // Beffroi central
      const b = batimentMarbre(0.24, 0.95, 0.24);
      const cadran = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, 16), ORD(), 0, 0.78, 0.125);
      cadran.rotation.x = Math.PI / 2;
      b.add(cadran);
      b.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.01), mat(OMBRE), 0, 0.6, 0.122));
      const fl = mesh(new THREE.ConeGeometry(0.19, 0.36, 4), mat(0x3a5a8a), 0, 1.15, 0);
      fl.rotation.y = Math.PI / 4;
      b.add(fl);
      b.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), ORD(), 0, 1.35, 0));
      b.position.z = -0.02;
      h.add(b);
      place(scene, h, 0, y, -0.45);
      // Guirlande de fanions et mâts
      [[-0.6, 0.35, 0xc23a30], [0.6, 0.35, 0x2f74c4]].forEach(([x, z, c]) => place(scene, etendard(c, 0.7), x, y, z));
      [[-0.2, 0.3, 0xc23a30], [0.05, 0.45, 0x2f74c4], [0.3, 0.3, 0x6fa651], [-0.05, 0.15, 0xe8a040]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
      place(scene, bassinJet(0.26), 0.3, y, 0.6);
    },

    // Âge III — obélisque : haute aiguille de marbre gravée d'or sur socle à degrés, ifs taillés, flambeaux, fidèles.
    'Obélisque'(scene, y) {
      const alea = hasard(677);
      paves(scene, y, 0.95, alea, 0xe8e0d0);
      const o = new THREE.Group();
      // Socle à trois degrés (0,20 de haut)
      [[0.6, 0.06], [0.46, 0.06], [0.34, 0.08]].reduce((h, [c, e], i) => {
        o.add(mesh(new THREE.BoxGeometry(c, e, c), mat(i % 2 ? MARBRE : MARBRE_OMBRE), 0, h + e / 2, 0));
        return h + e;
      }, 0);
      // Aiguille effilée et pyramidion doré
      o.add(mesh(new THREE.CylinderGeometry(0.07, 0.12, 1.0, 4, 1, false, Math.PI / 4), mat(MARBRE), 0, 0.7, 0));
      o.add(mesh(new THREE.ConeGeometry(0.08, 0.14, 4, 1, false, Math.PI / 4), ORD(), 0, 1.27, 0));
      // Inscriptions dorées sur la face avant, de plus en plus étroites vers le haut
      for (let i = 0; i < 5; i++) {
        const f = 0.12 + i * 0.16;
        o.add(mesh(new THREE.BoxGeometry(0.06 - f * 0.035, 0.035, 0.006), ORD(), 0, 0.2 + f, (0.12 - 0.05 * f) * Math.SQRT1_2 + 0.004));
      }
      place(scene, o, 0, y, -0.15);
      [[-0.6, -0.45], [0.6, -0.45], [-0.7, 0.05], [0.7, 0.05]].forEach(([x, z]) => place(scene, ifTaille(0.35), x, y, z));
      [[-0.3, 0.3], [0.3, 0.3]].forEach(([x, z]) => place(scene, flambeau(0.35), x, y, z));
      [[-0.15, 0.55, 0x2f74c4], [0.12, 0.6, 0xf6f0e0], [0.45, 0.5, 0x2f74c4]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
    },

    // ---------- Guildes (rejoignent l'Âge III) ----------
    // Chacune a sa maison de guilde violette et or, avec les attributs de son métier.

    // Guilde des bâtisseurs : édifice en construction sous échafaudages, grue, maîtres d'œuvre, blocs.
    'Guilde des bâtisseurs'(scene, y) {
      const alea = hasard(601);
      const e = new THREE.Group();
      e.add(batimentMarbre(0.7, 0.35, 0.5));
      // Étage inachevé : murs partiels
      [[-0.25, 0.15], [0.05, 0.25], [0.28, 0.08]].forEach(([x, h]) => e.add(mesh(new THREE.BoxGeometry(0.16, h, 0.48), mat(MARBRE), x, 0.39 + h / 2, 0)));
      // Échafaudage
      for (let i = 0; i < 4; i++) [-0.3, 0.3].forEach((z) => e.add(mesh(new THREE.BoxGeometry(0.025, 0.75, 0.025), mat(BOIS.ecorce), -0.36 + i * 0.24, 0.375, z)));
      [0.3, 0.55].forEach((h) => [-0.3, 0.3].forEach((z) => e.add(mesh(new THREE.BoxGeometry(0.76, 0.02, 0.06), mat(BOIS.manche), 0, h, z))));
      const ouvrier = personnage(0x6e3fa0);
      ouvrier.position.set(-0.15, 0.56, 0.3);
      e.add(ouvrier);
      place(scene, e, -0.15, y, -0.35);
      // Grue à roue avec bloc
      const grue = new THREE.Group();
      grue.add(mesh(new THREE.BoxGeometry(0.05, 0.85, 0.05), mat(BOIS.ecorce), 0, 0.42, 0));
      const fl = mesh(new THREE.BoxGeometry(0.5, 0.04, 0.04), mat(BOIS.manche), -0.18, 0.84, 0);
      fl.rotation.z = -0.3;
      grue.add(fl);
      grue.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.3, 3), mat(0x3a2a1a), -0.38, 0.75, 0));
      const bl = bloc(0.14, 0.1, 0.12, 0xf2ede2);
      bl.position.set(-0.38, 0.55, 0);
      grue.add(bl);
      place(scene, grue, 0.65, y, -0.2);
      [[0.3, 0.45], [0.48, 0.5], [0.39, 0.45, 1]].forEach(([x, z, n]) => { const b = bloc(0.17, 0.12, 0.15, 0xf2ede2); b.position.set(x, y + (n ? 0.12 : 0), z); scene.add(b); });
      place(scene, etendard(0x6e3fa0, 0.7), -0.6, y, 0.4);
      place(scene, personnage(0x6e3fa0), 0.0, y, 0.45);
    },

    // Guilde des marchands : maison de guilde à enseigne de balance dorée, comptoir, coffres, ballots.
    'Guilde des marchands'(scene, y) {
      const alea = hasard(607);
      paves(scene, y, 0.95, alea, 0xd0c6b0);
      const m = batimentMarbre(0.85, 0.5, 0.45);
      const t = toit(0.9, 0.48, 0.28, 0x5a3a8a);
      t.position.y = 0.52;
      m.add(t);
      [-0.25, 0, 0.25].forEach((x) => { const v = vitrail(0.09, 0.14, 0xb08ae0); v.position.set(x, 0.22, 0.226); m.add(v); });
      place(scene, m, 0, y, -0.45);
      // Enseigne : balance dorée sur potence
      const ens = new THREE.Group();
      ens.add(mesh(new THREE.BoxGeometry(0.3, 0.025, 0.025), mat(0x3a2a1a), 0.12, 0, 0));
      const bal = balance();
      bal.traverse((o) => { if (o.isMesh) o.material = ORD(); });
      bal.position.set(0.22, -0.3, 0);
      ens.add(bal);
      place(scene, ens, 0.42, y + 0.45, -0.18);
      place(scene, etal(0.6, 0.4, [0x6e3fa0, 0xe8b53c]), -0.35, y, 0.2, 0.3);
      place(scene, coffreOr(0.22), 0.35, y, 0.35, -0.3);
      [[0.6, 0.15], [0.62, 0.0, 1]].forEach(([x, z, h]) => { const s = mesh(new THREE.SphereGeometry(0.1, 7, 5), mat(0xc9a86a), x, y + 0.08 + (h ? 0.12 : 0), z); s.scale.y = 0.8; scene.add(s); });
      place(scene, personnage(0x6e3fa0), 0.05, y, 0.55);
    },

    // Guilde des stratèges : grande tente de commandement ouverte, table de campagne avec carte et pions, étendards.
    'Guilde des stratèges'(scene, y) {
      const alea = hasard(613);
      // Pavillon : toit pyramidal sur poteaux, rideaux relevés
      const pav = new THREE.Group();
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => pav.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5), ORD(), sx * 0.42, 0.275, sz * 0.36)));
      const toile = mesh(new THREE.ConeGeometry(0.64, 0.35, 4), mat(0x6e3fa0), 0, 0.72, 0);
      toile.rotation.y = Math.PI / 4;
      toile.scale.z = 0.86;
      pav.add(toile);
      pav.add(mesh(new THREE.BoxGeometry(0.9, 0.05, 0.75), mat(0xe8b53c), 0, 0.55, 0));
      [-1, 1].forEach((s) => pav.add(mesh(new THREE.BoxGeometry(0.02, 0.4, 0.75), mat(0x6e3fa0, { side: THREE.DoubleSide }), s * 0.43, 0.35, 0)));
      // Table de campagne : carte et pions
      pav.add(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.34), mat(0x6e3f1f), 0, 0.28, 0));
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => pav.add(mesh(new THREE.BoxGeometry(0.03, 0.28, 0.03), mat(0x5a3418), sx * 0.22, 0.14, sz * 0.14)));
      pav.add(mesh(new THREE.BoxGeometry(0.42, 0.005, 0.28), mat(0xe8d6a0), 0, 0.302, 0));
      [[-0.1, -0.05, 0xc23a30], [0.05, 0.06, 0xc23a30], [0.12, -0.08, 0x2f74c4], [-0.05, 0.08, 0x2f74c4]].forEach(([x, z, c]) => pav.add(mesh(new THREE.ConeGeometry(0.018, 0.05, 6), mat(c), x, 0.33, z)));
      [[-0.32, 0.15, 0x6e3fa0], [0.32, 0.1, 0xc23a30]].forEach(([x, z, c]) => { const p = personnage(c); p.position.set(x, 0, z); pav.add(p); });
      place(scene, pav, 0, y, -0.2);
      [[-0.6, 0.5, 0x6e3fa0], [0.6, 0.5, 0xc23a30]].forEach(([x, z, c]) => place(scene, etendard(c, 0.75), x, y, z));
      place(scene, soldat(0x6e3fa0), 0.0, y, 0.55);
    },

    // Guilde des savants : maison de guilde à observatoire sur le toit, livres empilés, globe et sphère, savants.
    'Guilde des savants'(scene, y) {
      const alea = hasard(617);
      const m = batimentMarbre(0.8, 0.5, 0.45);
      const t = toit(0.84, 0.47, 0.22, 0x5a3a8a);
      t.position.y = 0.52;
      m.add(t);
      const tour = tourPierre(0.13, 0.35, null);
      tour.position.set(0.25, 0.5, 0);
      m.add(tour);
      const lun = mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.35, 8), ORD(), 0.25, 1.0, 0.05);
      lun.rotation.x = -0.7;
      m.add(lun);
      [-0.25, 0].forEach((x) => { const v = vitrail(0.09, 0.14, 0xb08ae0); v.position.set(x, 0.22, 0.226); m.add(v); });
      place(scene, m, -0.1, y, -0.45);
      // Pile de livres
      [[0x6e1f22, 0.3], [0x1f3a5c, 0.26], [0x2f4d2a, 0.28], [0x6e3fa0, 0.22]].forEach(([c, l], i) => {
        const livre = mesh(new THREE.BoxGeometry(l, 0.05, 0.2), mat(c), -0.45, y + 0.025 + i * 0.05, 0.4);
        livre.rotation.y = i * 0.2;
        scene.add(livre);
      });
      // Globe
      const g = new THREE.Group();
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.07, 0.22, 6), ORD(), 0, 0.11, 0));
      g.add(mesh(new THREE.SphereGeometry(0.12, 12, 8), mat(0x4f8ac0), 0, 0.33, 0));
      g.add(mesh(new THREE.SphereGeometry(0.06, 6, 4), mat(0x8fb070), 0.05, 0.36, 0.06));
      place(scene, g, 0.45, y, 0.3);
      [[-0.1, 0.45, 0x6e3fa0], [0.12, 0.5, 0xf2e6c4]].forEach(([x, z, c]) => place(scene, personnage(c), x, y, z));
    },

    // Guilde des artisans : atelier ouvert sur la rue, forge, tour de potier, métier à tisser, produits finis.
    'Guilde des artisans'(scene, y) {
      const alea = hasard(619);
      paves(scene, y, 0.95, alea, 0xc4b89e);
      const m = maison(0.9, 0.45, 0.45, { mur: MARBRE, couleurToit: 0x5a3a8a, hToit: 0.26, fenetres: 2 });
      place(scene, m, 0, y, -0.5);
      // Forge
      const f = new THREE.Group();
      f.add(mesh(new THREE.BoxGeometry(0.3, 0.22, 0.24), mat(0x8a7a6a), 0, 0.11, 0));
      f.add(mesh(new THREE.BoxGeometry(0.18, 0.02, 0.14), LUEUR(0xff7a1a), 0, 0.225, 0));
      f.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.08), mat(0x4a4a52, { metalness: 0.4 }), 0.25, 0.2, 0.05));
      f.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.17, 8), mat(BOIS.ecorce), 0.25, 0.085, 0.05));
      place(scene, f, -0.5, y, 0.05, 0.3);
      // Tour de potier et pots
      const pot = new THREE.Group();
      pot.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 10), mat(0x6e3f1f), 0, 0.1, 0));
      pot.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 12), mat(0x9a9488), 0, 0.21, 0));
      const vase = amphore(0xc0602f, 0.16);
      vase.position.y = 0.22;
      pot.add(vase);
      place(scene, pot, 0.05, y, 0.15);
      [[0.18, 0.45], [0.3, 0.5], [0.06, 0.52]].forEach(([x, z], i) => place(scene, amphore([0xc0602f, 0x3a6fd0, 0xe8c040][i], 0.2), x, y, z));
      // Métier à tisser avec étoffe violette
      const mt = new THREE.Group();
      [-0.18, 0.18].forEach((x) => mt.add(mesh(new THREE.BoxGeometry(0.03, 0.45, 0.03), mat(0x6b4423), x, 0.225, 0)));
      [0.1, 0.42].forEach((h) => mt.add(mesh(new THREE.BoxGeometry(0.4, 0.03, 0.03), mat(0x6b4423), 0, h, 0)));
      mt.add(mesh(new THREE.BoxGeometry(0.32, 0.28, 0.008), mat(0x6e3fa0), 0, 0.26, 0));
      for (let k = 0; k < 4; k++) mt.add(mesh(new THREE.BoxGeometry(0.32, 0.02, 0.01), mat(0xe8b53c), 0, 0.15 + k * 0.07, 0.003));
      place(scene, mt, 0.55, y, 0.05, -0.5);
      place(scene, personnage(0x6e3fa0), -0.2, y, 0.45);
    },

    // Guilde des banquiers : banque à colonnade, montagne d'or, coffres, comptoir et balance, gardes.
    'Guilde des banquiers'(scene, y) {
      const alea = hasard(631);
      paves(scene, y, 0.95, alea, 0xe0d8c6);
      const b = new THREE.Group();
      b.add(batimentMarbre(0.9, 0.48, 0.4));
      const p = portique(6, 0.46, 0.16, 0.2);
      p.position.set(0, 0, 0.28);
      b.add(p);
      b.add(mesh(new THREE.BoxGeometry(0.2, 0.24, 0.02), ORD(), 0, 0.12, 0.205));
      place(scene, b, 0, y, -0.45);
      // Montagne d'or
      const or = mesh(new THREE.SphereGeometry(0.28, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), ORD(), -0.35, y, 0.3);
      or.scale.y = 0.6;
      scene.add(or);
      for (let i = 0; i < 10; i++) {
        const a = alea() * Math.PI * 2, r = 0.2 + alea() * 0.15;
        const piece = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 10), ORD(), -0.35 + Math.cos(a) * r, y + 0.006, 0.3 + Math.sin(a) * r);
        piece.rotation.set(alea() * 0.4, 0, alea() * 0.4);
        scene.add(piece);
      }
      place(scene, coffreOr(0.22), 0.25, y, 0.35, -0.2);
      place(scene, coffreOr(0.18), 0.5, y, 0.15, -0.6);
      [[-0.15, 0.0], [0.15, 0.0]].forEach(([x, z]) => place(scene, soldat(0x6e3fa0), x, y, z));
    },

    // Guilde des magistrats : palais de justice au fronton violet, statue de la Justice (balance et glaive), magistrats.
    'Guilde des magistrats'(scene, y) {
      const alea = hasard(641);
      const b = new THREE.Group();
      b.add(mesh(new THREE.BoxGeometry(1.0, 0.1, 0.7), mat(MARBRE_OMBRE), 0, 0.05, 0));
      const c = batimentMarbre(0.8, 0.46, 0.36);
      c.position.set(0, 0.1, -0.1);
      b.add(c);
      const p = portique(5, 0.46, 0.18, 0.2);
      p.position.set(0, 0.1, 0.2);
      b.add(p);
      b.add(mesh(new THREE.BoxGeometry(0.4, 0.06, 0.01), mat(0x6e3fa0), 0, 0.68, 0.26));
      const esc = escalier(0.5, 2, 0.05, 0.06, MARBRE);
      esc.position.set(0, 0, 0.42);
      b.add(esc);
      place(scene, b, 0, y, -0.35);
      // Statue de la Justice : balance d'or et glaive
      const s = statueDoree(1.5);
      const bal = balance();
      bal.traverse((o) => { if (o.isMesh) o.material = ORD(); });
      bal.scale.setScalar(0.7);
      bal.position.set(0.1, 0.48, 0);
      s.add(bal);
      const glaive = mesh(new THREE.BoxGeometry(0.015, 0.22, 0.01), mat(0xdfe4ea, { metalness: 0.5 }), -0.09, 0.42, 0);
      s.add(glaive);
      place(scene, s, 0.5, y, 0.45, -0.3);
      [[-0.3, 0.5, 0x2a1d2a], [-0.1, 0.55, 0x6e3fa0]].forEach(([x, z, col]) => place(scene, personnage(col), x, y, z));
      place(scene, flambeau(0.35), -0.65, y, 0.3);
    },
  };

  // Couleur du dessus du socle : herbe par défaut, sol de place pour les bâtiments de ville.
  const PLACE = 0xb9ad94;
  const MARBRE_SOL = 0xd6cebd;
  const DESSUS = {
    'Bûcheronnage': 0x6fa651, 'Glaisière': 0x86a752, 'Taille de roc': 0x8fa266,
    'Sentier forestier': 0x6fa651, 'Éboulis': 0x9aa06a, 'Souffleur': PLACE, 'Papeterie': 0x86a752,
    'Fossé': 0x7ca553, "Atelier d'horloger": PLACE, 'Comptoir de pierre': PLACE, 'Comptoir de bois': PLACE,
    'Halle aux argiles': PLACE, 'Échoppe': PLACE, 'Fontaine': PLACE, 'Sanctuaire': 0x9fb878, 'Amphithéâtre': 0xc9b98e,
    // Âge II
    'Grande scierie': 0x6fa651, 'Fours à briques': PLACE, 'Carrière profonde': 0x9aa06a, 'Verrerie royale': PLACE,
    'Atelier de copistes': PLACE, "Tour d'archers": 0x7ca553, 'Caserne fortifiée': 0xb3a585, 'Fonderie savante': PLACE,
    'Bibliothèque des sables': 0xd9c08a, 'Tribunal des savants': 0xc9bd9e, 'Caravane': 0xd9c08a, 'Bazar': PLACE,
    'Port fluvial': 0x86a752, 'Thermes': 0xc9bd9e, 'Temple solaire': 0xc9bd9e, 'Colisée': 0xc9b98e, 'Forum civique': PLACE,
    // Âge III et guildes : dallages de marbre pour les grands édifices
    'Machines de siège': 0x9aa06a, 'Citadelle': 0x8a9a6a, 'Légion': 0xa8a070, 'Remparts': 0x8fa266,
    'Académie': MARBRE_SOL, 'Archives royales': MARBRE_SOL, 'Cour des sages': 0x9fb878, 'Laboratoire alchimique': 0x8a8478,
    'Université': 0x7cb35b, 'Grand marché': MARBRE_SOL, 'Chantier naval': 0x86a752, 'Trésorerie': MARBRE_SOL,
    'Arsenal marchand': 0xa89e8a, 'Sénat': MARBRE_SOL, 'Panthéon céleste': MARBRE_SOL, 'Palais': 0x7cb35b,
    'Mausolée': 0xc9bd9e, 'Hôtel des cités': MARBRE_SOL,
    'Berge argileuse': 0x86a752, "Place d'armes": 0xb3a585, 'Cirque': 0xc9b98e, 'Chambre de commerce': MARBRE_SOL, 'Obélisque': MARBRE_SOL,
    'Guilde des bâtisseurs': 0xb3a585, 'Guilde des marchands': PLACE, 'Guilde des stratèges': 0x8fa266,
    'Guilde des savants': 0x7cb35b, 'Guilde des artisans': PLACE, 'Guilde des banquiers': MARBRE_SOL, 'Guilde des magistrats': MARBRE_SOL,
  };

  function construire(carte) {
    const scene = nouvelleScene();
    const tier = TIER_AGE[carte.age] || 1;
    const { groupe, y } = socle(tier, DESSUS[carte.name] || 0x7cb35b, carte.categorie);
    const pivot = new THREE.Group();
    pivot.add(groupe);
    scene.add(pivot);
    const contenu = new THREE.Scene(); // collecteur temporaire
    CONSTRUCTEURS[carte.name](contenu, y);
    contenir(contenu.children);
    [...contenu.children].forEach((o) => pivot.add(o));
    // Le dessus reste à la même hauteur quel que soit le tier : les marches s'ajoutent par-dessous.
    pivot.position.y = 0.27 - y;
    pivot.rotation.y = -0.3;
    return { scene, pivot };
  }

  // ---------- Rien ne dépasse du socle ----------

  // Dessus hexagonal (rayon 1.25, côtés plats devant et derrière). Chaque objet posé dessus qui en déborde
  // est ramené vers le centre ; s'il est déjà au centre (trop large), il est rétréci.
  const R_DESSUS = 1.25 - 0.04;
  function debordement(b) {
    let d = -Infinity;
    for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) {
      d = Math.max(d, Math.abs(z) - (R_DESSUS * Math.sqrt(3)) / 2, Math.abs(z) / Math.sqrt(3) + Math.abs(x) - R_DESSUS);
    }
    return d;
  }
  function contenir(objets) {
    for (const o of objets) {
      for (let k = 0; k < 60; k++) {
        o.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(o);
        if (b.isEmpty()) break;
        const d = debordement(b);
        if (d <= 0) break;
        const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, l = Math.hypot(cx, cz);
        const tropGrand = b.max.x - b.min.x > 1.7 || b.max.z - b.min.z > 1.5;
        if (l > 0.12 && !tropGrand) {
          const pas = Math.min(d, 0.04);
          o.position.x -= (cx / l) * pas;
          o.position.z -= (cz / l) * pas;
        } else {
          o.scale.x *= 0.97;
          o.scale.z *= 0.97;
        }
      }
    }
  }

  // ---------- Modèle provisoire ----------

  // Pour les cartes pas encore modélisées : une stèle à la couleur de la catégorie, sur le même socle.
  function stele(categorie) {
    return (scene, y) => {
      const couleur = COULEUR_CAT[categorie] || 0x9a8a70;
      const pierre = mat(0xd8cdb6);
      scene.add(mesh(hexa(0.42, 0.48, 0.12), pierre, 0, y + 0.06, 0));
      scene.add(mesh(hexa(0.3, 0.36, 0.95), mat(couleur), 0, y + 0.595, 0));
      scene.add(mesh(new THREE.ConeGeometry(0.36, 0.32, 6, 1, false, Math.PI / 6), mat(0xe3b341, { metalness: 0.3, roughness: 0.45 }), 0, y + 1.23, 0));
    };
  }

  // ---------- Monuments ----------
  // Chaque monument est posé sur un grand socle rectangulaire à deux degrés, liseré d'or, avec en façade
  // trois gemmes qui s'allument au fil des étapes. Le monument est découpé en trois parties, une par étape :
  // une partie pas encore construite apparaît en fantôme translucide, comme un plan du chantier.
  // Dessus utile du socle : x ∈ [−1.18, 1.18], z ∈ [−0.72, 0.72], façade vers +z.

  const MONU = { l: 2.6, p: 1.7 };
  const BRONZE = () => mat(0xd09550, { metalness: 0.45, roughness: 0.35, emissive: 0x4a2a08, emissiveIntensity: 0.25 });
  const SABLE = 0xd9c08a;
  const PAPYRUS = 0xf0e2b8;

  function socleMonument(dessus) {
    const g = new THREE.Group();
    const { l, p } = MONU;
    g.add(mesh(new THREE.BoxGeometry(l, 0.12, p), mat(0x7d7466), 0, 0.06, 0));
    g.add(mesh(new THREE.BoxGeometry(l - 0.1, 0.04, p - 0.1), ORD(), 0, 0.14, 0));
    g.add(mesh(new THREE.BoxGeometry(l - 0.16, 0.12, p - 0.16), mat(0xa39a88), 0, 0.22, 0));
    g.add(mesh(new THREE.BoxGeometry(l - 0.22, 0.04, p - 0.22), mat(dessus), 0, 0.3, 0));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) =>
      g.add(mesh(new THREE.ConeGeometry(0.05, 0.14, 4), ORD(), sx * (l / 2 - 0.06), 0.19, sz * (p / 2 - 0.06))));
    // Gemmes d'étapes en façade
    const gemmes = [-0.3, 0, 0.3].map((x) => {
      const m = mesh(new THREE.OctahedronGeometry(0.06), mat(0x3a3128), x, 0.06, p / 2 + 0.01);
      m.scale.z = 0.5;
      g.add(m);
      return m;
    });
    return { groupe: g, y: 0.32, gemmes };
  }

  // Mur bas en grès, aligné selon x
  const muret = (l, h = 0.16, p = 0.07) => murPierre(l, h, p, GRES);

  const MONUMENTS3D = {
    // Phare des marées — îlot rocheux et jetée ; fût blanc cerclé de rouge ; lanterne qui luit.
    m1: {
      dessus: SABLE,
      sol(g, y) {
        g.add(mesh(new THREE.BoxGeometry(1.05, 0.02, 1.4), EAU(), 0.64, y + 0.01, 0));
        const alea = hasard(11);
        place(g, rocher(0.13, 0x8a8478, alea), -0.95, y + 0.05, 0.5);
        place(g, touffe(alea), -0.75, y, 0.55);
      },
      etapes: [
        (g, y) => {
          const alea = hasard(3);
          place(g, rocher(0.42, 0x8a8478, alea, 0.5), -0.2, y + 0.08, -0.1);
          place(g, rocher(0.26, 0x9a9488, alea, 0.6), 0.18, y + 0.04, 0.2);
          g.add(mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.32, 8), mat(PIERRE), -0.15, y + 0.3, -0.1));
          g.add(mesh(new THREE.BoxGeometry(0.12, 0.18, 0.02), mat(OMBRE), -0.15, y + 0.23, 0.29));
          g.add(mesh(new THREE.BoxGeometry(0.75, 0.04, 0.16), mat(BOIS.manche), 0.55, y + 0.07, 0.32));
          [0.25, 0.55, 0.85].forEach((x) => g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 5), mat(BOIS.ecorce), x, y + 0.04, 0.4)));
          const b = bateau();
          b.scale.setScalar(0.7);
          place(g, b, 0.75, y + 0.02, -0.3, 0.3);
        },
        (g, y) => {
          const y0 = y + 0.46, h = 0.95;
          const rayon = (t) => 0.29 - 0.09 * t;
          g.add(mesh(new THREE.CylinderGeometry(rayon(1), rayon(0), h, 8), mat(MARBRE), -0.15, y0 + h / 2, -0.1));
          [0.3, 0.68].forEach((t) => g.add(mesh(new THREE.CylinderGeometry(rayon(t + 0.06) + 0.01, rayon(t - 0.06) + 0.01, 0.12, 8), mat(0xc23a30), -0.15, y0 + t * h, -0.1)));
          [0.15, 0.5, 0.85].forEach((t) => g.add(mesh(new THREE.BoxGeometry(0.05, 0.08, 0.02), mat(OMBRE), -0.15, y0 + t * h, -0.1 + rayon(t) * 0.97)));
          g.add(mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.06, 8), mat(PIERRE), -0.15, y0 + h + 0.03, -0.1));
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            g.add(mesh(new THREE.BoxGeometry(0.015, 0.08, 0.015), FER(), -0.15 + Math.sin(a) * 0.27, y0 + h + 0.1, -0.1 + Math.cos(a) * 0.27));
          }
        },
        (g, y) => {
          const y0 = y + 1.47;
          g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 8), LUEUR(0xffe08a), -0.15, y0 + 0.11, -0.1));
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            g.add(mesh(new THREE.BoxGeometry(0.02, 0.22, 0.02), FER(), -0.15 + Math.sin(a) * 0.155, y0 + 0.11, -0.1 + Math.cos(a) * 0.155));
          }
          g.add(mesh(new THREE.ConeGeometry(0.21, 0.2, 8), mat(0xc23a30), -0.15, y0 + 0.32, -0.1));
          g.add(mesh(new THREE.SphereGeometry(0.04, 8, 6), ORD(), -0.15, y0 + 0.45, -0.1));
          // Faisceau qui balaie la mer
          const faisceau = mesh(new THREE.CylinderGeometry(0.03, 0.2, 0.85, 10, 1, true),
            new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
            0.3, y0 + 0.08, 0.05);
          faisceau.rotation.set(0, -0.3, Math.PI / 2 + 0.12);
          g.add(faisceau);
        },
      ],
    },

    // Forteresse du col — muraille et porte entre deux montagnes ; tours de flanc ; donjon pavoisé.
    m2: {
      dessus: 0x8fa266,
      sol(g, y) {
        const alea = hasard(5);
        [-1, 1].forEach((s) => {
          place(g, rocher(0.3, 0x8a8478, alea, 1.4), s * 0.9, y + 0.2, -0.45);
          g.add(mesh(new THREE.ConeGeometry(0.12, 0.14, 5), mat(0xf4f4f0), s * 0.9, y + 0.55, -0.45));
        });
        g.add(mesh(new THREE.BoxGeometry(0.3, 0.012, 0.75), mat(0xb3a585), 0, y + 0.006, 0.35));
        place(g, touffe(alea), 0.45, y, 0.5);
        place(g, touffe(alea), -0.55, y, 0.45);
      },
      etapes: [
        (g, y) => {
          const mur = murPierre(1.5, 0.42, 0.18);
          creneaux(mur, 1.5, 0.18, 0.42);
          place(g, mur, 0, y, -0.12);
          g.add(mesh(new THREE.BoxGeometry(0.24, 0.28, 0.02), mat(OMBRE), 0, y + 0.14, -0.02));
          const arc = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 10, 1, false, -Math.PI / 2, Math.PI), mat(OMBRE), 0, y + 0.28, -0.02);
          arc.rotation.x = -Math.PI / 2;
          g.add(arc);
          for (let i = 0; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(0.012, 0.3, 0.012), FER(), -0.09 + i * 0.06, y + 0.15, -0.005));
          [-0.45, 0.45].forEach((x) => place(g, banniere(0xc23a30, 0.26), x, y + 0.12, -0.02));
        },
        (g, y) => {
          [-1, 1].forEach((s) => place(g, tourPierre(0.2, 0.78, 0x5a6b8a), s * 0.78, y, -0.12));
        },
        (g, y) => {
          const donjon = murPierre(0.6, 1.0, 0.36);
          creneaux(donjon, 0.6, 0.36, 1.0);
          place(g, donjon, 0, y, -0.48);
          [0.45, 0.75].forEach((f) => g.add(mesh(new THREE.BoxGeometry(0.04, 0.1, 0.02), mat(OMBRE), 0, y + f, -0.29)));
          [-0.2, 0.2].forEach((x, i) => place(g, etendard(i ? 0x2f74c4 : 0xc23a30, 0.5), x, y + 1.0, -0.48));
          [-0.3, 0.3].forEach((x) => place(g, soldat(0x2f74c4), x, y + 0.42, -0.12));
        },
      ],
    },

    // Grande bibliothèque — podium et portique ; salle aux vitraux et rouleaux ; dôme doré et statues.
    m3: {
      dessus: 0xd6cebd,
      sol(g, y) {
        [-1, 1].forEach((s) => place(g, ifTaille(0.3), s * 1.0, y, -0.5));
      },
      etapes: [
        (g, y) => {
          g.add(mesh(new THREE.BoxGeometry(1.7, 0.16, 1.0), mat(MARBRE_OMBRE), 0, y + 0.08, -0.15));
          place(g, escalier(0.8, 4, 0.04, 0.06, MARBRE), 0, y, 0.55);
          place(g, portique(6, 0.5, 0.26, 0.3), 0, y + 0.16, 0.28);
        },
        (g, y) => {
          place(g, batimentMarbre(1.3, 0.55, 0.6), 0, y + 0.16, -0.32);
          [-1, 1].forEach((s) => {
            place(g, vitrail(0.12, 0.2, 0x6fb0e0), s * 0.66, y + 0.32, -0.32, s * Math.PI / 2);
          });
          // Pile de rouleaux au pied des marches
          [[0, 0.04, 0], [0.09, 0.04, 0], [0.045, 0.11, 0]].forEach(([x, yy]) => {
            const r = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.26, 8), mat(PAPYRUS), 0.72 + x, y + yy, 0.52);
            r.rotation.x = Math.PI / 2;
            g.add(r);
          });
          place(g, personnage(0x2f74c4), -0.72, y, 0.5);
        },
        (g, y) => {
          place(g, domeDore(0.3), 0, y + 0.71, -0.32);
          [-1, 1].forEach((s) => place(g, statueDoree(1.3), s * 0.98, y, 0.42));
        },
      ],
    },

    // Jardins flottants — terrasse de briques et canal ; deuxième terrasse et cascade ; pavillon au sommet.
    m4: {
      dessus: 0x86a752,
      sol(g, y) {
        g.add(mesh(new THREE.BoxGeometry(2.3, 0.015, 0.22), EAU(), 0, y + 0.008, 0.6));
      },
      etapes: [
        (g, y) => {
          const alea = hasard(9);
          g.add(mesh(new THREE.BoxGeometry(1.9, 0.28, 1.05), mat(0xb5704a), 0, y + 0.14, -0.15));
          g.add(mesh(new THREE.BoxGeometry(1.92, 0.05, 0.1), mat(0x3f8a44), 0, y + 0.3, 0.33));
          for (let i = 0; i < 9; i++) g.add(mesh(new THREE.BoxGeometry(0.06, 0.08 + alea() * 0.12, 0.03), mat(0x4f9a4b), -0.85 + i * 0.21, y + 0.22, 0.385));
          [-0.78, 0.78].forEach((x) => place(g, arbre(0.45, alea), x, y + 0.28, 0.18));
          g.add(mesh(new THREE.BoxGeometry(0.18, 0.28, 0.02), mat(0x8fd0f0, { transparent: true, opacity: 0.8, emissive: 0x2a6a9a, emissiveIntensity: 0.3 }), 0, y + 0.14, 0.385));
        },
        (g, y) => {
          const alea = hasard(4);
          g.add(mesh(new THREE.BoxGeometry(1.3, 0.28, 0.72), mat(0xc7825a), 0, y + 0.42, -0.27));
          g.add(mesh(new THREE.BoxGeometry(1.32, 0.05, 0.08), mat(0x3f8a44), 0, y + 0.58, 0.06));
          for (let i = 0; i < 6; i++) g.add(mesh(new THREE.BoxGeometry(0.06, 0.08 + alea() * 0.1, 0.03), mat(0x4f9a4b), -0.55 + i * 0.22, y + 0.5, 0.1));
          g.add(mesh(new THREE.BoxGeometry(0.16, 0.28, 0.02), mat(0x8fd0f0, { transparent: true, opacity: 0.8, emissive: 0x2a6a9a, emissiveIntensity: 0.3 }), 0, y + 0.42, 0.1));
          [-0.5, 0.5].forEach((x) => place(g, palmier(alea, 0.4), x, y + 0.56, -0.2));
        },
        (g, y) => {
          const alea = hasard(8);
          g.add(mesh(new THREE.BoxGeometry(0.72, 0.22, 0.42), mat(0xd9946a), 0, y + 0.67, -0.38));
          [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => place(g, colonne(0.3, 0.025, MARBRE), sx * 0.16, y + 0.78, -0.38 + sz * 0.12));
          g.add(mesh(new THREE.BoxGeometry(0.42, 0.04, 0.32), mat(MARBRE), 0, y + 1.1, -0.38));
          place(g, domeDore(0.15), 0, y + 1.12, -0.38);
          [-0.3, 0.3].forEach((x) => place(g, arbre(0.3, alea), x, y + 0.78, -0.32));
        },
      ],
    },

    // Colosse de bronze — piédestaux et quai ; jambes et torse ; tête couronnée et torche levée.
    m5: {
      dessus: SABLE,
      sol(g, y) {
        g.add(mesh(new THREE.BoxGeometry(2.34, 0.02, 1.0), EAU(), 0, y + 0.01, 0.2));
      },
      etapes: [
        (g, y) => {
          [-1, 1].forEach((s) => {
            g.add(mesh(new THREE.BoxGeometry(0.42, 0.35, 0.42), mat(PIERRE), s * 0.45, y + 0.175, -0.05));
            g.add(mesh(new THREE.BoxGeometry(0.46, 0.04, 0.46), ORD(), s * 0.45, y + 0.35, -0.05));
          });
          g.add(mesh(new THREE.BoxGeometry(2.3, 0.1, 0.3), mat(PIERRE_CLAIRE), 0, y + 0.05, -0.56));
          [-0.9, 0.9].forEach((x) => place(g, tonneau(0.07, 0.16), x, y + 0.1, -0.56));
          const b = bateau(0xc23a30);
          b.scale.setScalar(0.55);
          place(g, b, 0, y + 0.02, 0.42, 0.15);
        },
        (g, y) => {
          [-1, 1].forEach((s) => {
            const jambe = mesh(new THREE.BoxGeometry(0.13, 0.78, 0.15), BRONZE(), s * 0.285, y + 0.72, -0.05);
            jambe.rotation.z = s * 0.44;
            g.add(jambe);
          });
          g.add(mesh(new THREE.BoxGeometry(0.38, 0.2, 0.22), BRONZE(), 0, y + 1.1, -0.05));
          g.add(mesh(new THREE.CylinderGeometry(0.21, 0.15, 0.48, 8), BRONZE(), 0, y + 1.44, -0.05));
          const bras = mesh(new THREE.BoxGeometry(0.08, 0.42, 0.09), BRONZE(), -0.27, y + 1.42, -0.05);
          bras.rotation.z = -0.25;
          g.add(bras);
        },
        (g, y) => {
          g.add(mesh(new THREE.SphereGeometry(0.11, 10, 8), BRONZE(), 0, y + 1.8, -0.05));
          for (let i = 0; i < 7; i++) {
            const t = ((i - 3) / 3) * 1.1;
            const rayon = mesh(new THREE.ConeGeometry(0.02, 0.12, 4), ORD(), Math.sin(t) * 0.15, y + 1.8 + Math.cos(t) * 0.15, -0.05);
            rayon.rotation.z = -t;
            g.add(rayon);
          }
          const bras = mesh(new THREE.BoxGeometry(0.08, 0.44, 0.09), BRONZE(), 0.27, y + 1.86, -0.05);
          bras.rotation.z = -0.15;
          g.add(bras);
          g.add(mesh(new THREE.CylinderGeometry(0.06, 0.03, 0.08, 8), ORD(), 0.31, y + 2.1, -0.05));
          g.add(mesh(new THREE.ConeGeometry(0.06, 0.16, 6), LUEUR(0xff9a2a), 0.31, y + 2.22, -0.05));
        },
      ],
    },

    // Bazar éternel — étals et chameau ; grande halle à coupole ; minarets aux bulbes dorés.
    m6: {
      dessus: PLACE,
      sol(g, y) {
        paves(g, y, 1.0, hasard(21));
      },
      etapes: [
        (g, y) => {
          place(g, etal(0.5, 0.36, [0xc23a30, 0xf0e6cc]), -0.78, y, 0.35);
          place(g, etal(0.5, 0.36, [0x2f74c4, 0xf0e6cc]), 0.78, y, 0.35);
          place(g, chameau(), -0.2, y, 0.52, 0.2);
          [[-1.05, 0.62, 0xb5523a], [1.05, 0.62, 0xd9a51f]].forEach(([x, z, c]) => place(g, amphore(c, 0.22), x, y, z));
          place(g, caisse(0.14), 0.4, y, 0.6);
        },
        (g, y) => {
          place(g, murPierre(1.1, 0.55, 0.62, GRES), 0, y, -0.32);
          [-0.33, 0, 0.33].forEach((x) => {
            const a = vitrail(0.14, 0.2, 0x2a1d14);
            place(g, a, x, y + 0.12, -0.005);
          });
          g.add(mesh(new THREE.BoxGeometry(1.14, 0.04, 0.66), mat(0xc23a30), 0, y + 0.57, -0.32));
          place(g, dome(0.28, 0x3aa0a0), 0, y + 0.59, -0.32);
        },
        (g, y) => {
          [-1, 1].forEach((s) => {
            const x = s * 0.8, z = -0.45;
            g.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.15, 8), mat(GRES), x, y + 0.575, z));
            g.add(mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.05, 8), mat(PIERRE_CLAIRE), x, y + 0.9, z));
            g.add(mesh(new THREE.SphereGeometry(0.1, 10, 8), ORD(), x, y + 1.2, z));
            g.add(mesh(new THREE.ConeGeometry(0.05, 0.14, 8), ORD(), x, y + 1.33, z));
          });
          g.add(mesh(new THREE.ConeGeometry(0.05, 0.16, 8), ORD(), 0, y + 0.59 + 0.28 * 1.3 + 0.08, -0.32));
          // Tapis suspendus aux étals
          [[-0.78, 0x7a45b0], [0.78, 0xc23a30]].forEach(([x, c]) => g.add(mesh(new THREE.BoxGeometry(0.34, 0.2, 0.012), mat(c), x, y + 0.42, 0.56)));
        },
      ],
    },

    // Nécropole — enceinte, porte et obélisques ; pyramide à degrés ; pyramidion d'or, statues et flammes.
    m7: {
      dessus: SABLE,
      sol(g, y) {
        const alea = hasard(17);
        [-1, 1].forEach((s) => place(g, palmier(alea, 0.55), s * 1.02, y, -0.55));
      },
      etapes: [
        (g, y) => {
          place(g, muret(2.0), 0, y, -0.68);
          [-1, 1].forEach((s) => {
            const m = muret(1.2);
            place(g, m, s * 0.97, y, -0.05, Math.PI / 2);
            g.add(mesh(new THREE.BoxGeometry(0.22, 0.45, 0.18), mat(GRES), s * 0.25, y + 0.225, 0.55));
            place(g, obelisque(0.5), s * 0.82, y, 0.5);
          });
          g.add(mesh(new THREE.BoxGeometry(0.74, 0.08, 0.2), mat(GRES), 0, y + 0.49, 0.55));
        },
        (g, y) => {
          const teintes = [0xcfae7a, 0xd9b98a, 0xe2c69a, 0xead3aa];
          teintes.forEach((c, i) => g.add(mesh(new THREE.BoxGeometry(1.3 - i * 0.28, 0.16, 0.95 - i * 0.2), mat(c), 0, y + 0.08 + i * 0.16, -0.2)));
          g.add(mesh(new THREE.BoxGeometry(0.14, 0.2, 0.02), mat(OMBRE), 0, y + 0.1, 0.28));
        },
        (g, y) => {
          const pointe = mesh(new THREE.ConeGeometry(0.22, 0.26, 4, 1, false, Math.PI / 4), ORD(), 0, y + 0.77, -0.2);
          g.add(pointe);
          [-1, 1].forEach((s) => {
            place(g, statueDoree(1.1), s * 0.52, y, 0.42);
            place(g, flambeau(0.2), s * 0.25, y + 0.53, 0.55);
          });
        },
      ],
    },

    // Tour astronomique — soubassement rond et perron ; tour aux vitraux ; coupole, lunette et sphère armillaire.
    m8: {
      dessus: 0xd6cebd,
      sol(g, y) {
        paves(g, y, 1.0, hasard(31), 0xc9bfa8);
      },
      etapes: [
        (g, y) => {
          g.add(mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.3, 12), mat(PIERRE_CLAIRE), 0, y + 0.15, -0.15));
          place(g, escalier(0.36, 5, 0.06, 0.06), 0, y, 0.7);
          const e = engrenage(0.14, 8);
          e.rotation.x = Math.PI / 2;
          place(g, e, -0.62, y + 0.16, 0.42);
        },
        (g, y) => {
          g.add(mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.0, 10), mat(PIERRE_CLAIRE), 0, y + 0.8, -0.15));
          [0.35, 0.7].forEach((f) => place(g, vitrail(0.08, 0.14, 0x6fb0e0), 0, y + 0.3 + f, -0.15 + 0.385 - f * 0.06));
          g.add(mesh(new THREE.CylinderGeometry(0.45, 0.4, 0.06, 12), mat(PIERRE), 0, y + 1.33, -0.15));
        },
        (g, y) => {
          const coupole = mesh(new THREE.SphereGeometry(0.32, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x2f4a7a, { metalness: 0.2, roughness: 0.5 }), 0, y + 1.36, -0.15);
          g.add(coupole);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + 0.3;
            g.add(mesh(new THREE.OctahedronGeometry(0.025), ORD(), Math.sin(a) * 0.25, y + 1.54, -0.15 + Math.cos(a) * 0.25));
          }
          const lunette = mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.62, 8), ORD(), 0.05, y + 1.72, -0.05);
          lunette.rotation.x = 0.7;
          lunette.rotation.z = -0.25;
          g.add(lunette);
          // Sphère armillaire sur son pied
          const sphere = new THREE.Group();
          sphere.add(mesh(new THREE.CylinderGeometry(0.015, 0.04, 0.3, 6), ORD(), 0, 0.15, 0));
          [0, Math.PI / 2, Math.PI / 4].forEach((r, i) => {
            const anneau = mesh(new THREE.TorusGeometry(0.13, 0.012, 4, 16), ORD(), 0, 0.42, 0);
            anneau.rotation.set(i === 2 ? Math.PI / 2 : 0, r, i === 2 ? 0.4 : 0);
            sphere.add(anneau);
          });
          sphere.add(mesh(new THREE.SphereGeometry(0.04, 8, 6), mat(0x2f74c4), 0, 0.42, 0));
          place(g, sphere, 0.78, y, 0.4);
        },
      ],
    },

    // Arènes de sable — piste ovale ; gradins à arcades ; combattants et étendards.
    m9: {
      dessus: SABLE,
      sol(g, y) {
        const piste = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.015, 24), mat(0xe6cf98), 0, y + 0.008, -0.05);
        piste.scale.z = 0.62;
        g.add(piste);
        const alea = hasard(9);
        place(g, touffe(alea), -1.05, y, 0.55);
        place(g, touffe(alea), 1.0, y, 0.6);
      },
      etapes: [
        (g, y) => anneauArene(g, y, 0.86, 0.56, 0.3, 22, GRES),
        (g, y) => {
          anneauArene(g, y + 0.3, 0.92, 0.62, 0.2, 24, PIERRE_CLAIRE);
          [-0.62, 0.62].forEach((x) => place(g, banniere(0xc23a30, 0.24), x, y + 0.5, -0.42));
        },
        (g, y) => {
          place(g, soldat(0xc23a30), -0.16, y, -0.05, 0.9);
          place(g, soldat(0x2f74c4), 0.16, y, -0.05, -0.9);
          [-0.95, 0.95].forEach((x, i) => place(g, etendard(i ? 0x2f74c4 : 0xc23a30, 0.75), x, y, 0.1));
        },
      ],
    },

    // Aqueduc royal — arcades basses ; second rang d'arches ; canal d'eau qui se jette dans un bassin.
    m10: {
      dessus: 0x8fa266,
      sol(g, y) {
        const alea = hasard(14);
        [-0.7, -0.2, 0.3].forEach((x) => place(g, arbre(0.32, alea), x, y, 0.5));
        place(g, bassinJet(0.42), 0.88, y, 0.45);
      },
      etapes: [
        (g, y) => {
          for (let i = 0; i < 6; i++) g.add(mesh(new THREE.BoxGeometry(0.12, 0.5, 0.22), mat(GRES), -1.0 + i * 0.4, y + 0.25, -0.15));
          for (let i = 0; i < 5; i++) {
            const arc = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10, 1, false, -Math.PI / 2, Math.PI), mat(GRES), -0.8 + i * 0.4, y + 0.5, -0.15);
            arc.rotation.x = Math.PI / 2;
            g.add(arc);
          }
          g.add(mesh(new THREE.BoxGeometry(2.14, 0.08, 0.24), mat(GRES), 0, y + 0.6, -0.15));
        },
        (g, y) => {
          for (let i = 0; i < 11; i++) g.add(mesh(new THREE.BoxGeometry(0.07, 0.3, 0.18), mat(PIERRE_CLAIRE), -1.0 + i * 0.2, y + 0.79, -0.15));
          g.add(mesh(new THREE.BoxGeometry(2.14, 0.06, 0.22), mat(PIERRE_CLAIRE), 0, y + 0.97, -0.15));
        },
        (g, y) => {
          [-1, 1].forEach((sz) => g.add(mesh(new THREE.BoxGeometry(2.14, 0.06, 0.03), mat(PIERRE_CLAIRE), 0, y + 1.03, -0.15 + sz * 0.095)));
          g.add(mesh(new THREE.BoxGeometry(2.14, 0.02, 0.16), EAU(), 0, y + 1.02, -0.15));
          // Chute d'eau au bout de l'aqueduc, jusqu'au bassin
          g.add(mesh(new THREE.BoxGeometry(0.06, 0.95, 0.04), mat(0x8fd0f0, { transparent: true, opacity: 0.7, emissive: 0x2a6a9a, emissiveIntensity: 0.3 }), 1.1, y + 0.55, 0));
          place(g, etendard(0x2f74c4, 0.5), -1.05, y + 1.0, -0.15);
        },
      ],
    },

    // Cale royale — cale de bois au bord de l'eau ; grande coque en construction ; grue et sa charge.
    m11: {
      dessus: 0xb39a72,
      sol(g, y) {
        g.add(mesh(new THREE.BoxGeometry(2.36, 0.02, 0.55), EAU(), 0, y + 0.01, 0.42));
        place(g, bateau(0xc23a30), -0.85, y + 0.02, 0.45, 0.2).scale.setScalar(0.55);
      },
      etapes: [
        (g, y) => {
          const cale = mesh(new THREE.BoxGeometry(0.62, 0.05, 1.1), mat(BOIS.ecorce), 0.15, y + 0.12, -0.05);
          cale.rotation.x = 0.18;
          g.add(cale);
          [-1, 1].forEach((s) => g.add(mesh(new THREE.BoxGeometry(0.04, 0.06, 1.1), mat(BOIS.manche), 0.15 + s * 0.2, y + 0.17, -0.05)));
          [0, 0.07, 0.14].forEach((dy, i) => place(g, buche(0.5, 0.035), -0.75, y + 0.035 + dy, -0.35 + i * 0.03));
          place(g, tonneau(), -0.95, y, -0.05);
          place(g, caisse(), -0.6, y, 0);
        },
        (g, y) => {
          const coque = bateau(0xf0e6cc);
          coque.scale.setScalar(1.7);
          place(g, coque, 0.15, y + 0.24, -0.05, Math.PI / 2);
          // Étais qui tiennent la coque sur la cale
          [-1, 1].forEach((s) => [-0.3, 0.2].forEach((z) => g.add(mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), mat(BOIS.manche), 0.15 + s * 0.2, y + 0.24, z))));
        },
        (g, y) => {
          const bois = mat(BOIS.ecorce);
          g.add(mesh(new THREE.BoxGeometry(0.07, 1.25, 0.07), bois, 0.85, y + 0.625, -0.45));
          const bras = mesh(new THREE.BoxGeometry(0.75, 0.05, 0.05), bois, 0.55, y + 1.2, -0.45);
          bras.rotation.z = 0.12;
          g.add(bras);
          g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 4), mat(0x3a2e22), 0.22, y + 0.92, -0.45));
          place(g, caisse(0.16), 0.22, y + 0.6, -0.45);
          place(g, banniere(0x2f74c4, 0.22), 0.85, y + 1.25, -0.45);
        },
      ],
    },

    // Sanctuaire des oracles — degrés de marbre ; rotonde de colonnes ; coupole dorée et flamme sacrée.
    m12: {
      dessus: 0xc8bfa9,
      sol(g, y) {
        const alea = hasard(21);
        place(g, rocher(0.16, 0x8a8478, alea), -1.0, y + 0.05, -0.45);
        place(g, rocher(0.12, 0x9a9488, alea), 1.0, y + 0.04, -0.5);
        [-0.95, 0.95].forEach((x) => place(g, ifTaille(0.32), x, y, 0.35));
      },
      etapes: [
        (g, y) => {
          [[0.68, MARBRE_OMBRE], [0.6, MARBRE]].forEach(([r, c], i) =>
            g.add(mesh(new THREE.CylinderGeometry(r, r + 0.03, 0.08, 20), mat(c), 0, y + 0.04 + i * 0.08, -0.12)));
          place(g, escalier(0.5, 4, 0.04, 0.06, MARBRE), 0, y, 0.68);
          [-0.4, 0.4].forEach((x) => place(g, flambeau(0.35), x, y, 0.62));
        },
        (g, y) => {
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            place(g, colonne(0.62, 0.045, MARBRE), Math.sin(a) * 0.47, y + 0.16, -0.12 + Math.cos(a) * 0.47);
          }
          g.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 20), mat(MARBRE), 0, y + 0.82, -0.12));
        },
        (g, y) => {
          place(g, domeDore(0.42), 0, y + 0.86, -0.12);
          // Trépied et flamme de l'oracle, sous la coupole
          [0, 1, 2].forEach((i) => {
            const a = (i / 3) * Math.PI * 2;
            const pied = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 4), ORD(), Math.sin(a) * 0.06, y + 0.31, -0.12 + Math.cos(a) * 0.06);
            pied.rotation.set(Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25);
            g.add(pied);
          });
          g.add(mesh(new THREE.CylinderGeometry(0.1, 0.05, 0.05, 10), ORD(), 0, y + 0.47, -0.12));
          g.add(mesh(new THREE.ConeGeometry(0.07, 0.18, 7), LUEUR(0xff9a2a), 0, y + 0.58, -0.12));
        },
      ],
    },
  };

  // Anneau de gradins : blocs disposés en ovale (demi-axes rx, rz), arcades sombres côté extérieur.
  function anneauArene(g, y, rx, rz, h, n, couleur) {
    const m = mat(couleur), ombre = mat(OMBRE);
    const perimetre = 2 * Math.PI * Math.sqrt((rx * rx + rz * rz) / 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const ry = Math.atan2(-Math.cos(a) * rz, -Math.sin(a) * rx); // le bloc suit la tangente de l'ovale
      const bloc = mesh(new THREE.BoxGeometry(perimetre / n + 0.01, h, 0.12), m, Math.cos(a) * rx, y + h / 2, -0.05 + Math.sin(a) * rz);
      bloc.rotation.y = ry;
      g.add(bloc);
      const arche = mesh(new THREE.BoxGeometry(0.07, h * 0.55, 0.01), ombre, Math.cos(a) * (rx + 0.062), y + h * 0.35, -0.05 + Math.sin(a) * (rz + 0.062));
      arche.rotation.y = ry;
      g.add(arche);
    }
  }

  // ---------- Fusion des maillages ----------
  // Un modèle compte des dizaines de petits morceaux : autant d'appels de dessin, et autant d'ombres.
  // Les morceaux qui ne bougent plus les uns par rapport aux autres sont fondus : un maillage par sorte de matériau,
  // la couleur de chaque morceau passant dans ses sommets.
  // exclure : objets (et leurs descendants) laissés tels quels, par exemple ceux dont le matériau change ensuite.
  const cleMateriau = (m, o) => [m.type, m.emissive && m.emissive.getHex(), m.emissiveIntensity,
    m.roughness, m.metalness, m.flatShading, m.side, o.castShadow, o.receiveShadow].join('|');

  function fusionner(racine, exclure = new Set()) {
    racine.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(racine.matrixWorld).invert();
    const lots = new Map();   // sorte de matériau → { materiau, positions, normales, couleurs, teintes, ombre, recoit }
    const fondus = [];
    const parcourir = (o) => {
      if (exclure.has(o) || !o.visible) return;
      o.children.forEach(parcourir);
      if (!o.isMesh) return;
      const mats = [].concat(o.material);
      // Textures, couleurs par sommet, transparence (l'ordre de dessin compte) : on n'y touche pas.
      if (mats.some((m) => !m || m.map || m.vertexColors || m.transparent || !m.visible)) return;
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const n = geo.attributes.position.count;
      const groupes = geo.groups.length ? geo.groups : [{ start: 0, count: n, materialIndex: 0 }];
      for (const g of groupes) {
        const m = Array.isArray(o.material) ? o.material[g.materialIndex] : o.material;
        const cle = cleMateriau(m, o);
        if (!lots.has(cle)) lots.set(cle, { materiau: m, positions: [], normales: [], couleurs: [], teintes: new Set(), ombre: o.castShadow, recoit: o.receiveShadow });
        const lot = lots.get(cle);
        const fin = Math.min(g.start + g.count, n);
        lot.positions.push(geo.attributes.position.array.subarray(g.start * 3, fin * 3));
        lot.normales.push(geo.attributes.normal.array.subarray(g.start * 3, fin * 3));
        const c = m.color || new THREE.Color(1, 1, 1);
        const couleurs = new Float32Array((fin - g.start) * 3);
        for (let i = 0; i < couleurs.length; i += 3) { couleurs[i] = c.r; couleurs[i + 1] = c.g; couleurs[i + 2] = c.b; }
        lot.couleurs.push(couleurs);
        lot.teintes.add(c.getHex());
      }
      fondus.push(o);
    };
    racine.children.forEach(parcourir);
    if (fondus.length < 2) return;

    const concat = (parts) => {
      const a = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
      let i = 0;
      for (const p of parts) { a.set(p, i); i += p.length; }
      return a;
    };
    const anciens = new Set();
    fondus.forEach((o) => {
      anciens.add(o.geometry);
      [].concat(o.material).forEach((m) => anciens.add(m));
      o.parent.remove(o);
    });
    for (const lot of lots.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(concat(lot.positions), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(concat(lot.normales), 3));
      geo.computeBoundingSphere();
      let materiau = lot.materiau;
      if (lot.teintes.size > 1) {
        geo.setAttribute('color', new THREE.BufferAttribute(concat(lot.couleurs), 3));
        materiau = lot.materiau.clone();
        materiau.color.set(0xffffff);
        materiau.vertexColors = true;
      }
      const m = new THREE.Mesh(geo, materiau);
      m.castShadow = lot.ombre;
      m.receiveShadow = lot.recoit;
      racine.add(m);
      anciens.delete(materiau);
    }
    // Les groupes vidés restent (ils ne coûtent rien à dessiner) ; géométries et matériaux remplacés sont libérés.
    anciens.forEach((x) => x.dispose());
  }

  // Matériau des parties pas encore construites
  let fantome = null;
  const matFantome = () => fantome || (fantome = new THREE.MeshStandardMaterial({
    color: 0xdfeaff, transparent: true, opacity: 0.2, depthWrite: false, emissive: 0x6080b0, emissiveIntensity: 0.3,
  }));
  const GEMME_ALLUMEE = () => mat(0xffc93c, { metalness: 0.4, roughness: 0.25, emissive: 0xffa000, emissiveIntensity: 0.8 });
  const GEMME_ETEINTE = () => mat(0x3a3128);

  // Monument posé dans la scène de la table : base à y = 0, façade vers +z, MONU.l × MONU.p au sol.
  // majEtapes(n) montre les n premières parties construites, les suivantes en fantôme.
  function monument(def) {
    const plan = MONUMENTS3D[def.id];
    const g = new THREE.Group();
    const { groupe, y, gemmes } = socleMonument(plan ? plan.dessus : 0xb9ad94);
    g.add(groupe);
    const parties = [];
    if (plan) {
      plan.sol(g, y);
      const groupes = plan.etapes.map((f) => {
        const p = new THREE.Group();
        f(p, y);
        g.add(p);
        return p;
      });
      // Chaque partie est fondue à part (son matériau bascule en fantôme), et le reste ensemble, sauf les gemmes.
      groupes.forEach((p) => fusionner(p));
      fusionner(g, new Set([...groupes, ...gemmes]));
      groupes.forEach((p) => {
        const meshes = [];
        p.traverse((o) => { if (o.isMesh) meshes.push([o, o.material]); });
        parties.push(meshes);
      });
    }
    g.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    const allumee = GEMME_ALLUMEE(), eteinte = GEMME_ETEINTE();
    g.userData.majEtapes = (n) => {
      parties.forEach((meshes, i) => meshes.forEach(([o, m]) => {
        o.material = i < n ? m : matFantome();
        o.castShadow = i < n && !m.transparent;
      }));
      gemmes.forEach((gm, i) => { gm.material = i < n ? allumee : eteinte; });
    };
    g.userData.majEtapes(0);
    return g;
  }

  // Vignette du monument achevé, pour la fenêtre de choix des monuments.
  const cacheMonuments = new Map();
  function imageMonument(def) {
    if (!dispo() || !MONUMENTS3D[def.id]) return null;
    if (!cacheMonuments.has(def.id)) {
      if (!renderer) init();
      const scene = nouvelleScene();
      const pivot = new THREE.Group();
      const m = monument(def);
      m.userData.majEtapes(3);
      pivot.add(m);
      pivot.rotation.y = -0.35;
      scene.add(pivot);
      cadrer(pivot);
      renderer.render(scene, camera);
      cacheMonuments.set(def.id, renderer.domElement.toDataURL('image/png'));
    }
    return cacheMonuments.get(def.id);
  }

  // ---------- API ----------

  // Rayon du plus grand socle (T3, marche du bas) : tous les modèles tiennent dans ce cercle.
  const RAYON_MAX = 1.25 + 3 * 0.12 + 0.04;

  function aModele(carte) {
    return dispo() && !!CONSTRUCTEURS[carte.name];
  }

  // Modèle à poser dans la scène de la table : socle + décor, base à y = 0, face tournée vers +z.
  // Les cartes sans modèle reçoivent une stèle provisoire de leur catégorie.
  function objet(carte) {
    const tier = TIER_AGE[carte.age] || 1;
    const modele = CONSTRUCTEURS[carte.name];
    const dessus = modele ? DESSUS[carte.name] || 0x7cb35b : 0x6b5a45;
    const { groupe, y } = socle(tier, dessus, carte.categorie);
    const g = new THREE.Group();
    g.add(groupe);
    (modele || stele(carte.categorie))(g, y);
    contenir(g.children.slice(1));
    g.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    return g;
  }

  // Cadre la caméra sur le modèle : il est centré dans l'image et la remplit, quelle que soit sa hauteur.
  // On vise l'axe de rotation (x = z = 0) pour que le modèle reste centré quand il tourne.
  const DIRECTION_VUE = new THREE.Vector3(0, 3.0, 4.9).normalize();
  function cadrer(pivot) {
    pivot.updateMatrixWorld(true);
    const boite = new THREE.Box3().setFromObject(pivot);
    const cy = (boite.min.y + boite.max.y) / 2;
    // Rayon du cylindre qui contient le modèle (le socle hexagonal tient dans un cercle), puis de la sphère.
    const rh = Math.max(-boite.min.x, boite.max.x, -boite.min.z, boite.max.z);
    const r = Math.hypot(rh, (boite.max.y - boite.min.y) / 2);
    const dist = (r * 0.8) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
    const position = DIRECTION_VUE.clone().multiplyScalar(dist).add(new THREE.Vector3(0, cy, 0));
    // La caméra est partagée : chaque rendu réapplique son propre cadrage.
    const appliquer = () => { camera.position.copy(position); camera.lookAt(0, cy, 0); };
    appliquer();
    return appliquer;
  }

  // Image fixe (mise en cache) pour les cartes du marché.
  function image(carte) {
    if (!aModele(carte)) return null;
    const cle = `${carte.name}|${carte.age}`;
    if (!cache.has(cle)) {
      if (!renderer) init();
      const { scene, pivot } = construire(carte);
      cadrer(pivot);
      renderer.render(scene, camera);
      cache.set(cle, renderer.domElement.toDataURL('image/png'));
    }
    return cache.get(cle);
  }

  // Modèle qui tourne lentement dans un canvas (grande carte de la fenêtre d'action).
  function animer(canvas, carte) {
    if (!aModele(carte)) return;
    if (!renderer) init();
    const { scene, pivot } = construire(carte);
    const cadrage = cadrer(pivot);
    const ctx = canvas.getContext('2d');
    canvas.width = canvas.height = TAILLE;
    let avant = null;
    const tour = (t) => {
      if (!canvas.isConnected) return;
      // Mode léger : une trentaine d'images par seconde suffisent pour un modèle qui tourne lentement.
      if (avant !== null && Table3D.estLeger() && t - avant < 30) { requestAnimationFrame(tour); return; }
      // Même vitesse de rotation quel que soit le rythme de l'écran (60 Hz, 144 Hz…).
      const k = avant === null ? 1 : Math.min(4, (t - avant) / 16.7);
      avant = t;
      pivot.rotation.y += 0.01 * k;
      cadrage();
      renderer.render(scene, camera);
      ctx.clearRect(0, 0, TAILLE, TAILLE);
      ctx.drawImage(renderer.domElement, 0, 0);
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  }

  return { aModele, image, animer, objet, fusionner, RAYON_MAX, monument, imageMonument, MONUMENT: MONU };
})();

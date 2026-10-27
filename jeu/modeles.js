// Modèles 3D lowpoly des cartes, construits en code avec Three.js.
// Chaque modèle est posé sur un socle qui indique le tier (Âge) de la carte :
//   T1 : 1 marche en bois, liseré bronze, 1 rivet
//   T2 : 2 marches en pierre, liseré argent, 2 rivets
//   T3 : 3 marches en marbre, liseré or, 3 rivets + fleurons dorés
const Modeles = (() => {
  const TAILLE = 320;
  const TIERS = {
    1: { marches: 1, matiere: 0x8a6440, lisere: 0xb8793a },
    2: { marches: 2, matiere: 0x8e9297, lisere: 0xd5dde4 },
    3: { marches: 3, matiere: 0xeae3d4, lisere: 0xe8b53c },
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

  function socle(tier, dessus) {
    const t = TIERS[tier];
    const g = new THREE.Group();
    const h = 0.14;
    let y = 0;
    let r = 1.25 + t.marches * 0.12;
    const rivetsY = h / 2;
    const rivetsZ = (r + 0.04) * Math.cos(Math.PI / 6) + 0.01;
    for (let i = 0; i < t.marches; i++) {
      g.add(mesh(hexa(r, r + 0.04, h), mat(t.matiere), 0, y + h / 2, 0));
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
  };

  const DESSUS = { 'Bûcheronnage': 0x6fa651, 'Glaisière': 0x86a752, 'Taille de roc': 0x8fa266 };

  function construire(carte) {
    const scene = nouvelleScene();
    const tier = TIER_AGE[carte.age] || 1;
    const { groupe, y } = socle(tier, DESSUS[carte.name] || 0x7cb35b);
    const pivot = new THREE.Group();
    pivot.add(groupe);
    scene.add(pivot);
    const contenu = new THREE.Scene(); // collecteur temporaire
    CONSTRUCTEURS[carte.name](contenu, y);
    [...contenu.children].forEach((o) => pivot.add(o));
    // Le dessus reste à la même hauteur quel que soit le tier : les marches s'ajoutent par-dessous.
    pivot.position.y = 0.27 - y;
    pivot.rotation.y = -0.3;
    return { scene, pivot };
  }

  // ---------- Modèle provisoire ----------

  // Pour les cartes pas encore modélisées : une stèle à la couleur de la catégorie, sur le même socle.
  const COULEUR_CAT = {
    marron: 0x7a4a26, gris: 0x7d8088, bleu: 0x2f6db5, vert: 0x2f8f4e, jaune: 0xc9971f, rouge: 0xb8372f, violet: 0x6e3fa0,
  };

  function stele(categorie) {
    return (scene, y) => {
      const couleur = COULEUR_CAT[categorie] || 0x9a8a70;
      const pierre = mat(0xd8cdb6);
      scene.add(mesh(hexa(0.42, 0.48, 0.12), pierre, 0, y + 0.06, 0));
      scene.add(mesh(hexa(0.3, 0.36, 0.95), mat(couleur), 0, y + 0.595, 0));
      scene.add(mesh(new THREE.ConeGeometry(0.36, 0.32, 6, 1, false, Math.PI / 6), mat(0xe3b341, { metalness: 0.3, roughness: 0.45 }), 0, y + 1.23, 0));
    };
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
    const { groupe, y } = socle(tier, dessus);
    const g = new THREE.Group();
    g.add(groupe);
    (modele || stele(carte.categorie))(g, y);
    g.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    return g;
  }

  // Image fixe (mise en cache) pour les cartes du marché.
  function image(carte) {
    if (!aModele(carte)) return null;
    const cle = `${carte.name}|${carte.age}`;
    if (!cache.has(cle)) {
      if (!renderer) init();
      const { scene } = construire(carte);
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
    const ctx = canvas.getContext('2d');
    canvas.width = canvas.height = TAILLE;
    const tour = () => {
      if (!canvas.isConnected) return;
      pivot.rotation.y += 0.01;
      renderer.render(scene, camera);
      ctx.clearRect(0, 0, TAILLE, TAILLE);
      ctx.drawImage(renderer.domElement, 0, 0);
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  }

  return { aModele, image, animer, objet, RAYON_MAX };
})();

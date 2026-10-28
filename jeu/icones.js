// Icônes 3D lowpoly des ressources (bois, argile, pierre, verre, papyrus), construites en code avec Three.js.
const Icones = (() => {
  const TAILLE = 512;
  let renderer = null;
  let camera = null;

  const mat = (color, opts = {}) =>
    new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, metalness: 0, ...opts });

  function mesh(geo, materiau, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, materiau);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function hasard(graine) {
    let s = graine;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  function init() {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(TAILLE, TAILLE);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    camera = new THREE.PerspectiveCamera(23, 1, 0.1, 50);
    camera.position.set(0, 1.75, 3.3);
    camera.lookAt(0, 0.32, 0);
  }

  function nouvelleScene() {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a2e24, 0.65));
    const cle = new THREE.DirectionalLight(0xfff1dc, 0.85);
    cle.position.set(2.5, 4, 3);
    cle.castShadow = true;
    cle.shadow.mapSize.set(1024, 1024);
    Object.assign(cle.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.5, far: 10 });
    cle.shadow.bias = -0.001;
    scene.add(cle);
    const contour = new THREE.DirectionalLight(0xb8d4ff, 0.35);
    contour.position.set(-3, 2, -3);
    scene.add(contour);
    // Pas de sol : l'icône flotte sur fond transparent, sans ombre portée.
    return scene;
  }

  // ---------- Bois : trois bûches empilées et une pousse ----------

  function buche(longueur, rayon, alea) {
    const g = new THREE.Group();
    const ecorce = mat(alea() < 0.5 ? 0x6b4423 : 0x5e3b1e);
    const coeur = mat(0xe2b77a);
    const corps = mesh(new THREE.CylinderGeometry(rayon, rayon * 1.04, longueur, 8), [ecorce, coeur, coeur]);
    g.add(corps);
    // Cernes sur les deux extrémités
    [1, -1].forEach((sens) => {
      [0.62, 0.3].forEach((f, i) => {
        const cerne = mesh(new THREE.CylinderGeometry(rayon * f, rayon * f, 0.006, 8), mat(i ? 0xb98a52 : 0xcf9f63), 0, sens * (longueur / 2 + 0.003 + i * 0.002), 0);
        g.add(cerne);
      });
    });
    g.rotation.z = Math.PI / 2;
    return g;
  }

  function bois() {
    const alea = hasard(3);
    const g = new THREE.Group();
    [[-0.2, 0.17], [0.2, 0.17], [0, 0.48]].forEach(([z, y], i) => {
      const b = buche(1.05 - i * 0.08, 0.17, alea);
      b.position.set(i === 2 ? 0.05 : 0, y, z);
      b.rotation.y = i === 2 ? 0.12 : 0;
      g.add(b);
    });
    // Petite pousse sur la bûche du dessus
    const tige = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 5), mat(0x5a7a2a), -0.18, 0.7, 0);
    tige.rotation.z = 0.25;
    g.add(tige);
    [[-0.25, 0.78, 0.6], [-0.12, 0.79, -0.7]].forEach(([x, y, r]) => {
      const feuille = mesh(new THREE.ConeGeometry(0.06, 0.18, 4), mat(0x6fb04a), x, y, 0);
      feuille.rotation.z = r;
      feuille.scale.z = 0.35;
      g.add(feuille);
    });
    return g;
  }

  // ---------- Argile : deux briques de terre cuite et une motte humide ----------

  function brique(couleur) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.86, 0.3, 0.42), mat(couleur)));
    // Trous sur le dessus
    [-0.24, 0, 0.24].forEach((x) => {
      g.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.01, 8), mat(0x7a3418), x, 0.151, 0));
    });
    return g;
  }

  function argile() {
    const g = new THREE.Group();
    const b1 = brique(0xc8693a);
    b1.position.set(0.05, 0.15, 0.05);
    g.add(b1);
    const b2 = brique(0xd47b4a);
    b2.position.set(-0.02, 0.45, -0.02);
    b2.rotation.y = 0.45;
    g.add(b2);
    // Motte d'argile humide
    const motte = mesh(new THREE.DodecahedronGeometry(0.2, 0), mat(0x9c4a26, { roughness: 0.45 }), 0.42, 0.11, 0.38);
    motte.scale.set(1.15, 0.6, 1);
    g.add(motte);
    return g;
  }

  // ---------- Pierre : bloc taillé et rocher brut ----------

  function rocher(rayon, couleur, alea) {
    const geo = new THREE.IcosahedronGeometry(rayon, 0);
    const p = geo.attributes.position;
    const decalages = new Map();
    for (let i = 0; i < p.count; i++) {
      const cle = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!decalages.has(cle)) decalages.set(cle, 0.82 + alea() * 0.3);
      const f = decalages.get(cle);
      p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.8, p.getZ(i) * f);
    }
    geo.computeVertexNormals();
    return mesh(geo, mat(couleur));
  }

  function pierre() {
    const alea = hasard(17);
    const g = new THREE.Group();
    // Bloc taillé avec un chanfrein clair sur le dessus
    const bloc = new THREE.Group();
    bloc.add(mesh(new THREE.BoxGeometry(0.62, 0.46, 0.52), mat(0x7d8288), 0, 0.23, 0));
    bloc.add(mesh(new THREE.BoxGeometry(0.56, 0.03, 0.46), mat(0x9ea3a8), 0, 0.47, 0));
    bloc.position.set(-0.2, 0, 0);
    bloc.rotation.y = 0.35;
    g.add(bloc);
    const r = rocher(0.3, 0x676d74, alea);
    r.position.set(0.33, 0.2, 0.12);
    g.add(r);
    [[0.12, 0.3, 0.07], [0.5, -0.25, 0.06], [-0.45, 0.35, 0.05]].forEach(([x, z, t]) => {
      const c = mesh(new THREE.TetrahedronGeometry(t), mat(0x8e9398), x, t * 0.6, z);
      c.rotation.set(alea() * 3, alea() * 3, 0);
      g.add(c);
    });
    return g;
  }

  // ---------- Verre : fiole et éclats de cristal ----------

  function verre() {
    const g = new THREE.Group();
    const vitre = new THREE.MeshPhysicalMaterial({
      color: 0x7fd8ea, flatShading: true, transparent: true, opacity: 0.5,
      roughness: 0.05, metalness: 0, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false,
    });
    const profil = [
      [0.0, 0.0], [0.26, 0.02], [0.34, 0.14], [0.33, 0.32], [0.22, 0.46], [0.1, 0.54], [0.09, 0.72], [0.12, 0.76],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const fiole = new THREE.Mesh(new THREE.LatheGeometry(profil, 8), vitre);
    fiole.renderOrder = 2;
    g.add(fiole);
    // Liquide bleuté à l'intérieur
    const liquide = mesh(new THREE.CylinderGeometry(0.29, 0.24, 0.2, 8), mat(0x2f9fc0, { roughness: 0.2, emissive: 0x0a3a4a, emissiveIntensity: 0.4 }), 0, 0.12, 0);
    liquide.castShadow = false;
    g.add(liquide);
    g.add(mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.12, 6), mat(0x9a6b3c), 0, 0.8, 0));
    // Cristaux
    const cristal = new THREE.MeshStandardMaterial({ color: 0x9fe6f2, flatShading: true, transparent: true, opacity: 0.75, roughness: 0.1, emissive: 0x1a5a6a, emissiveIntensity: 0.3 });
    [[0.48, 0.12, 0.15, 0.2, 0.3], [0.38, 0.08, -0.22, 0.13, -0.4]].forEach(([x, y, z, t, r]) => {
      const c = mesh(new THREE.OctahedronGeometry(t, 0), cristal, x, y, z);
      c.scale.y = 1.7;
      c.rotation.z = r;
      g.add(c);
    });
    g.position.x = -0.1;
    return g;
  }

  // ---------- Papyrus : parchemin dressé face à nous, texte bien visible, plume d'encre ----------
  // Debout plutôt qu'à plat : vu de face, il se reconnaît même en tout petit.

  function papyrus() {
    const g = new THREE.Group();
    const feuille = mat(0xecd59c);
    const rouleau = mat(0xd4b26a);
    const bois = mat(0x6b4423);

    // Feuille et ses deux rouleaux
    g.add(mesh(new THREE.BoxGeometry(0.62, 0.66, 0.02), feuille, 0, 0.5, 0));
    [0.84, 0.16].forEach((y) => {
      const r = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.74, 10), rouleau, 0, y, 0.01);
      r.rotation.z = Math.PI / 2;
      g.add(r);
      [-1, 1].forEach((s) => g.add(mesh(new THREE.SphereGeometry(0.055, 8, 6), bois, s * 0.41, y, 0.01)));
    });

    // Lignes d'écriture, épaisses et sombres pour être lisibles en petit
    const encre = mat(0x4a3220);
    [0.7, 0.6, 0.5, 0.4, 0.3].forEach((y, i) => {
      const l = [0.46, 0.4, 0.46, 0.34, 0.22][i];
      g.add(mesh(new THREE.BoxGeometry(l, 0.035, 0.01), encre, -0.24 + l / 2, y, 0.015));
    });
    // Sceau de cire rouge
    const sceau = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 10), mat(0xb8372f, { roughness: 0.4 }), 0.17, 0.3, 0.02);
    sceau.rotation.x = Math.PI / 2;
    g.add(sceau);

    // Plume sombre posée en travers, qui contraste avec le parchemin
    const plume = new THREE.Group();
    const barbe = mesh(new THREE.ConeGeometry(0.075, 0.5, 4), mat(0x2f3a55), 0, 0.25, 0);
    barbe.scale.z = 0.35;
    plume.add(barbe);
    plume.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.62, 4), mat(0xe8e2d0), 0, 0.2, 0.01));
    plume.position.set(0.3, 0.32, 0.1);
    plume.rotation.z = -0.55;
    g.add(plume);
    return g;
  }

  // ---------- Or : pile de pièces et une pièce posée debout ----------

  function piece(metal) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.07, 12), metal));
    // Relief de la face : anneau et disque central
    const relief = mat(0xf6d06a, { metalness: 0.35, roughness: 0.3, emissive: 0x6a4800, emissiveIntensity: 0.25 });
    g.add(mesh(new THREE.TorusGeometry(0.2, 0.014, 4, 12), relief, 0, 0.036, 0));
    g.children[1].rotation.x = Math.PI / 2;
    g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 6), relief, 0, 0.04, 0));
    return g;
  }

  function or() {
    const alea = hasard(5);
    const metal = mat(0xe3b341, { metalness: 0.35, roughness: 0.35, emissive: 0x5a3a00, emissiveIntensity: 0.25 });
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const p = piece(metal);
      p.position.set((alea() - 0.5) * 0.05, 0.035 + i * 0.072, (alea() - 0.5) * 0.05);
      p.rotation.y = alea() * Math.PI;
      g.add(p);
    }
    // Pièce debout appuyée contre la pile
    const debout = piece(metal);
    debout.position.set(0.36, 0.25, 0.12);
    debout.rotation.set(Math.PI / 2 - 0.25, 0, 0.35);
    g.add(debout);
    // Pièce à plat devant
    const plat = piece(metal);
    plat.position.set(-0.3, 0.035, 0.3);
    g.add(plat);
    return g;
  }

  // Forme 2D extrudée, centrée sur son épaisseur.
  function extrusion(forme, ep, biseau = 0.012) {
    const geo = new THREE.ExtrudeGeometry(forme, {
      depth: ep, bevelEnabled: biseau > 0, bevelThickness: biseau, bevelSize: biseau, bevelSegments: 1, curveSegments: 8,
    });
    geo.translate(0, 0, -ep / 2);
    return geo;
  }

  const metalOr = () => mat(0xe6b43c, { metalness: 0.35, roughness: 0.32, emissive: 0x5a3a00, emissiveIntensity: 0.25 });
  const acier = () => mat(0xc9d0d8, { metalness: 0.45, roughness: 0.3 });

  // ---------- Points de victoire : couronne de laurier dorée nouée d'un ruban rouge ----------
  // Le centre reste vide pour y inscrire le nombre de points.

  function pv() {
    const g = new THREE.Group();
    const feuilles = [metalOr(), mat(0xc8922a, { metalness: 0.35, roughness: 0.35, emissive: 0x4a2c00, emissiveIntensity: 0.25 })];
    const R = 0.36;
    const cy = 0.46;
    const a0 = -Math.PI / 2 + 0.3;
    const a1 = Math.PI / 3;

    // Une branche à droite, la même en miroir à gauche
    [1, -1].forEach((sens) => {
      const branche = new THREE.Group();
      const tige = mesh(new THREE.TorusGeometry(R, 0.014, 4, 20, a1 - a0), feuilles[1], 0, cy, 0);
      tige.rotation.z = a0;
      branche.add(tige);
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i + 0.5) * ((a1 - a0) / n);
        // Une feuille vers l'extérieur, une vers l'intérieur, penchées dans le sens de la pousse
        [[0.075, -0.55], [-0.045, 0.6]].forEach(([decal, penche], k) => {
          const taille = 1 - i * 0.04;
          const f = mesh(new THREE.OctahedronGeometry(0.07 * taille, 0), feuilles[(i + k) % 2]);
          f.scale.set(0.6, 1.75, 0.3);
          f.position.set(Math.cos(a) * (R + decal), cy + Math.sin(a) * (R + decal), k ? 0.01 : -0.01);
          f.rotation.z = a + penche;
          branche.add(f);
        });
      }
      // Feuille de bout de branche
      const bout = mesh(new THREE.OctahedronGeometry(0.065, 0), feuilles[0], Math.cos(a1) * R, cy + Math.sin(a1) * R + 0.04, 0);
      bout.scale.set(0.6, 1.75, 0.3);
      bout.rotation.z = a1 - 0.2;
      branche.add(bout);
      branche.scale.x = sens;
      g.add(branche);
    });

    // Ruban rouge noué en bas
    const rouge = mat(0xc0392f, { roughness: 0.5 });
    const yb = cy - R;
    g.add(mesh(new THREE.DodecahedronGeometry(0.055, 0), rouge, 0, yb, 0.04));
    [-1, 1].forEach((s) => {
      const boucle = mesh(new THREE.TorusGeometry(0.06, 0.024, 4, 8), rouge, s * 0.075, yb + 0.01, 0.03);
      boucle.scale.set(1.2, 0.75, 0.6);
      g.add(boucle);
      const pan = mesh(new THREE.BoxGeometry(0.06, 0.2, 0.02), rouge, s * 0.06, yb - 0.11, 0.03);
      pan.rotation.z = s * 0.35;
      g.add(pan);
    });
    return g;
  }

  // ---------- Guerre : écu rouge à chevron d'or, épée et hache croisées derrière ----------

  function epee() {
    const g = new THREE.Group();
    const lame = acier();
    g.add(mesh(new THREE.BoxGeometry(0.065, 0.66, 0.018), lame, 0, 0.33, 0));
    const pointe = mesh(new THREE.ConeGeometry(0.046, 0.12, 4), lame, 0, 0.72, 0);
    pointe.rotation.y = Math.PI / 4;
    pointe.scale.z = 0.3;
    g.add(pointe);
    g.add(mesh(new THREE.BoxGeometry(0.26, 0.045, 0.05), metalOr(), 0, 0, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 6), mat(0x5a3418), 0, -0.1, 0));
    g.add(mesh(new THREE.DodecahedronGeometry(0.04, 0), metalOr(), 0, -0.2, 0));
    return g;
  }

  function hache() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.95, 6), mat(0x6b4423), 0, 0.2, 0));
    const fer = new THREE.Shape();
    fer.moveTo(0.02, 0.06);
    fer.quadraticCurveTo(0.12, 0.08, 0.2, 0.17);
    fer.quadraticCurveTo(0.27, 0, 0.2, -0.17);
    fer.quadraticCurveTo(0.12, -0.08, 0.02, -0.06);
    fer.closePath();
    g.add(mesh(extrusion(fer, 0.03, 0.008), acier(), 0, 0.56, 0));
    return g;
  }

  function guerre() {
    const g = new THREE.Group();
    const cy = 0.47;

    // Armes croisées derrière l'écu : garde de l'épée et fer de la hache dépassent en haut
    const e = epee();
    e.position.set(-0.37, cy + 0.42, -0.1);
    e.rotation.z = -2.56;
    g.add(e);
    const h = hache();
    h.position.set(0.05, cy - 0.04, -0.12);
    h.rotation.z = -0.58;
    g.add(h);

    // Écu : bordure d'acier, champ rouge, chevron d'or
    const ecu = (k) => {
      const s = new THREE.Shape();
      s.moveTo(-0.32 * k, 0.33 * k);
      s.lineTo(0.32 * k, 0.33 * k);
      s.lineTo(0.32 * k, 0.02 * k);
      s.quadraticCurveTo(0.3 * k, -0.26 * k, 0, -0.42 * k);
      s.quadraticCurveTo(-0.3 * k, -0.26 * k, -0.32 * k, 0.02 * k);
      s.closePath();
      return s;
    };
    g.add(mesh(extrusion(ecu(1.1), 0.06), acier(), 0, cy, 0));
    g.add(mesh(extrusion(ecu(1), 0.06), mat(0xb8372f, { roughness: 0.6 }), 0, cy, 0.03));
    const chevron = new THREE.Shape();
    chevron.moveTo(-0.29, -0.16);
    chevron.lineTo(0, 0.12);
    chevron.lineTo(0.29, -0.16);
    chevron.lineTo(0.29, -0.02);
    chevron.lineTo(0, 0.26);
    chevron.lineTo(-0.29, -0.02);
    chevron.closePath();
    g.add(mesh(extrusion(chevron, 0.02, 0.006), metalOr(), 0, cy - 0.04, 0.075));
    // Rivets dans les coins
    [[-0.25, 0.27], [0.25, 0.27], [0, -0.3]].forEach(([x, y]) => {
      g.add(mesh(new THREE.SphereGeometry(0.028, 6, 4), metalOr(), x, cy + y, 0.07));
    });
    return g;
  }

  // ---------- Sciences ----------

  // Astre : soleil rayonnant entouré d'une orbite et de sa planète
  function sci_astre() {
    const g = new THREE.Group();
    const cy = 0.46;
    const soleil = mat(0xffc23a, { emissive: 0xd96a00, emissiveIntensity: 0.45, roughness: 0.4 });
    g.add(mesh(new THREE.IcosahedronGeometry(0.17, 0), soleil, 0, cy, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const long = i % 2 ? 0.1 : 0.15;
      const r = 0.23 + long / 2;
      const rayon = mesh(new THREE.ConeGeometry(0.045, long, 4), soleil, Math.cos(a) * r, cy + Math.sin(a) * r, 0);
      rayon.rotation.z = a - Math.PI / 2;
      rayon.scale.z = 0.5;
      g.add(rayon);
    }
    const orbite = new THREE.Group();
    orbite.add(mesh(new THREE.TorusGeometry(0.45, 0.012, 4, 36), mat(0x9fb8d8, { metalness: 0.3, roughness: 0.4 })));
    orbite.add(mesh(new THREE.IcosahedronGeometry(0.07, 0), mat(0x3f7fd0, { roughness: 0.5 }), 0.45, 0, 0));
    orbite.position.y = cy;
    orbite.rotation.set(1.25, 0, 0.35);
    g.add(orbite);
    return g;
  }

  // Fiole : ballon conique au liquide vert qui bouillonne
  function sci_fiole() {
    const g = new THREE.Group();
    const vitre = new THREE.MeshPhysicalMaterial({
      color: 0xd8f4ee, flatShading: true, transparent: true, opacity: 0.45,
      roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false,
    });
    const profil = [[0, 0], [0.31, 0], [0.34, 0.04], [0.12, 0.5], [0.1, 0.53], [0.1, 0.68], [0.135, 0.71]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const ballon = new THREE.Mesh(new THREE.LatheGeometry(profil, 8), vitre);
    ballon.renderOrder = 2;
    g.add(ballon);
    const liquideMat = mat(0x5fd068, { emissive: 0x1f7a2a, emissiveIntensity: 0.45, roughness: 0.25 });
    const liquide = [[0, 0.02], [0.3, 0.02], [0.32, 0.05], [0.22, 0.28], [0, 0.28]].map(([x, y]) => new THREE.Vector2(x, y));
    g.add(new THREE.Mesh(new THREE.LatheGeometry(liquide, 8), liquideMat));
    // Bulles qui s'échappent du goulot
    const bulle = mat(0x8fe89a, { emissive: 0x2a8a3a, emissiveIntensity: 0.4, roughness: 0.2, transparent: true, opacity: 0.9 });
    [[0.02, 0.8, 0.045], [-0.07, 0.9, 0.06], [0.06, 1.02, 0.075]].forEach(([x, y, r]) => {
      g.add(mesh(new THREE.IcosahedronGeometry(r, 0), bulle, x, y, 0));
    });
    [[0.08, 0.12], [-0.1, 0.18], [0.02, 0.22]].forEach(([x, y]) => {
      g.add(mesh(new THREE.IcosahedronGeometry(0.03, 0), mat(0xc8f7cf, { emissive: 0x3a9a4a, emissiveIntensity: 0.3 }), x, y, 0.15));
    });
    return g;
  }

  // Engrenage : deux roues dentées qui s'emboîtent
  function roue(rExt, rInt, dents, rTrou) {
    const s = new THREE.Shape();
    const pas = (Math.PI * 2) / dents;
    for (let i = 0; i < dents; i++) {
      [[0, rInt], [0.18, rExt], [0.5, rExt], [0.68, rInt]].forEach(([f, r], k) => {
        const a = (i + f) * pas;
        if (i === 0 && k === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      });
    }
    s.closePath();
    const trou = new THREE.Path();
    trou.absarc(0, 0, rTrou, 0, Math.PI * 2, true);
    s.holes.push(trou);
    return s;
  }

  function sci_engrenage() {
    const g = new THREE.Group();
    const bronze = mat(0xc98a3a, { metalness: 0.4, roughness: 0.35, emissive: 0x3a1e00, emissiveIntensity: 0.2 });
    const grande = mesh(extrusion(roue(0.36, 0.28, 10, 0.09), 0.1), bronze, -0.1, 0.5, 0);
    g.add(grande);
    const petite = mesh(extrusion(roue(0.21, 0.15, 7, 0.05), 0.1), acier(), 0.33, 0.2, 0.06);
    petite.rotation.z = 0.2;
    g.add(petite);
    // Axes au centre des roues
    [[-0.1, 0.5, 0, 0.06, acier()], [0.33, 0.2, 0.06, 0.035, bronze]].forEach(([x, y, z, r, m]) => {
      const axe = mesh(new THREE.CylinderGeometry(r, r, 0.17, 6), m, x, y, z);
      axe.rotation.x = Math.PI / 2;
      g.add(axe);
    });
    return g;
  }

  // Compas : compas à pointes ouvert devant une équerre
  function sci_compas() {
    const g = new THREE.Group();
    // Équerre en bois derrière
    const eq = new THREE.Shape();
    eq.moveTo(-0.42, 0.05); eq.lineTo(0.3, 0.05); eq.lineTo(-0.42, 0.72); eq.closePath();
    const creux = new THREE.Path();
    creux.moveTo(-0.33, 0.13); creux.lineTo(-0.33, 0.5); creux.lineTo(0.07, 0.13); creux.closePath();
    eq.holes.push(creux);
    g.add(mesh(extrusion(eq, 0.03, 0.006), mat(0xd9b27a), 0, 0, -0.12));

    // Compas
    const charniere = new THREE.Vector3(0.08, 0.86, 0.04);
    const ouverture = 0.36;
    const longueur = 0.78;
    [-1, 1].forEach((s) => {
      const branche = new THREE.Group();
      branche.add(mesh(new THREE.BoxGeometry(0.05, longueur - 0.1, 0.03), acier(), 0, -(longueur - 0.1) / 2, 0));
      const pointe = mesh(new THREE.ConeGeometry(0.025, 0.12, 4), s < 0 ? acier() : mat(0x2f3a55), 0, -longueur + 0.04, 0);
      pointe.rotation.x = Math.PI;
      branche.add(pointe);
      branche.position.copy(charniere);
      branche.rotation.z = s * ouverture / 2;
      g.add(branche);
    });
    const tete = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), metalOr(), charniere.x, charniere.y, charniere.z);
    tete.rotation.x = Math.PI / 2;
    g.add(tete);
    g.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.12, 6), metalOr(), charniere.x, charniere.y + 0.09, charniere.z));
    return g;
  }

  // Parchemin (savoir écrit) : grand livre ouvert, distinct du papyrus-ressource
  function sci_parchemin() {
    const g = new THREE.Group();
    const livre = new THREE.Group();
    const cuir = mat(0x7a2e2a, { roughness: 0.7 });
    const page = mat(0xf3e6c4);
    const encre = mat(0x4a3220);
    [-1, 1].forEach((s) => {
      const moitie = new THREE.Group();
      moitie.add(mesh(new THREE.BoxGeometry(0.46, 0.03, 0.6), cuir, s * 0.24, -0.02, 0));
      moitie.add(mesh(new THREE.BoxGeometry(0.42, 0.05, 0.55), page, s * 0.22, 0.02, 0));
      [-0.17, -0.08, 0.01, 0.1, 0.19].forEach((z, i) => {
        const l = i === 4 ? 0.18 : 0.3;
        moitie.add(mesh(new THREE.BoxGeometry(l, 0.006, 0.028), encre, s * (0.06 + l / 2), 0.047, z));
      });
      moitie.rotation.z = -s * 0.12;
      livre.add(moitie);
    });
    // Signet rouge
    livre.add(mesh(new THREE.BoxGeometry(0.05, 0.01, 0.28), mat(0xc0392f), 0.02, 0.05, 0.38));
    livre.rotation.x = 0.95;
    livre.position.y = 0.42;
    g.add(livre);
    return g;
  }

  // Balance : fléau doré et deux plateaux suspendus
  function sci_balance() {
    const g = new THREE.Group();
    const laiton = metalOr();
    const sombre = mat(0x6b4423);
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.07, 8), sombre, 0, 0.035, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.78, 6), laiton, 0, 0.45, 0));
    g.add(mesh(new THREE.DodecahedronGeometry(0.055, 0), laiton, 0, 0.87, 0));
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.04, 0.04), laiton, 0, 0.8, 0));
    [-1, 1].forEach((s) => {
      const x = s * 0.42;
      // Deux fils en V et le plateau
      [-1, 1].forEach((c) => {
        const fil = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.36, 4), laiton, x + c * 0.07, 0.62, 0);
        fil.rotation.z = c * 0.4;
        g.add(fil);
      });
      g.add(mesh(new THREE.CylinderGeometry(0.17, 0.09, 0.05, 10), laiton, x, 0.44, 0));
    });
    return g;
  }

  // ---------- Effets ----------

  // Rejouer : deux flèches courbes qui se poursuivent en cercle
  function rejouer() {
    const g = new THREE.Group();
    const bleu = mat(0x3a8fd0, { roughness: 0.45, emissive: 0x0a2a4a, emissiveIntensity: 0.3 });
    const R = 0.3;
    const cy = 0.46;
    const arc = Math.PI * 0.72;
    [0.18, Math.PI + 0.18].forEach((a0) => {
      const corps = mesh(new THREE.TorusGeometry(R, 0.055, 6, 18, arc), bleu, 0, cy, 0);
      corps.rotation.z = a0;
      g.add(corps);
      // Pointe dans le sens de rotation, au bout de l'arc
      const a = a0 + arc;
      const pointe = mesh(new THREE.ConeGeometry(0.13, 0.22, 4), bleu, Math.cos(a) * R, cy + Math.sin(a) * R, 0);
      pointe.rotation.z = a;
      pointe.scale.z = 0.5;
      g.add(pointe);
    });
    return g;
  }

  // Découverte : loupe à cerclage d'or et manche de bois
  function loupe() {
    const g = new THREE.Group();
    const cx = -0.09;
    const cy = 0.56;
    const R = 0.24;
    g.add(mesh(new THREE.TorusGeometry(R, 0.045, 6, 20), metalOr(), cx, cy, 0));
    const vitre = mat(0xbfe6f5, { transparent: true, opacity: 0.55, roughness: 0.1, emissive: 0x1a4a5a, emissiveIntensity: 0.2 });
    const lentille = mesh(new THREE.CylinderGeometry(R, R, 0.03, 20), vitre, cx, cy, 0);
    lentille.rotation.x = Math.PI / 2;
    g.add(lentille);
    const reflet = mesh(new THREE.BoxGeometry(0.05, 0.16, 0.01), mat(0xffffff, { transparent: true, opacity: 0.7 }), cx - 0.09, cy + 0.06, 0.03);
    reflet.rotation.z = -0.6;
    g.add(reflet);
    // Manche en diagonale vers le bas à droite, avec sa virole
    const dir = [Math.SQRT1_2, -Math.SQRT1_2];
    const placer = (m, d) => { m.position.set(cx + dir[0] * d, cy + dir[1] * d, 0); m.rotation.z = Math.PI / 4; g.add(m); };
    placer(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 8), metalOr()), R + 0.08);
    placer(mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.36, 8), mat(0x6b4423)), R + 0.3);
    return g;
  }

  const CONSTRUCTEURS = {
    or, bois, argile, pierre, verre, papyrus, pv, guerre,
    sci_astre, sci_fiole, sci_engrenage, sci_compas, sci_parchemin, sci_balance,
    rejouer, loupe,
  };
  // rotation de départ ; -0.4 par défaut
  const ORIENTATION = {
    papyrus: -0.2, pv: -0.15, guerre: -0.25, rejouer: -0.15, loupe: -0.2,
    sci_astre: -0.2, sci_fiole: -0.3, sci_engrenage: -0.3, sci_compas: -0.25, sci_parchemin: -0.15, sci_balance: -0.2,
  };

  function construire(res) {
    const scene = nouvelleScene();
    const pivot = new THREE.Group();
    pivot.add(CONSTRUCTEURS[res]());
    pivot.rotation.y = ORIENTATION[res] ?? -0.4;
    scene.add(pivot);
    return { scene, pivot };
  }

  // ---------- API ----------

  const cache = new Map();

  // Image fixe (PNG transparent) d'une ressource.
  function image(res) {
    if (!cache.has(res)) {
      if (!renderer) init();
      const { scene } = construire(res);
      renderer.render(scene, camera);
      cache.set(res, renderer.domElement.toDataURL('image/png'));
    }
    return cache.get(res);
  }

  // Icône qui tourne lentement dans un canvas.
  function animer(canvas, res, options = { tourne: true }) {
    if (!renderer) init();
    const { scene, pivot } = construire(res);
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
      if (options.tourne) pivot.rotation.y += 0.008 * k;
      renderer.render(scene, camera);
      ctx.clearRect(0, 0, TAILLE, TAILLE);
      ctx.drawImage(renderer.domElement, 0, 0);
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  }

  // Versions recadrées au plus près du modèle, prêtes à dessiner en petit (cartes, bandeaux).
  const rognees = {};

  function rogner(res) {
    return new Promise((ok) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas');
        c.width = c.height = TAILLE;
        const ctx = c.getContext('2d');
        ctx.drawImage(im, 0, 0);
        const { data } = ctx.getImageData(0, 0, TAILLE, TAILLE);
        let x0 = TAILLE, y0 = TAILLE, x1 = 0, y1 = 0;
        for (let y = 0; y < TAILLE; y++) {
          for (let x = 0; x < TAILLE; x++) {
            if (data[(y * TAILLE + x) * 4 + 3] > 40) {
              if (x < x0) x0 = x; if (x > x1) x1 = x;
              if (y < y0) y0 = y; if (y > y1) y1 = y;
            }
          }
        }
        const cote = Math.ceil(Math.max(x1 - x0, y1 - y0) * 1.04);
        const sortie = document.createElement('canvas');
        sortie.width = sortie.height = cote;
        sortie.getContext('2d').drawImage(c, x0, y0, x1 - x0, y1 - y0,
          (cote - (x1 - x0)) / 2, (cote - (y1 - y0)) / 2, x1 - x0, y1 - y0);
        rognees[res] = { canvas: sortie, url: sortie.toDataURL('image/png') };
        ok();
      };
      im.src = image(res);
    });
  }

  const charger = () => Promise.all(Object.keys(CONSTRUCTEURS).map(rogner));

  // Modèle 3D seul (nouvel objet à chaque appel), dans son orientation d'icône, pour le poser dans une autre scène.
  function objet(res) {
    const pivot = new THREE.Group();
    pivot.add(CONSTRUCTEURS[res]());
    pivot.rotation.y = ORIENTATION[res] ?? -0.4;
    return pivot;
  }

  return { image, animer, objet, charger, rognee: (res) => rognees[res], RESSOURCES: Object.keys(CONSTRUCTEURS) };
})();

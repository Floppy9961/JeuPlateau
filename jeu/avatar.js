// L'adversaire en casque, vu d'ici : sa tête, ses manettes et leur laser, les cartes qu'il tient (ou qui retournent
// à leur place en glissant quand il les lâche) et le bâtiment qu'il a sorti pour le regarder de près.
// vr.js envoie tout cela une quinzaine de fois par seconde (message « vr »), en positions de la scène, les mêmes
// des deux côtés de la table ; on glisse en douceur d'une pose reçue à la suivante.
// Une carte de la table qu'il a en main est cachée ici le temps qu'il la tient, comme chez lui ; s'il la joue,
// elle part de sa main vers la cité, le monument ou le trésor.
const Avatar = (() => {
  if (typeof THREE === 'undefined') return { recevoir() {} };

  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const SILENCE = 2500;   // plus rien reçu depuis 2,5 s (casque retiré, liaison coupée) : l'avatar disparaît
  const LISSAGE = 70;     // ms : temps de rattrapage d'une pose reçue
  const NEUTRE = '#e9dcc0';

  let T = null;
  let racine = null;      // tout l'avatar, dans la scène de la table
  let recu = null;        // dernier message
  let heure = 0;          // quand il est arrivé
  let corps = null;
  const mains = [];
  const cartes = new Map();   // cle → { e, info, mesh, cible }
  let modele = null;          // { cle, pivot, cible }
  let teinte = null;          // couleur et nom affichés

  // ---------- Poses reçues ----------

  const pose = () => ({ pos: V(), quat: new THREE.Quaternion(), echelle: 1 });
  function lirePose(p, sortie = pose()) {
    sortie.pos.set(p[0], p[1], p[2]);
    sortie.quat.set(p[3], p[4], p[5], p[6]).normalize();
    sortie.echelle = p[7] ?? 1;
    return sortie;
  }
  // Rattrape la pose voulue ; d'un coup la première fois.
  function suivre(o, c, k, premiere) {
    if (premiere) {
      o.position.copy(c.pos);
      o.quaternion.copy(c.quat);
      o.scale.setScalar(c.echelle);
      return;
    }
    o.position.lerp(c.pos, k);
    o.quaternion.slerp(c.quat, k);
    o.scale.setScalar(o.scale.x + (c.echelle - o.scale.x) * k);
  }

  // ---------- Le joueur : tête coiffée du casque, buste, nom ----------

  function creerCorps() {
    const etoffe = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.9 });
    const peau = new THREE.MeshStandardMaterial({ color: 0xd6b08a, roughness: 0.75 });
    const sombre = new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.35, metalness: 0.2 });
    const vive = new THREE.MeshStandardMaterial({ color: 0xc9971f, roughness: 0.5, emissive: 0x000000 });

    // La tête suit le casque en tout ; vers -z, là où elle regarde.
    const tete = new THREE.Group();
    const crane = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 18), peau);
    crane.scale.set(0.92, 1.08, 1);
    const visiere = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 0.85), sombre);
    visiere.position.set(0, 0.12, -0.72);
    const bandeau = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.04), vive);
    bandeau.position.set(0, 0.12, -1.16);
    const sangle = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.09, 8, 32), vive);
    sangle.rotation.x = Math.PI / 2;
    sangle.position.y = 0.12;
    const dessus = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.07, 8, 24, Math.PI), sombre);
    dessus.rotation.y = Math.PI / 2;
    dessus.position.y = 0.12;
    tete.add(crane, visiere, bandeau, sangle, dessus);

    // Le buste ne prend que le cap de la tête : il reste droit quand elle se penche.
    const buste = new THREE.Group();
    const cou = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.9, 14), peau);
    cou.position.y = -1.25;
    const epaules = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), etoffe);
    epaules.scale.set(2.1, 0.75, 1.05);
    epaules.position.y = -2.0;
    const tronc = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.45, 4.4, 24), etoffe);
    tronc.scale.z = 0.6;
    tronc.position.y = -4.1;
    buste.add(cou, epaules, tronc);

    const nom = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    nom.scale.set(3.2, 0.8, 1);

    [tete, buste].forEach((g) => g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false; }));
    racine.add(tete, buste, nom);
    return { tete, buste, nom, etoffe, vive, cible: pose(), vu: false };
  }

  function dessinerNom(texte, couleur) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.font = '600 56px system-ui, "Segoe UI", sans-serif';
    const l = Math.min(500, ctx.measureText(texte).width + 56);
    ctx.fillStyle = 'rgba(27, 18, 10, 0.78)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect((512 - l) / 2, 22, l, 84, 42); else ctx.rect((512 - l) / 2, 22, l, 84);
    ctx.fill();
    ctx.fillStyle = couleur;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texte, 256, 66, 460);
    const m = corps.nom.material;
    if (m.map) m.map.dispose();
    m.map = new THREE.CanvasTexture(cv);
    m.needsUpdate = true;
    corps.nom.visible = !!texte;
  }

  // Couleur et nom du joueur (ceux de son curseur) : la sangle, le bandeau, les manettes, le laser.
  function teinter() {
    const a = Curseurs.adversaire();
    const couleur = a.couleur || NEUTRE;
    const cle = couleur + '|' + (a.nom || '');
    if (teinte === cle) return;
    teinte = cle;
    const c = new THREE.Color(couleur);
    corps.vive.color.copy(c);
    corps.vive.emissive.copy(c).multiplyScalar(0.15);
    corps.etoffe.color.copy(c).lerp(new THREE.Color(0x5a4c3e), 0.55);
    mains.forEach((m) => {
      m.anneau.color.copy(c);
      m.anneau.emissive.copy(c).multiplyScalar(0.25);
      m.matLaser.color.copy(c);
      m.matPoint.color.copy(c);
    });
    dessinerNom(a.nom || '', couleur);
  }

  // ---------- Les manettes et leur laser ----------

  // Comme celles du casque (vr.js) : une poignée sombre, l'anneau du dessus à la couleur du joueur.
  function creerMain() {
    const g = new THREE.Group();
    const corpsMat = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 0.6 });
    const anneau = new THREE.MeshStandardMaterial({ color: 0xc9971f, roughness: 0.35, metalness: 0.4 });
    const poignee = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 1.0, 16), corpsMat);
    poignee.rotation.x = Math.PI / 2 - 0.25;
    poignee.position.set(0, -0.05, 0.12);
    const dessus = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 20), corpsMat);
    dessus.position.set(0, 0.12, -0.42);
    dessus.rotation.x = 0.35;
    const tore = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 32), anneau);
    tore.position.set(0, 0.15, -0.5);
    tore.rotation.x = Math.PI / 2 + 0.35;
    g.add(poignee, dessus, tore);

    const matLaser = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false });
    const laser = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 1).translate(0, 0, -0.5), matLaser);
    const matPoint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const point = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), matPoint);
    laser.visible = point.visible = g.visible = false;
    racine.add(g, laser, point);
    return {
      g, laser, point, anneau, matLaser, matPoint,
      cible: pose(), vu: false, o: V(), b: V(), oCible: V(), bCible: V(), laserVu: false,
    };
  }

  // ---------- Les cartes tenues, le bâtiment sorti ----------

  // Copie de la carte comme dans la main du casque (vr.js) : face nette, coins arrondis, sans ombre.
  function creerCopie(info) {
    const [l, p] = info.taille;
    const face = new THREE.MeshBasicMaterial({ map: info.tex || null });
    const dos = new THREE.MeshBasicMaterial({ map: info.dos || null, color: info.dos ? 0xffffff : 0x9c7a3e });
    const bord = info.carte ? new THREE.MeshBasicMaterial({ map: T.matBordCarte().map }) : new THREE.MeshBasicMaterial({ color: 0x9c7a3e });
    const geo = T.geometrieCarte(l, p, { face: 4, dos: 5, bord: 0, versZ: true, r: info.carte ? undefined : T.TUILE.r });
    const copie = new THREE.Mesh(geo, [bord, bord, bord, bord, face, dos]);
    racine.add(copie);
    T.imageNette(info).then((cv) => {
      if (!cv || !copie.parent) return;
      face.map = copie.userData.nette = new THREE.CanvasTexture(cv);
      face.needsUpdate = true;
    });
    return copie;
  }

  function detruireCopie(mesh) {
    racine.remove(mesh);
    mesh.geometry.dispose();
    // L'image nette est à nous ; celle de la table (info.tex) et le bord sont partagés.
    if (mesh.userData.nette) mesh.userData.nette.dispose();
    mesh.material.forEach((m) => m.dispose());
  }

  // La carte n'est plus hors de la table : si elle vient d'être jouée, elle part d'où elle était ; sinon elle reprend sa place.
  function rendreCarte(c) {
    if (T.entite(c.e.cle) === c.e && !c.e.sortie && c.info.plat) T.repartirDe(c.e, c.mesh.position);
    detruireCopie(c.mesh);
  }

  function majCartes(liste, k) {
    const vues = new Set();
    for (const r of liste || []) {
      const e = T.entite(r.cle);
      if (!e || e.sortie) continue;
      vues.add(r.cle);
      let c = cartes.get(r.cle);
      if (c && c.e !== e) { rendreCarte(c); c = null; }
      const premiere = !c;
      if (!c) {
        const info = T.decrire(e);
        c = { e, info, mesh: creerCopie(info), cible: pose() };
        cartes.set(r.cle, c);
        if (info.plat) T.cacher(e, true);
      }
      lirePose(r.p, c.cible);
      suivre(c.mesh, c.cible, k, premiere);
    }
    for (const [cle, c] of cartes) {
      if (vues.has(cle)) continue;
      cartes.delete(cle);
      rendreCarte(c);
    }
  }

  function retirerModele() {
    if (!modele) return;
    racine.remove(modele.pivot);
    modele.pivot.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((x) => x.dispose());
    });
    modele = null;
  }

  function majModele(m, k) {
    const e = m && T.entite(m.cle);
    const carte = e && T.decrire(e).carte;
    if (!carte || typeof Modeles === 'undefined') { retirerModele(); return; }
    if (modele && modele.cle !== m.cle) retirerModele();
    const premiere = !modele;
    if (!modele) {
      const objet = Modeles.objet(carte);
      Modeles.fusionner(objet);
      objet.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = false;
        // Matériaux à lui, comme dans le casque : rendus à la fin sans toucher ceux des bâtiments de la table.
        o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone();
      });
      const pivot = new THREE.Group();
      pivot.add(objet);
      racine.add(pivot);
      modele = { cle: m.cle, pivot, cible: pose() };
    }
    lirePose(m.p, modele.cible);
    suivre(modele.pivot, modele.cible, k, premiere);
  }

  // ---------- À chaque image ----------

  function preparer() {
    if (racine) return true;
    if (!Table3D.vr.contexte().scene) return false;
    T = Table3D.vr;
    racine = new THREE.Group();
    racine.visible = false;
    T.contexte().scene.add(racine);
    corps = creerCorps();
    mains.push(creerMain(), creerMain());
    return true;
  }

  function effacer() {
    recu = null;
    if (!racine) return;
    for (const c of cartes.values()) rendreCarte(c);
    cartes.clear();
    retirerModele();
    racine.visible = false;
    corps.vu = false;
    mains.forEach((m) => { m.vu = m.laserVu = false; });
  }

  function maj(maintenant, dt) {
    if (!recu) return false;
    if (!Reseau.enLigne() || performance.now() - heure > SILENCE) { effacer(); return true; }
    teinter();
    const k = 1 - Math.exp(-dt / LISSAGE);
    // Tous deux devant la cheminée : chacun y est seul (l'avatar serait dans la caméra).
    const b = Table3D.biblio.etat();
    racine.visible = !(recu.lieu === 'biblio' && (b.actif || b.retour));

    lirePose(recu.tete, corps.cible);
    suivre(corps.tete, corps.cible, k, !corps.vu);
    corps.vu = true;
    const cap = new THREE.Euler().setFromQuaternion(corps.tete.quaternion, 'YXZ').y;
    corps.buste.rotation.set(0, cap, 0);
    // Le cou est un peu en arrière du centre de la tête.
    corps.buste.position.copy(corps.tete.position).add(V(0, 0, 0.35).applyAxisAngle(V(0, 1, 0), cap));
    corps.nom.position.copy(corps.tete.position).add(V(0, 1.75, 0));

    mains.forEach((m, i) => {
      const r = recu.mains && recu.mains[i];
      if (!r) { m.g.visible = m.laser.visible = m.point.visible = false; m.vu = m.laserVu = false; return; }
      lirePose(r.p, m.cible);
      suivre(m.g, m.cible, k, !m.vu);
      m.vu = true;
      m.g.visible = !r.cache;
      if (!r.laser) { m.laser.visible = m.point.visible = false; m.laserVu = false; return; }
      m.oCible.fromArray(r.laser, 0);
      m.bCible.fromArray(r.laser, 3);
      if (m.laserVu) { m.o.lerp(m.oCible, k); m.b.lerp(m.bCible, k); } else { m.o.copy(m.oCible); m.b.copy(m.bCible); }
      m.laserVu = true;
      const d = m.b.clone().sub(m.o);
      const l = d.length();
      if (l < 1e-3) return;
      m.laser.position.copy(m.o);
      m.laser.quaternion.setFromUnitVectors(V(0, 0, -1), d.divideScalar(l));
      m.laser.scale.set(1, 1, l);
      m.point.position.copy(m.b);
      m.laser.visible = m.point.visible = true;
    });

    majCartes(recu.cartes, k);
    majModele(recu.modele, k);
    return true;
  }

  Table3D.vr.chaqueImage(maj);

  return {
    // Message « vr » de l'adversaire en casque ; null (ou fin) : il n'y est plus.
    recevoir(msg) {
      if (!msg || msg.fin || !msg.tete) { effacer(); return; }
      if (!preparer()) return;
      recu = msg;
      heure = performance.now();
    },
  };
})();

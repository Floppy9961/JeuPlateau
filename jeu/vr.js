// Réalité virtuelle dans le navigateur (WebXR), pensée pour le Pico 4 et les casques du même genre.
// Le joueur est assis à sa place devant la table, à l'échelle : 1 unité de la table = 10 cm. Plutôt que de
// grossir le joueur, on multiplie par 10 les positions que donne le casque (tête, yeux, manettes) : la table
// garde ses unités, et tout ce qui en dépend (étiquettes, brouillard, lumières, ombres) reste celui du PC.
//
// Manettes :
//   gâchette index        prendre une carte (de près, ou au laser : elle vole jusqu'à la main) ; cliquer sur une interface
//   gâchette majeur       construire la carte tenue ; sur un bâtiment déjà construit, le sortir en grand pour le regarder
//                         (le prendre à une main pour le promener, à deux mains pour le tourner, l'agrandir ou le réduire ;
//                         gâchette majeur en le tenant : le ranger, la carte retourne à sa place)
//   A / B (main droite)   fiche de la carte tenue (s'ouvre et se ferme ; se ferme aussi quand on lâche la carte)
//   X / Y (main gauche)   bibliothèque (y aller, en revenir)
//   joystick haut / bas   hauteur du siège ; appui sur le joystick : se recentrer
// Une carte du marché approchée d'un de ses monuments s'y aimante (relâcher : bâtir l'étape) ; approchée de son
// trésor, elle s'y aimante aussi (relâcher : vendre). Relâchée ailleurs, elle retourne à sa place en glissant.
// Les fenêtres de la page (choix, livre des noms, règles…) s'affichent sur des panneaux cliquables au laser.
const VR = (() => {
  // ---------- requestAnimationFrame pendant la session ----------
  // Pendant une session, le navigateur peut suspendre requestAnimationFrame (la page n'est plus affichée).
  // Les boucles du jeu (curseurs, modèles animés…) passent donc par ici : servies par la page hors du casque,
  // par l'image du casque pendant la session.
  const rafNatif = window.requestAnimationFrame.bind(window);
  let attente = new Map();
  let numero = 0;
  let pompe = 0;
  let enSession = false;
  function vider(t) {
    pompe = 0;
    const lot = attente;
    attente = new Map();
    lot.forEach((f) => {
      try { f(t); } catch (err) { console.error(err); }
    });
  }
  window.requestAnimationFrame = (f) => {
    attente.set(++numero, f);
    if (!enSession && !pompe) pompe = rafNatif(vider);
    return numero;
  };
  window.cancelAnimationFrame = (id) => { attente.delete(id); };

  // ---------- Minuteurs pendant la session ----------
  // Pendant la session, le navigateur peut tenir la page pour « en arrière-plan » et espacer ses minuteurs
  // jusqu'à plusieurs secondes (Wolvic) : le livre, les fenêtres, tout ce qui attend un setTimeout traînait.
  // Chaque minuteur garde son minuteur natif, et l'image du casque déclenche aussi ceux qui sont échus :
  // le premier des deux l'exécute.
  const natifs = {
    st: window.setTimeout.bind(window), ct: window.clearTimeout.bind(window),
    si: window.setInterval.bind(window), ci: window.clearInterval.bind(window),
  };
  const minuteurs = new Map();   // id → { f, args, echeance, periode, natif }
  let numeroMinuteur = 1 << 24;   // à l'écart des numéros du navigateur
  function declencher(id, parImage) {
    const m = minuteurs.get(id);
    if (!m) return;
    if (m.periode === null) {
      minuteurs.delete(id);
      natifs.ct(m.natif);
    } else {
      // Intervalle déjà servi par l'image du casque : le minuteur natif qui suit arrive trop tôt.
      if (!parImage && performance.now() < m.echeance - 2) return;
      m.echeance = performance.now() + m.periode;
    }
    try { m.f(...m.args); } catch (err) { console.error(err); }
  }
  window.setTimeout = (f, ms = 0, ...args) => {
    if (typeof f !== 'function') return natifs.st(f, ms, ...args);
    const id = ++numeroMinuteur;
    const delai = Math.max(0, +ms || 0);
    minuteurs.set(id, { f, args, echeance: performance.now() + delai, periode: null, natif: natifs.st(() => declencher(id, false), delai) });
    return id;
  };
  window.setInterval = (f, ms = 0, ...args) => {
    if (typeof f !== 'function') return natifs.si(f, ms, ...args);
    const id = ++numeroMinuteur;
    const periode = Math.max(4, +ms || 0);
    minuteurs.set(id, { f, args, echeance: performance.now() + periode, periode, natif: natifs.si(() => declencher(id, false), periode) });
    return id;
  };
  const arreter = (id) => {
    const m = minuteurs.get(id);
    if (!m) { natifs.ct(id); natifs.ci(id); return; }
    minuteurs.delete(id);
    if (m.periode === null) natifs.ct(m.natif); else natifs.ci(m.natif);
  };
  window.clearTimeout = arreter;
  window.clearInterval = arreter;
  function echus() {
    const t = performance.now();
    for (const [id, m] of [...minuteurs]) if (m.echeance <= t) declencher(id, true);
  }

  const casque = /Pico|OculusBrowser|Quest|Wolvic/i.test(navigator.userAgent);
  if (typeof THREE === 'undefined') return { casque, brancherJeu() {}, demarrer() {}, actif: () => false };

  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const douce = (k) => 1 - (1 - k) ** 3;
  const ECHELLE = 10;                        // unités de la table par mètre
  const SIEGE = { y: 4.6, z: 9.2 };          // tête du joueur assis : 46 cm au-dessus de la table, au bord, côté +z
  const HAUT = V(0, 1, 0);
  // Anneau doré du modèle de manette (repère de la poignée), voir modeleManette.
  const ANNEAU = { pos: V(0, 0.15, -0.5), inclinaison: Math.PI / 2 + 0.35 };
  // Carte tenue : couchée sur l'anneau, parallèle à lui, face vers le haut et le haut de la carte vers l'avant ;
  // posée juste au-dessus (elle suit la manette). Presque deux fois sa taille sur la table (13 × 18 cm) : lisible.
  const TENUE = (() => {
    const qAnneau = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), ANNEAU.inclinaison);
    const dessus = V(0, 0, -1).applyQuaternion(qAnneau);   // normale de l'anneau, côté haut
    return {
      pos: ANNEAU.pos.clone().addScaledVector(dessus, 0.06),
      quat: qAnneau.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI)),
      echelle: 1.9,
    };
  })();
  // Une carte posée sur la table a sa face vers le haut (+y) ; la copie tenue en main a sa face vers +z.
  const qPlat = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
  const POLICE = 'system-ui, "Segoe UI", sans-serif';
  const COUL = { parchemin: '#efe3c6', encre: '#2a1e12', or: '#c9971f', bois: '#2b2118', vert: '#4fc768', rouge: '#e0473c' };

  let jeu = null;     // branché par ui.js : joueur, peutJouer, jouer, marquer, avis
  let T = null;       // Table3D.vr
  let renderer = null;
  let scene = null;
  let session = null;
  let camVR = null;   // caméra du casque (three.js), dont on étire les poses
  let mains = [];
  let mainActive = null;
  let lieu = null;    // 'table' ou 'biblio'
  let assisVR = null;
  let aRecentrer = 0;
  let images = 0;
  let hauteur = 0;
  let surSol = false;   // la session connaît le vrai sol (repère « local-floor »)
  try { hauteur = clamp(+localStorage.getItem('vr-hauteur') || 0, -3, 4); } catch { /* stockage indisponible */ }

  const support = new THREE.Group();   // porte le joueur : tête et manettes y vivent, en unités de la table
  const tete = new THREE.PerspectiveCamera(70, 1, 0.2, 400);
  support.add(tete);
  const posTete = V();
  const rc = new THREE.Raycaster();
  rc.camera = tete;   // un rayon qui croise un sprite (étiquettes, apports) en a besoin pour le tourner vers l'œil
  const tmpV = V();
  const tmpQ = new THREE.Quaternion();
  const tmpS = V();
  const tmpM = new THREE.Matrix4();

  // ---------- Entrée et sortie du casque ----------

  function demarrer() {
    T = Table3D.vr;
    ({ renderer, scene } = T.contexte());
    T.brancher({ camera: tete, tete: posTete, avant, dessiner: (sc, ca) => Lissage.dessiner(sc, ca) });
    mains = [0, 1].map(creerMain);
    Fondu.creer();
    const b = document.getElementById('btn-vr');
    if (!b) return;
    b.addEventListener('click', basculer);
    if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { b.hidden = !ok; }).catch(() => {});
  }

  async function basculer() {
    if (session) { session.end(); return; }
    let s;
    try {
      // 'layers' : pour pouvoir, plus tard, dessiner plus fin que la couche classique (plafonnée par le Pico).
      s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'layers'] });
    } catch (err) {
      jeu.avis(`Le casque n'a pas pu démarrer (${err.message}).`);
      return;
    }
    // Avec le sol réel (« local-floor »), le casque donne la hauteur de la tête au-dessus du vrai sol : le sol de la
    // salle se cale dessus (voir recentrer). Sans lui, la tête est placée à une hauteur fixe au-dessus de la table.
    surSol = false;
    try {
      await s.requestReferenceSpace('local-floor');
      surSol = true;
    } catch { /* espace indisponible : repère « local » */ }
    renderer.xr.setReferenceSpaceType(surSol ? 'local-floor' : 'local');
    renderer.xr.setFramebufferScaleFactor(Qualite.echelle());
    try {
      await renderer.xr.setSession(s);
    } catch (err) {
      s.end().catch(() => {});
      jeu.avis(`Le casque n'a pas pu démarrer (${err.message}).`);
      return;
    }
    // Fovéation fixe : la périphérie de chaque œil, floue dans les lentilles, est dessinée moins finement.
    const couche = s.renderState.baseLayer;
    if (casque && couche && 'fixedFoveation' in couche) couche.fixedFoveation = 1;
    session = s;
    enSession = true;
    neutre = null;
    // Recentrage du casque lui-même (bouton du système) : la pièce réelle a bougé, on relève la nouvelle position neutre.
    const espace = renderer.xr.getReferenceSpace && renderer.xr.getReferenceSpace();
    if (espace && espace.addEventListener) espace.addEventListener('reset', () => { neutre = null; aRecentrer = 3; });
    s.addEventListener('end', sortir);
    camVR = renderer.xr.getCamera(tete);
    scene.add(support);
    lieu = null;
    assisVR = null;
    aRecentrer = 0;
    Qualite.debut();
    Lissage.entrer();
    Allege.entrer();
    Panneaux.ouvrir();
    VR3D.brancher({ scene, renderer, T, repere: repereYeux, tete: () => posTete, lieu: () => lieu });
    Curseurs.vr(null);
    document.getElementById('btn-vr').textContent = 'Quitter la VR';
  }

  function sortir() {
    for (const m of mains) {
      if (m.tenue) poserSansAnimation(m.tenue);
      m.tenue = null;
      fermerFiche(m);
      m.halo.visible = false;
      m.bulle.sprite.visible = false;
    }
    retours.forEach((r) => poserSansAnimation(r));
    retours.length = 0;
    Inspection.fermer(null);
    session = null;
    enSession = false;
    camVR = null;
    scene.remove(support);
    Lissage.sortir();
    Allege.sortir();
    VR3D.sortir();
    Panneaux.fermer();
    ApercuBiblio.cacher();
    Adversaire.cacher();
    T.survoler(null);
    Curseurs.vr(undefined);
    if (Reseau.enLigne()) Reseau.envoyer({ t: 'vr', fin: true });
    document.getElementById('btn-vr').textContent = 'Casque VR';
    if (attente.size && !pompe) pompe = rafNatif(vider);
    dispatchEvent(new Event('resize'));
  }

  // ---------- À chaque image du casque (appelé par table3d.js juste avant de dessiner) ----------

  let coutScript = 0;   // temps moyen passé ici à chaque image (ms)
  function avant(maintenant, dt) {
    const t0 = performance.now();
    vider(maintenant);
    echus();
    if (session && camVR) image(maintenant, dt);
    coutScript += (performance.now() - t0 - coutScript) * 0.05;
  }

  function image(maintenant, dt) {
    etirerPoses();
    support.updateMatrixWorld(true);
    const e = camVR.matrix.elements;
    posTete.set(e[12], e[13], e[14]).applyMatrix4(support.matrixWorld);

    majLieu();
    Fondu.maj(dt);
    if (aRecentrer > 0 && --aRecentrer === 0) { recentrer(); Panneaux.placer(); }
    Allege.maj();
    // La page n'est interrogée que quelques fois par seconde (chaque lecture de sa mise en page coûte).
    if (++images % 4 === 0) {
      Panneaux.maj(maintenant);
      Clavier.maj();
    }

    const libre = !T.verrou() && Fondu.valeur() < 0.3;
    // La main active passe en dernier : dans la bibliothèque, c'est elle qui décide de ce qui est visé.
    const ordre = mainActive === mains[0] ? [mains[1], mains[0]] : mains;
    let survol = null;
    for (const m of ordre) {
      const s = majMain(m, maintenant, dt, libre);
      if (s) survol = s;
      // La main disparaît tant qu'elle tient une carte ; elle revient dès que la carte est lâchée, vendue ou jouée.
      m.modele.visible = !m.tenue;
    }
    T.survoler(lieu === 'table' ? survol : null);
    Inspection.maj(maintenant, dt);
    VR3D.maj(maintenant, dt);
    majRetours(maintenant);
    ApercuBiblio.maj();
    Adversaire.maj(dt);
    envoyerCurseur();
    envoyerPose(maintenant);
    Qualite.maj(maintenant);
  }

  // Le casque donne ses positions en mètres : on les passe en unités de la table (×10). three.js les réécrit
  // à chaque nouvelle pose ; sans nouvelle pose (suivi perdu), la matrice déjà étirée ne l'est pas une deuxième fois.
  function etirer(o) {
    const e = o.matrix.elements;
    const d = o.userData.etire;
    if (d && d[0] === e[12] && d[1] === e[13] && d[2] === e[14]) return;
    e[12] *= ECHELLE;
    e[13] *= ECHELLE;
    e[14] *= ECHELLE;
    o.userData.etire = [e[12], e[13], e[14]];
  }

  function etirerPoses() {
    etirer(camVR);
    camVR.cameras.forEach(etirer);
    // three.js (r128) donne à la caméra du casque la pose de l'œil gauche : la tête, placée au milieu de la place,
    // finissait décalée à droite d'une demi-distance entre les yeux (×10). On la remet entre les deux yeux.
    const [g, d] = camVR.cameras;
    if (g && d) {
      const e = camVR.matrix.elements;
      for (const i of [12, 13, 14]) e[i] = (g.matrix.elements[i] + d.matrix.elements[i]) / 2;
      camVR.userData.etire = [e[12], e[13], e[14]];
    }
    for (const m of mains) { etirer(m.rayon); etirer(m.prise); }
  }

  // ---------- Siège, recentrage, bibliothèque ----------

  const lacetDe = (q) => new THREE.Euler().setFromQuaternion(q, 'YXZ').y;

  // Où doit être la tête : à sa place à table (selon le côté où le joueur est assis), ou devant la cheminée.
  function repere() {
    if (lieu === 'biblio') {
      const p = T.biblio.poses();
      return { pos: p.tete.pos.clone(), lacet: lacetDe(p.tete.quat), quat: p.tete.quat.clone() };
    }
    const loin = assisVR === 1;
    const lacet = loin ? Math.PI : 0;
    return { pos: V(0, SIEGE.y + hauteur, loin ? -SIEGE.z : SIEGE.z), lacet, quat: new THREE.Quaternion().setFromAxisAngle(HAUT, lacet) };
  }

  // Position neutre de la tête dans la pièce réelle (où elle est, où elle regarde), relevée une fois : au début,
  // à l'appui sur le joystick, ou quand le casque refait son propre recentrage. Chaque changement de place
  // (bibliothèque, retour à table) s'aligne sur elle et non sur la pose du moment : un joueur qui regarde
  // ailleurs ou se penche à cet instant reste exactement à sa place, sans décalage.
  let neutre = null;

  // La place du joueur (repere), à la hauteur réelle de ses yeux (sa position neutre) : ce qui flotte devant lui
  // (clavier, interfaces en 3D) reste à bonne hauteur quels que soient le sol du casque et le réglage du siège.
  function repereYeux() {
    const r = repere();
    if (lieu === 'table' && neutre) r.pos.y = neutre.local.clone().applyMatrix4(support.matrixWorld).y;
    return r;
  }
  function calibrer() {
    const e = camVR.matrix.elements;
    neutre = { local: V(e[12], e[13], e[14]), lacet: lacetDe(tmpQ.setFromRotationMatrix(camVR.matrix)) };
  }

  // Le support est tourné et déplacé pour que la tête (en position neutre) soit à sa place, le regard dans l'axe de la table.
  // À table, avec le vrai sol connu : le sol de la salle est posé sur le vrai sol (l'origine du repère), et la
  // table, à 78 cm comme une vraie, arrive sous les mains d'un joueur assis. Le joystick ajuste encore la hauteur.
  // Une tête qui finirait sous le plateau ou très haut au-dessus (sol mal réglé dans le casque) : hauteur fixe.
  function recentrer() {
    if (!neutre) calibrer();
    const cible = repere();
    support.rotation.set(0, cible.lacet - neutre.lacet, 0);
    support.position.copy(cible.pos).sub(neutre.local.clone().applyAxisAngle(HAUT, support.rotation.y));
    if (lieu === 'table' && surSol) {
      const teteSurTable = T.Y_SOL + neutre.local.y + hauteur;
      if (teteSurTable > 2 && teteSurTable < 12) support.position.y = T.Y_SOL + hauteur;
    }
    support.updateMatrixWorld(true);
  }

  // Côté de la table du joueur du casque, fixe pendant toute la partie : le sien en ligne, celui du joueur 1 sur ce PC
  // (sur ce PC, passer de l'autre côté à chaque tour le téléportait à chaque action).
  const siege = () => (Reseau.enLigne() ? Reseau.moi() : 0);

  function hausser(dy) {
    const avant = hauteur;
    hauteur = clamp(hauteur + dy, -3, 4);
    if (lieu !== 'table' || hauteur === avant) return;
    support.position.y += hauteur - avant;
    Panneaux.placer();
    clearTimeout(hausser.minuterie);
    hausser.minuterie = setTimeout(() => {
      try { localStorage.setItem('vr-hauteur', String(hauteur)); } catch { /* stockage indisponible */ }
    }, 500);
  }

  // Changement de côté de table (nouvelle partie) ou passage à la bibliothèque : fondu au noir, on se déplace, fondu.
  function majLieu() {
    const b = Table3D.biblio.etat();
    const nouveau = b.actif && !b.retour ? 'biblio' : 'table';
    const assis = siege();
    T.siege(assis);
    if (nouveau === lieu && assis === assisVR) return;
    const premier = lieu === null;
    lieu = nouveau;
    assisVR = assis;
    if (lieu === 'biblio') {
      mains.forEach((m) => { if (m.tenue) retour(m, performance.now()); });
      Inspection.fermer(performance.now());
    }
    // Au début, le casque met quelques images à trouver la tête : on attend avant de la placer.
    if (premier) aRecentrer = 12;
    else Fondu.enchainer(() => { recentrer(); Panneaux.placer(); });
  }

  function basculerBiblio() {
    const b = document.getElementById('btn-bibliotheque');
    if (b) b.click();
  }

  // ---------- Fondu au noir (changement de place) ----------

  const Fondu = (() => {
    let boule = null;
    let v = 0;
    let cible = 0;
    let apres = null;
    return {
      creer() {
        boule = new THREE.Mesh(
          new THREE.SphereGeometry(1.5, 16, 12),
          new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
        );
        boule.renderOrder = 1000;
        boule.visible = false;
        tete.add(boule);
      },
      enchainer(f) { cible = 1; apres = f; },
      valeur: () => v,
      maj(dt) {
        v = clamp(v + (cible ? 1 : -1) * dt / 180, 0, 1);
        if (v >= 1 && apres) { const f = apres; apres = null; f(); cible = 0; }
        boule.material.opacity = v;
        boule.visible = v > 0;
      },
    };
  })();

  // ---------- Manettes ----------

  // Laser : un fil blanc dans une gaine sombre, visible sur le bois clair comme sur les cartes blanches ;
  // son point d'arrivée (blanc cerclé de sombre) est dessiné par-dessus tout.
  const geoLaser = new THREE.BoxGeometry(0.012, 0.012, 1).translate(0, 0, -0.5);
  const matLaser = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const geoGaine = new THREE.BoxGeometry(0.034, 0.034, 1).translate(0, 0, -0.5);
  const matGaine = new THREE.MeshBasicMaterial({ color: 0x1a1208, transparent: true, opacity: 0.35, depthWrite: false });
  const geoPoint = new THREE.SphereGeometry(1, 12, 8);
  const matPoint = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true });
  const matContour = new THREE.MeshBasicMaterial({ color: 0x1a1208, side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, opacity: 0.8 });

  // Manette stylisée : une poignée sombre et l'anneau doré du dessus. Pas d'ombre : elle bouge sans cesse.
  function modeleManette() {
    const g = new THREE.Group();
    const corps = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 0.6 });
    const dore = new THREE.MeshStandardMaterial({ color: 0xc9971f, roughness: 0.35, metalness: 0.5, emissive: 0x3a2600 });
    const poignee = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 1.0, 16), corps);
    poignee.rotation.x = Math.PI / 2 - 0.25;
    poignee.position.set(0, -0.05, 0.12);
    const dessus = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 20), corps);
    dessus.position.set(0, 0.12, -0.42);
    dessus.rotation.x = 0.35;
    const anneau = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 32), dore);
    anneau.position.copy(ANNEAU.pos);
    anneau.rotation.x = ANNEAU.inclinaison;
    g.add(poignee, dessus, anneau);
    return g;
  }

  function creerMain(i) {
    const rayon = renderer.xr.getController(i);
    const prise = renderer.xr.getControllerGrip(i);
    support.add(rayon, prise);
    const laser = new THREE.Mesh(geoLaser, matLaser);
    const gaine = new THREE.Mesh(geoGaine, matGaine);
    laser.add(gaine);
    laser.renderOrder = 28;
    gaine.renderOrder = 27;
    const point = new THREE.Mesh(geoPoint, matPoint);
    const contour = new THREE.Mesh(geoPoint, matContour);
    contour.scale.setScalar(1.6);
    point.add(contour);
    point.renderOrder = 31;
    contour.renderOrder = 30;
    laser.visible = point.visible = false;
    rayon.add(laser, point);
    const modele = modeleManette();
    prise.add(modele);
    const surbrillance = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    surbrillance.visible = false;
    const m = {
      i, rayon, prise, modele, laser, point, surbrillance,
      source: null, av: {}, tenue: null, visee: null, survolPage: null,
      halo: creerHalo(), bulle: creerBulle(), fiche: null,
    };
    scene.add(m.halo);
    rayon.addEventListener('connected', (e) => { m.source = e.data; });
    rayon.addEventListener('disconnected', () => {
      if (m.tenue) retour(m, performance.now());
      Inspection.relacher(m, performance.now());
      m.source = null;
    });
    return m;
  }

  function vibrer(m, force, ms) {
    const h = m.source && m.source.gamepad && m.source.gamepad.hapticActuators && m.source.gamepad.hapticActuators[0];
    if (!h || !h.pulse) return;
    try { Promise.resolve(h.pulse(force, ms)).catch(() => {}); } catch { /* vibreur indisponible */ }
  }

  // Boutons au format « xr-standard » : 0 gâchette, 1 gâchette majeur, 3 joystick, 4 A/X, 5 B/Y.
  function lire(m) {
    const gp = m.source && m.source.gamepad;
    if (!gp) return null;
    const b = (n) => !!(gp.buttons[n] && gp.buttons[n].pressed);
    // Gâchettes : appuyées dès mi-course (sans attendre le fond), relâchées seulement presque lâchées, pour ne pas
    // lâcher une carte par un relâchement involontaire.
    const g = (n, k) => {
      const v = gp.buttons[n] ? gp.buttons[n].value : 0;
      return b(n) || v > (m.av[k] ? 0.25 : 0.5);
    };
    const etat = { index: g(0, 'index'), majeur: g(1, 'majeur'), stick: b(3), bas: b(4), haut: b(5) };
    const f = {};
    for (const k of Object.keys(etat)) f[k] = etat[k] && !m.av[k];
    m.av = etat;
    etat.f = f;
    etat.ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
    return etat;
  }

  const autreTenue = (m) => mains.find((x) => x !== m && x.tenue)?.tenue.e || null;

  // Une main libre vise ; une main qui tient une carte la mène. Renvoie l'entité de la table survolée.
  function majMain(m, maintenant, dt, libre) {
    const b = lire(m);
    m.laser.visible = m.point.visible = false;
    m.visee = null;
    if (!b) {
      surligner(m, null);
      // Manette perdue (posée, éteinte) : la carte tenue retourne à sa place.
      if (m.tenue) retour(m, maintenant);
      Inspection.relacher(m, maintenant);
      return null;
    }
    if (b.f.index || b.f.majeur || b.f.bas || b.f.haut) mainActive = m;
    if (Math.abs(b.ay) > 0.3) hausser(-b.ay * (dt / 1000) * 2.5);
    if (b.f.stick) Fondu.enchainer(() => { calibrer(); recentrer(); Panneaux.placer(); });
    if (b.f.bas || b.f.haut) {
      if (m.source.handedness === 'left') {
        // X / Y : la bibliothèque, comme le bouton de la page (utilisable même quand la table est verrouillée).
        if (Fondu.valeur() < 0.3) basculerBiblio();
      } else {
        // A / B : la fiche de la carte tenue, dans cette main de préférence, sinon dans l'autre.
        const avec = m.tenue ? m : mains.find((x) => x.tenue);
        if (avec) basculerFiche(avec);
      }
    }
    if (m.tenue) {
      surligner(m, null);
      majTenue(m, b, maintenant, dt);
      return null;
    }
    // La main qui tient le bâtiment sorti le mène tant que la gâchette reste serrée ; la gâchette majeur range tout
    // (le modèle disparaît, la carte retourne au-dessus de son bâtiment).
    if (Inspection.tient(m)) {
      surligner(m, null);
      if (b.f.majeur) {
        Inspection.fermer(maintenant);
        vibrer(m, 0.4, 30);
        Sons.jouer('carte');
      } else if (!b.index) Inspection.relacher(m, maintenant);
      return null;
    }
    m.rayon.matrixWorld.decompose(tmpV, tmpQ, tmpS);
    const dir = V(0, 0, -1).applyQuaternion(tmpQ);
    rc.set(tmpV.clone(), dir);
    rc.far = 60;

    const page = Panneaux.toucher(rc);
    let proche = null;
    let cible = null;
    let pointTable = null;
    if (lieu === 'table' && libre) {
      m.prise.getWorldPosition(tmpS);
      proche = T.proche(tmpS, 0.8, autreTenue(m));
      // La cible déjà visée reste prise tant que le laser n'en sort pas franchement (le bras tremble).
      const h = T.toucher(rc, m.dernierSurvol);
      if (h && h.e !== autreTenue(m)) cible = h;
    }
    let pointBiblio = null;
    if (lieu === 'biblio' && libre && !page) pointBiblio = T.biblio.viser(rc);

    // Le bâtiment sorti et sa carte passent avant la table (ils flottent au-dessus).
    if (lieu === 'table' && libre && !(page && page.distance < 1.5) && Inspection.viser(m, rc, b, maintenant)) {
      surligner(m, null);
      return null;
    }

    // De près, la main prend directement ; sinon le plus proche du panneau ou de la carte visée.
    if (proche && !(page && page.distance < 1.5)) {
      surligner(m, null);
      if (b.f.index) prendre(m, proche, 'pres', maintenant);
      return proche;
    }
    if (page && (!cible || page.distance < cible.distance)) {
      montrerLaser(m, page.distance);
      surligner(m, page);
      if (page.page) m.visee = { page: page.page };
      if (b.f.index) {
        Panneaux.cliquer(page);
        vibrer(m, 0.25, 15);
      }
      return null;
    }
    surligner(m, null);
    if (pointBiblio) {
      montrerLaser(m, rc.ray.origin.distanceTo(pointBiblio));
      if (b.f.index) T.biblio.clic();
      return null;
    }
    if (cible) {
      montrerLaser(m, cible.distance);
      m.visee = { table: { x: +cible.point.x.toFixed(2), z: +cible.point.z.toFixed(2), cle: cible.e.cle } };
      if (cible.e !== m.dernierSurvol) vibrer(m, 0.08, 8);
      m.dernierSurvol = cible.e;
      if (b.f.index) prendre(m, cible.e, 'laser', maintenant);
      return cible.e;
    }
    m.dernierSurvol = null;
    // Rien de visé : le laser reste là, jusqu'au plateau s'il pointe dessus, sinon à longueur fixe (sans point),
    // pour toujours voir où vise la main.
    if (lieu === 'table' && dir.y < -0.05) {
      const t = (0.02 - rc.ray.origin.y) / dir.y;
      pointTable = rc.ray.origin.clone().addScaledVector(dir, t);
      if (Math.abs(pointTable.x) < 6.6 && Math.abs(pointTable.z) < 7.6) {
        montrerLaser(m, t);
        m.visee = { table: { x: +pointTable.x.toFixed(2), z: +pointTable.z.toFixed(2), cle: null } };
        return null;
      }
    }
    if (!pointBiblio) {
      montrerLaser(m, 8);
      m.point.visible = false;
    }
    return null;
  }

  function montrerLaser(m, distance) {
    m.laser.visible = m.point.visible = true;
    m.laser.scale.z = distance;
    m.point.position.set(0, 0, -distance);
    m.point.scale.setScalar(0.035 + distance * 0.004);
  }

  // Liseré clair sur l'élément d'interface (ou la touche du clavier) sous le laser.
  function surligner(m, page) {
    const s = m.surbrillance;
    // Bouton d'une interface en 3D (vr3d.js) : il se soulève lui-même sous le laser.
    if (page && page.vr3d) {
      s.visible = false;
      VR3D.survoler(page.cible);
      if (m.survolPage !== page.cible) vibrer(m, 0.06, 6);
      m.survolPage = page.cible;
      return;
    }
    const r = page && (page.clavier ? Clavier.rect(page.touche) : Panneaux.rectInteractif(page));
    if (!r) {
      s.visible = false;
      m.survolPage = null;
      return;
    }
    if (s.parent !== r.mesh) r.mesh.add(s);
    s.position.set(r.u, r.v, 0.002);
    s.scale.set(r.l, r.h, 1);
    s.visible = true;
    if (m.survolPage !== r.cle) vibrer(m, 0.06, 6);
    m.survolPage = r.cle;
  }

  // ---------- Prendre une carte, la tenir, la rendre ----------

  const texturesNettes = new WeakMap();
  function textureNette(cv) {
    if (!texturesNettes.has(cv)) {
      const t = new THREE.CanvasTexture(cv);
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texturesNettes.set(cv, t);
    }
    return texturesNettes.get(cv);
  }

  // Copie de la carte (ou de la tuile) qui vit dans la main : face très nette, sans ombre, toujours bien éclairée.
  function creerCopie(info) {
    const [l, p] = info.taille;
    const face = new THREE.MeshBasicMaterial({ map: info.tex || null });
    const dos = new THREE.MeshBasicMaterial({ map: info.dos || null, color: info.dos ? 0xffffff : 0x9c7a3e });
    // Carte ou tuile (monument, découverte) : coins arrondis et tranche, comme sur la table.
    const bord = info.carte ? new THREE.MeshBasicMaterial({ map: T.matBordCarte().map }) : new THREE.MeshBasicMaterial({ color: 0x9c7a3e });
    const geo = T.geometrieCarte(l, p, { face: 4, dos: 5, bord: 0, versZ: true, r: info.carte ? undefined : T.TUILE.r });
    const copie = new THREE.Mesh(geo, [bord, bord, bord, bord, face, dos]);
    tenuDessus(copie);
    scene.add(copie);
    T.imageNette(info).then((cv) => {
      if (!cv || !copie.parent) return;
      face.map = textureNette(cv);
      face.needsUpdate = true;
    });
    return copie;
  }

  // Ce que le joueur tient (carte, bâtiment sorti) passe devant les étiquettes de la table (prix, apports, chiffres
  // des bandeaux), dessinées sans test de profondeur pour rester lisibles par-dessus le plateau : il est dessiné
  // après elles (avec les objets transparents, à opacité pleine), en gardant son test de profondeur.
  const ORDRE_TENU = 25;
  function tenuDessus(o) {
    o.traverse((x) => {
      if (!x.isMesh) return;
      x.renderOrder = ORDRE_TENU;
      for (const m of Array.isArray(x.material) ? x.material : [x.material]) m.transparent = true;
    });
  }

  function detruireCopie(copie) {
    scene.remove(copie);
    copie.geometry.dispose();
    copie.material.forEach((m) => m.dispose());
  }

  // Pose de la carte sur la table (ou au-dessus du modèle, pour un bâtiment ou un monument).
  function poseOrigine(e, info, sortie) {
    if (info.plat) {
      sortie.pos.copy(e.obj.position);
      sortie.quat.copy(e.obj.quaternion).multiply(qPlat);
      sortie.echelle = 1;
    } else {
      sortie.pos.copy(e.obj.position).add(V(0, 0.6, 0));
      tmpV.copy(posTete).sub(sortie.pos);
      sortie.quat.setFromAxisAngle(HAUT, Math.atan2(tmpV.x, tmpV.z));
      sortie.echelle = 0.3;
    }
    return sortie;
  }

  const pose = () => ({ pos: V(), quat: new THREE.Quaternion(), echelle: 1 });

  // Sur l'anneau doré de la manette (voir TENUE).
  function poseMain(m, sortie) {
    const o = m.prise.visible ? m.prise : m.rayon;
    o.matrixWorld.decompose(tmpV, tmpQ, tmpS);
    sortie.pos.copy(TENUE.pos).applyQuaternion(tmpQ).add(tmpV);
    sortie.quat.copy(tmpQ).multiply(TENUE.quat);
    sortie.echelle = TENUE.echelle;
    return sortie;
  }

  function appliquerPose(o, p) {
    o.position.copy(p.pos);
    o.quaternion.copy(p.quat);
    o.scale.setScalar(p.echelle);
  }

  function prendre(m, e, mode, maintenant) {
    const info = T.decrire(e);
    if (e === autreTenue(m)) return;
    // Seule une carte libre du marché, à son tour, peut être jouée : tout le reste se prend pour être lu.
    const actionnable = !!(info.marche && info.accessible && jeu.peutJouer());
    const copie = creerCopie(info);
    const depart = poseOrigine(e, info, pose());
    appliquerPose(copie, depart);
    if (info.plat) T.cacher(e, true);
    m.tenue = {
      e, info, copie, actionnable, depart, t0: maintenant, duree: mode === 'laser' ? 230 : 130,
      aimant: null, dernierAimant: null, mix: 0, refus: 0, fiche: false,
    };
    if (actionnable) jeu.marquer(info.carte.uid);
    vibrer(m, 0.4, 30);
    Sons.jouer('carte');
  }

  const cibleMain = pose();
  const cibleZone = pose();
  const courante = pose();

  function majTenue(m, b, maintenant, dt) {
    const t = m.tenue;
    // La carte a quitté la table entre-temps (partie terminée, nouvelle partie…) : la copie disparaît.
    if (T.entite(t.e.cle) !== t.e || t.e.sortie) {
      abandonner(m);
      return;
    }
    if (t.actionnable && !jeu.peutJouer()) {
      t.actionnable = false;
      jeu.marquer(null);
    }
    poseMain(m, cibleMain);
    if (t.actionnable) majAimant(m, t, cibleMain.pos);
    t.mix += ((t.aimant ? 1 : 0) - t.mix) * (1 - Math.exp(-dt / 70));
    const z = t.aimant || t.dernierAimant;
    if (z && t.mix > 1e-3) {
      cibleZone.pos.copy(cibleMain.pos).lerp(z.pose.pos, 0.85 * t.mix);
      cibleZone.quat.copy(cibleMain.quat).slerp(z.pose.quat, 0.85 * t.mix);
      cibleZone.echelle = cibleMain.echelle + (1.05 - cibleMain.echelle) * t.mix;
    } else {
      appliquerVers(cibleZone, cibleMain);
    }
    // Arrivée dans la main : de la table jusqu'au poing, en ralentissant.
    const k = douce(clamp((maintenant - t.t0) / t.duree, 0, 1));
    courante.pos.lerpVectors(t.depart.pos, cibleZone.pos, k);
    if (k < 1) courante.pos.y += Math.sin(Math.PI * k) * 0.25;
    courante.quat.copy(t.depart.quat).slerp(cibleZone.quat, k);
    courante.echelle = t.depart.echelle + (cibleZone.echelle - t.depart.echelle) * k;
    // Refus : la carte tremble de gauche à droite et rougit un instant.
    const face = t.copie.material[4];
    if (t.refus) {
      const a = (maintenant - t.refus) / 380;
      if (a < 1) {
        courante.pos.add(V(Math.sin(a * Math.PI * 7) * 0.07 * (1 - a), 0, 0).applyQuaternion(courante.quat));
        face.color.setRGB(1, 0.55 + 0.45 * a, 0.55 + 0.45 * a);
      } else {
        t.refus = 0;
        face.color.setRGB(1, 1, 1);
      }
    }
    appliquerPose(t.copie, courante);
    if (t.fiche) placerFiche(m);
    if (m.bulle.sprite.visible) placerBulle(m);

    if (b.f.majeur) construire(m, maintenant);
    if (m.tenue && !b.index) lacher(m, maintenant);
  }

  function appliquerVers(dest, src) {
    dest.pos.copy(src.pos);
    dest.quat.copy(src.quat);
    dest.echelle = src.echelle;
  }

  // Zones où une carte du marché s'aimante : chacun de ses monuments pas encore achevé, et son trésor (vente).
  function zonesAimant() {
    const s = Jeu.etat();
    const ji = jeu.joueur();
    const j = s && s.joueurs[ji];
    if (!j) return [];
    const sens = ji === 0 ? 1 : -1;
    const qSol = new THREE.Quaternion().setFromAxisAngle(HAUT, ji === 0 ? 0 : Math.PI).multiply(qPlat);
    const zones = [];
    j.monuments.forEach((mo, mi) => {
      const etape = mo.def.etapes[mo.construites];
      const tuile = T.entite(`mon|${ji}|${mi}`);
      if (!etape || !tuile) return;
      const cc = Jeu.calculerCout(ji, etape.cout);
      const centre = tuile.obj.position.clone().add(V(0, 0, -0.4 * sens));
      zones.push({
        id: 'mon' + mi, type: 'monument', mi, centre, possible: cc.possible,
        texte: cc.possible ? `Bâtir ${mo.def.nom} : ${prix(cc)}` : `${mo.def.nom} : ${impossible(cc)}`,
        pose: { pos: tuile.obj.position.clone().add(V(0, 0.45, 0.3 * sens)), quat: qSol },
      });
    });
    const tresor = T.tresor(ji);
    if (tresor) {
      zones.push({
        id: 'vente', type: 'vendre', centre: tresor.position.clone(), possible: true,
        texte: `Vendre : +${Jeu.prixVente(ji)} pièces`,
        pose: { pos: tresor.position.clone().add(V(0, 1.0, 0)), quat: qSol },
      });
    }
    return zones;
  }

  const prix = (cc) => (cc.gratuit ? 'gratuit (lien)' : cc.total ? `${cc.total} pièce${cc.total > 1 ? 's' : ''}` : 'gratuit');
  // Ce qui manque, en toutes lettres (le panneau du casque n'a pas les icônes de la page).
  const impossible = (cc) => (cc.introuvable
    ? `il manque ${Object.entries(cc.manque || {}).map(([r, n]) => `${n} ${RESSOURCE_INFO[r].nom.toLowerCase()}`).join(', ')}`
    : `il manque ${cc.manqueOr} pièce(s) (coût : ${cc.total})`);

  function majAimant(m, t, p) {
    let meilleur = null;
    let dMin = Infinity;
    for (const z of zonesAimant()) {
      // Zone large (16 cm, 22 cm pour garder l'aimant déjà pris), sans limite de hauteur : au-dessus, ça aimante.
      // Entre deux monuments voisins, le plus proche l'emporte.
      const d = Math.hypot(p.x - z.centre.x, p.z - z.centre.z);
      const seuil = t.aimant && t.aimant.id === z.id ? 2.2 : 1.6;
      if (d < seuil && d < dMin) { dMin = d; meilleur = z; }
    }
    if (meilleur && (!t.aimant || t.aimant.id !== meilleur.id)) {
      vibrer(m, 0.35, 25);
      montrerBulle(m, meilleur.texte, meilleur.possible ? COUL.vert : COUL.rouge, 0);
    }
    if (!meilleur && t.aimant) m.bulle.sprite.visible = false;
    if (meilleur) t.dernierAimant = meilleur;
    t.aimant = meilleur;
    const h = m.halo;
    h.visible = !!meilleur;
    if (meilleur) {
      h.position.set(meilleur.centre.x, 0.06, meilleur.centre.z);
      h.material.color.set(meilleur.possible ? COUL.vert : COUL.rouge);
      h.material.opacity = 0.55 + 0.25 * Math.sin(performance.now() / 160);
    }
  }

  function construire(m, maintenant) {
    const t = m.tenue;
    if (t.info.batiment) {
      Inspection.ouvrir(m, maintenant);
      return;
    }
    if (!t.actionnable) {
      refuser(m, maintenant, !t.info.marche ? 'Lecture seule' : !jeu.peutJouer() ? "Ce n'est pas ton tour" : "Cette carte n'est pas libre");
      return;
    }
    const c = t.info.carte;
    const cc = Jeu.calculerCout(jeu.joueur(), c.cout, c);
    if (!cc.possible) {
      refuser(m, maintenant, `Construire : ${impossible(cc)}`);
      return;
    }
    jouerDepuisMain(m, 'construire');
  }

  function refuser(m, maintenant, texte) {
    if (m.tenue) m.tenue.refus = maintenant;
    vibrer(m, 0.7, 120);
    montrerBulle(m, texte, COUL.rouge, 1800);
  }

  function lacher(m, maintenant) {
    const t = m.tenue;
    if (t.aimant && t.actionnable && jeu.peutJouer()) {
      if (t.aimant.possible) {
        jouerDepuisMain(m, t.aimant.type === 'vendre' ? 'vendre' : 'monument', t.aimant.mi);
        return;
      }
      vibrer(m, 0.7, 120);
    }
    retour(m, maintenant);
  }

  // La carte part de la main vers la cité, le monument ou le trésor : la table l'anime depuis là.
  function jouerDepuisMain(m, action, mi) {
    const t = m.tenue;
    m.tenue = null;
    fermerFiche(m);
    m.halo.visible = false;
    m.bulle.sprite.visible = false;
    const { r, k } = t.info.marche;
    T.depuisMain(t.e, t.copie.position);
    detruireCopie(t.copie);
    jeu.marquer(null);
    jeu.jouer(r, k, action, mi);
    vibrer(m, 0.8, 60);
  }

  // Relâchée hors d'une zone : la carte retourne à sa place en glissant, puis l'original reprend la sienne.
  const retours = [];
  function retour(m, maintenant) {
    const t = m.tenue;
    m.tenue = null;
    fermerFiche(m);
    m.halo.visible = false;
    m.bulle.sprite.visible = false;
    if (t.actionnable) jeu.marquer(null);
    renvoyer(t, maintenant);
  }

  function renvoyer(t, maintenant) {
    const depart = pose();
    depart.pos.copy(t.copie.position);
    depart.quat.copy(t.copie.quaternion);
    depart.echelle = t.copie.scale.x;
    t.copie.material[4].color.setRGB(1, 1, 1);
    // Durée selon le chemin à faire : vif de près, jamais traînant de loin (220 à 380 ms).
    const arrivee = poseOrigine(t.e, t.info, pose());
    const duree = clamp(160 + depart.pos.distanceTo(arrivee.pos) * 22, 220, 380);
    retours.push({ e: t.e, info: t.info, copie: t.copie, depart, t0: maintenant, duree });
  }

  const cibleRetour = pose();
  function majRetours(maintenant) {
    for (let i = retours.length - 1; i >= 0; i--) {
      const r = retours[i];
      const k = clamp((maintenant - r.t0) / r.duree, 0, 1);
      const q = douce(k);
      const present = T.entite(r.e.cle) === r.e && !r.e.sortie;
      if (present) poseOrigine(r.e, r.info, cibleRetour);
      else {
        // L'original a quitté la table : la copie rétrécit sur place et disparaît.
        appliquerVers(cibleRetour, r.depart);
        cibleRetour.echelle = 0.01;
      }
      r.copie.position.lerpVectors(r.depart.pos, cibleRetour.pos, q);
      r.copie.position.y += Math.sin(Math.PI * k) * 0.3;
      r.copie.quaternion.copy(r.depart.quat).slerp(cibleRetour.quat, q);
      r.copie.scale.setScalar(r.depart.echelle + (cibleRetour.echelle - r.depart.echelle) * q);
      if (k < 1) continue;
      retours.splice(i, 1);
      poserSansAnimation(r);
      if (present && r.info.plat) Sons.jouer('carte');
    }
  }

  function poserSansAnimation(r) {
    if (r.info.plat && T.entite(r.e.cle) === r.e) T.cacher(r.e, false);
    detruireCopie(r.copie);
  }

  function abandonner(m) {
    const t = m.tenue;
    m.tenue = null;
    fermerFiche(m);
    m.halo.visible = false;
    m.bulle.sprite.visible = false;
    poserSansAnimation(t);
  }

  // ---------- Bâtiment sorti de la cité (gâchette majeur sur un bâtiment tenu) ----------
  // La carte se couche à plat là où elle est, et le modèle du bâtiment surgit au-dessus, en grand, sur son socle,
  // en tournant lentement. Une main le prend (gâchette index) et le promène ; les deux mains ensemble le tournent et
  // l'agrandissent ou le réduisent en s'écartant ou en se rapprochant. Lâché, il retourne flotter au-dessus de la
  // carte (à la taille choisie) ; reprendre la carte le fait disparaître, et elle revient dans la main.
  const Inspection = (() => {
    const RAYON = 1.8;          // rayon du modèle sorti : 18 cm
    const HAUTEUR = 0.35;       // le socle flotte 3,5 cm au-dessus de la carte
    const APPARITION = 420;
    const RETOUR = 450;
    let s = null;
    const pA = V();
    const pB = V();
    const centre = V();
    const qTmp = new THREE.Quaternion();
    const cible = pose();

    const repereMain = (m) => (m.prise.visible ? m.prise : m.rayon);
    const posMain = (m, sortie) => repereMain(m).getWorldPosition(sortie);

    function ouvrir(m, maintenant) {
      const t = m.tenue;
      m.tenue = null;
      fermerFiche(m);
      m.halo.visible = false;
      m.bulle.sprite.visible = false;
      fermer(maintenant);
      t.copie.material[4].color.setRGB(1, 1, 1);
      const modele = Modeles.objet(t.info.carte);
      Modeles.fusionner(modele);
      modele.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = false;
        // Matériaux à lui : ils passent en transparent (voir tenuDessus) sans toucher ceux des bâtiments de la table.
        o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone();
      });
      tenuDessus(modele);
      const hauteur = new THREE.Box3().setFromObject(modele).max.y;
      const pivot = new THREE.Group();
      pivot.add(modele);
      scene.add(pivot);
      // Carte à plat, face vers le haut, son haut à l'opposé des yeux : lisible d'où l'on est. Le bâtiment, lui,
      // se présente de face.
      tmpV.copy(posTete).sub(t.copie.position);
      const angle = Math.atan2(tmpV.x, tmpV.z);
      const depart = pose();
      depart.pos.copy(t.copie.position);
      depart.quat.copy(t.copie.quaternion);
      depart.echelle = t.copie.scale.x;
      const plat = pose();
      plat.pos.copy(depart.pos);
      plat.quat.setFromAxisAngle(HAUT, angle).multiply(qPlat);
      plat.echelle = depart.echelle;
      const k = RAYON / Modeles.RAYON_MAX;
      s = {
        e: t.e, info: t.info, copie: t.copie, pivot, hauteur, depart, plat, t0: maintenant,
        angle, echelle: k, min: k * 0.25, max: k * 4, prises: [], deux: null, retour: null, visees: new Map(),
      };
      flottant(cible, maintenant);
      appliquerPose(pivot, cible);
      vibrer(m, 0.5, 40);
      Sons.jouer('carte');
    }

    // Au-dessus de la carte, en tournant lentement ; il surgit en grandissant (avec un léger dépassement).
    function flottant(sortie, maintenant) {
      const a = clamp((maintenant - s.t0) / APPARITION, 0, 1);
      const surgit = 1 + 2.70158 * (a - 1) ** 3 + 1.70158 * (a - 1) ** 2;
      sortie.pos.copy(s.plat.pos);
      sortie.pos.y += HAUTEUR + Math.sin(maintenant / 700) * 0.04;
      sortie.quat.setFromAxisAngle(HAUT, s.angle);
      sortie.echelle = Math.max(0.001, s.echelle * surgit);
      return sortie;
    }

    function maj(maintenant, dt) {
      if (!s) return;
      if (T.entite(s.e.cle) !== s.e || s.e.sortie) { fermer(maintenant); return; }
      const kc = douce(clamp((maintenant - s.t0) / 260, 0, 1));
      s.copie.position.lerpVectors(s.depart.pos, s.plat.pos, kc);
      s.copie.quaternion.copy(s.depart.quat).slerp(s.plat.quat, kc);
      const p = s.pivot;
      if (s.deux) {
        // Deux mains : l'écart entre elles donne la taille, leur axe la rotation, leur milieu la position.
        const d = s.deux;
        posMain(d.a, pA);
        posMain(d.b, pB);
        const ecart = pB.clone().sub(pA);
        const l = Math.max(0.05, ecart.length());
        qTmp.setFromUnitVectors(d.v0, ecart.divideScalar(l));
        const ech = clamp(d.s0 * (l / d.d0), s.min, s.max);
        p.quaternion.copy(qTmp).multiply(d.q0);
        p.scale.setScalar(ech);
        p.position.copy(d.decalage).applyQuaternion(qTmp).multiplyScalar(ech / d.s0).add(pA.add(pB).multiplyScalar(0.5));
      } else if (s.prises.length) {
        // Une main : le modèle lui est attaché tel qu'elle l'a pris.
        const pr = s.prises[0];
        tmpM.multiplyMatrices(repereMain(pr.m).matrixWorld, pr.decalage);
        tmpM.decompose(p.position, p.quaternion, p.scale);
      } else {
        s.angle += dt * 0.0006;
        flottant(cible, maintenant);
        if (s.retour) {
          const k = douce(clamp((maintenant - s.retour.t0) / RETOUR, 0, 1));
          const r = s.retour.depart;
          p.position.lerpVectors(r.pos, cible.pos, k);
          p.quaternion.copy(r.quat).slerp(cible.quat, k);
          p.scale.setScalar(r.echelle + (cible.echelle - r.echelle) * k);
          if (k >= 1) s.retour = null;
        } else appliquerPose(p, cible);
      }
    }

    // Repart de la pose actuelle du modèle à chaque main qui le prend ou le lâche : rien ne saute.
    function recaler() {
      const p = s.pivot;
      p.updateMatrix();
      s.deux = null;
      if (s.prises.length === 1) {
        const pr = s.prises[0];
        pr.decalage = new THREE.Matrix4().copy(repereMain(pr.m).matrixWorld).invert().multiply(p.matrix);
      } else if (s.prises.length >= 2) {
        const [a, b] = s.prises.slice(-2).map((x) => x.m);
        posMain(a, pA);
        posMain(b, pB);
        const v0 = pB.clone().sub(pA);
        const d0 = Math.max(0.05, v0.length());
        s.deux = {
          a, b, d0, v0: v0.divideScalar(d0), q0: p.quaternion.clone(), s0: p.scale.x,
          decalage: p.position.clone().sub(pA.clone().add(pB).multiplyScalar(0.5)),
        };
      }
    }

    function saisir(m) {
      s.retour = null;
      s.prises = s.prises.filter((x) => x.m !== m);
      s.prises.push({ m, decalage: null });
      recaler();
      vibrer(m, 0.4, 25);
    }

    const tient = (m) => !!s && s.prises.some((x) => x.m === m);

    function relacher(m, maintenant) {
      if (!tient(m)) return;
      s.prises = s.prises.filter((x) => x.m !== m);
      if (s.prises.length) { recaler(); return; }
      s.deux = null;
      const p = s.pivot;
      s.echelle = p.scale.x;
      s.angle = lacetDe(p.quaternion);
      s.retour = { depart: { pos: p.position.clone(), quat: p.quaternion.clone(), echelle: p.scale.x }, t0: maintenant };
      vibrer(m, 0.2, 15);
    }

    // De près (la main dans le modèle ou sur la carte) ou au laser. Gâchette index : prendre le modèle, ou la carte.
    function viser(m, ray, b, maintenant) {
      if (!s) return false;
      posMain(m, pA);
      s.pivot.updateMatrixWorld(true);
      centre.set(0, s.hauteur / 2, 0);
      s.pivot.localToWorld(centre);
      const dModele = pA.distanceTo(centre) - Math.max(0.6, Modeles.RAYON_MAX * s.pivot.scale.x);
      const dCarte = pA.distanceTo(s.copie.position) - 0.9;
      let quoi = null;
      if (dModele < 0 || dCarte < 0) quoi = dModele < dCarte ? 'modele' : 'carte';
      else {
        const h = ray.intersectObjects([s.copie, s.pivot], true)[0];
        if (h) {
          quoi = h.object === s.copie ? 'carte' : 'modele';
          montrerLaser(m, h.distance);
        }
      }
      if (!quoi) { s.visees.delete(m); return false; }
      if (s.visees.get(m) !== quoi) vibrer(m, 0.08, 8);
      s.visees.set(m, quoi);
      if (b.f.index) {
        if (quoi === 'modele') saisir(m);
        else reprendre(m, maintenant);
      }
      return true;
    }

    function retirerModele() {
      scene.remove(s.pivot);
      s.pivot.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((x) => x.dispose());
      });
    }

    // La carte revient dans la main, comme prise sur la table ; le modèle disparaît.
    function reprendre(m, maintenant) {
      const { e, info, copie } = s;
      retirerModele();
      s = null;
      const depart = pose();
      depart.pos.copy(copie.position);
      depart.quat.copy(copie.quaternion);
      depart.echelle = copie.scale.x;
      m.tenue = {
        e, info, copie, actionnable: false, depart, t0: maintenant, duree: 230,
        aimant: null, dernierAimant: null, mix: 0, refus: 0, fiche: false,
      };
      vibrer(m, 0.4, 30);
      Sons.jouer('carte');
    }

    // Le modèle disparaît et la carte retourne au-dessus de son bâtiment (maintenant null : tout disparaît d'un coup).
    function fermer(maintenant) {
      if (!s) return;
      retirerModele();
      if (maintenant === null) detruireCopie(s.copie);
      else renvoyer(s, maintenant);
      s = null;
    }

    // Le bâtiment sorti et sa carte, pour l'adversaire (envoyerPose) : null s'il n'y en a pas.
    const sorti = () => s && { cle: s.e.cle, pivot: s.pivot, copie: s.copie };

    return { ouvrir, maj, viser, tient, relacher, fermer, sorti };
  })();

  // ---------- Halo d'aimant et bulle de texte ----------

  function creerHalo() {
    const h = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.62, 40),
      new THREE.MeshBasicMaterial({ color: COUL.vert, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    h.rotation.x = -Math.PI / 2;
    h.visible = false;
    h.renderOrder = 4;
    return h;
  }

  function creerBulle() {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 128;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }));
    sprite.scale.set(4, 0.5, 1);
    sprite.renderOrder = 26;   // au-dessus de la carte tenue (voir tenuDessus)
    sprite.visible = false;
    return { sprite, cv, fin: 0 };
  }

  function montrerBulle(m, texte, couleur, duree) {
    const { cv, sprite } = m.bulle;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.font = `bold 46px ${POLICE}`;
    const l = Math.min(cv.width - 8, ctx.measureText(texte).width + 60);
    ctx.fillStyle = 'rgba(28, 20, 12, .88)';
    ctx.strokeStyle = couleur;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect((cv.width - l) / 2, 10, l, 108, 28);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff6e0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texte, cv.width / 2, 66, cv.width - 70);
    sprite.material.map.needsUpdate = true;
    if (!sprite.parent) scene.add(sprite);
    sprite.visible = true;
    m.bulle.fin = duree ? performance.now() + duree : 0;
    placerBulle(m);
  }

  function placerBulle(m) {
    const b = m.bulle;
    if (b.fin && performance.now() > b.fin) { b.sprite.visible = false; return; }
    const t = m.tenue;
    if (!t) return;
    b.sprite.position.copy(t.copie.position).addScaledVector(HAUT, 0.9 * t.copie.scale.x);
  }

  // ---------- Fiche de la carte tenue (A / B) ----------

  function basculerFiche(m) {
    if (m.tenue.fiche) { fermerFiche(m); return; }
    m.tenue.fiche = true;
    if (!m.fiche) {
      const cv = document.createElement('canvas');
      cv.width = 1200;
      cv.height = 750;
      const tex = new THREE.CanvasTexture(cv);
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.75), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      mesh.renderOrder = 6;
      m.fiche = { mesh, cv, tex };
    }
    scene.add(m.fiche.mesh);
    const info = m.tenue.info;
    const actionnable = m.tenue.actionnable;
    dessinerFiche(m.fiche, info, actionnable, null);
    T.imageNette(info).then((cv) => {
      if (m.tenue && m.tenue.info === info && m.tenue.fiche) dessinerFiche(m.fiche, info, actionnable, cv);
    });
    placerFiche(m);
    vibrer(m, 0.2, 15);
  }

  function fermerFiche(m) {
    if (m.tenue) m.tenue.fiche = false;
    if (m.fiche && m.fiche.mesh.parent) scene.remove(m.fiche.mesh);
  }

  // À côté de la carte tenue (à droite pour la main droite, à gauche pour la gauche), tournée vers les yeux.
  function placerFiche(m) {
    const t = m.tenue;
    const mesh = m.fiche.mesh;
    tmpV.copy(posTete).sub(t.copie.position).normalize();
    const cote = V().crossVectors(HAUT, tmpV).normalize();
    const sens = m.source && m.source.handedness === 'left' ? -1 : 1;
    mesh.position.copy(t.copie.position).addScaledVector(cote, sens * (0.45 * t.copie.scale.x + 1.55)).addScaledVector(tmpV, 0.3);
    mesh.lookAt(posTete);
  }

  // La fiche : l'image de la carte en grand, son nom, ce qu'elle coûte et ce qu'on peut en faire.
  function dessinerFiche(f, info, actionnable, image) {
    const { cv } = f;
    const ctx = cv.getContext('2d');
    const W = cv.width;
    const H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = COUL.parchemin;
    ctx.strokeStyle = COUL.or;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(5, 5, W - 10, H - 10, 34);
    ctx.fill();
    ctx.stroke();
    // Image à gauche, sur toute la hauteur (ou toute la largeur de sa colonne pour une tuile).
    const colonne = 480;
    if (image) {
      const k = Math.min(colonne / image.width, (H - 60) / image.height);
      const l = image.width * k;
      const h = image.height * k;
      ctx.drawImage(image, 30 + (colonne - l) / 2, (H - h) / 2, l, h);
    }
    const x = 30 + colonne + 40;
    const largeur = W - x - 40;
    const s = Jeu.etat();
    const ji = jeu.joueur();
    let nom = '';
    const lignes = [];
    if (info.carte) {
      const c = info.carte;
      nom = c.name;
      if (info.marche) {
        const cc = Jeu.calculerCout(ji, c.cout, c);
        lignes.push([`Coût : ${cc.possible ? prix(cc) : impossible(cc)}`, cc.possible ? '#2f7a3e' : '#a3322a', true]);
        if (cc.commerce) lignes.push([`dont ${cc.commerce} d'achat à l'adversaire`, '#6b5a45']);
        lignes.push([`Vente : +${Jeu.prixVente(ji)} pièces`, COUL.encre]);
        // Ce que coûterait chaque monument pas encore bâti, comme dans la fenêtre de la version PC.
        s.joueurs[ji].monuments.forEach((mo) => {
          const etape = mo.def.etapes[mo.construites];
          if (!etape) return;
          const cm = Jeu.calculerCout(ji, etape.cout);
          lignes.push([`${mo.def.nom} : ${cm.possible ? prix(cm) : impossible(cm)}`, cm.possible ? '#2f7a3e' : '#a3322a']);
        });
        if (!actionnable) {
          lignes.push([info.accessible ? "Ce n'est pas ton tour" : 'Pas encore libre', '#6b5a45']);
        }
      } else lignes.push(['Lecture seule', '#6b5a45']);
    } else if (info.monument) {
      const mo = s.joueurs[info.monument.ji].monuments[info.monument.mi];
      nom = mo.def.nom;
      const n = mo.def.etapes.length;
      lignes.push([mo.construites >= n ? 'Achevé' : `Étape ${mo.construites + 1} sur ${n}`, COUL.encre, true]);
      lignes.push([info.monument.ji === ji ? 'Ton monument' : "Monument de l'adversaire", '#6b5a45']);
    } else if (info.decouverte) {
      nom = info.decouverte.nom;
      lignes.push(['Découverte', '#2f7a3e', true]);
      if (info.decouverte.texte) lignes.push([info.decouverte.texte, COUL.encre]);
    }
    lignes.push(['A / B : fermer la fiche', '#8a7a62']);
    ctx.fillStyle = COUL.encre;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `bold 54px ${POLICE}`;
    let y = 60;
    for (const l of decouper(ctx, nom, largeur)) { ctx.fillText(l, x, y); y += 64; }
    y += 24;
    for (const [texte, couleur, gras] of lignes) {
      ctx.font = `${gras ? 'bold ' : ''}36px ${POLICE}`;
      ctx.fillStyle = couleur;
      for (const l of decouper(ctx, texte, largeur)) { ctx.fillText(l, x, y); y += 44; }
      y += 10;
    }
    f.tex.needsUpdate = true;
  }

  function decouper(ctx, texte, largeur) {
    const out = [];
    let l = '';
    for (const mot of String(texte).split(' ')) {
      const essai = l ? `${l} ${mot}` : mot;
      if (ctx.measureText(essai).width > largeur && l) { out.push(l); l = mot; } else l = essai;
    }
    if (l) out.push(l);
    return out;
  }

  // ---------- Carte d'un livre de la bibliothèque, en grand à côté du livre ----------

  const ApercuBiblio = (() => {
    let mesh = null;
    let cle = null;
    const textures = new Map();
    return {
      maj() {
        const c = lieu === 'biblio' && T.biblio.etat().carte;
        if (!c) { if (mesh) mesh.visible = false; cle = null; return; }
        if (!mesh) {
          mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true }));
          mesh.renderOrder = 6;
        }
        if (!mesh.parent) scene.add(mesh);
        if (cle !== c.id) {
          cle = c.id;
          if (!textures.has(c.id)) {
            const im = new Image();
            const t = { tex: new THREE.Texture(im), ratio: 0.71 };
            t.tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
            im.onload = () => { t.tex.needsUpdate = true; t.ratio = im.width / im.height; };
            im.src = T.biblio.image(c);
            textures.set(c.id, t);
          }
          mesh.material.map = textures.get(c.id).tex;
          mesh.material.needsUpdate = true;
        }
        const ratio = textures.get(cle).ratio;
        const p = T.biblio.poses();
        // À droite du livre ouvert, au-delà du bouton du livre suivant, un peu en avant, tournée vers la tête.
        const droite = V(1, 0, 0).applyQuaternion(p.tete.quat);
        mesh.position.copy(p.livre.pos).addScaledVector(droite, 7.4);
        tmpV.copy(posTete).sub(mesh.position).normalize();
        mesh.position.addScaledVector(tmpV, 0.8);
        mesh.lookAt(posTete);
        mesh.scale.set(4.4 * ratio, 4.4, 1);
        mesh.visible = true;
      },
      cacher() { if (mesh) scene.remove(mesh); cle = null; },
    };
  })();

  // ---------- Panneaux : la page dans le casque ----------
  // Chaque panneau copie une partie de la page en image (SVG foreignObject → toile → texture), à chaque changement.
  // Le laser y vise un point ; le clic est rejoué sur le vrai élément de la page, qui reste la seule référence.
  // L'écran, devant le joueur, porte les fenêtres (choix, livre des noms, règles, avis, boutons de la bibliothèque) ;
  // il est transparent là où la page n'a rien d'affiché, et le laser passe alors au travers.

  const Panneaux = (() => {
    const ECRAN = [
      '#modale:not([hidden])', '#livre', 'dialog[open]', '#avis:not([hidden])', '#bandeau-reseau:not([hidden])',
      '#biblio-ui:not([hidden])', '.annonce', '.victoire',
    ];
    const INTERACTIFS = 'button, a[href], input, select, textarea, label, summary, [role="button"], [data-mode], [data-action]';
    // Ce qui ne s'imprime pas : animations et transitions (l'image fige l'instant), fond de la page, curseurs dessinés.
    const CSS_COPIE = `
      *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
      html, body { background: transparent !important; overflow: hidden !important; }
      [data-coquille]::before, [data-coquille]::after { display: none !important; }
      .curseur, #apercu-carte, .compte-prod { display: none !important; }`;
    const visible = (el) => el && el.getClientRects().length > 0;
    const trouver = (sels) => sels.flatMap((s) => [...document.querySelectorAll(s)]).filter(visible);
    const rectDe = (sel) => () => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return { x: r.left, y: r.top, w: Math.max(1, r.width), h: Math.max(1, r.height) };
    };
    const liste = [
      { id: 'ecran', racines: () => trouver(ECRAN), zone: () => ({ x: 0, y: 0, w: innerWidth, h: innerHeight }), traverse: true },
      { id: 'entete', racines: () => trouver(['#entete']), zone: rectDe('#entete'), table: true },
      { id: 'hudLoin', racines: () => trouver(['#hud-loin']), zone: rectDe('#hud-loin'), table: true, inerte: true },
      { id: 'hudPres', racines: () => trouver(['#hud-pres']), zone: rectDe('#hud-pres'), table: true, inerte: true },
    ];
    let observateur = null;
    let feuille = null;

    for (const p of liste) {
      p.mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.FrontSide }),
      );
      p.mesh.renderOrder = 8;
      p.mesh.visible = false;
      Object.assign(p, { sale: true, enCours: false, dernier: 0, sig: '', courantes: [], rendue: null, pret: false, anime: 0 });
    }

    function feuilleCSS() {
      if (feuille !== null) return feuille;
      feuille = [...document.styleSheets].map((sh) => {
        try { return [...sh.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; }
      }).join('\n');
      return feuille;
    }

    const fixer = (c, r) => {
      const st = {
        position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
        margin: '0', transform: 'none', 'box-sizing': 'border-box',
      };
      for (const [k, v] of Object.entries(st)) c.style.setProperty(k, v, 'important');
    };

    // Ancêtre d'un élément copié : sans contenu ni apparence propre, mais avec ses classes et attributs
    // (les règles de la feuille de style s'appliquent comme sur la page).
    function coquille(a) {
      const c = a.cloneNode(false);
      c.setAttribute('data-coquille', '');
      if (getComputedStyle(a).position !== 'fixed') {
        fixer(c, a.getBoundingClientRect());
        for (const [k, v] of [['background', 'transparent'], ['border-color', 'transparent'], ['box-shadow', 'none']]) c.style.setProperty(k, v, 'important');
      }
      return c;
    }

    // Copie complète, avec ce que cloneNode ne reprend pas : valeur des champs, image des toiles, animations.
    // Pendant la session, la page n'est plus dessinée et ses animations peuvent rester figées à leur début :
    // la copie montre donc toujours leur état final (celui de la feuille de style pour une animation CSS,
    // la dernière image clé pour une animation lancée par le script qui reste sur sa fin).
    function copie(el) {
      const c = el.cloneNode(true);
      const src = [el, ...el.querySelectorAll('*')];
      const dst = [c, ...c.querySelectorAll('*')];
      src.forEach((s, i) => {
        const d = dst[i];
        if (s.tagName === 'INPUT') d.setAttribute('value', s.value + (s === document.activeElement && enSession ? '|' : ''));
        else if (s.tagName === 'TEXTAREA') d.textContent = s.value;
        for (const a of s.getAnimations ? s.getAnimations() : []) {
          if (a.animationName !== undefined || a.transitionProperty !== undefined || !a.effect) continue;
          const remplissage = a.effect.getComputedTiming().fill;
          if (remplissage !== 'forwards' && remplissage !== 'both') continue;
          const images = a.effect.getKeyframes();
          const finale = images[images.length - 1] || {};
          for (const [k, v] of Object.entries(finale)) {
            if (!['offset', 'computedOffset', 'easing', 'composite'].includes(k)) d.style[k] = v;
          }
        }
        if (s.tagName === 'CANVAS') {
          try {
            const im = document.createElement('img');
            im.src = s.toDataURL();
            im.className = s.className;
            im.setAttribute('style', s.getAttribute('style') || '');
            d.replaceWith(im);
          } catch { /* toile illisible : laissée vide */ }
        }
      });
      cacherDos(el, src, dst);
      if (getComputedStyle(el).position !== 'fixed' || modal(el)) fixer(c, el.getBoundingClientRect());
      return c;
    }

    // Faces vues de dos (backface-visibility: hidden, comme la couverture du livre des noms et sa page de gauche) :
    // l'image à plat ne sait pas les cacher, et la page de gauche se peignait par-dessus la couverture. On compose
    // les transformations de la face et de ses ancêtres (celles de la copie, animations comprises) : de dos, cachée.
    function cacherDos(racine, src, dst) {
      const copieDe = new Map(src.map((s, i) => [s, dst[i]]));
      src.forEach((s, i) => {
        if (getComputedStyle(s).backfaceVisibility !== 'hidden') return;
        const chaine = [];
        for (let a = s; a; a = a === racine ? null : a.parentElement) chaine.unshift(a);
        let m = new DOMMatrix();
        for (const a of chaine) {
          const tr = copieDe.get(a).style.transform || getComputedStyle(a).transform;
          if (!tr || tr === 'none') continue;
          try { m = m.multiply(new DOMMatrix(tr)); } catch { /* transformation illisible : ignorée */ }
        }
        if (m.m33 < 0) dst[i].style.setProperty('visibility', 'hidden', 'important');
      });
    }

    // Fenêtre ouverte par showModal (règles) : sa copie n'est plus « modale », on la fige à sa place.
    function modal(el) {
      try { return el.matches('dialog:modal'); } catch { return el.tagName === 'DIALOG'; }
    }

    async function rasteriser(racines, zone, echelle, cv) {
      const coqHtml = document.documentElement.cloneNode(false);
      const style = document.createElement('style');
      style.textContent = feuilleCSS() + CSS_COPIE;
      coqHtml.append(style);
      const coqBody = document.body.cloneNode(false);
      coqHtml.append(coqBody);
      const coquilles = new Map([[document.documentElement, coqHtml], [document.body, coqBody]]);
      for (const el of racines) {
        const chaine = [];
        let a = el.parentElement;
        while (a && !coquilles.has(a)) { chaine.unshift(a); a = a.parentElement; }
        if (!a) continue;
        let parent = coquilles.get(a);
        for (const x of chaine) {
          const c = coquille(x);
          parent.append(c);
          coquilles.set(x, c);
          parent = c;
        }
        parent.append(copie(el));
      }
      const xhtml = new XMLSerializer().serializeToString(coqHtml);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${innerWidth}" height="${innerHeight}">`
        + `<foreignObject x="0" y="0" width="100%" height="100%">${xhtml}</foreignObject></svg>`;
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      const l = Math.max(1, Math.round(zone.w * echelle));
      const h = Math.max(1, Math.round(zone.h * echelle));
      if (!cv || cv.width !== l || cv.height !== h) {
        cv = document.createElement('canvas');
        cv.width = l;
        cv.height = h;
      }
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, l, h);
      ctx.drawImage(img, zone.x, zone.y, zone.w, zone.h, 0, 0, l, h);
      return cv;
    }

    async function rendre(p, racines) {
      p.enCours = true;
      p.sale = false;
      p.dernier = performance.now();
      const zone = p.zone();
      try {
        const avant = p.cv;
        // Une fois et demie la finesse de la page, sans dépasser 2400 points de large (mémoire du casque).
        const cv = await rasteriser(racines, zone, Math.min(1.5, 2400 / zone.w), avant);
        p.cv = cv;
        if (!p.tex || cv !== avant) {
          if (p.tex) p.tex.dispose();
          p.tex = new THREE.CanvasTexture(cv);
          p.tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
          p.mesh.material.map = p.tex;
          p.mesh.material.needsUpdate = true;
        } else p.tex.needsUpdate = true;
        p.rendue = zone;
        p.pret = true;
        placer1(p);
      } catch (err) {
        console.warn('Panneau VR', p.id, err);
      }
      p.enCours = false;
    }

    // Les panneaux de table : en-tête et adversaire en haut, au-delà de la table ; ses propres infos au bord, en bas.
    function placer1(p) {
      if (!p.rendue) return;
      const rep = repere();
      const avantV = V(0, 0, -1).applyQuaternion(rep.quat);
      const z = p.rendue;
      if (p.id === 'ecran' && lieu === 'biblio') return placerEcranBiblio(p);
      // Largeur dans la salle de toute la largeur de la page (10 unités = 1 m).
      const largeurs = { ecran: 11, entete: 9.6, hudLoin: 9.6, hudPres: 5.5 };
      const upp = largeurs[p.id] / innerWidth;
      p.mesh.scale.set(z.w * upp, z.h * upp, 1);
      const centre = rep.pos.clone();
      if (p.id === 'ecran') {
        // Le centre de la page tombe au centre de l'écran, à 66 cm devant les yeux, un peu plus bas qu'eux.
        const dx = z.x + z.w / 2 - innerWidth / 2;
        const dy = z.y + z.h / 2 - innerHeight / 2;
        centre.addScaledVector(avantV, 6.6).add(V(dx * upp, -0.6 - dy * upp, 0).applyQuaternion(rep.quat));
      } else if (p.id === 'entete') {
        centre.addScaledVector(avantV, 11).addScaledVector(HAUT, 3.6);
      } else if (p.id === 'hudLoin') {
        const ent = liste[1];
        const hEnt = ent.rendue ? ent.rendue.h * (largeurs.entete / innerWidth) : 0.5;
        centre.addScaledVector(avantV, 11).addScaledVector(HAUT, 3.6 - hEnt / 2 - (z.h * upp) / 2 - 0.12);
      } else {
        // Au bord de la table, devant soi : assez près pour ne rien cacher de sa cité.
        centre.addScaledVector(avantV, 1.9).addScaledVector(HAUT, -3.6);
      }
      p.mesh.position.copy(centre);
      p.mesh.lookAt(rep.pos);
    }

    // Dans la bibliothèque, l'écran recouvre exactement ce que voit la caméra de la page devant la cheminée :
    // les boutons (livres voisins, pages, retour) retrouvent leur place autour du livre ouvert.
    function placerEcranBiblio(p) {
      const po = T.biblio.poses();
      const r = document.getElementById('scene').getBoundingClientRect();
      const D = po.tete.pos.distanceTo(po.livre.pos) * 0.8;
      const upp = (2 * D * Math.tan(THREE.MathUtils.degToRad(po.fov / 2))) / Math.max(1, r.height);
      const z = p.rendue;
      const dx = z.x + z.w / 2 - (r.left + r.width / 2);
      const dy = z.y + z.h / 2 - (r.top + r.height / 2);
      p.mesh.position.set(dx * upp, -dy * upp, -D).applyQuaternion(po.tete.quat).add(po.tete.pos);
      p.mesh.quaternion.copy(po.tete.quat);
      p.mesh.scale.set(z.w * upp, z.h * upp, 1);
    }

    function surMutation(liste2) {
      for (const p of liste) {
        if (p.sale || !p.courantes.length) continue;
        if (liste2.some((r) => p.courantes.some((el) => el.contains(r.target)))) p.sale = true;
      }
    }

    return {
      ouvrir() {
        feuille = null;
        for (const p of liste) { scene.add(p.mesh); p.sale = true; p.sig = ''; }
        observateur = new MutationObserver(surMutation);
        observateur.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
        document.addEventListener('input', marquerTout, true);
      },
      fermer() {
        for (const p of liste) { scene.remove(p.mesh); p.mesh.visible = false; }
        if (observateur) observateur.disconnect();
        observateur = null;
        document.removeEventListener('input', marquerTout, true);
      },
      placer() { liste.forEach(placer1); },
      maj(maintenant) {
        for (const p of liste) {
          // Ce que vr3d.js montre en 3D (livre des noms, choix des monuments) n'est plus copié sur l'écran.
          const racines = p.table && lieu !== 'table' ? [] : p.racines().filter((el) => !VR3D.remplace(el));
          const sig = racines.map((el) => el.id || el.tagName).join(',');
          if (sig !== p.sig) { p.sig = sig; p.sale = true; }
          p.courantes = racines;
          p.mesh.visible = racines.length > 0 && p.pret;
          if (!racines.length) continue;
          // Une animation lancée ou retirée (livre qui s'ouvre, annonce qui s'efface) change l'image sans toucher à la page.
          if (maintenant - p.anime > 150) {
            p.anime = maintenant;
            const n = racines.reduce((s, el) => s + el.getAnimations({ subtree: true }).length, 0);
            if (n !== p.nAnim) { p.nAnim = n; p.sale = true; }
          }
          if (p.sale && !p.enCours && maintenant - p.dernier > 100) rendre(p, racines);
        }
      },
      // Panneau sous le rayon : { p, distance, page: { x, y }, el } ; null si le rayon passe à travers.
      toucher(r) {
        let meilleur = null;
        for (const p of liste) {
          // Les bandeaux d'informations ne se cliquent pas : le laser passe au travers vers la table.
          if (!p.mesh.visible || !p.rendue || p.inerte) continue;
          const h = r.intersectObject(p.mesh, false)[0];
          if (!h || (meilleur && h.distance >= meilleur.distance)) continue;
          const z = p.rendue;
          const x = z.x + h.uv.x * z.w;
          const y = z.y + (1 - h.uv.y) * z.h;
          const el = document.elementFromPoint(x, y);
          const dedans = el && p.courantes.some((c) => c.contains(el));
          if (p.traverse && !dedans) continue;
          meilleur = { p, distance: h.distance, page: { x, y }, el: dedans ? el : null };
        }
        const h3 = VR3D.toucher(r);
        if (h3 && (!meilleur || h3.distance < meilleur.distance)) meilleur = h3;
        const hc = Clavier.toucher(r);
        if (hc && (!meilleur || hc.distance < meilleur.distance)) meilleur = hc;
        return meilleur;
      },
      // Rectangle (dans le repère du panneau) de l'élément cliquable visé, pour le surligner.
      rectInteractif(hit) {
        const cible = hit.el && hit.el.closest(INTERACTIFS);
        if (!cible || cible.disabled || !hit.p.courantes.some((c) => c.contains(cible))) return null;
        const r = cible.getBoundingClientRect();
        const z = hit.p.rendue;
        return {
          mesh: hit.p.mesh,
          cle: cible,
          u: (r.left + r.width / 2 - z.x) / z.w - 0.5,
          v: 0.5 - (r.top + r.height / 2 - z.y) / z.h,
          l: r.width / z.w,
          h: r.height / z.h,
        };
      },
      // Le clic du laser rejoué sur la page : appui, relâché, clic (et le champ visé prend la main pour le clavier).
      cliquer(hit) {
        if (hit.clavier) { Clavier.appuyer(hit.touche); return; }
        if (hit.vr3d) { VR3D.cliquer(hit.cible); return; }
        const el = hit.el;
        if (!el) return;
        const { x, y } = hit.page;
        const opts = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, buttons: 1, view: window };
        el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse', isPrimary: true }));
        el.dispatchEvent(new MouseEvent('mousedown', opts));
        const champ = el.closest('input, textarea, select');
        if (champ && !champ.disabled) champ.focus();
        el.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0, pointerType: 'mouse', isPrimary: true }));
        el.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
        if (typeof el.click === 'function') el.click();
        else el.dispatchEvent(new MouseEvent('click', { ...opts, buttons: 0 }));
      },
      // Point de la page → point de l'écran dans la salle (curseur de l'adversaire), ou null.
      versMonde(x, y) {
        const p = liste[0];
        if (!p.mesh.visible || !p.rendue) return null;
        const z = p.rendue;
        return p.mesh.localToWorld(V((x - z.x) / z.w - 0.5, 0.5 - (y - z.y) / z.h, 0.01));
      },
    };

    function marquerTout() { for (const p of liste) p.sale = true; }
  })();

  // ---------- Clavier virtuel ----------
  // Apparaît sous l'écran dès qu'un champ de texte de la page a la main (nom du joueur, code de partie).

  const Clavier = (() => {
    const RANGEES = [
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', { t: '⌫', l: 1.6 }],
      ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', 'é'],
      ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'è'],
      [{ t: '⇧', l: 1.6 }, 'w', 'x', 'c', 'v', 'b', 'n', 'ç', '-', { t: 'Entrée', l: 2.2 }],
      [{ t: ' ', l: 7, nom: 'Espace' }],
    ];
    const W = 1400;
    const H = 600;
    const MARGE = 24;
    const ECART = 10;
    let mesh = null;
    let cv = null;
    let tex = null;
    let maj = false;
    let touches = [];

    function disposer() {
      const unite = (W - 2 * MARGE) / 11.8;
      const hauteurT = (H - 2 * MARGE) / RANGEES.length;
      touches = [];
      RANGEES.forEach((rangee, ri) => {
        const defs = rangee.map((d) => (typeof d === 'string' ? { t: d, l: 1 } : d));
        const total = defs.reduce((s, d) => s + d.l, 0) * unite;
        let x = (W - total) / 2;
        for (const d of defs) {
          touches.push({ ...d, x: x + ECART / 2, y: MARGE + ri * hauteurT + ECART / 2, w: d.l * unite - ECART, h: hauteurT - ECART });
          x += d.l * unite;
        }
      });
    }

    function dessiner() {
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = COUL.bois;
      ctx.strokeStyle = COUL.or;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(3, 3, W - 6, H - 6, 30);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const k of touches) {
        const speciale = k.t.length > 1 || k.t === '⌫' || k.t === '⇧';
        ctx.fillStyle = k.t === '⇧' && maj ? '#e9c25a' : speciale ? '#d9c79c' : COUL.parchemin;
        ctx.strokeStyle = '#b88a2a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(k.x, k.y, k.w, k.h, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = COUL.encre;
        ctx.font = `bold ${k.t.length > 1 || k.nom ? 34 : 46}px ${POLICE}`;
        const texte = k.nom || (maj && k.t.length === 1 ? k.t.toUpperCase() : k.t);
        ctx.fillText(texte, k.x + k.w / 2, k.y + k.h / 2 + 2);
      }
      tex.needsUpdate = true;
    }

    function creer() {
      cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      tex = new THREE.CanvasTexture(cv);
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4 * H / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      mesh.renderOrder = 9;
      disposer();
      dessiner();
    }

    const champActif = () => {
      const a = document.activeElement;
      return a && a.matches('input:not([type]), input[type="text"], input[type="search"], input[type="number"], textarea') && !a.disabled
        && a.getClientRects().length > 0 ? a : null;
    };

    function taper(t) {
      const champ = champActif();
      if (!champ) return;
      if (t === 'Entrée') {
        const ev = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
        champ.dispatchEvent(ev);
        if (!ev.defaultPrevented && champ.form) champ.form.requestSubmit();
        return;
      }
      let v = champ.value;
      if (t === '⌫') v = v.slice(0, -1);
      else {
        if (champ.maxLength > 0 && v.length >= champ.maxLength) return;
        v += maj ? t.toUpperCase() : t;
      }
      champ.value = v;
      champ.dispatchEvent(new Event('input', { bubbles: true }));
    }

    return {
      maj() {
        const champ = enSession && champActif();
        if (!champ) { if (mesh && mesh.parent) scene.remove(mesh); return; }
        if (!mesh) creer();
        if (!mesh.parent) scene.add(mesh);
        // Devant soi, sous le regard (45 cm de large, à portée de laser), incliné vers les yeux. Près du bord de la
        // table, au-dessus de sa cité : jamais plus bas que 19 cm au-dessus du plateau (rien ne le traverse).
        const rep = repereYeux();
        mesh.position.copy(rep.pos).addScaledVector(V(0, 0, -1).applyQuaternion(rep.quat), 3.4).addScaledVector(HAUT, -2.2);
        mesh.position.y = Math.max(mesh.position.y, 1.9);
        mesh.lookAt(rep.pos);
      },
      toucher(r) {
        if (!mesh || !mesh.parent) return null;
        const h = r.intersectObject(mesh, false)[0];
        if (!h) return null;
        const x = h.uv.x * W;
        const y = (1 - h.uv.y) * H;
        const touche = touches.find((k) => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h);
        return { clavier: true, touche: touche || null, distance: h.distance };
      },
      // Centre d'une touche dans la salle (tests et diagnostic), ou null si le clavier est caché.
      toucheMonde(texte) {
        const k = touches.find((x) => x.t === texte || x.nom === texte);
        if (!k || !mesh || !mesh.parent) return null;
        mesh.updateMatrixWorld(true);
        const g = mesh.geometry.parameters;
        return mesh.localToWorld(V(((k.x + k.w / 2) / W - 0.5) * g.width, (0.5 - (k.y + k.h / 2) / H) * g.height, 0.01)).toArray();
      },
      rect(k) {
        if (!k) return null;
        return { mesh, cle: k, u: (k.x + k.w / 2) / W - 0.5, v: 0.5 - (k.y + k.h / 2) / H, l: k.w / W, h: k.h / H };
      },
      appuyer(k) {
        if (!k) return;
        if (k.t === '⇧') { maj = !maj; dessiner(); return; }
        taper(k.t);
        Sons.jouer('carte', 0, { volume: 0.6, vitesse: 1.4 });
        // Majuscule le temps d'une lettre, comme sur un téléphone.
        if (maj && k.t.length === 1) { maj = false; dessiner(); }
      },
    };
  })();

  // ---------- Curseur de l'adversaire, et le nôtre envoyé à l'adversaire ----------

  const Adversaire = (() => {
    let point = null;
    let loupe = null;
    const pos = V();
    let vu = false;

    // Loupe qui flotte au-dessus de la carte que l'adversaire regarde (sa fiche est ouverte chez lui) :
    // un cerclage à sa couleur, un verre clair et un manche, tournés vers nous.
    function creerLoupe() {
      const g = new THREE.Group();
      const cercle = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 10, 36), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const verre = new THREE.Mesh(new THREE.CircleGeometry(0.32, 32),
        new THREE.MeshBasicMaterial({ color: 0xc4e2f0, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      const manche = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 12), new THREE.MeshBasicMaterial({ color: 0x1b120a }));
      manche.position.set(0.42, -0.42, 0);
      manche.rotation.z = Math.PI / 4;
      g.add(cercle, verre, manche);
      g.traverse((o) => { if (o.isMesh) o.renderOrder = 15; });
      g.userData.cercle = cercle;
      scene.add(g);
      return g;
    }

    return {
      maj(dt) {
        const a = Reseau.enLigne() ? Curseurs.adversaire() : null;
        const p = a && a.position;
        let cible = null;
        if (p && p.table && lieu === 'table') cible = V(p.table.x, 0.08, p.table.z);
        else if (p && p.page) cible = Panneaux.versMonde(p.page.x, p.page.y);
        if (!cible) { if (point) point.visible = false; if (loupe) loupe.visible = false; vu = false; return; }
        if (!point) {
          point = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
          const anneau = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
          anneau.rotation.x = -Math.PI / 2;
          point.add(anneau);
          point.renderOrder = 15;
          scene.add(point);
          loupe = creerLoupe();
        }
        point.material.color.set(a.couleur);
        point.children[0].material.color.set(a.couleur);
        loupe.userData.cercle.material.color.set(a.couleur);
        if (!vu) pos.copy(cible);
        pos.lerp(cible, 1 - Math.exp(-dt / 60));
        point.position.copy(pos);
        point.visible = vu = true;
        // Sur une carte qui a une fiche : la loupe au-dessus, qui monte et descend doucement.
        loupe.visible = !!(p.table && p.cle);
        if (loupe.visible) {
          loupe.position.copy(pos);
          loupe.position.y += 0.75 + Math.sin(performance.now() / 300) * 0.05;
          tmpV.copy(posTete);
          tmpV.y = loupe.position.y;
          loupe.lookAt(tmpV);
        }
      },
      cacher() { if (point) point.visible = false; if (loupe) loupe.visible = false; vu = false; },
    };
  })();

  function envoyerCurseur() {
    const m = mainActive;
    let c = null;
    if (lieu === 'table' && m && m.tenue) {
      const p = m.tenue.copie.position;
      c = { table: { x: +p.x.toFixed(2), z: +p.z.toFixed(2), cle: m.tenue.e.cle } };
    } else if (m && m.visee) c = m.visee;
    Curseurs.vr(c);
  }

  // ---------- Ce que l'adversaire voit de nous (avatar.js) ----------
  // Une quinzaine de fois par seconde : la tête, chaque manette (et son laser), les cartes hors de la table (tenues,
  // ou qui y retournent en glissant) et le bâtiment sorti. En positions de la scène : les mêmes des deux côtés
  // de la table, chacun n'étant assis que d'un côté différent.

  const ENVOI_POSE = 66;
  let dernierePose = 0;
  const arrondi = (v) => Math.round(v * 1000) / 1000;
  // Position, orientation et taille d'une matrice du monde : [x, y, z, qx, qy, qz, qw, taille].
  function poseDe(matrice) {
    matrice.decompose(tmpV, tmpQ, tmpS);
    return [...tmpV.toArray(), ...tmpQ.toArray(), tmpS.x].map(arrondi);
  }
  const bout = V();

  function envoyerPose(maintenant) {
    if (!Reseau.enLigne() || maintenant - dernierePose < ENVOI_POSE) return;
    dernierePose = maintenant;
    tmpM.multiplyMatrices(support.matrixWorld, camVR.matrix);
    const tetePose = poseDe(tmpM).slice(0, 7);
    const mainsPose = mains.map((m) => {
      const o = m.prise.visible ? m.prise : m.rayon;
      if (!m.source || !o.visible) return null;
      const main = { p: poseDe(o.matrixWorld).slice(0, 7) };
      // La main est cachée tant qu'elle tient une carte (voir image).
      if (m.tenue) main.cache = 1;
      if (m.laser.visible) {
        m.rayon.getWorldPosition(tmpS);
        bout.set(0, 0, -m.laser.scale.z);
        m.rayon.localToWorld(bout);
        main.laser = [...tmpS.toArray(), ...bout.toArray()].map(arrondi);
      }
      return main;
    });
    const cartes = [];
    const carte = (e, copie) => { copie.updateMatrixWorld(); cartes.push({ cle: e.cle, p: poseDe(copie.matrixWorld) }); };
    mains.forEach((m) => { if (m.tenue) carte(m.tenue.e, m.tenue.copie); });
    retours.forEach((r) => carte(r.e, r.copie));
    const sorti = Inspection.sorti();
    let modele = null;
    if (sorti) {
      carte({ cle: sorti.cle }, sorti.copie);
      sorti.pivot.updateMatrixWorld();
      modele = { cle: sorti.cle, p: poseDe(sorti.pivot.matrixWorld) };
    }
    Reseau.envoyer({ t: 'vr', lieu, tete: tetePose, mains: mainsPose, cartes, modele });
  }

  // ---------- Profil du casque : une scène bien moins chère à dessiner ----------
  // Pendant la session (tout est défait à la sortie, la page n'en voit rien) :
  // - matériaux physiques remplacés par des matériaux simples (Lambert, Phong pour ce qui est à facettes),
  //   recopiés à chaque image (couleur, opacité, image) pour suivre ce que la table leur fait ;
  // - cartes et tuiles : seules leurs faces dessus et dessous sont dessinées, pas leurs quatre tranches ;
  // - plateau, trésors et monuments fusionnés en quelques blocs (refaits quand ils changent) ;
  // - côté table (table3d.js) : pas d'ombres, deux lumières, salle cachée, icônes plates dans les bandeaux.
  // Seulement dans le navigateur d'un casque autonome : en PCVR, la carte graphique du PC dessine la scène complète.

  const Allege = (() => {
    const CALQUE_CACHE = 6;   // calque des pièces remplacées par une fusion : la caméra du casque ne le voit pas
    const PROPRIETES = ['transparent', 'opacity', 'side', 'alphaTest', 'depthWrite', 'depthTest', 'visible', 'blending',
      'vertexColors', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'toneMapped', 'colorWrite'];
    const copies = new Map();      // matériau de la table → matériau simple
    const maillages = new Map();   // maillage → { materiau, applique, geometrie } (pour tout remettre)
    const reduites = new Map();    // géométrie de boîte → { avecDos, sansDos }
    const fusions = new Map();     // racine → { sig, blocs, caches }
    let image = 0;

    function simple(m) {
      if (!m || !m.isMeshStandardMaterial) return m;
      let c = copies.get(m);
      if (c) return c;
      // Pages des livres : elles s'éclairent elles-mêmes sur PC (image en émission) ; sous l'éclairage simple du
      // casque, cela les délavait en un voile beige. Ici, l'image telle quelle, sans lumière : nette et lisible.
      if (m.userData.page) {
        c = new THREE.MeshBasicMaterial({ color: 0xf2f2f2 });
        for (const k of PROPRIETES) c[k] = m[k];
        c.map = m.map;
        c.userData.original = m;   // table3d.js y pose les images des pages (poserTexture)
        copies.set(m, c);
        return c;
      }
      c = m.flatShading
        ? new THREE.MeshPhongMaterial({ flatShading: true, shininess: 8, specular: 0x0c0c0c })
        : new THREE.MeshLambertMaterial();
      for (const k of PROPRIETES) c[k] = m[k];
      c.color.copy(m.color);
      c.emissive.copy(m.emissive);
      c.emissiveIntensity = m.emissiveIntensity;
      c.map = m.map;
      c.emissiveMap = m.emissiveMap;
      c.alphaMap = m.alphaMap;
      copies.set(m, c);
      return c;
    }

    // La même boîte sans ses tranches : mêmes sommets, seuls les groupes du dessus (et du dessous) restent.
    function reduite(geo, dos) {
      let r = reduites.get(geo);
      if (!r) reduites.set(geo, r = {});
      const cle = dos ? 'avecDos' : 'sansDos';
      if (!r[cle]) {
        const g = new THREE.BufferGeometry();
        g.setIndex(geo.index);
        for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
        g.groups = geo.groups.filter((x) => x.materialIndex === 2 || (dos && x.materialIndex === 3)).map((x) => ({ ...x }));
        g.computeBoundingSphere();
        g.computeBoundingBox();
        r[cle] = g;
      }
      return r[cle];
    }

    function convertir(o) {
      if (!o.isMesh) return;
      const e = maillages.get(o);
      if (e && o.material === e.applique) return;
      const origine = o.material;
      const nouveau = Array.isArray(origine) ? origine.map(simple) : simple(origine);
      const change = Array.isArray(origine) ? nouveau.some((m, i) => m !== origine[i]) : nouveau !== origine;
      // Carte ou tuile de la table : une boîte à six faces, dont quatre tranches minces qu'on ne voit pas.
      const boite = Array.isArray(origine) && origine.length === 6 && o.geometry.type === 'BoxGeometry'
        && o.parent && o.parent.userData.cle;
      if (!change && !boite) return;
      maillages.set(o, { materiau: origine, applique: nouveau, geometrie: e ? e.geometrie : boite ? o.geometry : null });
      o.material = nouveau;
      if (boite) o.geometry = reduite(o.geometry, origine[3] !== origine[0]);
    }

    function synchroniser() {
      for (const [m, c] of copies) {
        if (!c.isMeshBasicMaterial) {
          c.color.copy(m.color);
          c.emissive.copy(m.emissive);
          c.emissiveIntensity = m.emissiveIntensity;
        }
        c.opacity = m.opacity;
        c.transparent = m.transparent;
        c.visible = m.visible;
        c.depthWrite = m.depthWrite;
        if (c.map !== m.map) { c.map = m.map; c.needsUpdate = true; }
      }
    }

    // Fusion : toutes les pièces visibles et sans image d'une racine, regroupées par sorte de matériau (la couleur
    // passe dans les sommets) ; les pièces transparentes, elles, seulement avec celles qui partagent leur matériau
    // (les parties « fantômes » d'un monument). Les pièces d'origine restent là, sur un calque que le casque ne voit pas.
    const m4 = new THREE.Matrix4();
    // Une entrée de statiques() : une racine (fusion rangée sous elle, qui la suit si elle bouge), ou plusieurs
    // racines fusionnées ensemble sous un même parent (toute la salle d'un bloc, sous la scène).
    function fusionner(cle, racines, parent, sig, exclure) {
      parent.updateMatrixWorld(true);
      racines.forEach((r) => r.updateMatrixWorld(true));
      const inverse = new THREE.Matrix4().copy(parent.matrixWorld).invert();
      const lots = new Map();
      const caches = [];
      const parcourir = (o) => {
        if (!o.visible || o.userData.blocVR || o.userData.vivant || (exclure && exclure.has(o))) return;
        o.children.forEach(parcourir);
        // Objets répétés (les livres des étagères : des centaines de copies d'une même boîte) : déjà dessinés
        // d'un seul appel ; fondus, ils se réduisaient à leur forme de base, un petit cube gris.
        if (!o.isMesh || o.isInstancedMesh) return;
        const mats = [].concat(o.material);
        // Avec une image : seulement avec les pièces qui ont la même apparence, voir plus bas.
        const partageable = (m) => !!m.map;
        // Couleurs par sommet (modèles des monuments) : acceptées si elles sont en RGB, et seulement pour les pièces opaques.
        const sommets = o.geometry.attributes.color;
        if (mats.some((m) => !m || (m.vertexColors && (!sommets || sommets.itemSize !== 3 || partageable(m)))
          || m.alphaMap || !m.color || m.isShaderMaterial)) return;
        if (mats.some((m) => m.map) && !o.geometry.attributes.uv) return;
        const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        geo.applyMatrix4(m4.multiplyMatrices(inverse, o.matrixWorld));
        const facettes = mats.some((m) => m.flatShading);
        if (facettes || !geo.attributes.normal) geo.computeVertexNormals();
        const n = geo.attributes.position.count;
        const groupes = geo.groups.length ? geo.groups : [{ start: 0, count: n, materialIndex: 0 }];
        for (const g of groupes) {
          const m = Array.isArray(o.material) ? o.material[g.materialIndex] : o.material;
          if (!m) continue;
          // Transparent ou avec une image : seulement avec les pièces du même matériau (gardé tel quel).
          const partage = !!partageable(m);
          // Les pièces à facettes et les pièces lisses vont ensemble : leurs normales (calculées face par face pour
          // les premières) gardent leur aspect sous un même matériau simple. Moins de lots, moins d'appels de dessin.
          // Matériaux sans éclairage (lueurs) : entre eux seulement. Partagés : même image, même couleur, même transparence.
          const cle = partage
            ? `p|${m.type}|${m.map ? m.map.uuid : ''}|${m.color.getHex()}|${m.opacity}|${m.side}|${m.blending}|${m.depthWrite}|${m.alphaTest}`
            : `${m.transparent ? `t${m.opacity}|${m.depthWrite}|` : ''}${!m.emissive ? `b|${m.side}` : `${m.side}|${m.emissive.getHex()}|${m.emissiveIntensity}`}`;
          if (!lots.has(cle)) lots.set(cle, { m, partage, positions: [], normales: [], couleurs: [], uvs: [] });
          const lot = lots.get(cle);
          const fin = Math.min(g.start + g.count, n);
          lot.positions.push(geo.attributes.position.array.subarray(g.start * 3, fin * 3));
          lot.normales.push(geo.attributes.normal.array.subarray(g.start * 3, fin * 3));
          if (m.map) lot.uvs.push(geo.attributes.uv.array.subarray(g.start * 2, fin * 2));
          const couleurs = new Float32Array((fin - g.start) * 3);
          const parSommet = m.vertexColors && geo.attributes.color;
          for (let i = 0; i < couleurs.length; i += 3) {
            const s = parSommet ? parSommet.array : null;
            const j = g.start * 3 + i;
            couleurs[i] = m.color.r * (s ? s[j] : 1);
            couleurs[i + 1] = m.color.g * (s ? s[j + 1] : 1);
            couleurs[i + 2] = m.color.b * (s ? s[j + 2] : 1);
          }
          lot.couleurs.push(couleurs);
        }
        caches.push(o);
      };
      racines.forEach(parcourir);
      const f = { sig, blocs: [], caches: [] };
      fusions.set(cle, f);
      if (caches.length < 2) return;
      const concat = (parts) => {
        const a = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
        let i = 0;
        for (const p of parts) { a.set(p, i); i += p.length; }
        return a;
      };
      for (const lot of lots.values()) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(concat(lot.positions), 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(concat(lot.normales), 3));
        geo.computeBoundingSphere();
        let mat;
        if (lot.partage) {
          // Un seul matériau partagé : on garde le sien (version simple), qui suit ce que la table lui fait.
          mat = simple(lot.m);
          if (lot.uvs.length) geo.setAttribute('uv', new THREE.BufferAttribute(concat(lot.uvs), 2));
        } else {
          geo.setAttribute('color', new THREE.BufferAttribute(concat(lot.couleurs), 3));
          mat = lot.m.emissive ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshBasicMaterial({ vertexColors: true });
          mat.side = lot.m.side;
          // Pièces translucides (icônes estompées, parties « fantômes » d'un monument) : même transparence.
          if (lot.m.transparent) Object.assign(mat, { transparent: true, opacity: lot.m.opacity, depthWrite: lot.m.depthWrite });
          if (lot.m.emissive) {
            mat.emissive.copy(lot.m.emissive);
            mat.emissiveIntensity = lot.m.emissiveIntensity;
          }
          mat.userData.propre = true;
        }
        const bloc = new THREE.Mesh(geo, mat);
        bloc.userData.blocVR = true;
        parent.add(bloc);
        f.blocs.push(bloc);
      }
      for (const o of caches) {
        f.caches.push([o, o.layers.mask]);
        o.layers.set(CALQUE_CACHE);
      }
    }

    function defaire(racine) {
      const f = fusions.get(racine);
      fusions.delete(racine);
      if (!f) return;
      for (const b of f.blocs) {
        if (b.parent) b.parent.remove(b);
        b.geometry.dispose();
        if (b.material.userData.propre) b.material.dispose();
      }
      for (const [o, masque] of f.caches) o.layers.mask = masque;
    }

    // Pièces qui bougent d'elles-mêmes (flamme qui vacille, sable qui coule) : on relève leur position et leur forme
    // pendant une seconde avant de fusionner ; celles qui ont changé restent à part.
    const observations = new Map();   // racine → { n, etats: Map(maillage → empreinte), mobiles: Set }
    const empreinte = (o) => {
      const e = o.matrixWorld.elements;
      return `${e[0] + e[5] + e[10]}|${e[12]}|${e[13]}|${e[14]}|${o.geometry.attributes.position.version}|${o.visible}`;
    };
    function observer(cle, racines) {
      let obs = observations.get(cle);
      if (!obs) observations.set(cle, obs = { n: 0, etats: new Map(), mobiles: new Set() });
      racines.forEach((r) => r.traverse((o) => {
        if (!o.isMesh || o.userData.blocVR) return;
        const v = empreinte(o);
        const avant = obs.etats.get(o);
        if (avant !== undefined && avant !== v) obs.mobiles.add(o);
        obs.etats.set(o, v);
      }));
      return ++obs.n >= 4 ? obs : null;
    }

    function passe() {
      {
        const vues = new Set();
        for (const s of T.statiques()) {
          vues.add(s.o);
          // Pendant l'animation de début de partie, les pièces de la table bougent encore : on attend qu'elles
          // soient posées (la salle, elle, ne bouge pas).
          if (T.verrou() && !s.mobiles && !s.fixe) continue;
          const sig = String(s.sig());
          const f = fusions.get(s.o);
          if (f && f.sig === sig) continue;
          const racines = s.racines || [s.o];
          let exclure = s.exclure;
          if (s.mobiles) {
            const obs = observer(s.o, racines);
            if (!obs) continue;
            exclure = new Set([...(s.exclure || []), ...obs.mobiles]);
          }
          defaire(s.o);
          fusionner(s.o, racines, s.parent || s.o, sig, exclure);
        }
        for (const r of [...fusions.keys()]) if (!vues.has(r)) defaire(r);
      }
      const utilises = new Set();
      scene.traverse((o) => {
        convertir(o);
        if (o.isMesh) [].concat(o.material).forEach((m) => utilises.add(m));
      });
      // Les matériaux qui ont quitté la table (cartes jouées, partie terminée) sont libérés.
      for (const [m, c] of copies) {
        if (!utilises.has(c)) { copies.delete(m); c.dispose(); }
      }
      for (const o of [...maillages.keys()]) if (!o.parent) maillages.delete(o);
    }

    let actif = false;
    return {
      entrer() {
        actif = casque;
        if (!actif) { T.modePCVR(true); return; }
        T.modeVR(true);
        image = 0;
        passe();
      },
      // Quelques fois par seconde : nouvelles pièces sur la table, fusions à refaire.
      maj() {
        if (!actif) return;
        if (++image % 20 === 0) passe();
        synchroniser();
      },
      sortir() {
        if (!actif) { T.modePCVR(false); return; }
        actif = false;
        for (const r of [...fusions.keys()]) defaire(r);
        observations.clear();
        for (const [o, e] of maillages) {
          if (o.material === e.applique) o.material = e.materiau;
          if (e.geometrie) o.geometry = e.geometrie;
        }
        maillages.clear();
        copies.forEach((c) => c.dispose());
        copies.clear();
        T.modeVR(false);
      },
    };
  })();

  // ---------- Finesse de l'image ----------
  // Les navigateurs du Pico (le sien comme Wolvic) plafonnent l'image à leur finesse « native » : 1504 points par œil.
  // Demander plus ne change rien, et baisser ne fait rien gagner (c'est l'envoi des ordres de dessin, côté
  // processeur, qui limite, pas le nombre de points) : l'image reste à pleine finesse. On garde la mesure du rythme.

  // ---------- Lissage (PCVR) ----------
  // Le navigateur plafonne la finesse de l'image du casque : en PCVR, la scène est donc dessinée à part, deux fois
  // plus grande dans chaque sens (quatre points par pixel), puis réduite dans l'image du casque avec un filtre doux
  // (16 points pondérés par pixel). Bords, traits fins, reflets et textures lointaines ne scintillent plus.
  // Si la carte graphique ne suit plus (images manquées), la finesse baisse d'un cran (pour la session seulement).
  const Lissage = (() => {
    const NIVEAUX = [2, 1.7, 1.4, 1];
    let niveau = 0;
    let actif = false;
    let rt = null;
    let blit = null;
    function preparer() {
      const mat = new THREE.ShaderMaterial({
        uniforms: { carte: { value: null }, texel: { value: new THREE.Vector2() } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D carte; uniform vec2 texel; varying vec2 vUv;
          void main() {
            vec2 d = texel * 0.75;
            gl_FragColor = 0.25 * (texture2D(carte, vUv - d) + texture2D(carte, vUv + d)
              + texture2D(carte, vUv + vec2(d.x, -d.y)) + texture2D(carte, vUv + vec2(-d.x, d.y)));
          }`,
        depthTest: false, depthWrite: false, toneMapped: false,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      quad.frustumCulled = false;
      const scene = new THREE.Scene();
      scene.add(quad);
      const vue = new THREE.PerspectiveCamera();
      vue.viewport = new THREE.Vector4();
      blit = { mat, scene, camera: new THREE.ArrayCamera([vue]), vue };
    }
    return {
      entrer() {
        actif = !casque && renderer.capabilities.isWebGL2;
        niveau = 0;
      },
      sortir() {
        if (rt) { rt.dispose(); rt = null; }
      },
      niveau: () => (actif ? NIVEAUX[niveau] : 1),
      // Moyenne mesurée (ms par image) : au-delà d'environ 66 images par seconde manquées, un cran plus bas.
      adapter(ms) {
        if (!actif || ms < 15.5 || niveau >= NIVEAUX.length - 1) return;
        niveau++;
      },
      dessiner(scene, camera) {
        const couche = session && session.renderState.baseLayer;
        const k = actif ? NIVEAUX[niveau] : 1;
        if (k === 1 || !couche) { renderer.render(scene, camera); return; }
        const W = couche.framebufferWidth;
        const H = couche.framebufferHeight;
        const lw = Math.round(W * k);
        const lh = Math.round(H * k);
        if (!rt || rt.width !== lw || rt.height !== lh) {
          if (rt) rt.dispose();
          rt = new THREE.WebGLRenderTarget(lw, lh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false });
        }
        if (!blit) preparer();
        // Les deux yeux, tels que three.js les prépare, dessinés dans la grande image (fenêtres agrandies d'autant).
        const cam = renderer.xr.getCamera(camera);
        cam.matrixAutoUpdate = false;   // sa pose vient du casque : rien à recalculer
        const fenetres = cam.cameras.map((c) => c.viewport.clone());
        cam.cameras.forEach((c) => c.viewport.multiplyScalar(k));
        renderer.xr.enabled = false;
        try {
          renderer.setRenderTarget(rt);
          renderer.render(scene, cam);
          cam.cameras.forEach((c, i) => c.viewport.copy(fenetres[i]));
          // Réduction dans l'image du casque (les deux yeux d'un coup : même disposition, à l'échelle).
          renderer.setRenderTarget(null);
          blit.vue.viewport.set(0, 0, W, H);
          blit.mat.uniforms.carte.value = rt.texture;
          blit.mat.uniforms.texel.value.set(1 / lw, 1 / lh);
          renderer.render(blit.scene, blit.camera);
        } finally {
          renderer.xr.enabled = true;
        }
      },
    };
  })();

  const Qualite = (() => {
    const q = { debut: 0, somme: 0, n: 0, avant: 0, derniere: null };
    // Une ancienne version baissait la finesse et retenait ce choix : on l'oublie.
    try { localStorage.removeItem('vr-finesse'); } catch { /* stockage indisponible */ }
    return {
      // Casque autonome : image un quart plus fine que celle qu'il propose. En PCVR, le navigateur plafonne ce réglage :
      // le lissage s'y fait à part (voir Lissage).
      echelle: () => (casque ? 1.25 : 1),
      debut() { Object.assign(q, { debut: performance.now() + 4000, somme: 0, n: 0, avant: 0 }); },
      // Dernière moyenne mesurée (ms par image), pour le diagnostic.
      mesure: () => q.derniere,
      maj(maintenant) {
        const dt = maintenant - q.avant;
        q.avant = maintenant;
        if (maintenant < q.debut || dt <= 0 || dt > 250) return;
        q.somme += dt;
        if (++q.n < 120) return;
        q.derniere = q.somme / q.n;
        q.somme = q.n = 0;
        Lissage.adapter(q.derniere);
      },
    };
  })();

  return {
    casque,
    brancherJeu(j) { jeu = j; },
    demarrer,
    actif: () => !!session,
    // Pour les tests et le diagnostic à distance : le support du joueur et l'état des deux mains.
    interne: () => ({ support, mains, lieu, Panneaux, Clavier }),
    // Mesures de la session, pour le diagnostic à distance (chrome://inspect) : rythme, coût, finesse.
    diagnostic() {
      const couche = session && session.renderState.baseLayer;
      const info = renderer.info.render;
      return {
        msParImage: Qualite.mesure(), msScript: +coutScript.toFixed(2), appels: info.calls, triangles: info.triangles,
        echelle: Qualite.echelle(), lissage: Lissage.niveau(), tampon: couche && [couche.framebufferWidth, couche.framebufferHeight],
        rythme: session && session.frameRate,
      };
    },
  };
})();

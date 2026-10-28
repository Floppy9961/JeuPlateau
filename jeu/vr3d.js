// Interfaces du casque en 3D. Plutôt qu'une image de la page posée sur l'écran du casque, de vrais objets dans la
// salle, dessinés en direct comme le clavier virtuel :
//   - le menu de debug : un pupitre de bois à gauche du joueur, à touches en relief ;
//   - le choix des monuments : les maquettes sur leurs socles, au-dessus de la table, avec leur tuile ;
//   - le livre des noms : un livre de la bibliothèque qui arrive, s'ouvre, se referme et s'envole ;
//   - les fenêtres de la partie (nouvelle partie, partie en ligne, tableau des scores) : un tableau de bois doré ;
//   - les animations de victoire : épées qui se croisent, fiole qui explose, lauriers qui se rejoignent.
// La page reste la seule référence : chaque bouton 3D rejoue le clic sur son bouton de la page, et ce qui est
// remplacé ici n'est plus copié sur l'écran du casque (voir Panneaux, dans vr.js). Seulement dans le casque.
const VR3D = (() => {
  let C = null;   // branché par vr.js : scene, renderer, T (Table3D.vr), repere(), tete(), lieu()
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const douce = (k) => 1 - (1 - k) ** 3;
  const enDouceur = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
  const rebond = (k) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;   // léger dépassement à l'arrivée
  const hasard = (a, b) => a + Math.random() * (b - a);
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const son = (...a) => { if (typeof Sons !== 'undefined') Sons.jouer(...a); };
  const POLICE = 'system-ui, "Segoe UI", sans-serif';
  const SERIF = 'Georgia, "Times New Roman", serif';
  const COUL = { parchemin: '#efe3c6', encre: '#2a1e12', or: '#c9971f', bois: '#2b2118' };
  // Comme ce que le joueur tient (vr.js) : dessiné après les étiquettes de la table, qui ne passent pas devant.
  const ORDRE = 25;
  const SURVOL = 120;   // ms : une cible visée par le laser le reste aussi longtemps sans nouveau survol

  // ---------- Outils ----------

  function toile(l, h) {
    const cv = document.createElement('canvas');
    cv.width = l;
    cv.height = h;
    return [cv, cv.getContext('2d')];
  }

  function texture(cv) {
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = C.renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
  const matOr = () => mat(0xd2a24a, { metalness: 0.75, roughness: 0.3, emissive: 0x2a1800, emissiveIntensity: 0.35 });
  const invisible = () => new THREE.MeshBasicMaterial({ visible: false });

  function maille(geo, m, x = 0, y = 0, z = 0) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    return o;
  }

  // Tout l'objet passe après les étiquettes de la table (à opacité pleine, avec son test de profondeur).
  function pardessus(o, ordre = ORDRE) {
    o.traverse((x) => {
      if (!x.isMesh && !x.isSprite) return;
      if (x.renderOrder < ordre) x.renderOrder = ordre;
      for (const m of Array.isArray(x.material) ? x.material : [x.material]) m.transparent = true;
    });
    return o;
  }

  function opacite(o, a) {
    o.traverse((x) => {
      if (!x.material) return;
      for (const m of Array.isArray(x.material) ? x.material : [x.material]) {
        if (m.userData.o0 === undefined) m.userData.o0 = m.opacity;
        m.opacity = m.userData.o0 * a;
      }
    });
  }

  const partagees = new WeakSet();   // textures servies à plusieurs objets : jamais libérées

  // Matériaux à lui (copiés) : pardessus() et opacite() ne touchent pas ceux des objets de la table.
  function materiauxPropres(o) {
    o.traverse((x) => {
      if (x.isMesh) x.material = Array.isArray(x.material) ? x.material.map((m) => m.clone()) : x.material.clone();
    });
    return o;
  }

  function jeter(o) {
    if (!o) return;
    if (o.parent) o.parent.remove(o);
    o.traverse((x) => {
      if (x.geometry) x.geometry.dispose();
      for (const m of x.material ? (Array.isArray(x.material) ? x.material : [x.material]) : []) {
        if (m.map && !partagees.has(m.map)) m.map.dispose();
        m.dispose();
      }
    });
  }

  // Pose dans le repère de la place du joueur : x à sa droite, y vers le haut, z vers lui (devant lui : z < 0).
  // L'objet regarde le joueur (sa face +z vers lui), incliné vers l'arrière de `inclinaison`.
  // lacet : tourné d'autant autour de la verticale (positif : sa face va vers la droite du joueur), puis incliné.
  const qIncl = new THREE.Quaternion();
  const qLacet = new THREE.Quaternion();
  // yMin : hauteur minimale de son centre au-dessus du plateau (y = 0), pour ne jamais traverser la table.
  function placer(o, x, y, z, inclinaison = 0, lacet = 0, yMin = -Infinity) {
    const r = C.repere();
    o.position.set(x, y, z).applyQuaternion(r.quat).add(r.pos);
    o.position.y = Math.max(o.position.y, yMin);
    o.quaternion.copy(r.quat).multiply(qLacet.setFromAxisAngle(V(0, 1, 0), lacet)).multiply(qIncl.setFromAxisAngle(V(1, 0, 0), inclinaison));
  }

  // Texte sur une plaque transparente de largeur l (unités de la table) ; hauteur d'après la toile.
  function plaqueTexte(lpx, hpx, l) {
    const [cv, ctx] = toile(lpx, hpx);
    const tex = texture(cv);
    const m = maille(new THREE.PlaneGeometry(l, (l * hpx) / lpx), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.renderOrder = ORDRE + 1;
    return { m, cv, ctx, tex, texte: null };
  }

  function ecrire(p, texte, { couleur = COUL.encre, police = `bold ${Math.round(p.cv.height * 0.62)}px ${POLICE}`, fond = null } = {}) {
    const cle = `${texte}|${couleur}|${police}|${fond}`;
    if (p.texte === cle) return;
    p.texte = cle;
    const { ctx, cv } = p;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (fond) {
      ctx.fillStyle = fond;
      ctx.beginPath();
      ctx.roundRect(4, 4, cv.width - 8, cv.height - 8, cv.height * 0.3);
      ctx.fill();
    }
    ctx.font = police;
    ctx.fillStyle = couleur;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texte, cv.width / 2, cv.height / 2 + 2, cv.width - 30);
    p.tex.needsUpdate = true;
  }

  const survole = (c, maintenant) => maintenant - (c.vu || 0) < SURVOL;

  // Touche en relief, comme celles d'un clavier de bois : cadre doré, dessus de parchemin, texte gravé.
  // Survolée, elle se soulève et s'éclaire ; cliquée, elle s'enfonce ; désactivée, elle s'assombrit.
  function bouton(l, h, action) {
    const g = new THREE.Group();
    g.add(maille(new THREE.BoxGeometry(l, h, 0.08), matOr(), 0, 0, 0.04));
    const dessus = mat(0xefe3c6, { roughness: 0.85, emissive: 0xffd27a, emissiveIntensity: 0 });
    const touche = new THREE.Group();
    const cap = maille(new THREE.BoxGeometry(l - 0.08, h - 0.08, 0.1), dessus, 0, 0, 0.05);
    touche.add(cap);
    const etiquette = plaqueTexte(Math.round(l * 320), Math.round(h * 320), l - 0.12);
    etiquette.m.position.z = 0.102;
    touche.add(etiquette.m);
    g.add(touche);
    const b = {
      g, objet: cap, etiquette, desactive: false, vu: 0, appui: 0, z: 0.08,
      actif: () => !b.desactive,
      action,
      maj(maintenant, dt) {
        const vise = !b.desactive && survole(b, maintenant);
        const cible = b.desactive ? 0.03 : maintenant - b.appui < 160 ? 0.015 : vise ? 0.13 : 0.08;
        b.z += (cible - b.z) * (1 - Math.exp(-dt / 45));
        touche.position.z = b.z - 0.08;
        dessus.emissiveIntensity = vise ? 0.28 : 0;
        dessus.color.setHex(b.desactive ? 0x8d8574 : 0xefe3c6);
      },
    };
    return b;
  }

  // Planche de bois sombre au cadre doré (fond des pupitres).
  function planche(l, h) {
    const g = new THREE.Group();
    g.add(maille(new THREE.BoxGeometry(l, h, 0.16), mat(0x4a3220, { roughness: 0.8 }), 0, 0, -0.08));
    const or = matOr();
    [[0, h / 2, l + 0.1, 0.1], [0, -h / 2, l + 0.1, 0.1]].forEach(([x, y, a, b]) => g.add(maille(new THREE.BoxGeometry(a, b, 0.2), or, x, y, -0.06)));
    [[-l / 2, 0], [l / 2, 0]].forEach(([x, y]) => g.add(maille(new THREE.BoxGeometry(0.1, h + 0.1, 0.2), or, x, y, -0.06)));
    return g;
  }

  // Le clic rejoué sur l'élément de la page (un champ prend la main : le clavier virtuel apparaît).
  function cliquerEl(el) {
    if (!el || el.disabled) return;
    if (el.matches('input, textarea')) { el.focus(); return; }
    el.click();
  }

  // ---------- Menu de debug : pupitre à gauche du joueur ----------

  const Debug3D = (() => {
    let ui = null;
    const L = 4.2;

    function construire(dom) {
      const lignes = [];
      for (const x of dom.children) {
        if (x.tagName === 'H3') lignes.push({ titre: x.textContent });
        else if (x.tagName === 'BUTTON') {
          // Boutons isolés qui se suivent : par trois sur une même rangée.
          const der = lignes[lignes.length - 1];
          if (der && der.seuls && der.items.length < 3) der.items.push(x);
          else lignes.push({ items: [x], seuls: true });
        }
        else if (x.classList.contains('debug-ligne')) lignes.push({ items: [...x.children] });
      }
      const hT = 0.34;
      const hB = 0.44;
      const ecart = 0.1;
      const marge = 0.25;
      const H = 2 * marge + lignes.reduce((s, li) => s + (li.titre ? hT : hB) + ecart, 0) - ecart;
      const g = new THREE.Group();
      g.add(planche(L, H));
      const boutons = [];
      let y = H / 2 - marge;
      for (const li of lignes) {
        if (li.titre) {
          const t = plaqueTexte(1280, 120, L - 0.4);
          ecrire(t, li.titre, { couleur: '#e9c25a', police: `bold 76px ${SERIF}` });
          t.m.position.set(0, y - hT / 2, 0.02);
          g.add(t.m);
          y -= hT + ecart;
          continue;
        }
        const n = li.items.length;
        const lb = (L - 2 * marge - (n - 1) * ecart) / n;
        li.items.forEach((el, i) => {
          const b = bouton(lb, hB, () => cliquerEl(el));
          b.el = el;
          b.g.position.set(-L / 2 + marge + lb / 2 + i * (lb + ecart), y - hB / 2, 0);
          g.add(b.g);
          boutons.push(b);
        });
        y -= hB + ecart;
      }
      pardessus(g);
      C.scene.add(g);
      return { g, boutons, dom, H };
    }

    return {
      cibles: () => (ui && ui.g.visible ? ui.boutons : []),
      maj(maintenant, dt) {
        const dom = document.getElementById('debug');
        const voulu = dom && !dom.hidden && C.lieu() === 'table';
        if (!voulu) { if (ui) ui.g.visible = false; return; }
        if (!ui || ui.dom !== dom) { if (ui) jeter(ui.g); ui = construire(dom); }
        ui.g.visible = true;
        // À gauche, à hauteur des yeux et tourné vers le joueur : au-dessus de la table, rien ne le traverse.
        placer(ui.g, -5.2, -0.3, -3.4, -0.15, 0.95, ui.H / 2 + 2.2);
        for (const b of ui.boutons) {
          const el = b.el;
          const texte = el.tagName === 'INPUT'
            ? `${el.value}${document.activeElement === el && Math.floor(maintenant / 500) % 2 ? '|' : ''}`
            : el.textContent.trim();
          ecrire(b.etiquette, texte, { police: `bold ${el.tagName === 'INPUT' ? 82 : 70}px ${POLICE}` });
          b.desactive = !!el.disabled;
          b.maj(maintenant, dt);
        }
      },
      fermer() { jeter(ui && ui.g); ui = null; },
    };
  })();

  // ---------- Choix des monuments : les maquettes sur leurs socles ----------
  // Pris, un monument se grise (le nom de qui l'a au-dessus de sa tuile) ; les quatre attribués, la manche disparaît
  // d'un coup. Survolé, sa fiche s'affiche au-dessus de lui : nom, coût et gains en toutes lettres.

  const NOMS_EFFET = {
    rejouer: () => 'Rejoue immédiatement',
    decouverte: () => 'Choisis une découverte',
    reductionCommerce: () => 'Chaque ressource achetée coûte 1 pièce de moins',
    adversairePerd: (e) => `L'adversaire perd ${e.n} pièces`,
    bonusVente: (e) => `Chaque vente rapporte ${e.n} pièce de plus`,
    pvParOr: (e) => `1 point par ${e.par} pièces`,
    defausseAdverse: (e) => `Défausse une carte ${(e.couleurs || []).join('/')} adverse`,
    construireDefausse: () => 'Construit gratuitement une carte de la défausse',
  };
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

  function lignesCout(cout) {
    const l = [];
    if (cout.or) l.push(pluriel(cout.or, 'pièce'));
    RESSOURCES.forEach((r) => { if (cout[r]) l.push(`${cout[r]} ${RESSOURCE_INFO[r].nom.toLowerCase()}`); });
    return l.length ? l : ['Gratuit'];
  }

  function lignesGains(g) {
    const l = [];
    if (g.or) l.push(`+${pluriel(g.or, 'pièce')}`);
    if (g.bat) l.push(pluriel(g.bat, 'bouclier'));
    if (g.pv) l.push(pluriel(g.pv, 'point') + ' de victoire');
    (g.effets || []).forEach((e) => l.push(NOMS_EFFET[e.type] ? NOMS_EFFET[e.type](e) : e.type));
    return l;
  }

  const Draft3D = (() => {
    let ui = null;
    const boite = () => document.querySelector('#modale:not([hidden]) .draft-monuments');

    function construire(tuiles) {
      const g = new THREE.Group();
      const n = tuiles.length;
      const items = tuiles.map((el, i) => {
        const def = MONUMENTS.find((d) => d.id === el.dataset.monument);
        const s = new THREE.Group();
        const x = (i - (n - 1) / 2) * 3.4;
        // En arc de cercle : ceux des bouts un peu plus près, tournés vers le joueur.
        s.position.set(x, 0, 0.06 * x * x);
        s.rotation.y = -x * 0.07;
        // Socle de pierre à huit pans cerclé d'or, qui porte la maquette
        s.add(maille(new THREE.CylinderGeometry(1.3, 1.45, 0.34, 8), mat(0x7d7466, { roughness: 0.85, flatShading: true }), 0, -0.17, 0));
        const anneau = maille(new THREE.TorusGeometry(1.36, 0.05, 8, 48), matOr(), 0, 0, 0);
        anneau.rotation.x = Math.PI / 2;
        s.add(anneau);
        const lueur = maille(new THREE.RingGeometry(1.4, 1.75, 48), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), 0, 0.01, 0);
        lueur.rotation.x = -Math.PI / 2;
        s.add(lueur);
        // Monument que survole l'adversaire (sur la page, ou dans son casque) : un anneau plus large, à sa couleur.
        const lueurAdv = maille(new THREE.RingGeometry(1.85, 2.15, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), 0, 0.02, 0);
        lueurAdv.rotation.x = -Math.PI / 2;
        s.add(lueurAdv);
        const pivot = new THREE.Group();
        if (def) {
          const modele = Modeles.monument(def);
          modele.userData.majEtapes(def.etapes.length);
          materiauxPropres(modele);
          modele.scale.setScalar(0.85);
          pivot.add(modele);
        }
        s.add(pivot);
        // Tuile du monument (nom, coût, gains), dressée devant le socle et penchée vers le joueur.
        let plaque = null;
        if (def) {
          plaque = maille(new THREE.PlaneGeometry(2.7, (2.7 * 260) / 384), new THREE.MeshBasicMaterial({ map: texture(C.T.tuileMonument(def)) }), 0, -0.95, 1.15);
          plaque.rotation.x = -0.45;
          s.add(plaque);
        }
        const zone = maille(new THREE.BoxGeometry(3, 4.4, 2.8), invisible(), 0, 0.8, 0.3);
        s.add(zone);
        g.add(s);
        return {
          el, def, s, pivot, plaque, lueur, lueurAdv, ruban: null, grise: false, k: 0, vu: 0, appui: 0, objet: zone,
          actif: () => !el.disabled && !el.classList.contains('pris'),
          action: () => el.click(),
        };
      });
      const titre = plaqueTexte(2048, 150, 9);
      titre.m.position.set(0, 6.3, 0);
      const sous = plaqueTexte(2600, 110, 11);
      sous.m.position.set(0, 5.65, 0);
      const fiche = plaqueTexte(1400, 720, 5.2);
      fiche.m.visible = false;
      fiche.m.renderOrder = ORDRE + 3;
      g.add(titre.m, sous.m, fiche.m);
      pardessus(g);
      C.scene.add(g);
      return { g, items, titre, sous, fiche, ficheDe: null, cle: tuiles.map((t) => t.dataset.monument).join() };
    }

    // Bandeau du propriétaire, à sa couleur, au-dessus de la tuile d'un monument pris.
    function ruban(it, nom, couleur) {
      const r = plaqueTexte(900, 150, 2.4);
      ecrire(r, nom, { couleur: '#fff6e0', fond: couleur, police: `bold 92px ${POLICE}` });
      r.m.position.set(0, 0.05, 1.5);
      r.m.rotation.x = -0.45;
      pardessus(r.m, ORDRE + 2);
      it.s.add(r.m);
      it.ruban = r;
    }

    // Pris : la maquette passe en pierre grise, sans reflets ni lueur.
    function griser(it) {
      it.grise = true;
      it.pivot.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (m.color) m.color.setScalar(0.12 + 0.5 * (0.3 * m.color.r + 0.59 * m.color.g + 0.11 * m.color.b));
          if (m.emissive) m.emissive.setScalar(0);
          if (m.metalness !== undefined) m.metalness = 0;
          m.map = null;
          m.needsUpdate = true;
        }
      });
    }

    // Fiche du monument survolé : sa tuile à gauche, son coût et ses gains en toutes lettres à droite.
    function dessinerFiche(it) {
      const f = ui.fiche;
      const { ctx, cv } = f;
      const W = cv.width;
      const H = cv.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = COUL.parchemin;
      ctx.strokeStyle = COUL.or;
      ctx.lineWidth = 12;
      ctx.beginPath(); ctx.roundRect(6, 6, W - 12, H - 12, 40); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COUL.encre;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 76px ${SERIF}`;
      ctx.fillText(it.def.nom, W / 2, 84, W - 80);
      const tuile = C.T.tuileMonument(it.def);
      ctx.drawImage(tuile, 50, 170, 560, (560 * 260) / 384);
      ctx.textAlign = 'left';
      let y = 190;
      const x = 660;
      it.def.etapes.forEach((e) => {
        for (const [titre, lignes, couleur] of [['Coût', lignesCout(e.cout), '#7a3a20'], ['Gains', lignesGains(e.gain), '#2f6a36']]) {
          ctx.fillStyle = couleur;
          ctx.font = `bold 50px ${SERIF}`;
          ctx.fillText(titre, x, y);
          y += 58;
          ctx.fillStyle = COUL.encre;
          ctx.font = `42px ${POLICE}`;
          for (const l of lignes) { ctx.fillText(`• ${l}`, x + 20, y, W - x - 60); y += 50; }
          y += 16;
        }
      });
      f.tex.needsUpdate = true;
    }

    return {
      cibles: () => (ui ? ui.items : []),
      maj(maintenant, dt) {
        const bt = C.lieu() === 'table' && boite();
        const tuiles = bt ? [...bt.querySelectorAll('.tuile[data-monument]')] : [];
        // Plus de manche, ou les quatre monuments attribués : tout disparaît.
        if (!tuiles.length || tuiles.every((t) => t.classList.contains('pris'))) {
          if (ui) { jeter(ui.g); ui = null; Curseurs.monument(null); }
          return;
        }
        const cle = tuiles.map((t) => t.dataset.monument).join();
        if (!ui || ui.cle !== cle) { if (ui) jeter(ui.g); ui = construire(tuiles); }
        // Au-dessus de la table, devant le joueur, à hauteur de poitrine (jamais à moins de 26 cm du plateau).
        placer(ui.g, 0, -1.7, -8.6, 0, 0, 2.6);
        const h2 = bt.querySelector('h2');
        const p = bt.querySelector('p:not(.attente)');
        const attente = bt.querySelector('p.attente');
        ecrire(ui.titre, h2 ? h2.textContent : '', { couleur: '#f3d27a', police: `bold 104px ${SERIF}` });
        ecrire(ui.sous, [p && p.textContent.replace(/\s+/g, ' ').trim(), attente && attente.textContent].filter(Boolean).join(' — '),
          { couleur: '#f4ead3', police: `64px ${POLICE}` });
        const k = 1 - Math.exp(-dt / 90);
        let vise = null;
        const idAdv = Curseurs.monumentAdverse();
        const couleurAdv = Curseurs.adversaire().couleur;
        for (const it of ui.items) {
          const pris = it.el.classList.contains('pris');
          const sous = it.actif() && survole(it, maintenant);
          if (sous) vise = it;
          const parAdv = !pris && !!it.def && it.def.id === idAdv;
          it.lueurAdv.material.color.set(couleurAdv);
          it.lueurAdv.material.opacity += ((parAdv ? 0.6 + 0.25 * Math.sin(maintenant / 220) : 0) - it.lueurAdv.material.opacity) * k;
          if (pris && !it.grise) griser(it);
          it.k += ((sous ? 0.4 : 0) - it.k) * k;
          it.pivot.position.y = it.k;
          if (!pris) it.pivot.rotation.y += dt * (sous ? 0.0016 : 0.00035);
          const ech = (sous ? 1.06 : 1) * (maintenant - it.appui < 220 ? 1.08 : 1);
          it.pivot.scale.setScalar(it.pivot.scale.x + (ech - it.pivot.scale.x) * k);
          it.lueur.material.opacity += ((sous ? 0.55 + 0.2 * Math.sin(maintenant / 150) : 0) - it.lueur.material.opacity) * k;
          if (it.plaque) it.plaque.material.color.setHex(pris ? 0x77716a : 0xffffff);
          const empl = it.el.closest('.emplacement');
          const proprio = empl && empl.querySelector('.proprio');
          if (proprio && !it.ruban) ruban(it, proprio.textContent, proprio.style.getPropertyValue('--c') || COUL.or);
        }
        Curseurs.monument(vise && vise.def ? vise.def.id : null);
        const f = ui.fiche;
        f.m.visible = !!(vise && vise.def);
        if (f.m.visible) {
          if (ui.ficheDe !== vise) { ui.ficheDe = vise; dessinerFiche(vise); }
          f.m.position.set(vise.s.position.x * 0.8, 3.9, vise.s.position.z + 0.8);
        } else ui.ficheDe = null;
      },
      fermer() { jeter(ui && ui.g); ui = null; Curseurs.monument(null); },
    };
  })();

  // ---------- Livre des noms : un livre de la bibliothèque, posé comme sur un pupitre ----------

  const Livre3D = (() => {
    const PX = 1024;
    const PY = 1365;
    let W = 3;
    let P = 4;
    let L = null;

    function construire(dom) {
      const b = C.T.livreNoms();
      W = b.L.l;
      P = b.L.h;
      materiauxPropres(b.g);
      // Cuir, couverture et tranches sont aussi ceux des livres de la bibliothèque : jamais libérés ici.
      b.g.traverse((o) => {
        for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) if (m.map) partagees.add(m.map);
      });
      const g = new THREE.Group();
      g.add(b.g);
      const pages = [b.pageG, b.pageD].map((m, i) => {
        const [cv, ctx] = toile(PX, PY);
        const tex = texture(cv);
        m.material = new THREE.MeshBasicMaterial({ map: tex });
        return { i, m, cv, ctx, tex, sig: '', cibles: [], sceauT: 0 };
      });
      pardessus(g);
      C.scene.add(g);
      L = { dom, g, corps: b.g, plat: b.plat, dos: b.dos, pages, t0: performance.now(), phase: 'arrivee', fin: 0 };
      pages.forEach((p) => creerCibles(p));
      poser(0, 0, 0);
    }

    // Zones cliquables d'une page, en points de sa toile : la case du nom, la coche, les huit pastilles.
    // (Calculées au premier livre : data.js, qui donne les couleurs, est chargé après ce fichier.)
    let zones = null;
    const ZONES = () => {
      if (zones) return zones;
      zones = [{ id: 'champ', x: 100, y: 280, l: 690, h: 150 }, { id: 'coche', x: 812, y: 295, l: 120, h: 120 }];
      COULEURS_JOUEURS.forEach((c, k) => zones.push({ id: 'p' + k, c: c.id, x: 212 + (k % 4) * 200 - 70, y: 560 + Math.floor(k / 4) * 200 - 70, l: 140, h: 140 }));
      return zones;
    };

    function creerCibles(p) {
      for (const z of ZONES()) {
        const o = maille(new THREE.PlaneGeometry((z.l / PX) * W, (z.h / PY) * P), invisible(),
          ((z.x + z.l / 2) / PX - 0.5) * W, (0.5 - (z.y + z.h / 2) / PY) * P, 0.006);
        p.m.add(o);
        const el = () => elDe(p.i, z);
        p.cibles.push({ z, objet: o, vu: 0, appui: 0, actif: () => !!el() && !el().disabled && !el().readOnly, action: () => cliquerEl(el()) });
      }
    }

    function elDe(i, z) {
      if (!L) return null;
      if (z.id === 'champ') return L.dom.querySelector(`input[data-i="${i}"]`);
      if (z.id === 'coche') return L.dom.querySelector(`.coche[data-i="${i}"]`);
      return L.dom.querySelector(`.palette[data-i="${i}"] .pastille[data-c="${z.c}"]`);
    }

    // Ce que montre la page, lu sur la page du navigateur.
    function lire(i, maintenant) {
      const champ = L.dom.querySelector(`input[data-i="${i}"]`);
      if (!champ) return null;
      const page = champ.closest('.page');
      const sceau = page.querySelector('.sceau');
      const focus = document.activeElement === champ && !champ.readOnly;
      return {
        titre: page.querySelector('h2').textContent,
        valeur: champ.value,
        caret: focus && Math.floor(maintenant / 500) % 2 === 0,
        encre: page.style.getPropertyValue('--encre') || '#1f2a5a',
        active: page.classList.contains('active'),
        coche: !L.dom.querySelector(`.coche[data-i="${i}"]`).disabled,
        consigne: page.querySelector('.consigne').textContent,
        sceau: sceau ? { cire: sceau.style.getPropertyValue('--cire'), lettre: (champ.value || '?')[0].toUpperCase() } : null,
        pastilles: [...page.querySelectorAll('.pastille')].map((b) => ({
          vive: b.style.getPropertyValue('--c'), choisie: b.classList.contains('choisie'), prise: b.classList.contains('prise'), off: b.disabled,
        })),
      };
    }

    // Parchemin des pages, comme celles de la bibliothèque : grain, taches, ombre de la reliure, double filet.
    const fonds = [];
    function fond(i) {
      if (fonds[i]) return fonds[i];
      const [cv, ctx] = toile(PX, PY);
      ctx.fillStyle = '#ecdfbf';
      ctx.fillRect(0, 0, PX, PY);
      const v = ctx.createRadialGradient(PX / 2, PY / 2, PY * 0.2, PX / 2, PY / 2, PY * 0.78);
      v.addColorStop(0, 'rgba(255,248,225,.35)');
      v.addColorStop(1, 'rgba(120,80,30,.32)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, PX, PY);
      let s = 97 + i * 31;
      const alea = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      for (let k = 0; k < 2600; k++) {
        ctx.fillStyle = `rgba(110,75,35,${0.03 + alea() * 0.07})`;
        ctx.fillRect(alea() * PX, alea() * PY, 1 + alea() * 2, 1 + alea() * 2);
      }
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = `rgba(150,100,40,${0.03 + alea() * 0.04})`;
        ctx.beginPath(); ctx.arc(alea() * PX, alea() * PY, 20 + alea() * 70, 0, Math.PI * 2); ctx.fill();
      }
      // Ombre de la reliure, du côté du dos (à droite pour la page de gauche).
      const r = ctx.createLinearGradient(i === 0 ? PX : 0, 0, i === 0 ? PX - 160 : 160, 0);
      r.addColorStop(0, 'rgba(70,45,20,.4)');
      r.addColorStop(1, 'rgba(70,45,20,0)');
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, PX, PY);
      ctx.strokeStyle = 'rgba(120,80,30,.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(56, 56, PX - 112, PY - 112);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(70, 70, PX - 140, PY - 140);
      fonds[i] = cv;
      return cv;
    }

    function dessiner(p, e, survols, maintenant) {
      const { ctx } = p;
      ctx.drawImage(fond(p.i), 0, 0);
      ctx.textBaseline = 'middle';
      ctx.fillStyle = e.encre;
      ctx.textAlign = 'center';
      ctx.font = `bold 78px ${SERIF}`;
      ctx.fillText(e.titre, PX / 2, 190);
      ctx.fillRect(PX / 2 - 120, 240, 240, 3);
      // Case du nom : soulignée, la plume (caret) clignote là où l'on écrit.
      const zc = ZONES()[0];
      if (survols.has('champ') || e.active) {
        ctx.fillStyle = e.active ? 'rgba(255, 236, 170, .55)' : 'rgba(255, 226, 150, .35)';
        ctx.beginPath(); ctx.roundRect(zc.x, zc.y, zc.l, zc.h, 18); ctx.fill();
      }
      ctx.strokeStyle = e.encre;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(zc.x + 10, zc.y + zc.h - 20); ctx.lineTo(zc.x + zc.l - 10, zc.y + zc.h - 20); ctx.stroke();
      ctx.fillStyle = e.encre;
      ctx.textAlign = 'left';
      ctx.font = `italic 80px ${SERIF}`;
      ctx.fillText(e.valeur, zc.x + 22, zc.y + zc.h / 2, zc.l - 50);
      if (e.caret) {
        const x = zc.x + 26 + Math.min(zc.l - 50, ctx.measureText(e.valeur).width);
        ctx.fillRect(x, zc.y + 30, 5, zc.h - 60);
      }
      // Coche (valider), ou le sceau de cire une fois la page signée et la couleur choisie.
      const zk = ZONES()[1];
      const cx = zk.x + zk.l / 2;
      const cy = zk.y + zk.h / 2;
      if (e.sceau) {
        const a = clamp((maintenant - p.sceauT) / 420, 0, 1);
        const s = a < 0.7 ? 2.3 - (1.4 * a) / 0.7 : 0.9 + (0.1 * (a - 0.7)) / 0.3;
        ctx.save();
        ctx.globalAlpha = Math.min(1, a / 0.7);
        ctx.translate(cx - 20, cy);
        ctx.rotate(-0.21 - (1 - a) * 0.3);
        ctx.scale(s, s);
        ctx.fillStyle = e.sceau.cire;
        ctx.beginPath();
        for (let k = 0; k <= 24; k++) {
          const t = (k / 24) * Math.PI * 2;
          const r = 78 + (k % 2 ? 5 : -3);
          ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r);
        }
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 0, 0, .28)';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, .85)';
        ctx.font = `bold 74px ${SERIF}`;
        ctx.textAlign = 'center';
        ctx.fillText(e.sceau.lettre, 0, 4);
        ctx.restore();
      } else if (e.coche) {
        ctx.fillStyle = survols.has('coche') ? '#3f9a52' : '#2f7a3e';
        ctx.beginPath(); ctx.arc(cx, cy, 54, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `bold 70px ${POLICE}`;
        ctx.textAlign = 'center';
        ctx.fillText('✓', cx, cy + 3);
      }
      // Palette : pastilles de cire ; la choisie cerclée d'encre, celle de l'autre joueur barrée.
      e.pastilles.forEach((b, k) => {
        const z = ZONES()[2 + k];
        const x = z.x + z.l / 2;
        const y = z.y + z.h / 2;
        ctx.globalAlpha = b.off && !b.choisie && !b.prise ? 0.45 : 1;
        if (survols.has('p' + k) && !b.off) {
          ctx.fillStyle = 'rgba(255, 226, 150, .6)';
          ctx.beginPath(); ctx.arc(x, y, 70, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = b.prise ? '#9a9286' : b.vive;
        ctx.beginPath(); ctx.arc(x, y, 52, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, .3)';
        ctx.beginPath(); ctx.arc(x - 16, y - 18, 16, 0, Math.PI * 2); ctx.fill();
        if (b.choisie) {
          ctx.strokeStyle = e.encre;
          ctx.lineWidth = 9;
          ctx.beginPath(); ctx.arc(x, y, 64, 0, Math.PI * 2); ctx.stroke();
        }
        if (b.prise) {
          ctx.strokeStyle = '#4a4036';
          ctx.lineWidth = 8;
          ctx.beginPath(); ctx.moveTo(x - 34, y - 34); ctx.lineTo(x + 34, y + 34); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      });
      if (e.consigne) {
        ctx.fillStyle = '#6b5236';
        ctx.font = `italic 52px ${SERIF}`;
        ctx.textAlign = 'center';
        ctx.fillText(e.consigne, PX / 2, 1030, PX - 180);
      }
      p.tex.needsUpdate = true;
    }

    // ouverture : 0 fermé (centré sur sa couverture) → 1 ouvert ; envol : 0 posé → 1 parti. Comme ceux de la
    // bibliothèque, le plat de gauche se relève vers le joueur et se couche à gauche ; le dos tourne de moitié.
    function poser(ouverture, envol, arrivee = 1) {
      const b = Math.PI * (1 - ouverture);
      L.plat.rotation.y = b;
      L.dos.rotation.y = (b - Math.PI) / 2;
      L.corps.position.x = (-W / 2) * (1 - ouverture);
      // Devant le joueur, penché comme sur un pupitre, assez haut pour laisser le clavier en dessous.
      placer(L.g, 0, -0.5 - (1 - arrivee) * 0.6 + envol * 9, -6.4 - envol * 5, -0.75 - envol * 0.6, 0, 2.4 + envol * 9);
      L.g.rotateZ(0.25 * envol);
      L.g.scale.setScalar(0.85 * (0.8 + 0.2 * arrivee) * (1 - 0.45 * envol));
      opacite(L.g, Math.min(arrivee, 1 - Math.max(0, envol - 0.6) / 0.4));
    }

    // Les deux pages signées, deux couleurs différentes : la page du navigateur va refermer le livre.
    function complet() {
      const pages = [...L.dom.querySelectorAll('.page')];
      const choisies = [...L.dom.querySelectorAll('.pastille.choisie')].map((b) => b.dataset.c);
      return pages.length === 2 && pages.every((p) => p.classList.contains('signee')) && choisies.length === 2 && choisies[0] !== choisies[1];
    }

    return {
      ouvert: () => !!L,
      cibles: () => (L && L.phase === 'ouvert' ? L.pages.flatMap((p) => p.cibles) : []),
      maj(maintenant) {
        const dom = document.getElementById('livre');
        if (dom && (!L || L.dom !== dom)) { if (L) jeter(L.g); construire(dom); }
        if (!L) return;
        if (!dom && L.phase !== 'fermeture' && L.phase !== 'envol') { jeter(L.g); L = null; return; }
        const t = maintenant - L.t0;
        // Le même déroulé que la page : arrivée (650 ms), pause, ouverture (1,2 s) ; puis fermeture et envol.
        if (L.phase === 'arrivee') {
          if (t < 650) poser(0, 0, douce(t / 650));
          else if (t < 900) poser(0, 0);
          else if (t < 2100) poser(enDouceur((t - 900) / 1200), 0);
          else { L.phase = 'ouvert'; poser(1, 0); }
        } else if (L.phase === 'ouvert') {
          poser(1, 0);
          if (complet()) { L.phase = 'fermeture'; L.fin = maintenant + 650; }
        } else if (L.phase === 'fermeture') {
          const k = clamp((maintenant - L.fin) / 1100, 0, 1);
          poser(1 - enDouceur(k), 0);
          if (maintenant - L.fin > 1350) { L.phase = 'envol'; L.fin = maintenant; }
        } else {
          const k = clamp((maintenant - L.fin) / 950, 0, 1);
          poser(0, k ** 2.2);
          if (k >= 1) { jeter(L.g); L = null; return; }
        }
        for (const p of L.pages) {
          const e = lire(p.i, maintenant);
          if (!e) continue;
          if (e.sceau && !p.sceauT) p.sceauT = maintenant;
          if (!e.sceau) p.sceauT = 0;
          const survols = new Set(L.phase === 'ouvert' ? p.cibles.filter((c) => c.actif() && survole(c, maintenant)).map((c) => c.z.id) : []);
          const animSceau = e.sceau && maintenant - p.sceauT < 450;
          const sig = JSON.stringify(e) + [...survols].join();
          if (sig === p.sig && !animSceau) continue;
          p.sig = sig;
          dessiner(p, e, survols, maintenant);
        }
      },
      fermer() { if (L) jeter(L.g); L = null; },
    };
  })();

  // ---------- Fenêtres en 3D : menu de la partie, partie en ligne, tableau des scores ----------
  // Un tableau de bois sombre au cadre doré, devant le joueur, monté d'après la fenêtre de la page (marquée
  // .fenetre-3d) : titre, textes, grandes tuiles, boutons, champ ; pour les scores, des lignes qui arrivent l'une
  // après l'autre, le meilleur des deux en or.

  const Fenetre3D = (() => {
    const LARG = 6.4;
    const HAUTEURS = { titre: 0.62, texte: 0.36, code: 0.75, tuile: 1.0, boutons: 0.55, champ: 0.6, ligne: 0.44 };
    const ECART = 0.14;
    const MARGE = 0.35;
    let ui = null;
    const boite = () => document.querySelector('#modale:not([hidden]) .fenetre-3d');
    const visible = (el) => el.getClientRects().length > 0;

    // Texte d'un élément sans celui de ses boutons (montrés à part) ; direct : seulement son propre texte.
    function texteDe(el, direct = false) {
      let t = '';
      for (const n of el.childNodes) {
        if (n.nodeType === 3) t += n.textContent;
        else if (!direct && n.nodeType === 1 && n.tagName !== 'BUTTON' && n.tagName !== 'INPUT') t += texteDe(n);
      }
      return t.replace(/\s+/g, ' ').trim();
    }

    // Ce que montre la fenêtre, dans l'ordre de la page.
    function blocs(bt) {
      const out = [];
      const pris = [];
      const SEL = 'h2, p, small, label, .en-ligne-code, .code-partie, .tuile, table.scores, button, input';
      for (const el of bt.querySelectorAll(SEL)) {
        if (!visible(el) || pris.some((v) => v.contains(el))) continue;
        if (el.matches('.tuile')) { out.push({ type: 'tuile', el }); pris.push(el); }
        else if (el.matches('table.scores')) { out.push({ type: 'scores', el }); pris.push(el); }
        else if (el.tagName === 'BUTTON') {
          const der = out[out.length - 1];
          if (der && der.type === 'boutons' && der.parent === el.parentElement) der.els.push(el);
          else out.push({ type: 'boutons', els: [el], parent: el.parentElement });
        } else if (el.tagName === 'INPUT') out.push({ type: 'champ', el });
        else if (el.matches('.code-partie')) { out.push({ type: 'code', el }); pris.push(el); }
        else if (el.tagName === 'H2') { out.push({ type: 'titre', el }); pris.push(el); }
        else {
          const direct = el.matches('.en-ligne-code, label');
          // (Ses boutons, comme « Nouveau code » dans l'état du code, sont montrés à part, à la suite.)
          if (texteDe(el, direct)) out.push({ type: 'texte', el, direct });
        }
      }
      return out;
    }

    const signature = (bs) => bs.map((b) => b.type + (b.els ? b.els.length : '') + (b.type === 'scores' ? b.el.rows.length : '')).join();

    function ecrireTuile(b, titre, desc) {
      const p = b.etiquette;
      const cle = `${titre}|${desc}`;
      if (p.texte === cle) return;
      p.texte = cle;
      const { ctx, cv } = p;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COUL.encre;
      ctx.font = `bold ${Math.round(cv.height * 0.34)}px ${SERIF}`;
      ctx.fillText(titre, cv.width / 2, cv.height * 0.34, cv.width - 50);
      ctx.fillStyle = '#5a4630';
      ctx.font = `${Math.round(cv.height * 0.2)}px ${POLICE}`;
      ctx.fillText(desc, cv.width / 2, cv.height * 0.7, cv.width - 50);
      p.tex.needsUpdate = true;
    }

    // Une ligne du tableau des scores : rubrique à gauche, les deux joueurs en colonnes, le meilleur en or.
    function dessinerLigne(p, tr, entete) {
      const cellules = [...tr.cells].map((c) => ({ t: c.textContent.trim(), mieux: c.classList.contains('mieux') }));
      const cle = JSON.stringify(cellules);
      if (p.texte === cle) return;
      p.texte = cle;
      const { ctx, cv } = p;
      const W = cv.width;
      const H = cv.height;
      ctx.clearRect(0, 0, W, H);
      const total = !entete && /total/i.test(cellules[0] ? cellules[0].t : '');
      ctx.fillStyle = entete ? 'rgba(201,151,31,.25)' : total ? 'rgba(201,151,31,.32)' : 'rgba(239,227,198,.12)';
      ctx.beginPath(); ctx.roundRect(4, 4, W - 8, H - 8, 18); ctx.fill();
      ctx.textBaseline = 'middle';
      const cols = [W * 0.04, W * 0.62, W * 0.84];
      cellules.forEach((c, i) => {
        ctx.textAlign = i === 0 ? 'left' : 'center';
        ctx.fillStyle = c.mieux ? '#f3d27a' : entete || total ? '#f3d27a' : '#f4ead3';
        ctx.font = `${c.mieux || entete || total ? 'bold ' : ''}${Math.round(H * (i === 0 ? 0.5 : 0.56))}px ${i === 0 ? POLICE : SERIF}`;
        ctx.fillText(c.t + (c.mieux ? ' ★' : ''), i === 0 ? cols[0] : cols[i], H / 2 + 2, i === 0 ? W * 0.5 : W * 0.2);
      });
      p.tex.needsUpdate = true;
    }

    function construire(bs) {
      const g = new THREE.Group();
      const pieces = [];
      const boutons = [];
      const hauteurBloc = (b) => (b.type === 'scores' ? b.el.rows.length * (HAUTEURS.ligne + 0.06) : HAUTEURS[b.type]);
      const H = 2 * MARGE + bs.reduce((s, b) => s + hauteurBloc(b) + ECART, 0) - ECART;
      g.add(planche(LARG, H));
      const t0 = performance.now();
      let y = H / 2 - MARGE;
      const lu = LARG - 2 * MARGE;
      for (const b of bs) {
        const h = hauteurBloc(b);
        const cy = y - h / 2;
        if (b.type === 'titre' || b.type === 'texte' || b.type === 'code') {
          const p = plaqueTexte(Math.round(lu * 300), Math.round(h * 300), lu);
          p.m.position.set(0, cy, 0.02);
          g.add(p.m);
          pieces.push({ b, p });
        } else if (b.type === 'tuile' || b.type === 'champ') {
          const l = b.type === 'champ' ? lu * 0.7 : lu;
          const bo = bouton(l, h, () => cliquerEl(b.el));
          bo.el = b.el;
          bo.g.position.set(0, cy, 0);
          g.add(bo.g);
          boutons.push(bo);
          pieces.push({ b, bo });
        } else if (b.type === 'boutons') {
          const n = b.els.length;
          const lb = Math.min(2.6, (lu - (n - 1) * 0.15) / n);
          const debut = -((n * lb + (n - 1) * 0.15) / 2) + lb / 2;
          b.els.forEach((el, i) => {
            const bo = bouton(lb, h, () => cliquerEl(el));
            bo.el = el;
            bo.g.position.set(debut + i * (lb + 0.15), cy, 0);
            g.add(bo.g);
            boutons.push(bo);
            pieces.push({ b, bo, el });
          });
        } else {
          // Scores : une planchette par ligne, qui arrive à son tour (comme les lignes de la page).
          [...b.el.rows].forEach((tr, i) => {
            const p = plaqueTexte(Math.round(lu * 300), Math.round(HAUTEURS.ligne * 300), lu);
            const yl = y - i * (HAUTEURS.ligne + 0.06) - HAUTEURS.ligne / 2;
            p.m.position.set(0, yl, 0.02);
            p.m.visible = false;
            g.add(p.m);
            pieces.push({ b, p, tr, entete: i === 0, arrivee: t0 + (i === 0 ? 0 : 200 + (i - 1) * 160), y: yl });
          });
        }
        y -= h + ECART;
      }
      pardessus(g);
      C.scene.add(g);
      return { g, pieces, boutons, H, sig: signature(bs), els: bs.flatMap((b) => b.els || [b.el]) };
    }

    return {
      cibles: () => (ui ? ui.boutons : []),
      maj(maintenant, dt) {
        const bt = C.lieu() === 'table' && boite();
        if (!bt) { if (ui) { jeter(ui.g); ui = null; } return; }
        const bs = blocs(bt);
        if (!ui || ui.sig !== signature(bs) || ui.els.some((el) => !el.isConnected)) {
          if (ui) jeter(ui.g);
          ui = construire(bs);
        }
        // Devant le joueur, un peu sous le regard ; son bas jamais à moins de 25 cm du plateau.
        placer(ui.g, 0, -0.4, -6.8, -0.12, 0, ui.H / 2 + 2.5);
        for (const pc of ui.pieces) {
          const { b } = pc;
          if (pc.bo) {
            const el = pc.el || b.el;
            if (b.type === 'tuile') {
              const titre = el.querySelector('b');
              const desc = el.querySelector('span');
              ecrireTuile(pc.bo, titre ? titre.textContent : texteDe(el), desc ? desc.textContent : '');
            } else if (b.type === 'champ') {
              const caret = document.activeElement === el && Math.floor(maintenant / 500) % 2 ? '|' : '';
              ecrire(pc.bo.etiquette, (el.value || (document.activeElement === el ? '' : 'Code…')) + caret, { police: `bold ${Math.round(pc.bo.etiquette.cv.height * 0.55)}px ${POLICE}` });
            } else ecrire(pc.bo.etiquette, el.textContent.trim(), { police: `bold ${Math.round(pc.bo.etiquette.cv.height * 0.46)}px ${POLICE}` });
            pc.bo.desactive = !!el.disabled;
            pc.bo.maj(maintenant, dt);
          } else if (pc.tr) {
            const k = clamp((maintenant - pc.arrivee) / 320, 0, 1);
            pc.p.m.visible = k > 0;
            pc.p.m.scale.set(0.3 + 0.7 * douce(k), 1, 1);
            pc.p.m.position.z = 0.02 + 0.3 * (1 - douce(k));
            pc.p.m.material.opacity = k;
            dessinerLigne(pc.p, pc.tr, pc.entete);
          } else if (b.type === 'titre') {
            ecrire(pc.p, b.el.textContent.trim(), { couleur: '#f3d27a', police: `bold ${Math.round(pc.p.cv.height * 0.72)}px ${SERIF}` });
          } else if (b.type === 'code') {
            ecrire(pc.p, b.el.textContent.trim(), { couleur: '#fff6e0', fond: 'rgba(201,151,31,.3)', police: `bold ${Math.round(pc.p.cv.height * 0.7)}px ui-monospace, Consolas, monospace` });
          } else {
            const erreur = b.el.classList.contains('erreur') || !!b.el.querySelector('.erreur');
            const ok = b.el.classList.contains('ok');
            ecrire(pc.p, texteDe(b.el, b.direct), { couleur: erreur ? '#ff8a7a' : ok ? '#8fe39a' : '#f4ead3', police: `${Math.round(pc.p.cv.height * 0.62)}px ${POLICE}` });
          }
        }
      },
      fermer() { jeter(ui && ui.g); ui = null; },
    };
  })();

  // ---------- Animations (victoire) ----------

  const animations = new Set();
  let enCours = 0;   // numéro de la victoire en cours (0 : aucune) ; arreter() l'interrompt

  // f(k) à chaque image du casque pendant `duree`, k de 0 à 1 ; tenue à la fin (ou dès l'arrêt).
  function animer(duree, f, delai = 0) {
    if (!enCours) return Promise.resolve();
    return new Promise((ok) => animations.add({ t0: performance.now() + delai, duree, f, ok }));
  }

  function majAnimations(maintenant) {
    for (const a of [...animations]) {
      if (maintenant < a.t0) continue;
      const k = clamp((maintenant - a.t0) / a.duree, 0, 1);
      a.f(k);
      if (k >= 1) { animations.delete(a); a.ok(); }
    }
  }

  const Victoire3D = (() => {
    let racine = null;   // devant le joueur, à hauteur des yeux
    let sc = null;       // ce qui secoue
    let fond = null;     // voile sombre autour de la tête
    let texLueur = null;

    function lueurTex() {
      if (texLueur) return texLueur;
      const [cv, ctx] = toile(128, 128);
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.3, 'rgba(255,255,255,.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      texLueur = texture(cv);
      partagees.add(texLueur);
      return texLueur;
    }

    function lueur(couleur, taille, ordre = ORDRE + 8) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: lueurTex(), color: couleur, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }));
      s.scale.setScalar(taille);
      s.renderOrder = ordre;
      return s;
    }

    // Titre doré (ou ligne claire) en grandes lettres, sur une plaque transparente ; px : taille de la police.
    function ecriteau(texte, px, { clair = false, largeurMax = 12 } = {}) {
      const [cm, cmx] = toile(8, 8);
      cmx.font = `bold ${px}px ${SERIF}`;
      const l = Math.ceil(cmx.measureText(texte).width + px * 0.8);
      const [cv, ctx] = toile(l, Math.ceil(px * 1.7));
      ctx.font = `bold ${px}px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const x = l / 2;
      const y = cv.height / 2 + px * 0.05;
      ctx.shadowColor = clair ? 'rgba(0,0,0,.8)' : 'rgba(255, 190, 60, .8)';
      ctx.shadowBlur = px * 0.25;
      ctx.lineWidth = px * 0.1;
      ctx.strokeStyle = '#2a1606';
      ctx.strokeText(texte, x, y);
      ctx.shadowBlur = 0;
      if (clair) ctx.fillStyle = '#fff6e0';
      else {
        const g = ctx.createLinearGradient(0, y - px / 2, 0, y + px / 2);
        g.addColorStop(0, '#fff3b8');
        g.addColorStop(0.5, '#f0b93a');
        g.addColorStop(1, '#a8701a');
        ctx.fillStyle = g;
      }
      ctx.fillText(texte, x, y);
      cm.width = 0;
      const largeur = Math.min(largeurMax, l / 210);
      const m = maille(new THREE.PlaneGeometry(largeur, (largeur * cv.height) / l),
        new THREE.MeshBasicMaterial({ map: texture(cv), transparent: true, depthWrite: false, depthTest: false }));
      m.renderOrder = ORDRE + 10;
      return m;
    }

    function ouvrir() {
      arreter();
      enCours = performance.now();
      racine = new THREE.Group();
      sc = new THREE.Group();
      racine.add(sc);
      placer(racine, 0, 0.2, -7.5, 0, 0, 3.6);
      fond = maille(new THREE.SphereGeometry(30, 24, 16), new THREE.MeshBasicMaterial({ color: 0x050302, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
      fond.renderOrder = ORDRE - 1;
      fond.position.copy(C.tete());
      C.scene.add(fond, racine);
      animer(450, (k) => { fond.material.opacity = 0.6 * douce(k); });
      return enCours;
    }

    function verifier(n) { if (n !== enCours) throw new Error('victoire interrompue'); }

    function arreter() {
      enCours = 0;
      for (const a of animations) a.ok();
      animations.clear();
      jeter(racine);
      jeter(fond);
      racine = sc = fond = null;
      if (C) C.renderer.localClippingEnabled = false;
    }

    async function fermer(n, attente = 2600) {
      await pause(attente);
      verifier(n);
      await animer(600, (k) => {
        fond.material.opacity = 0.6 * (1 - k);
        opacite(sc, 1 - k);
        sc.scale.setScalar(1 - 0.12 * k);
      });
      verifier(n);
      arreter();
    }

    // Secousse amortie de toute la scène.
    function secouer(amp, duree) {
      return animer(duree, (k) => {
        const a = amp * (1 - k) ** 1.5;
        sc.position.set(Math.sin(k * 70) * a, Math.cos(k * 53) * a * 0.6, 0);
      });
    }

    // Le choc : éclair, onde qui s'élargit, étincelles projetées et secousse.
    function choc(pos, { couleurs = [0xfff4c2, 0xffd35a, 0xff9a2e], n = 18, force = 1 } = {}) {
      const eclair = lueur(0xfff8e0, 1);
      eclair.position.copy(pos);
      sc.add(eclair);
      animer(520, (k) => {
        eclair.scale.setScalar(1 + 7 * force * Math.sqrt(k));
        eclair.material.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      }).then(() => jeter(eclair));
      const onde = maille(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      onde.position.copy(pos);
      onde.renderOrder = ORDRE + 7;
      sc.add(onde);
      animer(700, (k) => {
        onde.scale.setScalar(0.2 + 6 * force * douce(k));
        onde.material.opacity = 0.9 * (1 - k);
      }).then(() => jeter(onde));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hasard(-0.15, 0.15);
        const dir = V(Math.cos(a), Math.sin(a), hasard(-0.2, 0.9)).normalize();
        const d = hasard(2.2, 4.2) * force;
        const e = lueur(couleurs[i % couleurs.length], 0.35);
        e.position.copy(pos);
        sc.add(e);
        animer(hasard(450, 750), (k) => {
          const q = douce(k);
          e.position.copy(pos).addScaledVector(dir, d * q);
          e.position.y -= 0.8 * k * k;
          e.scale.setScalar(0.35 * (1 - 0.7 * k));
          e.material.opacity = 1 - k;
        }).then(() => jeter(e));
      }
      secouer(0.22 * force, 420);
    }

    // Titre frappé (grand puis net), puis la ligne du gagnant qui monte en dessous.
    async function annonce(n, titre, ligne) {
      if (titre) {
        const t = ecriteau(titre, 150);
        t.position.set(0, 3.3, 0.5);
        sc.add(t);
        await animer(420, (k) => {
          const e = k < 0.7 ? 2.6 - (1.66 * (k / 0.7) ** 2) : 0.94 + 0.06 * ((k - 0.7) / 0.3);
          t.scale.setScalar(e);
          t.material.opacity = Math.min(1, k / 0.7);
        });
        verifier(n);
        secouer(0.08, 260);
      }
      const l = ecriteau(ligne, 110, { clair: true });
      l.position.set(0, -3.3, 0.5);
      sc.add(l);
      await animer(650, (k) => {
        const e = douce(k);
        l.position.y = -3.3 - 0.35 * (1 - e);
        l.scale.set(1 + 0.35 * (1 - e), 1, 1);
        l.material.opacity = e;
      });
      verifier(n);
    }

    const ligneGagnant = (nom) => (nom === null ? 'ÉGALITÉ' : `${nom.toUpperCase()} A GAGNÉ`);

    // ----- Suprématie militaire : deux épées volent l'une vers l'autre et se croisent -----
    async function militaire(nom) {
      const n = ouvrir();
      // Chaque épée pivote autour d'un point de sa lame : c'est là que les deux lames se heurtent.
      const epees = [-1, 1].map((sens) => {
        const pivot = new THREE.Group();
        const e = C.T.epee(8);
        Modeles.fusionner(e);
        e.position.y = -3.4;
        pivot.add(e);
        pivot.scale.setScalar(0.55);
        pivot.position.set(sens * 8, 0.6, sens * 0.1);
        pivot.visible = false;
        pardessus(pivot, ORDRE + 5);
        sc.add(pivot);
        return { pivot, sens };
      });
      const pose = (p, sens, dx, rot) => { p.position.x = dx; p.rotation.z = sens * rot; };
      await pause(250);
      verifier(n);
      await Promise.all(epees.map(({ pivot, sens }) => animer(620, (k) => {
        pivot.visible = true;
        const e = k ** 2;
        if (e < 0.35) {
          const q = e / 0.35;
          pose(pivot, sens, sens * (7.5 - 3.6 * q), 2.1 - 0.79 * q);
        } else {
          const q = (e - 0.35) / 0.65;
          pose(pivot, sens, sens * 3.9 * (1 - q), 1.31 - 0.65 * q);
        }
        opacite(pivot, Math.min(1, k / 0.35));
      })));
      verifier(n);
      son('achat', 0, { volume: 3, vitesse: 1.7 });
      son('poser', 0, { volume: 1.6, vitesse: 0.6 });
      choc(V(0, 0.6, 0.4), { force: 1.1 });
      // Les lames rebondissent un peu l'une contre l'autre avant de rester croisées.
      epees.forEach(({ pivot, sens }) => animer(500, (k) => {
        const r = k < 0.3 ? 0.66 + 0.14 * douce(k / 0.3) : 0.8 - 0.1 * douce((k - 0.3) / 0.7);
        pose(pivot, sens, sens * 0.25 * Math.sin(Math.PI * Math.min(1, k / 0.6)), r);
      }));
      await pause(180);
      verifier(n);
      await annonce(n, 'SUPRÉMATIE MILITAIRE', ligneGagnant(nom));
      await fermer(n);
    }

    // ----- Suprématie scientifique : la fiole se remplit, tremble, luit, puis explose -----
    async function savoir(nom) {
      const n = ouvrir();
      const fiole = new THREE.Group();
      sc.add(fiole);
      const verre = new THREE.LatheGeometry([
        [0, -1.8], [1.25, -1.8], [1.5, -1.62], [1.56, -1.45], [0.36, 0.85], [0.32, 1.0], [0.32, 1.95], [0.44, 2.0], [0.44, 2.12], [0.3, 2.12],
      ].map(([r, y]) => new THREE.Vector2(r, y)), 48);
      fiole.add(maille(verre, new THREE.MeshStandardMaterial({ color: 0xdcefff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false })));
      // Rayon intérieur de la fiole à une hauteur donnée (pour la surface du liquide et les bulles).
      const rayon = (y) => (y < -1.62 ? 1.38 : y < 0.85 ? 1.42 - ((y + 1.62) / 2.47) * 1.12 : 0.27);
      const plan = new THREE.Plane(V(0, -1, 0), 0);
      C.renderer.localClippingEnabled = true;
      const matLiquide = new THREE.MeshStandardMaterial({ color: 0x2fd59c, emissive: 0x1a8a66, emissiveIntensity: 0.4, transparent: true, opacity: 0.88, roughness: 0.3, clippingPlanes: [plan], side: THREE.DoubleSide });
      fiole.add(maille(new THREE.LatheGeometry([
        [0, -1.72], [1.2, -1.72], [1.42, -1.54], [0.31, 0.85], [0.27, 1.0], [0.27, 1.9], [0, 1.9],
      ].map(([r, y]) => new THREE.Vector2(r, y)), 40), matLiquide));
      const surface = maille(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: 0x7dffc8, emissive: 0x2fd59c, emissiveIntensity: 0.5, transparent: true, opacity: 0.9 }));
      surface.rotation.x = -Math.PI / 2;
      fiole.add(surface);
      const bulles = Array.from({ length: 10 }, (_, i) => {
        const b = maille(new THREE.SphereGeometry(0.06 + (i % 3) * 0.035, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe9fff4, transparent: true, opacity: 0.8 }));
        b.userData = { a: hasard(0, Math.PI * 2), r: hasard(0.1, 0.6), y: hasard(-1.7, -0.5), v: hasard(0.6, 1.1) };
        b.visible = false;
        fiole.add(b);
        return b;
      });
      const halo = lueur(0x78ffc8, 3, ORDRE + 4);
      halo.material.opacity = 0;
      fiole.add(halo);
      pardessus(fiole, ORDRE + 5);
      halo.renderOrder = ORDRE + 4;
      let niveau = -1.72;
      const pos = V();
      const majLiquide = (dt) => {
        fiole.updateMatrixWorld(true);
        fiole.getWorldPosition(pos);
        plan.constant = pos.y + niveau * fiole.scale.y;
        surface.position.y = niveau;
        surface.scale.setScalar(Math.max(0.01, rayon(niveau)));
        surface.visible = niveau > -1.7;
        for (const b of bulles) {
          const u = b.userData;
          u.y += u.v * dt * 0.0016 * (1 + (niveau + 1.7) * 0.5);
          if (u.y > niveau - 0.1) { u.y = -1.68; u.a = hasard(0, Math.PI * 2); u.r = hasard(0.1, 0.65); }
          const r = rayon(u.y) * u.r;
          b.position.set(Math.cos(u.a) * r, u.y, Math.sin(u.a) * r);
          b.visible = niveau > -1.4;
        }
      };
      let avant = performance.now();
      const pas = () => { const t = performance.now(); const dt = t - avant; avant = t; return dt; };
      await animer(450, (k) => {
        fiole.scale.setScalar(0.7 + 0.3 * rebond(k));
        opacite(fiole, k);
        majLiquide(pas());
      });
      verifier(n);
      // Remplissage : le niveau monte du fond jusqu'au col ; les bulles montent de plus en plus vite.
      await animer(1700, (k) => {
        niveau = -1.72 + 3.3 * (1 - (1 - k) ** 2);
        majLiquide(pas());
      });
      verifier(n);
      // La fiole tremble de plus en plus fort et se met à luire.
      await animer(2300, (k) => {
        const a = k ** 2.2;
        const i = Math.floor(k * 46);
        fiole.position.set((i % 2 ? 1 : -1) * a * 0.16, ((i % 3) - 1) * a * 0.07, 0);
        fiole.rotation.z = (i % 2 ? -1 : 1) * a * 0.16;
        fiole.scale.setScalar(1 + a * 0.08);
        halo.scale.setScalar(3 + a * 7);
        halo.material.opacity = 0.2 + a * 0.6;
        matLiquide.emissiveIntensity = 0.4 + a * 1.8;
        majLiquide(pas());
      });
      verifier(n);
      // Explosion : la fiole disparaît dans l'éclair, éclats de verre et gouttes projetés.
      jeter(fiole);
      C.renderer.localClippingEnabled = false;
      son('poser', 0, { volume: 1.8, vitesse: 0.5 });
      son('achat', 0, { volume: 2.5, vitesse: 2 });
      const centre = V(0, 0, 0.3);
      choc(centre, { couleurs: [0xeafff6, 0x7dffc8, 0x2fd59c, 0xbfe9ff], n: 22, force: 1.25 });
      for (let i = 0; i < 18; i++) {
        let e;
        if (i % 2 === 0) {
          const f = new THREE.Shape();
          const t = hasard(0.18, 0.4);
          f.moveTo(0, 0); f.lineTo(t, hasard(-0.1, 0.1)); f.lineTo(hasard(0, t), t * hasard(0.6, 1.2)); f.closePath();
          e = maille(new THREE.ShapeGeometry(f), new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
        } else {
          e = maille(new THREE.SphereGeometry(hasard(0.07, 0.13), 10, 8), new THREE.MeshBasicMaterial({ color: 0x3fe0a8, transparent: true }));
        }
        e.renderOrder = ORDRE + 6;
        sc.add(e);
        const a = hasard(0, Math.PI * 2);
        const dir = V(Math.cos(a), Math.sin(a), hasard(-0.3, 0.9)).normalize();
        const d = hasard(2.5, 5.5);
        const spin = V(hasard(-12, 12), hasard(-12, 12), hasard(-12, 12));
        animer(hasard(700, 1000), (k) => {
          const q = douce(k);
          e.position.copy(centre).addScaledVector(dir, d * q);
          e.position.y -= 1.4 * k * k;
          e.rotation.set(spin.x * k, spin.y * k, spin.z * k);
          e.material.opacity = (i % 2 === 0 ? 0.75 : 1) * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
        }).then(() => jeter(e));
      }
      await pause(250);
      verifier(n);
      await annonce(n, 'SUPRÉMATIE SCIENTIFIQUE', ligneGagnant(nom));
      await fermer(n);
    }

    // ----- Victoire aux points : deux demi-couronnes de laurier se rejoignent autour du nom -----
    function demiLaurier() {
      const g = new THREE.Group();
      const R = 2.6;
      const ors = [mat(0xe2ad3a, { metalness: 0.7, roughness: 0.3, emissive: 0x3a2400, emissiveIntensity: 0.4, side: THREE.DoubleSide }),
        mat(0xcf9628, { metalness: 0.7, roughness: 0.35, emissive: 0x2e1c00, emissiveIntensity: 0.4, side: THREE.DoubleSide })];
      const feuille = new THREE.Shape();
      feuille.moveTo(0, 0);
      feuille.quadraticCurveTo(0.3, 0.4, 0, 1);
      feuille.quadraticCurveTo(-0.3, 0.4, 0, 0);
      const geoFeuille = new THREE.ExtrudeGeometry(feuille, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 8 });
      const n = 13;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const th = ((108 + (i / (n - 1)) * 144) * Math.PI) / 180;
        const p = V(R * Math.cos(th), -R * Math.sin(th), 0);
        pts.push(p);
        const phi = Math.atan2(-Math.cos(th), -Math.sin(th));   // tangente, vers le haut de l'arc
        const s = (1.15 - (i / n) * 0.45) * 0.62;
        [-0.66, 0.63].forEach((dec, k) => {
          const f = maille(geoFeuille, ors[k], p.x, p.y, k ? 0.02 : -0.02);
          f.rotation.z = phi - Math.PI / 2 + dec;
          f.scale.setScalar(s);
          g.add(f);
        });
        if (i % 4 === 2) g.add(maille(new THREE.SphereGeometry(0.1, 10, 8), mat(0xffe7a0, { metalness: 0.5, roughness: 0.3, emissive: 0x4a3200, emissiveIntensity: 0.4 }), (R + 0.2) * Math.cos(th), -(R + 0.2) * Math.sin(th), 0.05));
      }
      g.add(maille(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.05, 6), mat(0x9a6a14, { metalness: 0.6, roughness: 0.4 })));
      return g;
    }

    async function civile(nom) {
      const n = ouvrir();
      const couronne = new THREE.Group();
      sc.add(couronne);
      const moities = [-1, 1].map((sens) => {
        const m = demiLaurier();
        if (sens > 0) m.scale.x = -1;
        m.visible = false;
        pardessus(m, ORDRE + 5);
        couronne.add(m);
        return { m, sens };
      });
      const T = 6;   // côté de la scène : les écarts sont donnés en fraction, comme sur la page
      const place = ({ m, sens }, ecart, rot) => {
        m.position.x = sens * ecart * T;
        m.rotation.z = -sens * (rot * Math.PI) / 180;
      };
      // Suspens : chaque moitié surgit de l'ombre de son côté, puis elles frémissent avant de se jeter l'une sur l'autre.
      await pause(500);
      verifier(n);
      for (const mo of moities) {
        son('livreOuvre', 0, { volume: 0.8, vitesse: 0.7 });
        await animer(1000, (k) => {
          mo.m.visible = true;
          const e = douce(k);
          place(mo, 0.5 - 0.18 * e, -14 * (1 - e));
          opacite(mo.m, e);
        });
        verifier(n);
        await pause(450);
        verifier(n);
      }
      await animer(900, (k) => moities.forEach((mo) => {
        const i = Math.floor(k * 12);
        place(mo, 0.32 + (i % 2 ? 0.012 : 0) + k * 0.05, (i % 2 ? 2 : -1) * k);
      }));
      verifier(n);
      // Fusion : elles reculent d'un souffle, puis se percutent au centre.
      await animer(520, (k) => moities.forEach((mo) => {
        const e = k ** 2.4;
        if (e < 0.45) place(mo, 0.37 + 0.06 * (e / 0.45), -6 * (e / 0.45));
        else place(mo, 0.43 * (1 - (e - 0.45) / 0.55), -6 * (1 - (e - 0.45) / 0.55));
      }));
      verifier(n);
      son('poser', 0, { volume: 2, vitesse: 0.55 });
      son('achat', 60, { volume: 2.5, vitesse: 1.2 });
      choc(V(0, 0, 0.3), { n: 26, force: 1.4 });
      const aura = lueur(0xffd27a, 9, ORDRE + 3);
      aura.material.opacity = 0;
      couronne.add(aura);
      animer(450, (k) => {
        couronne.scale.setScalar(1.12 - 0.12 * douce(k));
        aura.material.opacity = 0.45 * douce(k);
      });
      await pause(200);
      verifier(n);
      const texte = nom === null ? 'ÉGALITÉ' : nom;
      const nomM = ecriteau(texte, 170, { largeurMax: 3.8 });
      nomM.position.z = 0.3;
      sc.add(nomM);
      await animer(650, (k) => {
        const e = k < 0.65 ? 0.2 + 0.92 * douce(k / 0.65) : 1.12 - 0.12 * douce((k - 0.65) / 0.35);
        nomM.scale.setScalar(e);
        nomM.material.opacity = Math.min(1, k / 0.65);
      });
      verifier(n);
      await annonce(n, null, nom === null ? 'AUCUN VAINQUEUR' : 'A GAGNÉ');
      await fermer(n, 2800);
    }

    return {
      jouer(type, nom) {
        const f = { militaire, savoir, civile }[type] || civile;
        return f(nom);
      },
      arreter,
      // Le voile reste centré sur la tête.
      maj() { if (fond) fond.position.copy(C.tete()); },
    };
  })();

  // ---------- Branchement (vr.js) ----------

  function cibles() {
    return [...Debug3D.cibles(), ...Draft3D.cibles(), ...Livre3D.cibles(), ...Fenetre3D.cibles()];
  }

  return {
    brancher(c) { C = c; },
    maj(maintenant, dt) {
      if (!C) return;
      Debug3D.maj(maintenant, dt);
      Draft3D.maj(maintenant, dt);
      Livre3D.maj(maintenant);
      Fenetre3D.maj(maintenant, dt);
      Victoire3D.maj();
      majAnimations(maintenant);
    },
    sortir() {
      Debug3D.fermer();
      Draft3D.fermer();
      Livre3D.fermer();
      Fenetre3D.fermer();
      Victoire3D.arreter();
    },
    // Ce que la 3D remplace : l'écran du casque ne le copie plus.
    remplace(el) {
      return el.id === 'livre' || (el.id === 'modale' && !!el.querySelector('.draft-monuments, .fenetre-3d'));
    },
    // Cible 3D sous le rayon : { vr3d, cible, distance } ; null si rien.
    toucher(rayon) {
      let meilleur = null;
      for (const c of cibles()) {
        if (!c.actif()) continue;
        let o = c.objet;
        let visible = true;
        for (; o; o = o.parent) if (!o.visible) { visible = false; break; }
        if (!visible) continue;
        const h = rayon.intersectObject(c.objet, false)[0];
        if (h && (!meilleur || h.distance < meilleur.distance)) meilleur = { vr3d: true, cible: c, distance: h.distance };
      }
      return meilleur;
    },
    survoler(c) { c.vu = performance.now(); },
    cliquer(c) {
      if (!c.actif()) return;
      c.appui = performance.now();
      c.action();
    },
    livreOuvert: () => Livre3D.ouvert(),
    victoire: (type, nom) => (C ? Victoire3D.jouer(type, nom) : Promise.resolve()),
    arreter: () => Victoire3D.arreter(),
  };
})();

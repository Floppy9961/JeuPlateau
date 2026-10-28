// Moteur du jeu : état, règles et actions. Aucun accès au DOM ici.
const Jeu = (() => {
  const OR_DEPART = 7;
  // Le marché : 20 cartes en rangées, listées du fond jusqu'à la rangée libre au départ.
  // Une rangée est la liste des positions x de ses cartes (en largeurs de carte, 0 au centre).
  // Chaque carte est recouverte par les cartes de la rangée suivante décalées d'une demi-carte ;
  // elle se prend une fois libérée. Âge I : pyramide ; Âge II : pyramide renversée ;
  // Âge III : deux losanges reliés par une paire de cartes écartées.
  const centree = (n) => Array.from({ length: n }, (_, k) => k - (n - 1) / 2);
  const RANGEES = {
    1: [2, 3, 4, 5, 6].map(centree),
    2: [6, 5, 4, 3, 2].map(centree),
    3: [centree(2), centree(3), centree(4), [-1, 1], centree(4), centree(3), centree(2)],
  };
  const CARTES_PAR_AGE = 20;
  const GUILDES_PAR_AGE = 3;
  const SEUIL_CAPITALE = 9;           // le pion atteint la capitale adverse : victoire militaire
  const PILLAGES = [{ seuil: 3, perte: 2 }, { seuil: 6, perte: 5 }];
  const SYMBOLES_VICTOIRE = Object.keys(SYMBOLES).length; // les 6 symboles différents : victoire du Savoir
  // Draft en 2 manches de 4 monuments : J1 en prend 1, J2 en prend 2, J1 reçoit le dernier ;
  // puis 4 nouveaux monuments, dans l'ordre inverse.
  const ORDRE_DRAFT = [0, 1, 1, 0, 1, 0, 0, 1];
  const DRAFT_MANCHE = 4;
  // Rangées visibles (1) ou cachées (0) selon l'Âge, dans le même ordre que RANGEES.
  // Une carte cachée se retourne dès qu'elle est libérée.
  const FACES = { 1: [1, 0, 1, 0, 1], 2: [1, 0, 1, 0, 1], 3: [1, 0, 1, 0, 1, 0, 1] };

  let s = null;
  let uid = 0;
  let prefixeUid = '';

  // Hasard à graine (mulberry32) : deux navigateurs qui partent de la même graine et rejouent les mêmes
  // actions obtiennent exactement la même partie. C'est ce qui permet de jouer en ligne.
  let graine = 0;
  const alea = () => {
    graine = (graine + 0x6d2b79f5) | 0;
    let t = graine;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const melanger = (liste) => {
    const a = liste.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(alea() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const nom = (ji) => s.joueurs[ji].nom;
  // Journal : chaque ligne est du HTML ; genre : '' (action d'un joueur) ou un événement à faire ressortir
  // ('partie', 'age', 'rejoue', 'pillage', 'fin').
  const log = (msg, genre = '') => s.journal.unshift({ msg, genre });
  const J = (ji) => `<b class="jn-j${ji}">${nom(ji)}</b>`;                         // nom du joueur, à sa couleur
  const A = (mot, sorte) => `<span class="jn-${sorte}">${mot}</span>`;              // achète / vend / construit
  const C = (c) => `<b class="jn-c jn-c-${c.categorie}">${c.name}</b>`;            // carte, à sa couleur
  const M = (n) => `<b class="jn-m">${n}</b>`;                                      // monument ou découverte
  const evt = (e) => s.evenements.push(e);

  // ---------- Mise en place ----------

  // g : graine du hasard ; une partie en ligne transmet la sienne à l'autre joueur.
  function nouvellePartie(noms = ['Joueur 1', 'Joueur 2'], g = Math.floor(Math.random() * 2 ** 32)) {
    graine = g | 0;
    // Identifiants de cartes propres à la partie, identiques chez les deux joueurs.
    uid = 0;
    prefixeUid = 'u' + (g >>> 0).toString(36) + '-';
    const pile = melanger(DECOUVERTES);
    s = {
      age: 0,
      phase: 'draftMonuments',      // draftMonuments | jeu | decouverte | defausseAdverse | construireDefausse | choixPremier | fin
      courant: ORDRE_DRAFT[0],
      joueurs: noms.map((n) => ({ nom: n, or: OR_DEPART, cartes: [], monuments: [], decouvertes: [], boucliers: 0 })),
      pyramide: [],               // rangées de la pointe à la base ; une carte prise laisse null
      defausse: [],
      decouvertesVisibles: pile.slice(0, 4),
      decouvertesPile: pile.slice(4),
      militaire: { pos: 0, pillages: {} },   // pos > 0 : le pion avance vers la capitale du joueur 2
      // offre : monuments encore à prendre ; manche : les 4 sortis pour la manche en cours, pris ou non.
      draft: { offre: [], manche: [], pioche: melanger(MONUMENTS).slice(0, ORDRE_DRAFT.length), pos: 0 },
      decouvertesEnAttente: 0,
      choixEnAttente: [],           // choix déclenchés par un monument : défausse adverse, construction depuis la défausse
      rejouer: false,
      choisisseur: null,
      fin: null,
      journal: [],
      evenements: [],
    };
    // Le marché de l'Âge I est posé dès le début, face cachée : il se révèle une fois les monuments choisis.
    distribuer(1, true);
    s.draft.offre = s.draft.pioche.splice(0, DRAFT_MANCHE);
    s.draft.manche = s.draft.offre.slice();
    log('Nouvelle partie : chaque joueur choisit 4 monuments.', 'partie');
    return s;
  }

  // Un indice reçu (clic, réseau, sauvegarde) doit désigner un élément de la liste.
  const indiceValide = (i, liste) => Number.isInteger(i) && i >= 0 && i < liste.length;

  function choisirMonument(i) {
    if (s.phase !== 'draftMonuments' || !indiceValide(i, s.draft.offre)) return false;
    const ji = ORDRE_DRAFT[s.draft.pos];
    const [def] = s.draft.offre.splice(i, 1);
    s.joueurs[ji].monuments.push({ def, construites: 0, cartes: [] });
    log(`${J(ji)} choisit ${M(def.nom)}.`);
    s.draft.pos++;
    if (s.draft.pos >= ORDRE_DRAFT.length) {
      demarrerAge(1, 0);
      return true;
    }
    // Le dernier monument d'une manche revient d'office au joueur suivant ; puis on en ressort 4.
    if (s.draft.offre.length === 1) return choisirMonument(0);
    if (!s.draft.offre.length) {
      s.draft.offre = s.draft.pioche.splice(0, DRAFT_MANCHE);
      s.draft.manche = s.draft.offre.slice();
    }
    s.courant = ORDRE_DRAFT[s.draft.pos];
    return true;
  }

  // cachees : toutes les cartes face cachée, en attendant le début de l'Âge (voir demarrerAge).
  function distribuer(age, cachees = false) {
    // L'Âge III garde toujours ses 3 guildes : on complète avec des cartes ordinaires.
    let paquet = age === 1 ? melanger(AGE_I).slice(0, CARTES_PAR_AGE)
      : age === 2 ? melanger(AGE_II).slice(0, CARTES_PAR_AGE)
      : melanger(melanger(AGE_III).slice(0, CARTES_PAR_AGE - GUILDES_PAR_AGE).concat(melanger(GUILDES).slice(0, GUILDES_PAR_AGE)));
    paquet = paquet.map((c) => ({ ...c, uid: prefixeUid + (++uid) }));
    let i = 0;
    s.forme = RANGEES[age];
    s.pyramide = s.forme.map((xs, r) =>
      xs.map((x) => ({ carte: paquet[i++], visible: !cachees && !!FACES[age][r], x })));
    s.agePose = cachees ? age : null;
  }

  function demarrerAge(age, premier) {
    s.age = age;
    // Marché déjà posé face cachée : on retourne les cartes qui doivent être visibles.
    if (s.agePose === age) {
      s.pyramide.forEach((rangee, r) => rangee.forEach((e) => { e.visible = !!FACES[age][r]; }));
      s.agePose = null;
    } else {
      distribuer(age);
    }
    s.courant = premier;
    s.phase = 'jeu';
    evt({ type: 'nouvelAge', age });
    log(`Âge ${['', 'I', 'II', 'III'][age]} — ${J(premier)} commence`, 'age');
  }

  // ---------- Calculs ----------

  // Indices des cartes de la rangée r + 1 qui recouvrent la carte (r, k) : celles décalées d'une demi-carte.
  function recouvrantes(r, k) {
    const xs = s.forme[r + 1];
    if (!xs) return [];
    const x = s.forme[r][k];
    return xs.map((_, i) => i).filter((i) => Math.abs(xs[i] - x) === 0.5);
  }

  // Une carte est libre quand toutes les cartes qui la recouvrent ont été prises.
  function estAccessible(r, k) {
    if (!s.pyramide[r] || !s.pyramide[r][k]) return false;
    return recouvrantes(r, k).every((i) => !s.pyramide[r + 1][i]);
  }

  function effetsActifs(j) {
    const out = [];
    j.cartes.forEach((c) => out.push(...c.gain.effets));
    j.decouvertes.forEach((d) => out.push(...d.effets));
    j.monuments.forEach((m) => m.def.etapes.slice(0, m.construites).forEach((e) => out.push(...e.gain.effets)));
    return out;
  }

  function production(j, couleurs = null) {
    const fixe = Object.fromEntries(RESSOURCES.map((r) => [r, 0]));
    const choix = [];
    j.cartes.forEach((c) => {
      if (couleurs && !couleurs.includes(c.categorie)) return;
      for (const r in c.gain.ressources) fixe[r] += c.gain.ressources[r];
      if (!couleurs && c.gain.choix.length) choix.push(c.gain.choix);
    });
    if (!couleurs) effetsActifs(j).filter((e) => e.type === 'choix').forEach((e) => choix.push(e.res));
    return { fixe, choix };
  }

  // Prix d'une ressource achetée : 2 + production adverse (cartes marron et grises).
  // Les pièces vont à l'adversaire.
  function prixAchat(ji, r) {
    const eff = effetsActifs(s.joueurs[ji]);
    let p = eff.some((e) => e.type === 'commerce' && e.res.includes(r))
      ? 1
      : 2 + production(s.joueurs[1 - ji], ['marron', 'gris']).fixe[r];
    if (eff.some((e) => e.type === 'reductionCommerce')) p = Math.max(1, p - 1);
    return p;
  }

  function estChainee(j, carte) {
    return j.cartes.some((c) => c.liens.includes(carte.name));
  }

  function calculerCout(ji, cout, carte = null) {
    const j = s.joueurs[ji];
    if (carte && estChainee(j, carte)) {
      return { possible: true, gratuit: true, orBanque: 0, commerce: 0, total: 0, achats: {} };
    }
    const { fixe, choix } = production(j);
    const besoin = {};
    RESSOURCES.forEach((r) => { besoin[r] = Math.max(0, (cout[r] || 0) - fixe[r]); });
    const prix = Object.fromEntries(RESSOURCES.map((r) => [r, prixAchat(ji, r)]));
    // On ne peut acheter à l'adversaire que ce qu'il produit lui-même.
    const dispo = production(s.joueurs[1 - ji]).fixe;

    // Les productions « au choix » sont affectées de la façon la moins chère possible.
    let meilleur = { cout: Infinity, achats: {} };
    // Sans solution : ce qui manque au mieux (ressources que ni le joueur ni l'adversaire ne produisent).
    let manque = null;
    let manqueTotal = Infinity;
    (function essayer(i) {
      if (i === choix.length) {
        if (RESSOURCES.some((r) => besoin[r] > dispo[r])) {
          const m = {};
          let n = 0;
          RESSOURCES.forEach((r) => { if (besoin[r] > dispo[r]) { m[r] = besoin[r] - dispo[r]; n += m[r]; } });
          if (n < manqueTotal) { manqueTotal = n; manque = m; }
          return;
        }
        let c = 0;
        const achats = {};
        RESSOURCES.forEach((r) => { if (besoin[r] > 0) { c += besoin[r] * prix[r]; achats[r] = besoin[r]; } });
        if (c < meilleur.cout) meilleur = { cout: c, achats };
        return;
      }
      essayer(i + 1);
      for (const r of choix[i]) {
        if (besoin[r] > 0) { besoin[r]--; essayer(i + 1); besoin[r]++; }
      }
    })(0);

    const orBanque = cout.or || 0;
    if (meilleur.cout === Infinity) {
      return { possible: false, introuvable: true, manque, gratuit: false, orBanque, commerce: 0, total: orBanque, achats: {} };
    }
    const total = orBanque + meilleur.cout;
    return {
      possible: j.or >= total, gratuit: false, orBanque, commerce: meilleur.cout, total, achats: meilleur.achats,
      manqueOr: Math.max(0, total - j.or),
    };
  }

  const compterCouleurs = (j, couleurs) => j.cartes.filter((c) => couleurs.includes(c.categorie)).length;
  const etapesConstruites = (j) => j.monuments.reduce((n, m) => n + m.construites, 0);
  const compterSymbole = (j, sym) => j.cartes.filter((c) => c.gain.science === sym).length;

  function symboles(j) {
    const out = {};
    j.cartes.forEach((c) => { if (c.gain.science) out[c.gain.science] = (out[c.gain.science] || 0) + 1; });
    return out;
  }

  function prixVente(ji) {
    const j = s.joueurs[ji];
    const bonus = effetsActifs(j).filter((e) => e.type === 'bonusVente').reduce((n, e) => n + e.n, 0);
    return 2 + compterCouleurs(j, ['jaune']) + bonus;
  }

  // ---------- Effets ----------

  function gagnerOr(ji, n) {
    if (!n) return;
    const j = s.joueurs[ji];
    const reel = n < 0 ? -Math.min(j.or, -n) : n;
    if (!reel) return;
    j.or += reel;
    evt({ type: 'or', joueur: ji, delta: reel });
  }

  // Les boucliers se cumulent toute la partie ; chacun pousse aussitôt le pion vers la capitale adverse.
  function gagnerBoucliers(ji, n) {
    if (!n) return;
    s.joueurs[ji].boucliers += n;
    log(`${J(ji)} gagne ${n} bouclier(s) : le pion avance vers ${J(1 - ji)}.`);
    deplacerPion(ji === 0 ? n : -n);
  }

  function payer(ji, c) {
    if (!c.total) return;
    gagnerOr(ji, -c.total);
    if (c.commerce) {
      gagnerOr(1 - ji, c.commerce);
      const detail = Object.entries(c.achats).map(([r, n]) => `${n} ${RESSOURCE_INFO[r].nom.toLowerCase()}`).join(', ');
      log(`${J(ji)} ${A('achète', 'achat')} ${detail} à ${J(1 - ji)} (${c.commerce} pièce(s)).`);
    }
  }

  function appliquerGainCarte(ji, carte) {
    const j = s.joueurs[ji];
    const g = carte.gain;
    gagnerOr(ji, g.or);
    gagnerBoucliers(ji, g.points.bataille);
    g.effets.forEach((e) => {
      if (e.type === 'orParCarte') {
        const cites = e.cible === 'max' ? s.joueurs : [j];
        gagnerOr(ji, e.n * Math.max(...cites.map((x) => compterCouleurs(x, e.couleurs))));
      }
      if (e.type === 'orParEtape') gagnerOr(ji, e.n * etapesConstruites(j));
    });
    if (g.science && compterSymbole(j, g.science) % 2 === 0) {
      s.decouvertesEnAttente++;
      log(`${J(ji)} réunit une paire ${SYMBOLES[g.science]} : une découverte !`);
    }
  }

  // Gain immédiat d'une étape de monument ou d'une découverte.
  function appliquerGainImmediat(ji, g) {
    gagnerOr(ji, g.or);
    gagnerBoucliers(ji, g.bat);
    g.effets.forEach((e) => {
      if (e.type === 'rejouer') s.rejouer = true;
      if (e.type === 'decouverte') s.decouvertesEnAttente++;
      if (e.type === 'adversairePerd') gagnerOr(1 - ji, -e.n);
      if (e.type === 'defausseAdverse') {
        if (s.joueurs[1 - ji].cartes.some((c) => e.couleurs.includes(c.categorie))) s.choixEnAttente.push({ type: 'defausseAdverse', couleurs: e.couleurs });
        else log(`${J(1 - ji)} n'a aucune carte à défausser.`);
      }
      if (e.type === 'construireDefausse') {
        if (s.defausse.length) s.choixEnAttente.push({ type: 'construireDefausse' });
        else log('La défausse est vide : rien à construire.');
      }
    });
  }

  // Cartes que le joueur courant peut choisir pendant un choix de monument.
  function cartesAuChoix() {
    const c = s.choixEnAttente[0];
    if (!c) return [];
    if (c.type === 'defausseAdverse') return s.joueurs[1 - s.courant].cartes.filter((x) => c.couleurs.includes(x.categorie));
    return s.defausse;
  }

  // Choix d'une carte (par son uid) : défaussée chez l'adversaire, ou construite gratuitement depuis la défausse.
  function choisirCarte(uid) {
    const c = s.choixEnAttente[0];
    if (!c || s.phase !== c.type) return false;
    const ji = s.courant;
    const carte = cartesAuChoix().find((x) => x.uid === uid);
    if (!carte) return false;
    s.choixEnAttente.shift();
    if (c.type === 'defausseAdverse') {
      const adv = s.joueurs[1 - ji];
      adv.cartes.splice(adv.cartes.indexOf(carte), 1);
      s.defausse.push(carte);
      log(`${J(ji)} fait défausser ${C(carte)} à ${J(1 - ji)}.`);
    } else {
      s.defausse.splice(s.defausse.indexOf(carte), 1);
      s.joueurs[ji].cartes.push(carte);
      log(`${J(ji)} ${A('construit', 'construction')} gratuitement ${C(carte)} depuis la défausse.`);
      appliquerGainCarte(ji, carte);
    }
    continuer();
    return true;
  }

  function retirerCarte(r, k) {
    const e = s.pyramide[r][k];
    s.pyramide[r][k] = null;
    // Les cartes cachées libérées par ce retrait se retournent.
    if (r > 0) s.pyramide[r - 1].forEach((d, i) => {
      if (d && !d.visible && estAccessible(r - 1, i)) {
        d.visible = true;
        evt({ type: 'revele', uid: d.carte.uid });
      }
    });
    return e.carte;
  }

  // ---------- Actions ----------

  // action : 'construire' | 'vendre' | 'monument' (mi = index du monument)
  function jouer(r, k, action, mi) {
    if (s.phase !== 'jeu' || !Number.isInteger(r) || !Number.isInteger(k) || !estAccessible(r, k)) return false;
    const ji = s.courant;
    const j = s.joueurs[ji];
    const carte = s.pyramide[r][k].carte;
    s.rejouer = false;

    if (action === 'construire') {
      const c = calculerCout(ji, carte.cout, carte);
      if (!c.possible) return false;
      payer(ji, c);
      retirerCarte(r, k);
      j.cartes.push(carte);
      log(`${J(ji)} ${A('construit', 'construction')} ${C(carte)}${c.gratuit ? ' gratuitement (chaînage)' : ''}.`);
      appliquerGainCarte(ji, carte);
    } else if (action === 'vendre') {
      const n = prixVente(ji);
      retirerCarte(r, k);
      s.defausse.push(carte);
      gagnerOr(ji, n);
      log(`${J(ji)} ${A('vend', 'vente')} ${C(carte)} pour ${n} pièces.`);
    } else if (action === 'monument') {
      const m = indiceValide(mi, j.monuments) ? j.monuments[mi] : null;
      if (!m || m.construites >= m.def.etapes.length) return false;
      const et = m.def.etapes[m.construites];
      const c = calculerCout(ji, et.cout);
      if (!c.possible) return false;
      payer(ji, c);
      retirerCarte(r, k);
      m.cartes.push(carte);
      m.construites++;
      log(`${J(ji)} ${A('bâtit', 'construction')} ${M(m.def.nom)} avec ${C(carte)}.`);
      appliquerGainImmediat(ji, et.gain);
      effetsActifs(j).filter((e) => e.type === 'orParNouvelleEtape').forEach((e) => gagnerOr(ji, e.n));
      evt({ type: 'etape', joueur: ji, monument: mi });
    } else {
      return false;
    }
    continuer();
    return true;
  }

  function choisirDecouverte(i) {
    if (s.phase !== 'decouverte' || !indiceValide(i, s.decouvertesVisibles)) return false;
    const ji = s.courant;
    const [d] = s.decouvertesVisibles.splice(i, 1);
    s.joueurs[ji].decouvertes.push(d);
    if (s.decouvertesPile.length) s.decouvertesVisibles.push(s.decouvertesPile.shift());
    s.decouvertesEnAttente--;
    log(`${J(ji)} obtient la découverte ${M(d.nom)}.`);
    appliquerGainImmediat(ji, d);
    continuer();
    return true;
  }

  function choisirPremier(ji) {
    if (s.phase !== 'choixPremier' || (ji !== 0 && ji !== 1)) return false;
    demarrerAge(s.age + 1, ji);
    return true;
  }

  function continuer() {
    const savant = s.joueurs.findIndex((j) => Object.keys(symboles(j)).length >= SYMBOLES_VICTOIRE);
    if (savant >= 0) return terminer(savant, 'savoir');
    const pos = s.militaire.pos;
    if (Math.abs(pos) >= SEUIL_CAPITALE) return terminer(pos > 0 ? 0 : 1, 'militaire');
    if (s.choixEnAttente.length) {
      s.phase = s.choixEnAttente[0].type;
      return;
    }
    if (s.decouvertesEnAttente > 0 && s.decouvertesVisibles.length > 0) {
      s.phase = 'decouverte';
      return;
    }
    s.decouvertesEnAttente = 0;
    if (s.pyramide.every((rangee) => rangee.every((e) => !e))) return finAge();
    if (s.rejouer) log(`${J(s.courant)} rejoue !`, 'rejoue');
    else s.courant = 1 - s.courant;
    s.rejouer = false;
    s.phase = 'jeu';
  }

  function deplacerPion(delta) {
    const avant = s.militaire.pos;
    const apres = Math.max(-SEUIL_CAPITALE, Math.min(SEUIL_CAPITALE, avant + delta));
    s.militaire.pos = apres;
    evt({ type: 'pion', avant, apres });
    for (const { seuil, perte } of PILLAGES) {
      if (apres >= seuil && !s.militaire.pillages['+' + seuil]) {
        s.militaire.pillages['+' + seuil] = true;
        gagnerOr(1, -perte);
        log(`${J(1)} est pillé : −${perte} pièces`, 'pillage');
      }
      if (apres <= -seuil && !s.militaire.pillages['-' + seuil]) {
        s.militaire.pillages['-' + seuil] = true;
        gagnerOr(0, -perte);
        log(`${J(0)} est pillé : −${perte} pièces`, 'pillage');
      }
    }
  }

  function finAge() {
    log(`Fin de l'Âge ${['', 'I', 'II', 'III'][s.age]}`, 'age');
    const pos = s.militaire.pos;
    if (s.age === 3) return terminer(null, 'civile');
    // Le joueur mené militairement choisit ; à égalité, le dernier joueur actif.
    s.choisisseur = pos > 0 ? 1 : pos < 0 ? 0 : s.courant;
    s.phase = 'choixPremier';
  }

  // ---------- Score ----------

  function pvEffet(e, j, adv) {
    switch (e.type) {
      case 'pvParCarte': {
        if (e.cible === 'max') return e.n * Math.max(compterCouleurs(j, e.couleurs), compterCouleurs(adv, e.couleurs));
        const cibles = e.cible === 'adv' ? [adv] : e.cible === 'deux' ? [j, adv] : [j];
        return e.n * cibles.reduce((n, x) => n + compterCouleurs(x, e.couleurs), 0);
      }
      case 'pvParEtape': return e.n * (e.cible === 'max' ? Math.max(etapesConstruites(j), etapesConstruites(adv)) : etapesConstruites(j));
      case 'pvParDecouverte': return e.n * j.decouvertes.length;
      case 'pvParOr': return Math.floor((e.cible === 'max' ? Math.max(j.or, adv.or) : j.or) / e.par);
      default: return 0;
    }
  }

  function score(ji) {
    const j = s.joueurs[ji];
    const adv = s.joueurs[1 - ji];
    const p = ji === 0 ? s.militaire.pos : -s.militaire.pos;
    const r = {
      militaire: p >= 6 ? 10 : p >= 3 ? 5 : p >= 1 ? 2 : 0,
      tresor: Math.floor(j.or / 3),
      monuments: 0, batiments: 0, guildes: 0, decouvertes: 0, bleus: 0,
    };
    j.monuments.forEach((m) => m.def.etapes.slice(0, m.construites).forEach((e) => {
      r.monuments += e.gain.pv;
      e.gain.effets.forEach((x) => { r.monuments += pvEffet(x, j, adv); });
    }));
    j.cartes.forEach((c) => {
      r.batiments += c.gain.points.victoire;
      if (c.categorie === 'bleu') r.bleus += c.gain.points.victoire;
      // PV de fin de partie selon les effets (guildes, Chambre de commerce…).
      c.gain.effets.forEach((e) => {
        if (c.categorie === 'violet') r.guildes += pvEffet(e, j, adv);
        else r.batiments += pvEffet(e, j, adv);
      });
    });
    j.decouvertes.forEach((d) => {
      r.decouvertes += d.pv;
      d.effets.forEach((e) => { r.decouvertes += pvEffet(e, j, adv); });
    });
    r.total = r.militaire + r.tresor + r.monuments + r.batiments + r.guildes + r.decouvertes;
    return r;
  }

  function terminer(gagnant, type) {
    const scores = [score(0), score(1)];
    if (type === 'civile') {
      const [a, b] = scores;
      if (a.total !== b.total) gagnant = a.total > b.total ? 0 : 1;
      else if (a.bleus !== b.bleus) gagnant = a.bleus > b.bleus ? 0 : 1;
      else gagnant = null;
    }
    s.fin = { type, gagnant, scores };
    s.phase = 'fin';
    const libelle = { militaire: 'suprématie militaire', savoir: 'suprématie du Savoir', civile: 'décompte des points' }[type];
    log(gagnant === null ? 'Égalité parfaite !' : `${J(gagnant)} gagne par ${libelle} !`, 'fin');
  }

  // Outil de test : termine la partie tout de suite par le type de victoire voulu.
  function forcerVictoire(type, gagnant) {
    if (s.phase === 'fin') return false;
    terminer(gagnant, type);
    return true;
  }

  return {
    nouvellePartie, choisirMonument, jouer, choisirDecouverte, choisirPremier, choisirCarte, cartesAuChoix,
    etat: () => s,
    estAccessible, calculerCout, production, prixAchat, prixVente, estChainee, symboles, score,
    ORDRE_DRAFT, SEUIL_CAPITALE, PILLAGES,
    // Outils de test, à part des actions du jeu : jamais transmis en ligne ni enregistrés dans une sauvegarde.
    debug: { forcerVictoire },
  };
})();

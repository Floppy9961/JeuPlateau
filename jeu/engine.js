// Moteur du jeu : état, règles et actions. Aucun accès au DOM ici.
const Jeu = (() => {
  const OR_DEPART = 7;
  const CARTES_PAR_AGE = 18;          // 3 allées de 6 cartes
  const SEUIL_CAPITALE = 9;           // le pion atteint la capitale adverse : victoire militaire
  const PILLAGES = [{ seuil: 3, perte: 2 }, { seuil: 6, perte: 5 }];
  const DECOUVERTES_VICTOIRE = 3;     // 3 découvertes : victoire du Savoir
  // Draft en 2 manches de 4 monuments : J1 en prend 1, J2 en prend 2, J1 reçoit le dernier ;
  // puis 4 nouveaux monuments, dans l'ordre inverse.
  const ORDRE_DRAFT = [0, 1, 1, 0, 1, 0, 0, 1];
  const DRAFT_MANCHE = 4;
  // Cartes visibles (1) ou cachées (0) dans chaque allée, selon l'Âge.
  const FACES = { 1: [1, 1, 1, 1, 1, 1], 2: [1, 1, 0, 0, 1, 1], 3: [1, 0, 0, 0, 0, 1] };

  let s = null;
  let uid = 0;

  const melanger = (liste) => {
    const a = liste.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const nom = (ji) => s.joueurs[ji].nom;
  const log = (msg) => s.journal.unshift(msg);
  const evt = (e) => s.evenements.push(e);

  // ---------- Mise en place ----------

  function nouvellePartie(noms = ['Joueur 1', 'Joueur 2']) {
    const pile = melanger(DECOUVERTES);
    s = {
      age: 0,
      phase: 'draftMonuments',      // draftMonuments | jeu | decouverte | choixPremier | fin
      courant: ORDRE_DRAFT[0],
      joueurs: noms.map((n) => ({ nom: n, or: OR_DEPART, cartes: [], monuments: [], decouvertes: [], boucliersAge: 0 })),
      allees: [],
      defausse: [],
      decouvertesVisibles: pile.slice(0, 4),
      decouvertesPile: pile.slice(4),
      militaire: { pos: 0, pillages: {} },   // pos > 0 : le pion avance vers la capitale du joueur 2
      draft: { offre: [], pioche: melanger(MONUMENTS).slice(0, ORDRE_DRAFT.length), pos: 0 },
      decouvertesEnAttente: 0,
      rejouer: false,
      choisisseur: null,
      fin: null,
      journal: [],
      evenements: [],
    };
    // Le marché de l'Âge I est posé dès le début, face cachée : il se révèle une fois les monuments choisis.
    distribuer(1, true);
    s.draft.offre = s.draft.pioche.splice(0, DRAFT_MANCHE);
    log('Nouvelle partie : chaque joueur choisit 4 monuments.');
    return s;
  }

  function choisirMonument(i) {
    if (s.phase !== 'draftMonuments') return false;
    const ji = ORDRE_DRAFT[s.draft.pos];
    const [def] = s.draft.offre.splice(i, 1);
    s.joueurs[ji].monuments.push({ def, construites: 0, cartes: [] });
    log(`${nom(ji)} choisit ${def.nom}.`);
    s.draft.pos++;
    if (s.draft.pos >= ORDRE_DRAFT.length) {
      demarrerAge(1, 0);
      return true;
    }
    // Le dernier monument d'une manche revient d'office au joueur suivant ; puis on en ressort 4.
    if (s.draft.offre.length === 1) return choisirMonument(0);
    if (!s.draft.offre.length) s.draft.offre = s.draft.pioche.splice(0, DRAFT_MANCHE);
    s.courant = ORDRE_DRAFT[s.draft.pos];
    return true;
  }

  // cachees : toutes les cartes face cachée, en attendant le début de l'Âge (voir demarrerAge).
  function distribuer(age, cachees = false) {
    let paquet = age === 1 ? AGE_I : age === 2 ? AGE_II : AGE_III.concat(melanger(GUILDES).slice(0, 3));
    paquet = melanger(paquet).slice(0, CARTES_PAR_AGE).map((c) => ({ ...c, uid: 'u' + (++uid) }));
    s.allees = [0, 1, 2].map((r) =>
      paquet.slice(r * 6, r * 6 + 6).map((carte, k) => ({ carte, visible: !cachees && !!FACES[age][k], slot: k })));
    s.agePose = cachees ? age : null;
  }

  function demarrerAge(age, premier) {
    s.age = age;
    // Marché déjà posé face cachée : on retourne les cartes qui doivent être visibles.
    if (s.agePose === age) {
      s.allees.forEach((a) => a.forEach((e) => { e.visible = !!FACES[age][e.slot]; }));
      s.agePose = null;
    } else {
      distribuer(age);
    }
    s.joueurs.forEach((j) => { j.boucliersAge = 0; });
    s.courant = premier;
    s.phase = 'jeu';
    evt({ type: 'nouvelAge', age });
    log(`— Âge ${['', 'I', 'II', 'III'][age]} — ${nom(premier)} commence.`);
  }

  // ---------- Calculs ----------

  function estAccessible(r, k) {
    const a = s.allees[r];
    return !!a && a.length > 0 && (k === 0 || k === a.length - 1);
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
    (function essayer(i) {
      if (i === choix.length) {
        if (RESSOURCES.some((r) => besoin[r] > dispo[r])) return;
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
      return { possible: false, introuvable: true, gratuit: false, orBanque, commerce: 0, total: orBanque, achats: {} };
    }
    const total = orBanque + meilleur.cout;
    return { possible: j.or >= total, gratuit: false, orBanque, commerce: meilleur.cout, total, achats: meilleur.achats };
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

  function payer(ji, c) {
    if (!c.total) return;
    gagnerOr(ji, -c.total);
    if (c.commerce) {
      gagnerOr(1 - ji, c.commerce);
      const detail = Object.entries(c.achats).map(([r, n]) => `${n} ${RESSOURCE_INFO[r].nom.toLowerCase()}`).join(', ');
      log(`${nom(ji)} achète ${detail} à ${nom(1 - ji)} (${c.commerce} pièce(s)).`);
    }
  }

  function appliquerGainCarte(ji, carte) {
    const j = s.joueurs[ji];
    const g = carte.gain;
    gagnerOr(ji, g.or);
    j.boucliersAge += g.points.bataille;
    g.effets.forEach((e) => {
      if (e.type === 'orParCarte') {
        const cites = e.cible === 'max' ? s.joueurs : [j];
        gagnerOr(ji, e.n * Math.max(...cites.map((x) => compterCouleurs(x, e.couleurs))));
      }
      if (e.type === 'orParEtape') gagnerOr(ji, e.n * etapesConstruites(j));
    });
    if (g.science && compterSymbole(j, g.science) % 2 === 0) {
      s.decouvertesEnAttente++;
      log(`${nom(ji)} réunit une paire ${SYMBOLES[g.science]} : une découverte !`);
    }
  }

  // Gain immédiat d'une étape de monument ou d'une découverte.
  function appliquerGainImmediat(ji, g) {
    gagnerOr(ji, g.or);
    s.joueurs[ji].boucliersAge += g.bat;
    g.effets.forEach((e) => {
      if (e.type === 'rejouer') s.rejouer = true;
      if (e.type === 'decouverte') s.decouvertesEnAttente++;
      if (e.type === 'adversairePerd') gagnerOr(1 - ji, -e.n);
    });
  }

  function retirerCarte(r, k) {
    const [e] = s.allees[r].splice(k, 1);
    const a = s.allees[r];
    [0, a.length - 1].forEach((i) => {
      if (a[i] && !a[i].visible) {
        a[i].visible = true;
        evt({ type: 'revele', uid: a[i].carte.uid });
      }
    });
    return e.carte;
  }

  // ---------- Actions ----------

  // action : 'construire' | 'vendre' | 'monument' (mi = index du monument)
  function jouer(r, k, action, mi) {
    if (s.phase !== 'jeu' || !estAccessible(r, k)) return false;
    const ji = s.courant;
    const j = s.joueurs[ji];
    const carte = s.allees[r][k].carte;
    s.rejouer = false;

    if (action === 'construire') {
      const c = calculerCout(ji, carte.cout, carte);
      if (!c.possible) return false;
      payer(ji, c);
      retirerCarte(r, k);
      j.cartes.push(carte);
      log(`${nom(ji)} construit ${carte.name}${c.gratuit ? ' gratuitement (chaînage)' : ''}.`);
      appliquerGainCarte(ji, carte);
    } else if (action === 'vendre') {
      const n = prixVente(ji);
      retirerCarte(r, k);
      s.defausse.push(carte);
      gagnerOr(ji, n);
      log(`${nom(ji)} vend ${carte.name} pour ${n} pièces.`);
    } else if (action === 'monument') {
      const m = j.monuments[mi];
      if (!m || m.construites >= m.def.etapes.length) return false;
      const et = m.def.etapes[m.construites];
      const c = calculerCout(ji, et.cout);
      if (!c.possible) return false;
      payer(ji, c);
      retirerCarte(r, k);
      m.cartes.push(carte);
      m.construites++;
      log(`${nom(ji)} bâtit ${m.def.nom}.`);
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
    if (s.phase !== 'decouverte') return false;
    const ji = s.courant;
    const [d] = s.decouvertesVisibles.splice(i, 1);
    s.joueurs[ji].decouvertes.push(d);
    if (s.decouvertesPile.length) s.decouvertesVisibles.push(s.decouvertesPile.shift());
    s.decouvertesEnAttente--;
    log(`${nom(ji)} obtient la découverte ${d.nom}.`);
    appliquerGainImmediat(ji, d);
    continuer();
    return true;
  }

  function choisirPremier(ji) {
    if (s.phase !== 'choixPremier') return false;
    demarrerAge(s.age + 1, ji);
    return true;
  }

  function continuer() {
    const savant = s.joueurs.findIndex((j) => j.decouvertes.length >= DECOUVERTES_VICTOIRE);
    if (savant >= 0) return terminer(savant, 'savoir');
    if (s.decouvertesEnAttente > 0 && s.decouvertesVisibles.length > 0) {
      s.phase = 'decouverte';
      return;
    }
    s.decouvertesEnAttente = 0;
    if (s.allees.every((a) => a.length === 0)) return finAge();
    if (s.rejouer) log(`${nom(s.courant)} rejoue.`);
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
        log(`${nom(1)} est pillé : -${perte} pièces.`);
      }
      if (apres <= -seuil && !s.militaire.pillages['-' + seuil]) {
        s.militaire.pillages['-' + seuil] = true;
        gagnerOr(0, -perte);
        log(`${nom(0)} est pillé : -${perte} pièces.`);
      }
    }
  }

  function finAge() {
    const [a, b] = s.joueurs.map((j) => j.boucliersAge);
    log(`Fin de l'Âge ${['', 'I', 'II', 'III'][s.age]} : boucliers ${a} contre ${b}.`);
    if (a !== b) deplacerPion(a - b);
    const pos = s.militaire.pos;
    if (Math.abs(pos) >= SEUIL_CAPITALE) return terminer(pos > 0 ? 0 : 1, 'militaire');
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
    j.monuments.forEach((m) => m.def.etapes.slice(0, m.construites).forEach((e) => { r.monuments += e.gain.pv; }));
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
    log(gagnant === null ? 'Égalité parfaite !' : `${nom(gagnant)} gagne par ${libelle} !`);
  }

  return {
    nouvellePartie, choisirMonument, jouer, choisirDecouverte, choisirPremier,
    etat: () => s,
    estAccessible, calculerCout, production, prixAchat, prixVente, estChainee, symboles, score,
    ORDRE_DRAFT, SEUIL_CAPITALE, PILLAGES,
  };
})();

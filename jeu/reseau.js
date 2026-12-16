// Jeu en ligne : connexion directe entre deux navigateurs (WebRTC), sans serveur à nous.
// L'hôte crée la partie et reçoit un code ; l'invité saisit ce code pour le rejoindre.
// Les deux navigateurs font tourner le même moteur à partir de la même graine : seules les actions voyagent.
//
// Pour se trouver, deux voies sont tentées en même temps et la première reliée l'emporte :
//  - PeerJS et son service public de connexion, parfois lent : plusieurs tentatives d'enregistrement partent
//    en parallèle (même code) et la première qui aboutit l'emporte ;
//  - Relais (relais.js), par trois serveurs de messagerie publics indépendants.
//
// Une fois reliés, les messages sont numérotés et gardés : si la liaison tombe en cours de partie,
// l'invité se reconnecte seul, chacun renvoie ce que l'autre n'a pas reçu, et la partie reprend.
const Reseau = (() => {
  const PREFIXE = 'cites-rivales-';
  // Pas de 0/O ni de 1/I/L : un code qui se lit et se dicte sans erreur.
  const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const LONGUEUR_CODE = 5;
  const RELANCE = 1000;        // une tentative de plus chaque seconde tant qu'aucune n'a abouti
  const TENTATIVES = 8;
  const ABANDON = 20000;       // sans réponse d'aucun service après 20 s : on renonce
  const ATTENTE_HOTE = 20000;  // invité : la partie peut ne pas être encore enregistrée, on réessaie tout ce temps
  const POULS = 2000;          // un signe de vie part toutes les 2 s…
  const SILENCE = 10000;       // …et une liaison muette depuis 10 s est tenue pour coupée
  const REPRISE = 60000;       // liaison coupée : on tente de la rétablir pendant une minute avant d'abandonner
  const FUGACES = new Set(['curseur', 'vr', 'monument', 'o-sel']);   // messages qu'il est inutile de renvoyer après une coupure

  let peer = null;          // peer PeerJS retenu, une fois enregistré
  let hote = null;          // écoute de la partie par Relais
  let ouverture = null;     // promesse : la partie est joignable par au moins une voie
  let annulations = [];     // arrêtent les tentatives en cours
  let code = null;          // code de notre partie (le même sert à créer comme à rejoindre)
  let id = null;            // notre identifiant : l'hôte reconnaît ainsi son invité quand il revient
  let cible = null;         // invité : code de la partie rejointe
  let invite = null;        // hôte : identifiant de l'invité accepté
  let quandInvite = null;   // hôte : appelé quand l'adversaire se présente
  let conn = null;
  let moi = null;           // 0 : hôte (joueur 1), 1 : invité (joueur 2) ; null hors ligne
  let journal = [];         // messages envoyés, numérotés, gardés pour être renvoyés après une coupure
  let recus = 0;            // numéro du dernier message reçu
  let dernierSigne = 0;     // heure du dernier message reçu
  let dernierPouls = 0;
  let coupure = null;       // liaison perdue : minuteur de l'abandon
  let reconnexion = false;  // invité : une tentative de reconnexion est en cours
  let surMessage = () => {};
  let surFermeture = () => {};
  let surCoupure = () => {};
  let surReprise = () => {};

  const genererCode = () => Array.from({ length: LONGUEUR_CODE },
    () => LETTRES[Math.floor(Math.random() * LETTRES.length)]).join('');
  const normaliser = (c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

  const MESSAGES_ERREUR = {
    'peer-unavailable': 'Aucune partie avec ce code.',
    'unavailable-id': 'Ce code est déjà pris.',
    network: 'Connexion au service impossible. Vérifie ta connexion Internet.',
    'server-error': 'Le service de connexion ne répond pas.',
    'browser-incompatible': 'Ce navigateur ne permet pas le jeu en ligne.',
    lent: 'Le service de connexion ne répond pas. Réessaie dans un moment.',
    abandon: 'Connexion abandonnée.',
  };
  const erreur = (type) => Object.assign(new Error(MESSAGES_ERREUR[type] || 'La connexion a échoué.'), { type });

  // ---------- Liaison établie : messages numérotés, signes de vie, coupures ----------

  function lier(c) {
    conn = c;
    dernierSigne = performance.now();
    c.on('data', (pkt) => { if (conn === c) recevoir(pkt); });
    c.on('close', () => { if (conn === c) perdu(); });
  }

  function recevoir(pkt) {
    if (!pkt) return;
    dernierSigne = performance.now();
    if (pkt.c === 'bienvenue' && moi === 1) {
      renvoyer(pkt.recus);
      if (coupure) reprendre();
    } else if (pkt.c === 'adieu') {
      fin();
    } else if (pkt.n) {
      if (pkt.n !== recus + 1) return;   // déjà reçu (renvoyé après une coupure)
      recus = pkt.n;
      surMessage(pkt.m);
    } else if (pkt.m) {
      surMessage(pkt.m);
    }
  }

  const renvoyer = (n) => journal.forEach((e) => { if (e.n > n) conn.send(e); });

  // La liaison est tombée sans que l'adversaire ait dit adieu : on tente de la rétablir.
  function perdu() {
    conn = null;
    if (moi === null) return;
    if (!coupure) {
      coupure = setTimeout(fin, REPRISE);
      surCoupure();
    }
    if (moi === 1) reessayer();
    else if (peer && peer.disconnected && !peer.destroyed) peer.reconnect();
  }

  function reprendre() {
    clearTimeout(coupure);
    coupure = null;
    surReprise();
  }

  // L'adversaire est parti pour de bon (ou n'est pas revenu à temps).
  function fin() {
    if (moi === null) return;
    clearTimeout(coupure);
    coupure = null;
    surFermeture();
    quitter();
  }

  // Invité : se représente à l'hôte.
  function presenter(c) {
    lier(c);
    c.send({ c: 'salut', id, recus });
  }

  async function reessayer() {
    if (reconnexion) return;
    reconnexion = true;
    while (coupure && moi === 1 && !conn) {
      try {
        const c = await connecter(cible);
        if (coupure && moi === 1 && !conn) presenter(c); else c.close();
      } catch {
        await attendre(RELANCE);
      }
    }
    reconnexion = false;
  }

  // Signes de vie, au rythme d'une horloge dans un Worker : elle n'est pas ralentie quand la page est en arrière-plan.
  function pouls() {
    if (!conn || !conn.open) return;
    const t = performance.now();
    if (t - dernierSigne > SILENCE) {
      const c = conn;
      conn = null;
      c.close();
      return perdu();
    }
    if (t - dernierPouls >= POULS) {
      dernierPouls = t;
      conn.send({ c: 'pouls' });
    }
  }
  try {
    const horloge = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000);'], { type: 'text/javascript' }));
    new Worker(horloge).onmessage = pouls;
  } catch {
    setInterval(pouls, 1000);
  }

  // Page fermée ou rechargée : on prévient l'adversaire, qui n'attendra pas notre retour.
  addEventListener('pagehide', (e) => { if (!e.persisted && conn && conn.open) conn.send({ c: 'adieu' }); });

  // ---------- Hôte : accueil de l'invité ----------

  // L'adversaire se présente, par l'une ou l'autre voie : accepté si l'on a créé une partie et que personne
  // n'est encore venu, ou si c'est notre invité qui revient après une coupure.
  function accueillir(c) {
    c.on('data', (pkt) => {
      if (conn === c || !pkt || pkt.c !== 'salut') return;
      if (invite ? pkt.id !== invite : !quandInvite) return c.close();
      const premiere = !invite;
      invite = pkt.id;
      const ancienne = conn;
      conn = null;
      if (ancienne) ancienne.close();
      moi = 0;
      lier(c);
      c.send({ c: 'bienvenue', recus });
      renvoyer(pkt.recus);
      if (premiere) quandInvite();
      else if (coupure) reprendre();
    });
  }

  // ---------- Enregistrement de la partie ----------

  // Enregistre `nom` auprès du service PeerJS : plusieurs tentatives en parallèle, la première ouverte est gardée.
  function enregistrer(nom) {
    let fini = false;
    const essais = new Set();
    let lancees = 0;
    let derniere = 'lent';
    let minuteur = null;
    let delai = null;
    return new Promise((ok, ko) => {
      const terminer = (gagnant, err) => {
        if (fini) return;
        fini = true;
        clearInterval(minuteur);
        clearTimeout(delai);
        essais.forEach((p) => { if (p !== gagnant) p.destroy(); });
        if (gagnant) ok(gagnant); else ko(err);
      };
      const lancer = () => {
        if (fini || lancees >= TENTATIVES) return;
        lancees++;
        const p = new Peer(nom);
        essais.add(p);
        p.on('connection', accueillir);
        p.on('open', () => terminer(p));
        p.on('error', (e) => {
          if (fini) return;   // erreur du peer retenu : traitée par qui s'en sert
          derniere = e.type;
          essais.delete(p);
          p.destroy();
          if (e.type === 'browser-incompatible') return terminer(null, erreur(e.type));
          // Toutes les tentatives ont échoué : on en relance une sans attendre, s'il en reste.
          if (!essais.size) {
            if (lancees >= TENTATIVES) terminer(null, erreur(derniere));
            else lancer();
          }
        });
      };
      lancer();
      minuteur = setInterval(lancer, RELANCE);
      delai = setTimeout(() => terminer(null, erreur(derniere === 'unavailable-id' ? derniere : 'lent')), ABANDON);
      annulations.push(() => terminer(null, erreur('abandon')));
    });
  }

  // Le service PeerJS peut nous lâcher en cours de route : on s'y réenregistre aussitôt, sous le même code.
  function surveiller(p) {
    p.on('disconnected', () => setTimeout(() => {
      if (peer === p && p.disconnected && !p.destroyed) p.reconnect();
    }, 1000));
  }

  // Tire un code et commence à l'enregistrer : appelé dès l'affichage du menu, le code est prêt avant le choix du joueur.
  // Rend le code tout de suite ; Reseau.pret() dit quand la partie est joignable.
  function preparer() {
    if (ouverture) return code;
    quitter();
    code = genererCode();
    id = genererCode() + genererCode();
    const parPeer = enregistrer(PREFIXE + code).then((p) => { peer = p; surveiller(p); return p; });
    hote = Relais.heberger(code, accueillir);
    const parRelais = Promise.race([hote.pret, attendre(ABANDON).then(() => { throw erreur('lent'); })]);
    const o = Promise.any([parPeer, parRelais]).catch((e) => { throw e.errors ? e.errors[0] : e; });
    ouverture = o;
    o.catch(() => { if (ouverture === o) ouverture = null; });
    return code;
  }

  // La partie est-elle joignable ? (promesse ; rejetée si aucun service ne répond)
  function pret() {
    if (!ouverture) preparer();
    return ouverture;
  }

  // Hôte : rend le code tout de suite ; quand() est appelé quand l'adversaire se présente.
  function creer(quand) {
    const c = preparer();   // peut repartir de zéro : quandInvite est posé après
    quandInvite = quand;
    return c;
  }

  // ---------- Invité : rejoindre une partie ----------

  // Relie à la partie `c` par les deux voies à la fois ; la première liaison ouverte l'emporte, les autres sont refermées.
  // Côté PeerJS, l'hôte n'a peut-être pas fini d'enregistrer son code, et une demande envoyée trop tôt reste
  // un moment en suspens : une nouvelle tentative part chaque seconde, sans couper les précédentes.
  // patienter() est appelé quand la partie n'est pas encore trouvée.
  function connecter(c, patienter = () => {}) {
    return new Promise((ok, ko) => {
      let fini = false;
      let minuteur = null;
      let delai = null;
      let lenteur = null;
      let p = null;
      const liens = new Set();
      const relais = Relais.rejoindre(c, id);
      const terminer = (gagnant, err) => {
        if (fini) return gagnant && gagnant.close();
        fini = true;
        clearInterval(minuteur);
        clearTimeout(delai);
        clearTimeout(lenteur);
        annulations = annulations.filter((a) => a !== annuler);
        if (p) p.off('error', surErreur);
        liens.forEach((x) => { if (x !== gagnant) x.close(); });
        if (gagnant !== relais.liaison) relais.annuler();
        if (gagnant) ok(gagnant); else ko(err);
      };
      const annuler = () => terminer(null, erreur('abandon'));
      annulations.push(annuler);
      const surErreur = (e) => { if (e.type === 'peer-unavailable') patienter(); };
      const tenter = () => {
        if (fini || p !== peer || p.disconnected) return;
        const x = p.connect(PREFIXE + c, { reliable: true, serialization: 'json' });
        liens.add(x);
        x.on('open', () => terminer(x));
        x.on('close', () => liens.delete(x));
      };
      relais.liaison.on('open', () => terminer(relais.liaison));
      if (ouverture) {
        ouverture.catch(() => {});
        (peer ? Promise.resolve(peer) : ouverture).then(() => {
          if (fini || !peer) return;
          p = peer;
          p.on('error', surErreur);
          tenter();
          minuteur = setInterval(tenter, RELANCE);
        }, () => {});
      }
      lenteur = setTimeout(patienter, 5000);
      delai = setTimeout(() => {
        const joignable = (peer && !peer.disconnected) || relais.joignable();
        terminer(null, erreur(joignable ? 'peer-unavailable' : 'network'));
      }, ATTENTE_HOTE);
    });
  }

  // Invité : rejoint la partie `c`.
  async function rejoindre(c, patienter = () => {}) {
    quandInvite = null;
    preparer();
    cible = normaliser(c);
    const x = await connecter(cible, patienter);
    moi = 1;
    presenter(x);
  }

  // ---------- Envoi et départ ----------

  function envoyer(msg) {
    if (moi === null) return;
    if (FUGACES.has(msg.t)) {
      if (conn && conn.open) conn.send({ m: msg });
      return;
    }
    const e = { n: journal.length + 1, m: msg };
    journal.push(e);
    if (conn && conn.open) conn.send(e);
  }

  function quitter() {
    annulations.slice().forEach((a) => a());
    annulations = [];
    const c = conn;
    const p = peer;
    if (hote) hote.fermer();
    clearTimeout(coupure);
    conn = null;
    peer = null;
    hote = null;
    ouverture = null;
    code = null;
    cible = null;
    invite = null;
    quandInvite = null;
    coupure = null;
    moi = null;
    journal = [];
    recus = 0;
    if (c) {
      if (c.open) c.send({ c: 'adieu' });
      // Laisse partir l'adieu avant de refermer.
      setTimeout(() => c.close(), 200);
    }
    if (p) setTimeout(() => p.destroy(), 250);
  }

  return {
    preparer, pret, creer, rejoindre, envoyer, quitter, normaliser,
    LONGUEUR_CODE,
    enLigne: () => moi !== null,
    moi: () => moi,
    surMessage: (f) => { surMessage = f; },
    surFermeture: (f) => { surFermeture = f; },
    surCoupure: (f) => { surCoupure = f; },
    surReprise: (f) => { surReprise = f; },
  };
})();

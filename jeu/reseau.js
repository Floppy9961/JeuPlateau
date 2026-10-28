// Jeu en ligne : connexion directe entre deux navigateurs (WebRTC, via PeerJS), sans serveur à nous.
// L'hôte crée la partie et reçoit un code ; l'invité saisit ce code pour le rejoindre.
// Les deux navigateurs font tourner le même moteur à partir de la même graine : seules les actions voyagent.
//
// Le code est tiré ici : il s'affiche tout de suite, son enregistrement auprès du service de connexion public
// se fait pendant que l'hôte l'envoie. Ce service est parfois lent : plutôt que d'attendre une tentative qui traîne,
// on en lance d'autres en parallèle (même code) et la première qui aboutit l'emporte.
const Reseau = (() => {
  const PREFIXE = 'cites-rivales-';
  // Pas de 0/O ni de 1/I/L : un code qui se lit et se dicte sans erreur.
  const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const LONGUEUR_CODE = 5;
  const RELANCE = 1000;        // une tentative de plus chaque seconde tant qu'aucune n'a abouti
  const TENTATIVES = 8;
  const ABANDON = 20000;       // sans réponse du service après 20 s : on renonce
  const ATTENTE_HOTE = 20000;  // invité : la partie peut ne pas être encore enregistrée, on réessaie tout ce temps

  let peer = null;         // peer retenu, une fois enregistré
  let ouverture = null;    // promesse du peer enregistré
  let annuler = null;      // arrête les tentatives en cours
  let code = null;         // code de la partie (le même peer sert à créer comme à rejoindre)
  let quandInvite = null;  // hôte : appelé quand l'adversaire se présente
  let conn = null;
  let moi = null;          // 0 : hôte (joueur 1), 1 : invité (joueur 2) ; null hors ligne
  let surMessage = () => {};
  let surFermeture = () => {};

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

  function brancher(c) {
    conn = c;
    c.on('data', (msg) => surMessage(msg));
    c.on('close', () => {
      if (conn !== c) return;
      conn = null;
      surFermeture();
    });
  }

  // L'adversaire se présente sur notre peer : accepté seulement si l'on a créé une partie, et un seul.
  // L'invité tente plusieurs connexions à la fois : la première ouverte est gardée, les autres refermées.
  function accueillir(c) {
    if (conn || !quandInvite) return c.on('open', () => c.close());
    c.on('open', () => {
      if (conn) return c.close();
      moi = 0;
      brancher(c);
    });
    c.on('data', (msg) => { if (conn === c && msg && msg.t === 'salut' && quandInvite) quandInvite(msg.nom); });
  }

  // Enregistre `id` auprès du service : plusieurs tentatives en parallèle, la première ouverte est gardée.
  function enregistrer(id) {
    let fini = false;
    const essais = new Set();
    let lancees = 0;
    let derniere = 'lent';
    let minuteur = null;
    let delai = null;
    return {
      promesse: new Promise((ok, ko) => {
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
          const p = new Peer(id);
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
        annuler = () => terminer(null, erreur('abandon'));
      }),
    };
  }

  // Tire un code et commence à l'enregistrer : appelé dès l'affichage du menu, le code est prêt avant le choix du joueur.
  // Rend le code tout de suite ; Reseau.pret() dit quand il est enregistré.
  function preparer() {
    if (ouverture && !(peer && (peer.destroyed || peer.disconnected))) return code;
    quitter();
    code = genererCode();
    const { promesse } = enregistrer(PREFIXE + code);
    const o = promesse.then((p) => { peer = p; return p; });
    ouverture = o;
    o.catch(() => { if (ouverture === o) ouverture = null; });
    return code;
  }

  // Le code est-il enregistré ? (promesse ; rejetée si le service ne répond pas)
  function pret() {
    if (!ouverture) preparer();
    return ouverture;
  }

  // Hôte : rend le code tout de suite ; quand(nom) est appelé quand l'adversaire se présente.
  function creer(quand) {
    const c = preparer();   // peut repartir de zéro : quandInvite est posé après
    quandInvite = quand;
    return c;
  }

  // Invité : rejoint la partie `c`. L'hôte n'a peut-être pas fini d'enregistrer son code, et une demande envoyée
  // trop tôt reste un moment en suspens : une nouvelle tentative part chaque seconde, sans couper les précédentes,
  // et la première connexion ouverte l'emporte. patienter() est appelé quand la partie n'est pas encore trouvée.
  async function rejoindre(c, nom, patienter = () => {}) {
    quandInvite = null;
    const p = await pret();
    const cible = PREFIXE + normaliser(c);
    const cx = await new Promise((ok, ko) => {
      let fini = false;
      let minuteur = null;
      let delai = null;
      const essais = new Set();
      const terminer = (gagnant, err) => {
        if (fini) return;
        fini = true;
        clearInterval(minuteur);
        clearTimeout(delai);
        p.off('error', surErreur);
        essais.forEach((x) => { if (x !== gagnant) x.close(); });
        if (gagnant) ok(gagnant); else ko(err);
      };
      const surErreur = (e) => {
        if (e.type === 'peer-unavailable') patienter();
        else terminer(null, erreur(e.type));
      };
      const tenter = () => {
        if (fini || peer !== p) return terminer(null, erreur('abandon'));
        const x = p.connect(cible, { reliable: true, serialization: 'json' });
        essais.add(x);
        x.on('open', () => terminer(x));
        x.on('close', () => essais.delete(x));
      };
      p.on('error', surErreur);
      tenter();
      minuteur = setInterval(tenter, RELANCE);
      delai = setTimeout(() => terminer(null, erreur('peer-unavailable')), ATTENTE_HOTE);
    });
    moi = 1;
    brancher(cx);
    cx.send({ t: 'salut', nom });
  }

  function envoyer(msg) {
    if (conn && conn.open) conn.send(msg);
  }

  function quitter() {
    if (annuler) annuler();
    const p = peer;
    annuler = null;
    conn = null;
    peer = null;
    ouverture = null;
    code = null;
    quandInvite = null;
    moi = null;
    if (p) p.destroy();
  }

  return {
    preparer, pret, creer, rejoindre, envoyer, quitter, normaliser,
    LONGUEUR_CODE,
    enLigne: () => moi !== null,
    moi: () => moi,
    surMessage: (f) => { surMessage = f; },
    surFermeture: (f) => { surFermeture = f; },
  };
})();

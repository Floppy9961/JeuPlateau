// Jeu en ligne : connexion directe entre deux navigateurs (WebRTC, via PeerJS), sans serveur à nous.
// L'hôte crée la partie et reçoit un code ; l'invité saisit ce code pour le rejoindre.
// Les deux navigateurs font tourner le même moteur à partir de la même graine : seules les actions voyagent.
const Reseau = (() => {
  const PREFIXE = 'cites-rivales-';
  // Pas de 0/O ni de 1/I/L : un code qui se lit et se dicte sans erreur.
  const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const LONGUEUR_CODE = 5;
  // Le service de connexion public répond d'ordinaire en une fraction de seconde ; une tentative qui traîne
  // est abandonnée et relancée, ce qui suffit le plus souvent à le débloquer.
  const DELAI_TENTATIVE = 2500;
  const TENTATIVES = 4;

  let peer = null;
  let ouverture = null;    // promesse tenue quand le service de connexion a accepté notre code
  let code = null;         // code de la partie (le même peer sert à créer comme à rejoindre)
  let quandInvite = null;  // hôte : appelé quand l'adversaire se présente
  let surLenteur = null;   // appelé quand une tentative traîne et qu'on en relance une
  let conn = null;
  let moi = null;          // 0 : hôte (joueur 1), 1 : invité (joueur 2) ; null hors ligne
  let surMessage = () => {};
  let surFermeture = () => {};

  const genererCode = () => Array.from({ length: LONGUEUR_CODE },
    () => LETTRES[Math.floor(Math.random() * LETTRES.length)]).join('');
  const normaliser = (c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const MESSAGES_ERREUR = {
    'peer-unavailable': 'Aucune partie avec ce code.',
    network: 'Connexion au service impossible. Vérifie ta connexion Internet.',
    'server-error': 'Le service de connexion ne répond pas.',
    'browser-incompatible': 'Ce navigateur ne permet pas le jeu en ligne.',
    lent: 'Le service de connexion ne répond pas. Réessaie dans un moment.',
  };
  const erreur = (e) => Object.assign(new Error(MESSAGES_ERREUR[e && e.type] || 'La connexion a échoué.'), { type: e && e.type });

  function brancher(c) {
    conn = c;
    c.on('data', (msg) => surMessage(msg));
    c.on('close', () => {
      if (conn !== c) return;
      conn = null;
      surFermeture();
    });
  }

  // Un peer à notre code : il reçoit l'adversaire si l'on crée la partie, ou se connecte à lui si l'on rejoint.
  function nouveauPeer() {
    code = genererCode();
    const p = new Peer(PREFIXE + code);
    peer = p;
    p.on('connection', (c) => {
      // On n'accepte que si l'on a créé une partie, et une seule à la fois.
      if (conn || !quandInvite) return c.on('open', () => c.close());
      c.on('open', () => {
        moi = 0;
        brancher(c);
      });
      c.on('data', (msg) => { if (msg && msg.t === 'salut' && quandInvite) quandInvite(msg.nom); });
    });
    return p;
  }

  async function ouvrir() {
    let derniere = null;
    for (let essai = 0; essai < TENTATIVES; essai++) {
      const p = nouveauPeer();
      try {
        await new Promise((ok, ko) => {
          p.on('open', ok);
          p.on('error', (e) => ko(erreur(e)));
          setTimeout(() => ko(erreur({ type: 'lent' })), DELAI_TENTATIVE);
        });
        return;
      } catch (e) {
        if (peer !== p) throw e;   // abandonné entre-temps (Retour, partie sur ce PC)
        derniere = e;
        p.destroy();
        peer = null;
        if (e.type === 'browser-incompatible') break;
        if (surLenteur) surLenteur();
      }
    }
    throw derniere;
  }

  // Ouvre la liaison dès l'affichage du menu : elle est prête, et le code réservé, avant même le choix du joueur.
  function preparer() {
    if (peer && !peer.destroyed && !peer.disconnected && ouverture) return ouverture;
    quitter();
    const o = ouvrir();
    ouverture = o;
    o.catch(() => { if (ouverture === o) ouverture = null; });
    return o;
  }

  // Rend le code de la partie ; quand(nom) est appelé quand l'adversaire se présente.
  async function creer(quand) {
    quandInvite = quand;
    await preparer();
    return code;
  }

  async function rejoindre(c, nom) {
    quandInvite = null;
    await preparer();
    const p = peer;
    return new Promise((ok, ko) => {
      // « Aucune partie avec ce code » arrive par le peer, pas par la connexion.
      const echec = (e) => ko(erreur(e));
      p.once('error', echec);
      const cx = p.connect(PREFIXE + normaliser(c), { reliable: true, serialization: 'json' });
      cx.on('open', () => {
        p.off('error', echec);
        moi = 1;
        brancher(cx);
        cx.send({ t: 'salut', nom });
        ok();
      });
    });
  }

  function envoyer(msg) {
    if (conn && conn.open) conn.send(msg);
  }

  function quitter() {
    const p = peer;
    conn = null;
    peer = null;
    ouverture = null;
    code = null;
    quandInvite = null;
    moi = null;
    if (p) p.destroy();
  }

  return {
    preparer, creer, rejoindre, envoyer, quitter, normaliser,
    LONGUEUR_CODE,
    enLigne: () => moi !== null,
    moi: () => moi,
    surLenteur: (f) => { surLenteur = f; },
    surMessage: (f) => { surMessage = f; },
    surFermeture: (f) => { surFermeture = f; },
  };
})();

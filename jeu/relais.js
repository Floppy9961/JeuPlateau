// Voie de secours pour le jeu en ligne, à côté de PeerJS : les deux navigateurs se trouvent par des serveurs
// de messagerie publics (MQTT), puis se relient directement en WebRTC, comme avec PeerJS.
// Trois serveurs indépendants sont utilisés à la fois : il suffit que l'un d'eux réponde des deux côtés.
// Les messages passent par tous ceux qui sont joignables et sont dédoublonnés à l'arrivée.
//
// Sur le sujet de la partie, l'invité publie son offre WebRTC (renvoyée tant qu'aucune réponse n'arrive),
// l'hôte répond sur le sujet propre à l'invité. Les candidats ICE sont rassemblés avant l'envoi :
// un seul message de chaque côté, qui se renvoie sans difficulté.
const Relais = (() => {
  const SERVEURS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://broker.itdata.nu:443/mqtt',
  ];
  const RACINE = 'cites-rivales/v1/';
  const ICE = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    { urls: 'turn:eu-0.turn.peerjs.com:3478', username: 'peerjs', credential: 'peerjsp' },
  ];
  const COLLECTE = 2500;   // candidats ICE : on n'attend pas plus pour envoyer l'offre ou la réponse
  const RENVOI = 1500;     // l'offre repart tant qu'aucune réponse n'est arrivée

  const hasard = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  const texte = new TextEncoder();
  const lecture = new TextDecoder();

  // ---------- Client MQTT 3.1.1 minimal (QoS 0) sur WebSocket ----------

  const chaine = (s) => { const b = texte.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  function paquet(entete, corps) {
    const longueur = [];
    let n = corps.length;
    do { let o = n & 127; n >>= 7; if (n) o |= 128; longueur.push(o); } while (n);
    return new Uint8Array([entete, ...longueur, ...corps]);
  }

  // Un serveur : se reconnecte seul s'il décroche, et se réabonne alors à ses sujets.
  function serveur(url, surPublication, surPret) {
    let ws = null;
    let pret = false;
    let ferme = false;
    let attente = 1000;
    let tampon = new Uint8Array(0);
    let ping = null;
    let idPaquet = 1;
    const sujets = new Set();

    const envoyer = (o) => { if (ws && ws.readyState === 1) ws.send(o); };
    const abonner = (sujet) => {
      idPaquet = (idPaquet % 65535) + 1;
      envoyer(paquet(0x82, [idPaquet >> 8, idPaquet & 255, ...chaine(sujet), 0]));
    };

    function lire(octets) {
      const t = new Uint8Array(tampon.length + octets.length);
      t.set(tampon);
      t.set(octets, tampon.length);
      tampon = t;
      for (;;) {
        let i = 1, mult = 1, longueur = 0, o;
        do {
          if (i >= tampon.length) return;
          o = tampon[i++];
          longueur += (o & 127) * mult;
          mult *= 128;
        } while (o & 128);
        if (tampon.length < i + longueur) return;
        const type = tampon[0];
        const corps = tampon.subarray(i, i + longueur);
        tampon = tampon.slice(i + longueur);
        if (type === 0x20) {
          if (corps[1] !== 0) return ws.close();
          pret = true;
          attente = 1000;
          sujets.forEach(abonner);
          surPret();
        } else if ((type & 0xf0) === 0x30) {
          const lt = (corps[0] << 8) | corps[1];
          const sujet = lecture.decode(corps.subarray(2, 2 + lt));
          const debut = 2 + lt + ((type >> 1) & 3 ? 2 : 0);
          surPublication(sujet, lecture.decode(corps.subarray(debut)));
        }
      }
    }

    function ouvrir() {
      if (ferme) return;
      pret = false;
      tampon = new Uint8Array(0);
      try {
        ws = new WebSocket(url, 'mqtt');
      } catch {
        return setTimeout(ouvrir, attente);
      }
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => envoyer(paquet(0x10, [...chaine('MQTT'), 4, 2, 0, 30, ...chaine('cr' + hasard(10))]));
      ws.onmessage = (e) => lire(new Uint8Array(e.data));
      ws.onclose = () => {
        pret = false;
        clearInterval(ping);
        if (ferme) return;
        setTimeout(ouvrir, attente);
        attente = Math.min(attente * 2, 15000);
      };
      ws.onerror = () => {};
      clearInterval(ping);
      ping = setInterval(() => envoyer(new Uint8Array([0xc0, 0])), 20000);
    }
    ouvrir();

    return {
      pret: () => pret,
      abonner: (sujet) => { sujets.add(sujet); if (pret) abonner(sujet); },
      publier: (sujet, s) => { if (pret) envoyer(paquet(0x30, [...chaine(sujet), ...texte.encode(s)])); },
      fermer: () => {
        ferme = true;
        clearInterval(ping);
        if (ws && ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0]));
        if (ws) ws.close();
      },
    };
  }

  // Tous les serveurs à la fois. pret : promesse tenue dès qu'un serveur est joignable.
  function messagerie() {
    const ecoutes = new Map();
    const vus = new Set();
    let surPret;
    const pret = new Promise((ok) => { surPret = ok; });
    const recevoir = (sujet, s) => {
      let m;
      try { m = JSON.parse(s); } catch { return; }
      if (!m || vus.has(m.uid)) return;
      vus.add(m.uid);
      const f = ecoutes.get(sujet);
      if (f) f(m);
    };
    const liste = SERVEURS.map((url) => serveur(url, recevoir, () => surPret()));
    return {
      pret,
      joignable: () => liste.some((s) => s.pret()),
      ecouter: (sujet, f) => { ecoutes.set(sujet, f); liste.forEach((s) => s.abonner(sujet)); },
      publier: (sujet, m) => {
        const s = JSON.stringify({ ...m, uid: hasard(8) });
        liste.forEach((x) => x.publier(sujet, s));
      },
      fermer: () => liste.forEach((s) => s.fermer()),
    };
  }

  // ---------- Liaison WebRTC, présentée comme une connexion PeerJS ----------

  // Mêmes usages que la DataConnection de PeerJS : on('open' | 'data' | 'close'), send(), close(), open.
  function liaison(pc) {
    const ecoutes = { open: [], data: [], close: [] };
    const emettre = (ev, x) => ecoutes[ev].slice().forEach((f) => f(x));
    let canal = null;
    let fini = false;
    const l = {
      open: false,
      on: (ev, f) => { ecoutes[ev].push(f); return l; },
      send: (m) => { if (l.open) canal.send(JSON.stringify(m)); },
      close: () => {
        if (fini) return;
        fini = true;
        const etaitOuvert = l.open;
        l.open = false;
        try { if (canal) canal.close(); pc.close(); } catch {}
        if (etaitOuvert) emettre('close');
      },
      brancher: (c) => {
        canal = c;
        c.onopen = () => { if (fini) return; l.open = true; emettre('open'); };
        c.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } emettre('data', m); };
        c.onclose = () => l.close();
        if (c.readyState === 'open') c.onopen();
      },
    };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) l.close(); };
    return l;
  }

  // Description locale avec ses candidats ICE, sans attendre plus de COLLECTE ms.
  async function decrire(pc, description) {
    await pc.setLocalDescription(description);
    await new Promise((ok) => {
      if (pc.iceGatheringState === 'complete') return ok();
      const t = setTimeout(ok, COLLECTE);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); }
      });
    });
    return { type: pc.localDescription.type, sdp: pc.localDescription.sdp };
  }

  // Hôte : écoute la partie `code`. accepter(liaison) reçoit chaque connexion proposée ; elle peut la refermer.
  // Rend { pret, fermer }.
  function heberger(code, accepter) {
    const m = messagerie();
    const sessions = new Map();   // offre déjà traitée → réponse, renvoyée si l'invité la redemande
    m.ecouter(RACINE + code + '/h', async (msg) => {
      if (!msg.de || !msg.s || !msg.offre) return;
      const cle = msg.de + ':' + msg.s;
      const retour = RACINE + code + '/i/' + msg.de;
      if (sessions.has(cle)) {
        const r = await sessions.get(cle);
        if (r) m.publier(retour, { s: msg.s, reponse: r });
        return;
      }
      const pc = new RTCPeerConnection({ iceServers: ICE });
      const l = liaison(pc);
      pc.ondatachannel = (e) => l.brancher(e.channel);
      const reponse = (async () => {
        await pc.setRemoteDescription(msg.offre);
        return decrire(pc, await pc.createAnswer());
      })().catch(() => { l.close(); return null; });
      sessions.set(cle, reponse);
      accepter(l);
      const r = await reponse;
      if (r) m.publier(retour, { s: msg.s, reponse: r });
    });
    return { pret: m.pret, fermer: m.fermer };
  }

  // Invité : propose une connexion à la partie `code`. Rend { liaison, annuler } ; liaison émet 'open' une fois reliée.
  function rejoindre(code, id) {
    const m = messagerie();
    const s = hasard(4);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const l = liaison(pc);
    l.brancher(pc.createDataChannel('jeu', { ordered: true }));
    let renvoi = null;
    let repondu = false;
    m.ecouter(RACINE + code + '/i/' + id, async (msg) => {
      if (msg.s !== s || !msg.reponse || repondu) return;
      repondu = true;
      clearInterval(renvoi);
      try { await pc.setRemoteDescription(msg.reponse); } catch { l.close(); }
    });
    (async () => {
      const offre = await decrire(pc, await pc.createOffer());
      const proposer = () => { if (!repondu) m.publier(RACINE + code + '/h', { de: id, s, offre }); };
      await m.pret;
      proposer();
      renvoi = setInterval(proposer, RENVOI);
    })().catch(() => l.close());
    // La messagerie ne sert qu'à se trouver : on la ferme une fois reliés (ou en abandonnant).
    const fermer = () => { clearInterval(renvoi); m.fermer(); };
    l.on('open', fermer).on('close', fermer);
    return { liaison: l, annuler: () => { fermer(); l.close(); }, joignable: m.joignable };
  }

  return { heberger, rejoindre, messagerie };
})();
if (typeof module !== 'undefined') module.exports = Relais;

/* ============================================
   Après un téléchargement de classeur : proposer d'être prévenu
   quand la règle change. Le téléchargement n'est jamais bloqué.
   Circuit des coordonnées : même Worker que le simulateur RGDU.
   ============================================ */
(function () {
  'use strict';
  var MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
  var LOCAL = ['127.0.0.1', 'localhost', ''].indexOf(location.hostname) > -1 || location.protocol === 'file:';
  var CLE = 'acompia_alerte_regle';

  function cap(nom, props) {
    if (typeof capturerEvenement === 'function') capturerEvenement(nom, props || {});
  }
  function deja() { try { return localStorage.getItem(CLE) === '1'; } catch (e) { return false; } }
  function marquer() { try { localStorage.setItem(CLE, '1'); } catch (e) {} }

  function envoyer(email, fichier) {
    if (LOCAL || !window.ACOMPIA_CONFIG) return;
    fetch(ACOMPIA_CONFIG.workerURL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'devis', data: {
        name: 'Alerte règle',
        email: email,
        audit_type: 'Alerte changement de règle après téléchargement',
        message: 'Page : ' + location.pathname + ' | Fichier : ' + fichier
      } })
    }).then(function (x) { if (!x.ok) throw new Error('Worker ' + x.status); })
      .catch(function () { cap('lead_envoi_echoue', { page: location.pathname }); });
  }

  function styles() {
    if (document.getElementById('tl-alerte-css')) return;
    var s = document.createElement('style');
    s.id = 'tl-alerte-css';
    s.textContent = '.tl-alerte{margin:18px 0;padding:18px 20px;border:1.5px solid rgba(79,70,229,.35);border-radius:14px;background:#fff;font:400 16px/1.5 Geist,system-ui,sans-serif;color:#0b0b14}'
      + '.tl-alerte strong{display:block;font-weight:600;margin-bottom:4px}'
      + '.tl-alerte p{margin:0 0 12px}'
      + '.tl-alerte form{display:flex;flex-wrap:wrap;gap:10px}'
      + '.tl-alerte input[type=email]{flex:1 1 240px;min-width:0;height:44px;border:1.5px solid #d9d9e3;border-radius:12px;padding:0 14px;font:400 16px Geist,system-ui,sans-serif}'
      + '.tl-alerte button{height:44px;padding:0 18px;border:0;border-radius:12px;background:#4F46E5;color:#fff;font:600 15px Geist,system-ui,sans-serif;cursor:pointer}'
      + '.tl-alerte .tl-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}'
      + '.tl-alerte .tl-msg{width:100%;font-size:14px;margin:0}'
      + '.tl-alerte small{display:block;margin-top:8px;color:#5b5b6b;font-size:13px}';
    document.head.appendChild(s);
  }

  function afficher(lien) {
    if (document.querySelector('.tl-alerte')) return;
    var fichier = (lien.getAttribute('href') || '').split('/').pop();
    styles();
    var b = document.createElement('div');
    b.className = 'tl-alerte';
    b.setAttribute('role', 'region');
    b.setAttribute('aria-label', 'Être prévenu quand la règle change');
    b.innerHTML = '<strong>Le téléchargement a démarré.</strong>'
      + '<p>La formule de la réduction générale et les paramètres changent au 1er janvier 2027. Laissez votre e-mail : nous vous tenons informé des mises à jour de ce classeur. Nous vous répondons sous 48 heures.</p>'
      + '<form novalidate><input type="email" name="email" autocomplete="email" placeholder="votre e-mail professionnel" aria-label="Votre e-mail professionnel">'
      + '<input class="tl-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'
      + '<button type="submit">Me prévenir</button><p class="tl-msg" role="status"></p></form>'
      + '<small>Pas de newsletter. Désinscription sur simple réponse. <a href="/politique-confidentialite.html">Confidentialité</a></small>';
    var zone = lien.closest('.article-cta-block') || lien.parentNode;
    zone.parentNode.insertBefore(b, zone.nextSibling);
    cap('alerte_regle_vue', { fichier: fichier });
    b.querySelector('form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = ev.currentTarget, email = f.email.value.trim(), msg = f.querySelector('.tl-msg');
      if (!MAIL.test(email)) { msg.textContent = 'Saisissez un e-mail valide.'; return; }
      if (!f.website.value) { cap('notify_inscrit', { place: 'telechargement_' + fichier }); envoyer(email, fichier); }
      marquer();
      b.innerHTML = '<strong>C\'est noté.</strong><p style="margin:0">Nous vous répondons sous 48 heures.</p>';
    });
  }

  document.addEventListener('click', function (ev) {
    var a = ev.target.closest ? ev.target.closest('a[download][href$=".xlsx"]') : null;
    if (!a || deja()) return;
    setTimeout(function () { afficher(a); }, 400);
  });
})();

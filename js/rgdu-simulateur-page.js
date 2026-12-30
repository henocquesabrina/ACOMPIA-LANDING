/* ============================================
   ACOMPIA. Simulateur RGDU 2026 : la page
   Les données de paie saisies ou importées restent dans le navigateur.
   Mesure : l'action seule, jamais une valeur saisie, un résultat ni une taille de fichier.
   Seules les coordonnées partent vers le Worker (type « devis »).
   ============================================ */
(function () {
  'use strict';
  var d = document, R = window.RGDU, S = window.RGDUSim;
  if (!R || !S) return;

  function $(id) { return d.getElementById(id); }
  function cap(n, p) { if (window.posthog && posthog.capture) posthog.capture(n, p || {}); }
  function euro(x) { return x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; }
  function coef(x) { return x.toLocaleString('fr-FR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }); }
  function signe(x) { return (x > 0 ? '+ ' : x < 0 ? '− ' : '') + euro(Math.abs(x)); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function val(id) { var v = $(id).value.trim(); return v === '' ? undefined : R.lireNombre(v); }
  function liste(items) { return '<ul class="pts">' + items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function radio(nom) { var x = d.querySelector('input[name="' + nom + '"]:checked'); return x ? x.value : ''; }
  function mobile() { return window.matchMedia('(max-width:980px)').matches; }
  function telecharger(nom, texte) {
    var a = d.createElement('a');
    a.href = URL.createObjectURL(new Blob([texte], { type: 'text/csv;charset=utf-8' }));
    a.download = nom; d.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  d.addEventListener('click', function (e) { var x = e.target.closest && e.target.closest('[data-cta]'); if (x) cap('cta_clique', { place: x.getAttribute('data-cta') }); });
  var vus = {};
  window.addEventListener('scroll', function () {
    var max = d.documentElement.scrollHeight - window.innerHeight; if (max <= 0) return;
    var pct = window.scrollY / max * 100;
    [25, 50, 75, 100].forEach(function (s) { if (pct >= s - 0.5 && !vus[s]) { vus[s] = 1; cap('scroll_atteint', { seuil: s }); } });
  }, { passive: true });

  function options() {
    return { fnal: radio('fnal'), caisseConges: $('caisse').checked, equivalence: $('equivalence').value, msa: $('msa').checked };
  }
  function situationsCochees() {
    return Array.prototype.map.call(d.querySelectorAll('#situations input:checked'), function (c) { return c.value; });
  }
  function horsChamp() {
    return situationsCochees().map(function (s) { return R.SITUATIONS_HORS_PERIMETRE[s]; });
  }
  function bloqueSituations(zone) {
    var r = horsChamp(); if (!r.length) return false;
    zone.innerHTML = '<span class="badge b-n"><i></i>Hors périmètre</span><h3>Ce cas sort du simulateur.</h3><p class="say">Aucun montant n\'est affiché, pour ne pas vous donner un chiffre faux.</p>' + liste(r)
      + (situationsCochees().indexOf('changement_duree') >= 0 ? inviter({ duree: true }) : '');
    brancherInvitation(zone);
    if (zone === sortieLot) annoncer('Ce cas sort du simulateur.');
    return true;
  }

  /* ---------- Onglets ---------- */
  var tabs = ['un', 'an', 'lot'];
  function onglet(i) {
    tabs.forEach(function (n, k) {
      $('tab-' + n).setAttribute('aria-selected', k === i ? 'true' : 'false');
      $('tab-' + n).tabIndex = k === i ? 0 : -1;
      $('pan-' + n).hidden = k !== i;
    });
    cap('rgdu_onglet', { onglet: tabs[i] });
    brancherInvitation($('res-' + tabs[i]));
  }
  tabs.forEach(function (n, i) {
    $('tab-' + n).addEventListener('click', function () { onglet(i); });
    $('tab-' + n).addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault(); var k = (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3; onglet(k); $('tab-' + tabs[k]).focus();
    });
  });

  /* ---------- Coordonnées : le détail et les exports ---------- */
  /* true : le détail et l'export s'ouvrent contre des coordonnées (choix du 12/11/2026).
     false : tout est libre (consigne du 30/12/2026). */
  var COORDONNEES = false;
  var CLE = 'acompia_rgdu_ouvert';
  var LOCAL = ['127.0.0.1', 'localhost', ''].indexOf(location.hostname) > -1 || location.protocol === 'file:';
  function ouvert() { if (!COORDONNEES) return true; try { return localStorage.getItem(CLE) === '1'; } catch (e) { return window.__rgduOuvert === true; } }
  function ouvrir() { window.__rgduOuvert = true; try { localStorage.setItem(CLE, '1'); } catch (e) {} }
  function envoyer(nom, email, objet, message) {
    if (LOCAL || !window.ACOMPIA_CONFIG) return;
    fetch(ACOMPIA_CONFIG.workerURL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'devis', data: { name: nom, email: email, audit_type: objet, message: message } }) })
      .then(function (x) { if (!x.ok) throw new Error('Worker ' + x.status); })
      .catch(function () { cap('lead_envoi_echoue', { page: location.pathname }); });
  }
  var MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
  var LIBELLE = { un: 'détail du calcul', an: 'détail de l\'année', lot: 'export du fichier' };
  function porte(quoi) {
    var titre = quoi === 'lot' ? 'Exportez tous les écarts' : quoi === 'an' ? 'Voyez le détail mois par mois' : 'Recevez le détail du calcul';
    var bouton = quoi === 'lot' ? 'Exporter en CSV' : 'Voir le détail';
    return '<div class="gate" data-gate="' + quoi + '"><h4>' + titre + '</h4><p>La synthèse est libre. La suite s\'ouvre tout de suite, contre vos coordonnées.</p>'
      + '<form class="gate-f" novalidate><label>Prénom et nom<input type="text" name="nom" autocomplete="name" required></label>'
      + '<label>E-mail professionnel<input type="email" name="email" autocomplete="email" required></label>'
      + '<label>Cabinet ou entreprise<input type="text" name="societe" autocomplete="organization" required></label>'
      + '<input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'
      + '<p class="gate-err" role="alert" hidden></p><div class="actions"><button class="btn" type="submit">' + bouton + '</button></div>'
      + '<p class="gate-rgpd">Vos coordonnées servent à vous recontacter au sujet d\'ACOMPIA. Aucune donnée de paie n\'est transmise. <a href="/politique-confidentialite.html">Confidentialité</a></p></form></div>';
  }
  function brancher(zone, suite) {
    var g = zone.querySelector('.gate'); if (!g) return;
    var fm = g.querySelector('form'), err = g.querySelector('.gate-err'), quoi = g.getAttribute('data-gate');
    cap('rgdu_porte_vue', { quoi: quoi });
    fm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nom = fm.nom.value.trim(), email = fm.email.value.trim(), soc = fm.societe.value.trim();
      if (!nom || !soc || !MAIL.test(email)) { err.textContent = 'Renseignez votre nom, un e-mail valide et votre cabinet ou entreprise.'; err.hidden = false; return; }
      ouvrir();
      if (!fm.website.value) {
        cap('rgdu_lead', { quoi: quoi });
        envoyer(nom, email, 'Simulateur RGDU : ' + LIBELLE[quoi], 'Cabinet ou entreprise : ' + soc + ' | Page : ' + location.pathname);
      }
      suite();
    });
  }

  /* ---------- L'invitation à la démo : une seule par résultat, après les chiffres et l'export ---------- */
  var RDV = (window.ACOMPIA_CONFIG && ACOMPIA_CONFIG.rdvURL) || 'https://calendly.com/she-acompia/30min';
  function inviter(contexte) {
    var i = S.invitation(contexte); if (!i) return '';
    return '<aside class="invite" aria-label="Voir une démonstration"><h4>' + esc(i.titre) + '</h4><p>' + esc(i.texte) + '</p>'
      + (i.code === 'duree' ? '' : '<details><summary>Que verrai-je en démo ?</summary><p>Un salarié passe de 35 h à 28 h en cours de mois. Quelle date retenir ? Comment le mois est-il découpé ? Que vérifier si la date manque ?</p></details>')
      + '<a class="btn' + (contexte.ecart || contexte.concorde || contexte.duree ? '' : ' btn--ghost') + '" href="' + RDV + '" target="_blank" rel="noopener" data-cta="comparateur_rgdu_demo_resultat">Demander une démo<span class="sr"> (nouvel onglet)</span></a>'
      + '<p class="invite-note">En visio, sur un cas concret. Aucun fichier de paie à transmettre pour réserver.</p></aside>';
  }
  /* Mobile : le bouton collant du bas s'efface devant l'invitation, une erreur ou une donnée à compléter.
     Mesure générique, sans le résultat. */
  var guettes = [];
  function collant() { d.body.classList.toggle('invite-visible', guettes.some(function (g) { return g.vu; })); }
  var guetteur = 'IntersectionObserver' in window ? new IntersectionObserver(function (en) {
    en.forEach(function (x) {
      guettes.forEach(function (g) { if (g.el === x.target) g.vu = x.isIntersecting; });
      if (x.isIntersecting && x.target.classList.contains('invite') && !vus.invitation) { vus.invitation = 1; cap('rgdu_invitation_vue', {}); }
    });
    collant();
  }) : null;
  function brancherInvitation(zone) {
    if (!guetteur || zone.closest('[hidden]')) return;   /* un import peut finir pendant qu'un autre onglet est affiché */
    guetteur.disconnect(); guettes = [];
    zone.querySelectorAll('.invite, .attente, .gate-err').forEach(function (el) { guettes.push({ el: el, vu: false }); guetteur.observe(el); });
    collant();
  }
  /* Le détail du calcul, replié à l'écran et déplié à l'impression. */
  function deplier(titre, contenu) { return '<details class="opt calcul"><summary>' + titre + '</summary><div class="in">' + contenu + '</div></details>'; }
  window.addEventListener('beforeprint', function () { d.querySelectorAll('details.calcul:not([open])').forEach(function (x) { x.open = true; x.setAttribute('data-referme', ''); }); });
  window.addEventListener('afterprint', function () { d.querySelectorAll('details[data-referme]').forEach(function (x) { x.open = false; x.removeAttribute('data-referme'); }); });

  function imprimer(zone) {
    var b = zone.querySelector('[data-imprimer]');
    if (b) b.addEventListener('click', function () { cap('rgdu_impression', {}); window.print(); });
  }
  var BOUTON_IMPRIMER = '<div class="actions" style="margin-top:18px"><button class="btn btn--ghost" type="button" data-imprimer>Imprimer ou enregistrer en PDF</button></div>';
  function pied() {
    return '<p class="res-note">Résultat indicatif, avant plafonnement aux cotisations effectivement dues' + ($('caisse').checked ? ' (plafond majoré de 100/90 pour une caisse de congés payés)' : '') + '. À vérifier par une personne compétente avant toute correction. Règles relues le ' + S.MAJ + '. <a href="#precautions">Précautions d\'usage</a></p>'
      + '<p class="res-note"><a href="/assets/matrice-controle-rgdu-2026-v2.xlsx" download data-cta="comparateur_rgdu_matrice_resultat">Télécharger la matrice de contrôle Excel</a></p>';
  }
  function repartitionHtml(rep) {
    if (rep.msa !== undefined) return '<div class="split"><div><small>Imputée à la MSA</small><b>' + euro(rep.msa) + '</b></div></div>';
    return '<div class="split"><div><small>Imputée à l\'URSSAF</small><b>' + euro(rep.urssaf) + '</b></div><div><small>Imputée à la retraite complémentaire</small><b>' + euro(rep.retraite) + '</b></div></div>';
  }

  /* ---------- Un bulletin ---------- */
  var form = $('form-un'), res = $('res-un'), videUn = res.innerHTML;
  function lireBulletin() {
    var theo = val('theo'), retenue = val('retenue');
    var e = {
      remuneration: val('remu'), heuresHebdo: val('heures'), heuresSup: val('hs'), heuresStructurelles: val('struct'),
      forfaitJours: val('forfait'), ppv: val('ppv'), remuAvantDfs: val('dfs')
    };
    if (e.remuneration === undefined) e.remuneration = NaN;
    if (theo !== undefined || retenue !== undefined) {
      e.remuTheorique = theo === undefined ? NaN : theo;
      e.remuDue = theo === undefined || retenue === undefined ? NaN : R.arrondir(theo - retenue, 2);
    }
    return e;
  }
  function plafondTexte() {
    return 'La réduction est limitée aux cotisations et contributions de son champ effectivement dues sur l\'année' + ($('caisse').checked ? ', plafond majoré de 100/90 pour une caisse de congés payés, dans la limite des cotisations patronales totales.' : '.') + ' Si le taux d\'assurance chômage est minoré par le bonus-malus, la limite est l\'ensemble des cotisations et contributions patronales dues pour le salarié (BOSS, § 340).';
  }
  function pointsBulletin(r, e, ecart) {
    var p = [];
    if (r.rapportAbsence < 1) p.push("Absence : le salaire du mois complet et la retenue ne comprennent que les éléments réduits strictement en proportion de l'absence. Les primes forfaitaires, annuelles ou trimestrielles en sont retirées.");
    if (e.heuresSup > 0 || e.heuresStructurelles > 0) p.push("Les heures se comptent en nombre, sans leur majoration. Les heures structurelles suivent l'absence, les heures ponctuelles non.");
    if (r.dfs) p.push(r.dfs.plafonnee ? 'Déduction forfaitaire spécifique : la réduction est ramenée à 130 % de celle calculée sans abattement.' : 'Déduction forfaitaire spécifique : la limite de 130 % n\'est pas atteinte.');
    if ($('caisse').checked) p.push('Caisse de congés payés : le SMIC se calcule sans les périodes de congés payés.');
    if (ecart !== null && Math.abs(ecart) > 0.01) p.push('Votre logiciel régularise peut-être chaque mois sur les cumuls depuis janvier : vérifiez ce salarié dans « Une année ».');
    p.push(plafondTexte());
    return p;
  }
  function afficherBulletin() {
    cap('rgdu_comparaison', {});   /* au lancement : le suivi ne sait pas comment le contrôle se termine */
    if (bloqueSituations(res)) return;
    var type = radio('typebull');
    if (!type) {
      res.innerHTML = '<span class="badge b-wa"><i></i>Calcul incomplet</span><h3>Il manque une donnée.</h3>' + liste(['Précisez en haut s\'il s\'agit d\'un mois courant, ou de décembre ou du dernier mois du contrat.']); return;
    }
    if (type === 'fin') {
      res.innerHTML = '<span class="badge b-n"><i></i>À contrôler sur l\'année</span><h3>Ce bulletin porte la régularisation.</h3><p class="say">Un mois pris seul pourrait paraître juste et être faux. Aucun montant n\'est affiché ici.</p><div class="actions"><button class="btn" type="button" data-annee>Contrôler l\'année</button></div>';
      res.querySelector('[data-annee]').addEventListener('click', function () { onglet(1); $('tab-an').focus(); }); return;
    }
    var e = lireBulletin(), r = S.calculerBulletin(e, options()), html;
    if (r.etat !== 'calcule') {
      html = '<span class="badge ' + (r.etat === 'incomplet' ? 'b-wa' : 'b-n') + '"><i></i>' + R.LIBELLES_ETAT[r.etat] + '</span><h3>' + (r.etat === 'incomplet' ? 'Il manque une donnée.' : 'Ce cas sort du simulateur.') + '</h3>' + liste(r.manques || r.raisons);
      res.innerHTML = html; return;
    }
    var paie = val('paie'), comp = paie !== undefined && isFinite(paie), ecart = comp ? R.arrondir(paie - r.reduction, 2) : null;
    var badge, titre, dire, cls = '', base = null;
    if (comp && Math.abs(ecart) > 0.01) base = r.variantes.filter(function (v) { return Math.abs(R.arrondir(paie - v.reduction, 2)) <= 0.01; })[0] || null;
    if (!comp) { badge = 'b-n|Recalcul seul'; titre = 'Voici la réduction du mois.'; dire = 'Ajoutez la réduction portée en paie pour voir l\'écart.'; }
    else if (Math.abs(ecart) <= 0.01) { badge = 'b-ok|' + (ecart === 0 ? 'Aucun écart' : 'Écart d\'arrondi'); titre = 'Votre paie concorde avec le mois.'; dire = ecart === 0 ? 'Aucun écart détecté sur les données comparées.' : 'Un centime sépare la paie du recalcul. Il n\'est pas compté.'; cls = 'calm'; }
    else if (base) { badge = 'b-n|Autre base mensuelle'; titre = 'L\'écart vient peut-être de la base.'; dire = 'Le montant en paie est compatible avec une base de ' + base.libelle + '. La base réellement utilisée reste à vérifier.'; }
    else { badge = (ecart > 0 ? 'b-ko' : 'b-wa') + '|Écart à examiner'; titre = ecart > 0 ? 'La paie applique plus que le recalcul.' : 'La paie applique moins que le recalcul.'; dire = S.sensEnClair(ecart) + ' ' + (ecart > 0 ? 'Cherchez la cause avant la prochaine paie.' : 'Avant de compléter, vérifiez que la réduction n\'est pas limitée par les cotisations dues, et qu\'aucun abattement d\'anticipation de 15 % au plus n\'est appliqué (BOSS § 1120).'); cls = 'hot'; }
    var b = badge.split('|');
    html = '<span class="badge ' + b[0] + '"><i></i>' + b[1] + '</span><h3>' + titre + '</h3><p class="say">' + esc(dire) + '</p>';
    html += '<div class="kpis"><div><small>Réduction recalculée</small><b>' + euro(r.reduction) + '</b></div><div><small>En paie</small><b>' + (comp ? euro(paie) : 'non saisie') + '</b></div><div class="' + cls + '"><small>Écart</small><b>' + (comp ? signe(ecart) : '·') + '</b></div></div>';
    html += repartitionHtml(r.repartition);
    html += '<p class="res-note">Contrôle d\'un mois isolé. La régularisation de l\'année se vérifie dans « Une année ».</p>';
    var det = deplier('Voir le calcul, ligne par ligne', '<dl class="hyp">'
      + '<dt>Rémunération retenue' + (r.ppv ? ', PPV comprise' : '') + '</dt><dd>' + euro(r.remuneration) + '</dd>'
      + '<dt>SMIC de référence du mois</dt><dd>' + euro(r.smicReference) + '</dd>'
      + (r.rapportAbsence < 1 ? '<dt>Rapport d\'absence</dt><dd>' + r.rapportAbsence.toLocaleString('fr-FR', { minimumFractionDigits: 6, maximumFractionDigits: 6 }) + '</dd>' : '')
      + '<dt>Plafond, 3 SMIC de référence</dt><dd>' + euro(r.plafondIndividuel) + '</dd>'
      + '<dt>Sous le plafond</dt><dd>' + (r.rapportAbsence === 0 ? 'Absence sur tout le mois' : r.eligible ? 'Oui' : 'Non, réduction nulle') + '</dd>'
      + '<dt>Tdelta</dt><dd>' + coef(r.tdelta) + '</dd><dt>Coefficient</dt><dd>' + coef(r.coefficient) + '</dd>'
      + (r.dfs ? '<dt>Sans abattement</dt><dd>' + euro(r.dfs.sansAbattement) + '</dd><dt>Limite de 130 %</dt><dd>' + euro(r.dfs.limite) + '</dd>' : '')
      + '</dl>') + '<p class="sub">Points à vérifier</p>' + liste(pointsBulletin(r, e, ecart));
    html += ouvert() ? det + BOUTON_IMPRIMER + (comp ? inviter({ ecart: Math.abs(ecart) > 0.01, concorde: true }) : '') : porte('un');
    res.innerHTML = html + pied();
    brancher(res, afficherBulletin); imprimer(res); brancherInvitation(res);
    if (mobile()) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); afficherBulletin(); });
  form.addEventListener('reset', function () { res.innerHTML = videUn; });
  $('exemple-un').addEventListener('click', function () {
    perimerTout();
    form.reset(); d.querySelector('input[name="fnal"][value="fnal010"]').checked = true; d.querySelector('input[name="typebull"][value="courant"]').checked = true;
    $('heures').value = '28'; $('hs').value = '8'; $('remu').value = '1 691,73'; $('paie').value = '633,38';
    afficherBulletin();
  });

  /* ---------- Une année ---------- */
  var CHAMPS = [['remuneration', 'Brut hors PPV'], ['heuresHebdo', 'h / semaine'], ['heuresSup', 'Heures sup.'], ['ppv', 'PPV'], ['remuTheorique', 'Mois complet'], ['retenue', 'Retenue absence'], ['reductionPaie', 'Réduction en paie']];
  $('an-corps').innerHTML = S.MOIS.map(function (m, i) {
    return '<tr><th scope="row">' + m + '</th>' + CHAMPS.map(function (c) {
      return '<td data-l="' + c[1] + '"><input type="text" inputmode="decimal" data-m="' + i + '" data-c="' + c[0] + '" aria-label="' + c[1] + ', ' + m + '"></td>';
    }).join('') + '</tr>';
  }).join('');
  function cellule(i, c) { return d.querySelector('input[data-m="' + i + '"][data-c="' + c + '"]'); }
  var resAn = $('res-an');
  function lireAnnee() {
    var heures = val('an-heures'), struct = val('an-struct'), forfait = val('an-forfait');
    return S.MOIS.map(function (_, i) {
      var v = {}, rempli = false;
      CHAMPS.forEach(function (c) { var t = cellule(i, c[0]).value.trim(); if (t !== '') { v[c[0]] = R.lireNombre(t); rempli = true; } });
      if (!rempli) return null;
      if (v.heuresHebdo === undefined) v.heuresHebdo = heures;
      v.heuresStructurelles = struct; v.forfaitJours = forfait;
      if (v.retenue !== undefined || v.remuTheorique !== undefined) {
        v.remuDue = v.retenue === undefined || v.remuTheorique === undefined ? NaN : R.arrondir(v.remuTheorique - v.retenue, 2);
        if (v.remuTheorique === undefined) v.remuTheorique = NaN;
      }
      return v;
    });
  }
  function afficherAnnee() {
    cap('rgdu_annee', {});
    if (bloqueSituations(resAn)) return;
    var o = options(); o.debutConfirme = $('an-entree').checked;
    var r = S.calculerAnnee(lireAnnee(), o);
    if (r.etat !== 'calcule') {
      resAn.innerHTML = '<span class="badge b-wa"><i></i>Calcul incomplet</span>' + liste(r.erreurs.map(function (e) { return e.mois + ' : ' + e.messages.join(' '); }));
      return;
    }
    var comp = r.ecart !== null, concorde = comp && Math.abs(r.ecart) <= 0.01 * r.mois, base = comp && !concorde ? r.variante : null;
    var h = '<span class="badge ' + (!comp || base ? 'b-n' : concorde ? 'b-ok' : r.ecart > 0 ? 'b-ko' : 'b-wa') + '"><i></i>' + (!comp ? 'Recalcul seul' : concorde ? (r.ecart === 0 ? 'Aucun écart' : 'Écart d\'arrondi') : base ? 'Autre base mensuelle' : 'Écart à examiner') + '</span>';
    h += '<h3>' + (!comp ? 'Droit calculé jusqu\'à ' + r.dernierMois.toLowerCase() + '.' : concorde ? 'Le cumul de la paie concorde.' : base ? 'L\'écart vient peut-être de la base de ' + base + '.' : r.ecart > 0 ? 'La paie a réduit plus que le recalcul sur les cumuls.' : 'La paie a moins réduit que le recalcul.') + '</h3>';
    h += '<p class="say">Cumul de ' + r.premierMois.toLowerCase() + ' à ' + r.dernierMois.toLowerCase() + '.' + (comp ? ' ' + S.sensEnClair(r.ecart, concorde ? 'aucun' : '') : '') + (comp && !concorde && !base && r.ecart > 0 ? ' Si la paie régularise en une fois en fin d\'année, cet écart peut être normal en cours d\'année. Sinon, une reprise est à préparer.' : '') + (comp && !concorde && r.ecart < 0 ? ' Avant de compléter, vérifiez que la réduction n\'est pas limitée par les cotisations dues, ni abattue par anticipation.' : '') + '</p>';
    h += '<div class="kpis"><div><small>Droit sur les cumuls</small><b>' + euro(r.droit) + '</b></div><div><small>Appliqué en paie</small><b>' + (comp ? euro(r.paie) : 'incomplet') + '</b></div><div class="' + (!comp ? '' : concorde ? 'calm' : 'hot') + '"><small>Écart cumulé</small><b>' + (comp ? signe(r.ecart) : '·') + '</b></div></div>';
    h += repartitionHtml(r.repartition);
    var det = '<p class="sub">Mois par mois, en régularisation progressive</p><div class="tbl-wrap"><table><thead><tr><th>Mois</th><th>Brut cumulé</th><th>SMIC cumulé</th><th>Coefficient</th><th>À appliquer, selon la paie</th><th>En paie</th><th>Écart cumulé</th></tr></thead><tbody>'
      + r.lignes.map(function (l) {
        return '<tr><td>' + l.mois + '</td><td>' + euro(l.cumulRemuneration) + '</td><td>' + euro(l.cumulSmic) + '</td><td>' + coef(l.coefficient) + '</td><td>' + (l.aAppliquer === null ? 'paie antérieure manquante' : signe(l.aAppliquer)) + '</td><td>' + (l.reductionPaie === null ? '·' : euro(l.reductionPaie)) + '</td><td>' + (l.ecartCumule === null ? '·' : signe(l.ecartCumule)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    det += '<p class="res-note">Les cumuls portent sur un même contrat, depuis janvier ou depuis l\'embauche. Un nouveau contrat distinct repart de zéro : contrôlez-le à part. Un CDD renouvelé ou transformé en CDI continue les mêmes cumuls. Un mois sans salaire se saisit à 0 avec le mois complet et la retenue.</p>';
    h += ouvert() ? det + BOUTON_IMPRIMER + (comp ? inviter({ ecart: !concorde, concorde: true }) : '') : porte('an');
    resAn.innerHTML = h + pied();
    brancher(resAn, afficherAnnee); imprimer(resAn); brancherInvitation(resAn);
    resAn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  $('go-an').addEventListener('click', afficherAnnee);
  $('recopier').addEventListener('click', function () {
    var premier = -1;
    for (var i = 0; i < 12; i++) if (cellule(i, 'remuneration').value.trim()) { premier = i; break; }
    if (premier < 0) { cellule(0, 'remuneration').focus(); return; }
    for (var j = premier + 1; j < 12; j++) ['remuneration', 'reductionPaie'].forEach(function (c) { if (!cellule(j, c).value.trim()) cellule(j, c).value = cellule(premier, c).value; });
  });
  $('effacer-an').addEventListener('click', function () { d.querySelectorAll('#an-corps input').forEach(function (x) { x.value = ''; }); resAn.innerHTML = ''; });
  $('exemple-an').addEventListener('click', function () {
    perimerTout();
    d.querySelectorAll('#an-corps input').forEach(function (x) { x.value = ''; });
    d.querySelector('input[name="fnal"][value="fnal010"]').checked = true; $('an-heures').value = '35';
    var m = S.calculerBulletin({ remuneration: 2300 }, { fnal: 'fnal010' }).reduction;
    var dec = S.calculerBulletin({ remuneration: 6300 }, { fnal: 'fnal010' }).reduction;
    for (var i = 0; i < 12; i++) {
      cellule(i, 'remuneration').value = i === 11 ? '6300' : '2300';
      cellule(i, 'reductionPaie').value = (i === 11 ? dec : m).toFixed(2).replace('.', ',');
    }
    afficherAnnee();
  });

  /* ---------- Un fichier ---------- */
  var sortieLot = $('res-lot'), dernier = null, rappel = '';
  var PILL = { base: 'b-n', aucun: 'b-ok', paie_superieure: 'b-ko', paie_inferieure: 'b-wa' };
  var LECTURE = { aucun: 'Aucun écart', base: 'Autre base', paie_superieure: 'Au-dessus du recalcul', paie_inferieure: 'Sous le recalcul' };

  /* Lecture d'un classeur .xlsx dans le navigateur : archive ZIP, première feuille. */
  function lireXlsx(buffer) {
    var v = new DataView(buffer), o = new Uint8Array(buffer), fin = -1;
    for (var i = o.length - 22; i >= 0 && i > o.length - 66000; i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0 || typeof DecompressionStream !== 'function') return Promise.reject(new Error('illisible'));
    var entrees = {}, p = v.getUint32(fin + 16, true), dec = new TextDecoder();
    for (var k = 0; k < v.getUint16(fin + 10, true); k++) {
      var ln = v.getUint16(p + 28, true);
      entrees[dec.decode(o.subarray(p + 46, p + 46 + ln))] = { methode: v.getUint16(p + 10, true), taille: v.getUint32(p + 20, true), position: v.getUint32(p + 42, true), plein: v.getUint32(p + 24, true) };
      p += 46 + ln + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    var feuilles = 1;
    function xml(nom) {
      var e = entrees[nom]; if (!e) return Promise.resolve(null);
      if (e.plein > 30e6) return Promise.reject(new Error('trop gros'));
      var debut = e.position + 30 + v.getUint16(e.position + 26, true) + v.getUint16(e.position + 28, true);
      var donnees = o.subarray(debut, debut + e.taille);
      var flux = e.methode === 0 ? new Response(donnees) : new Response(new Blob([donnees]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
      return flux.text().then(function (t) { return new DOMParser().parseFromString(t, 'application/xml'); });
    }
    function tous(n, nom) { return Array.prototype.slice.call(n.getElementsByTagName(nom)); }
    return Promise.all([xml('xl/workbook.xml'), xml('xl/_rels/workbook.xml.rels'), xml('xl/sharedStrings.xml'), xml('xl/styles.xml')]).then(function (x) {
      var codes = {}, zeros = [], opaques = [], formats = {};
      if (x[3]) {
        tous(x[3], 'numFmt').forEach(function (n) { codes[n.getAttribute('numFmtId')] = n.getAttribute('formatCode'); });
        var xfs = tous(x[3], 'cellXfs')[0];
        if (xfs) tous(xfs, 'xf').forEach(function (f, i) {
          var id = f.getAttribute('numFmtId') || '0', c = codes[id] || '';
          zeros[i] = /^0{2,}$/.test(c) ? c.length : 0;
          opaques[i] = !zeros[i] && id !== '0' && id !== '1' && id !== '49' && c !== '0' && c !== '@' && c !== 'General';
        });
      }
      var feuille = 'xl/worksheets/sheet1.xml';
      if (x[0]) {
        var pr = tous(x[0], 'workbookPr')[0];
        if (pr && /^(1|true)$/.test(pr.getAttribute('date1904') || '')) throw new Error('Ce classeur utilise le calendrier 1904. Enregistrez-le en CSV, puis recommencez.');
        feuilles = tous(x[0], 'sheet').length;
      }
      if (x[0] && x[1]) {
        var premiere = tous(x[0], 'sheet')[0], id = premiere && premiere.getAttribute('r:id');
        tous(x[1], 'Relationship').forEach(function (r) { if (r.getAttribute('Id') === id) feuille = 'xl/' + r.getAttribute('Target').replace(/^\/?(xl\/)?/, ''); });
      }
      var chaines = x[2] ? tous(x[2], 'si').map(function (s) { return tous(s, 't').map(function (t) { return t.textContent; }).join(''); }) : [];
      return xml(feuille).then(function (f) {
        if (!f) throw new Error('illisible');
        var toutes = tous(f, 'row');
        if (toutes.length > 20001) throw new Error('Plus de 20 000 lignes : découpez le fichier. Rien n\'a été contrôlé.');
        var lues = toutes.map(function (rang) {
          var ligne = [];
          tous(rang, 'c').forEach(function (c) {
            var lettres = (c.getAttribute('r') || '').replace(/\d/g, ''), col = 0;
            for (var j = 0; j < lettres.length; j++) col = col * 26 + lettres.charCodeAt(j) - 64;
            var format = zeros[+c.getAttribute('s') || 0];
            var type = c.getAttribute('t'), brut = tous(c, 'v')[0], valeur = brut ? brut.textContent : tous(c, 't').map(function (t) { return t.textContent; }).join('');
            if (type === 'e' && col > 0) (ligne.erreurs = ligne.erreurs || {})[col - 1] = true;   /* #N/A et toute autre erreur Excel */
            if (type === 's') valeur = chaines[+valeur] || '';
            else if (brut && (!type || type === 'n')) valeur = Math.round(parseFloat(valeur) * 1e6) / 1e6;
            if (format && typeof valeur === 'number' && valeur >= 0 && valeur % 1 === 0) valeur = String(valeur).padStart(format, '0');   /* matricule 0001 */
            if (opaques[+c.getAttribute('s') || 0] && typeof valeur === 'number' && col > 0) formats[col - 1] = true;
            if (col > 200 && String(valeur).trim() !== '') throw new Error('Des données dépassent la colonne GR : réduisez le fichier. Rien n\'a été contrôlé.');
            if (col > 0 && col <= 200) ligne[col - 1] = valeur;
          });
          ligne.numero = parseInt(rang.getAttribute('r'), 10) || 0;   /* la ligne telle qu'Excel l'affiche */
          return ligne;
        });
        lues.feuilles = feuilles;
        lues.formats = formats;
        return lues;
      });
    });
  }

  function annoncer(texte) { $('lot-etat').textContent = texte; }
  function erreurLot(message) { dernier = null; rappel = ''; annoncer(''); sortieLot.innerHTML = '<p class="gate-err" role="alert">' + esc(message) + '</p>'; brancherInvitation(sortieLot); }
  function pluriel(n, un, des) { return n + ' ' + (n > 1 ? des : un); }
  /* source : « collage » ou « fichier ». La même lecture et le même contrôle servent aux trois chemins (collage, CSV, Excel). */
  var lectureEnCours = 0, lecture = false;   /* une lecture de fichier dépassée par une autre action ne doit rien afficher */
  function controler(rangs, source) {
    cap('rgdu_lot', {});
    lectureEnCours++; lecture = false; dernier = null; rappel = ''; annoncer('');
    if (bloqueSituations(sortieLot)) return;
    var o = options();
    if (!o.fnal) return erreurLot("Choisissez d'abord le taux de FNAL.");
    if (!$('lot-ok').checked) return erreurLot('Cochez la confirmation avant de lancer le contrôle.');
    var t = S.lireTableau(rangs);
    if (t.erreur) return erreurLot(t.erreur);
    o.debutConfirme = $('lot-entrees').checked;
    afficherLot(t, o, source, rangs.feuilles);
  }

  function titreLot(s) {
    if (!s.compares) return 'Aucun contrat comparable';
    var p = [];
    if (s.enEcart) p.push(pluriel(s.enEcart, 'contrat avec un écart', 'contrats avec un écart'));
    if (s.autreBase) p.push(s.autreBase + ' sur une autre base mensuelle');
    if (!p.length) p.push(s.arrondis ? 'Aucun écart au-delà d\'un centime par mois' : s.partiel ? 'Aucun écart sur les contrats comparés' : 'Aucun écart détecté sur les données comparées');
    if (s.aCompleter) p.push(pluriel(s.aCompleter, 'salarié à compléter', 'salariés à compléter'));
    else if (s.horsPerimetre) p.push(pluriel(s.horsPerimetre, 'salarié hors périmètre', 'salariés hors périmètre'));
    return p.join(', ');
  }
  function listeSalaries(rs) {
    var max = 50;
    function li(r) {
      return '<li><strong>' + esc(r.identifiant) + '</strong> · ' + esc(r.detail) + (typeof r.paieImportee === 'number' ? ' Réduction en paie ' + (r.importPartiel ? 'connue' : 'importée') + ' : ' + euro(r.paieImportee) + '.' : '') + '</li>';
    }
    return '<ul>' + rs.slice(0, max).map(li).join('') + '</ul>'
      + (rs.length > max ? '<details><summary>' + (rs.length - max > 1 ? 'Voir les ' + (rs.length - max) + ' autres' : 'Voir le dernier') + '</summary><ul>' + rs.slice(max).map(li).join('') + '</ul></details>' : '');
  }
  /* Ce qui n'entre pas dans les totaux, avec l'action utile. */
  function attenteHtml(s, source) {
    function de(statut) { return s.resultats.filter(function (r) { return r.statut === statut; }); }
    var h = '', confirmer = de('contrat_a_confirmer'), uniques = de('contrat_unique'), autres = de('incomplet').concat(de('paie_absente')), hors = de('hors_perimetre');
    if (confirmer.length) {
      h += '<h4>Contrat à confirmer</h4>' + listeSalaries(confirmer)
        + '<p>Vérifiez le contrat initial et, si nécessaire, son avenant. Si le CDD a été renouvelé ou transformé en CDI, reprenez le numéro du contrat initial. S\'il s\'agit d\'un contrat distinct, indiquez son propre numéro. '
        + (confirmer.length === 1 ? esc(confirmer[0].identifiant) + ' reste' : 'Ces salariés restent') + ' hors des totaux en attendant votre confirmation.</p>';
    }
    if (uniques.length) {
      h += '<h4>Un seul contrat, ou plusieurs\u00a0?</h4>' + listeSalaries(uniques)
        + '<p>Un nouveau contrat repart de zéro, un CDD renouvelé continue ses cumuls. Confirmez qu\'un seul contrat couvre ces mois, ou complétez les numéros. ' + (uniques.length === 1 ? 'Ce salarié reste' : 'Ces ' + uniques.length + ' salariés restent') + ' hors des totaux en attendant votre réponse.</p>'
        + '<div class="actions"><button class="btn btn--long" type="button" data-confirmer>' + (uniques.length === 1 ? 'Je confirme qu\'un seul contrat couvre les mois indiqués' : 'Je confirme pour ces ' + uniques.length + ' salariés : un seul contrat chacun') + '</button></div>';
    }
    if (autres.length) h += '<h4>Données à compléter</h4>' + listeSalaries(autres);
    if (s.aCompleter) {
      h += '<div class="actions"><button class="btn btn--long' + (uniques.length ? ' btn--ghost' : '') + '" type="button" data-completer>'
        + (source === 'fichier' ? 'Corriger et réimporter le fichier' : s.aCompleter === uniques.length ? 'Compléter les numéros de contrat' : 'Compléter les données') + '</button></div>';
    }
    if (hors.length) h += '<h4>Hors périmètre</h4>' + listeSalaries(hors);
    return h ? '<div class="attente">' + h + '</div>' : '';
  }
  function ligneLot(r) {
    function td(titre, contenu) { return '<td data-l="' + titre + '">' + contenu + '</td>'; }
    var dit = r.sens === 'base' ? S.sensEnClair(r.ecart) + ' ' + r.detail : r.ecart === null ? r.detail : S.sensEnClair(r.ecart, r.sens);
    return '<tr>' + td('Matricule', esc(r.salarie)) + td('Contrat', r.contrat ? esc(r.contrat) : '·') + td('Période', r.periode ? esc(r.periode) : 'Mois isolé')
      + td('Rémunération', euro(r.remuneration)) + td('Recalcul', euro(r.droit)) + td('En paie', r.paie === null ? '·' : euro(r.paie)) + td('Écart', r.ecart === null ? '·' : signe(r.ecart))
      + '<td>' + (r.sens ? '<span class="pill ' + PILL[r.sens] + '">' + (r.sens === 'aucun' && r.ecart !== 0 ? 'Arrondi' : LECTURE[r.sens]) + '</span>' : '<span class="pill b-n">Non comparé</span>') + '<span class="dit">' + esc(dit) + '</span></td></tr>';
  }

  function afficherLot(t, o, source, feuilles) {
    var s = S.controlerFichier(t, o), total = s.partiel ? ' · total partiel' : '';
    dernier = s;
    var lignes = [];
    s.resultats.forEach(function (r) { (r.lignesACompleter || []).forEach(function (n) { if (r.statut === 'contrat_a_confirmer') lignes.push(n); }); });
    lignes.sort(function (x, y) { return x - y; });
    rappel = lignes.length ? 'Au dernier contrôle, le numéro de contrat était à compléter ou à harmoniser ' + (lignes.length > 1 ? 'aux lignes ' : 'à la ligne ') + S.enumerer(lignes.slice(0, 20).map(String)) + (lignes.length > 20 ? ' (et ' + (lignes.length - 20) + ' autres)' : '') + '.' : '';

    var h = '<h3 tabindex="-1">' + titreLot(s) + '</h3>';
    h += '<div class="kpis"><div><small>Salariés importés</small><b>' + s.salaries + '</b></div><div><small>Contrats comparés</small><b>' + s.compares + '</b></div><div><small>Salariés à compléter</small><b>' + s.aCompleter + '</b></div></div>';
    if (s.compares) {
      if (s.inclus) h += '<div class="kpis deux"><div class="' + (s.aReprendre ? 'hot' : '') + '"><small>Au-dessus du recalcul' + total + '</small><b>' + euro(s.aReprendre) + '</b></div><div class="' + (s.aVerser ? 'hot' : '') + '"><small>Sous le recalcul, avant plafond' + total + '</small><b>' + euro(s.aVerser) + '</b></div></div>';
      h += '<p class="lot-sum"><span style="color:var(--ok)">' + s.concordants + ' sans écart</span>' + (s.arrondis ? '<span>' + s.arrondis + ' à l\'arrondi, un centime par mois toléré, hors totaux</span>' : '') + (s.autreBase ? '<span>' + s.autreBase + ' sur une autre base mensuelle, hors totaux</span>' : '') + '<span style="color:var(--ko)">' + s.enEcart + ' avec écart</span>' + (s.horsPerimetre ? '<span style="color:var(--grey)">' + pluriel(s.horsPerimetre, 'salarié', 'salariés') + ' hors périmètre</span>' : '') + '<span style="color:var(--grey)">' + (s.annuel ? 'Régularisation sur les mois du fichier' : 'Mois isolé') + '</span></p>';
      if (!s.inclus) h += '<p class="res-note">Aucun montant à totaliser' + (s.autreBase ? ' : la paie semble utiliser une autre base mensuelle, à vérifier.' : '.') + '</p>';
      else if (s.partiel) h += '<p class="res-note"><strong>Total partiel.</strong> Il porte sur ' + (s.inclus > 1 ? s.inclus + ' contrats' : 'un seul contrat') + '. Les deux montants ne se compensent pas.</p>';
    } else h += '<p class="res-note">' + (s.aCompleter ? 'Aucun écart ne peut être annoncé : complétez d\'abord les données ci-dessous.' : 'Ces cas sortent du simulateur : aucun montant n\'est recalculé, pour ne pas vous donner un chiffre faux.') + '</p>';
    if (o.contratUniqueConfirme) h += '<p class="res-note">Vous avez confirmé un seul contrat par salarié pour les lignes sans numéro. Cette confirmation tombe si les données changent.</p>';
    h += attenteHtml(s, source);
    if (feuilles > 1) h += '<p class="res-note"><strong>Seule la première feuille du classeur a été lue.</strong></p>';
    if (s.aVerser) h += '<p class="res-note">« Sous le recalcul » ne veut pas dire indu : vérifiez le plafond des cotisations dues et un éventuel abattement d\'anticipation de 15 % au plus (BOSS § 1120).</p>';
    if (t.ignorees.length) h += '<p class="res-note">Colonnes sans effet sur le calcul, non lues : ' + esc(t.ignorees.join(', ')) + '.</p>';
    var calcules = s.resultats.filter(function (r) { return r.etat === 'calcule'; });
    if (calcules.length) {
      h += '<div class="tbl-wrap lot-table"><table><thead><tr><th>Matricule</th><th>Contrat</th><th>Période</th><th>Rémunération</th><th>Recalcul</th><th>En paie</th><th>Écart</th><th>Lecture</th></tr></thead><tbody>' + calcules.slice(0, 200).map(ligneLot).join('') + '</tbody></table></div>';
      if (calcules.length > 200) h += '<p class="res-note">Les 200 plus gros écarts sont affichés. L\'export contient tout.</p>';
    }
    h += '<div class="actions" style="margin-top:18px"><button class="btn btn--ghost" type="button" id="csv">Exporter tous les résultats</button></div>';
    h += inviter({ ecart: s.enEcart + s.autreBase > 0, partiel: s.nonCompares > 0, contrat: s.contratsAConfirmer + s.contratsUniques > 0, donnees: s.aCompleter > 0, concorde: s.compares > 0 && !s.partiel });
    sortieLot.innerHTML = h + pied();
    annoncer(titreLot(s) + '.');
    $('csv').addEventListener('click', exporter);
    brancherInvitation(sortieLot);
    var ok = sortieLot.querySelector('[data-confirmer]'), suite = sortieLot.querySelector('[data-completer]');
    if (ok) ok.addEventListener('click', function () {
      /* La confirmation ne vaut que pour ce tableau et ces réglages : elle n'est gardée nulle part. */
      afficherLot(t, Object.assign({}, o, { contratUniqueConfirme: true }), source, feuilles);
      sortieLot.querySelector('h3').focus();
    });
    if (suite) suite.addEventListener('click', function () { completer(source, s); });
  }
  /* Collage : la zone de texte, sur la première ligne en cause. Fichier : le sélecteur. */
  function completer(source, s) {
    if (source === 'fichier') { $('depot').scrollIntoView({ block: 'center' }); $('fichier').focus({ preventScroll: true }); return; }
    var zone = $('lot'), premiere = 0;
    s.resultats.forEach(function (r) { (r.lignesACompleter || []).forEach(function (n) { if (!premiere || n < premiere) premiere = n; }); });
    zone.closest('details').open = true;
    zone.scrollIntoView({ block: 'center' }); zone.focus({ preventScroll: true });
    if (premiere) {
      var avant = zone.value.split('\n').slice(0, premiere - 1).join('\n').length + (premiere > 1 ? 1 : 0), fin = zone.value.indexOf('\n', avant);
      zone.setSelectionRange(avant, fin < 0 ? zone.value.length : fin);
      zone.scrollTop = Math.max(0, (premiere - 3) * 22);
    }
  }
  function exporter() {
    if (!dernier) return;
    if (!ouvert()) {
      if (!sortieLot.querySelector('.gate')) { sortieLot.insertAdjacentHTML('beforeend', porte('lot')); brancher(sortieLot, function () { var g = sortieLot.querySelector('.gate'); if (g) g.remove(); exporter(); }); }
      sortieLot.querySelector('.gate').scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
    }
    telecharger('controle-rgdu.csv', S.csv(dernier) + '\r\n"Résultats indicatifs, avant plafonnement. À vérifier par une personne compétente avant toute correction. Règles relues le ' + S.MAJ + '."\r\n');
    cap('rgdu_export', {});
  }
  function lireFichier(f) {
    if (!f) return;
    var moi = ++lectureEnCours; dernier = null; rappel = ''; annoncer('');
    lecture = false; $('nom-fichier').textContent = '';
    if (f.size > 8e6) return erreurLot('Fichier trop volumineux : 8 Mo au maximum.');
    $('nom-fichier').textContent = f.name;
    lecture = true;
    var contenu = /\.xlsx$/i.test(f.name)
      ? f.arrayBuffer().then(lireXlsx)
      : f.arrayBuffer().then(function (b) {
        var t = new TextDecoder('utf-8').decode(b);
        if (t.indexOf('�') >= 0) t = new TextDecoder('windows-1252').decode(b);
        return S.lireTexte(t);
      });
    sortieLot.innerHTML = '';
    $('lot').closest('details').open = false;   /* une seule source à l'écran : le fichier */
    contenu.then(function (rangs) { if (moi === lectureEnCours) controler(rangs, 'fichier'); }, function (e) {
      if (moi !== lectureEnCours) return;
      lecture = false;
      erreurLot(e && / /.test(e.message || '') && /[.]$/.test(e.message) ? e.message : 'Ce fichier n\'a pas pu être lu. Enregistrez-le en .xlsx ou en .csv, puis recommencez.');
    });
  }
  var depot = $('depot');
  $('fichier').addEventListener('change', function () { lireFichier(this.files[0]); this.value = ''; });
  ['dragenter', 'dragover'].forEach(function (n) { depot.addEventListener(n, function (e) { e.preventDefault(); depot.classList.add('survol'); }); });
  ['dragleave', 'drop'].forEach(function (n) { depot.addEventListener(n, function (e) { e.preventDefault(); depot.classList.remove('survol'); }); });
  depot.addEventListener('drop', function (e) { lireFichier(e.dataTransfer.files[0]); });
  $('go-lot').addEventListener('click', function () { $('nom-fichier').textContent = ''; controler(S.lireTexte($('lot').value), 'collage'); });

  var MODELE = 'Matricule;Contrat;Mois;Heures hebdo;Heures sup;Rémunération brute hors PPV;PPV;Rémunération sans absence;Rémunération due;Réduction en paie\n';
  function exemple() {
    var du = function (m) { return String(S.calculerBulletin(m, { fnal: 'fnal010' }).reduction).replace('.', ','); };
    var l = [MODELE.trim()];
    ['01', '02', '03'].forEach(function (m) {
      l.push('A01;1;' + m + ';35;0;2200;;;;' + du({ remuneration: 2200 }));
      l.push('A02;1;' + m + ';28;8;1691,73;;;;633,38');
      l.push('A03;1;' + m + ';35;0;2650;;;;300');
    });
    return l.join('\n');
  }
  $('modele').addEventListener('click', function () { telecharger('modele-controle-rgdu.csv', '﻿' + MODELE); cap('rgdu_modele', {}); });
  $('exemple-lot').addEventListener('click', function () {
    perimerTout();
    d.querySelector('input[name="fnal"][value="fnal010"]').checked = true; $('lot-ok').checked = true;
    $('lot').value = exemple(); $('nom-fichier').textContent = ''; controler(S.lireTexte($('lot').value), 'collage');
  });

  /* ---------- Une donnée change : le résultat affiché n'est plus valable ---------- */
  var PERIME = '<p class="res-note" data-perime><strong>Les données ont changé.</strong> Relancez le contrôle.</p>';
  function perimer(zone) {
    if (zone === sortieLot && lecture) {
      lectureEnCours++; lecture = false; $('nom-fichier').textContent = '';
      erreurLot('Lecture du fichier annulée : les données ou les réglages ont changé. Importez-le de nouveau.');
      sortieLot.firstChild.setAttribute('data-perime', ''); return;
    }
    if (!zone.innerHTML || zone.querySelector('[data-perime], .res-empty')) return;
    zone.innerHTML = PERIME;
    d.body.classList.remove('invite-visible');
    if (zone === sortieLot) {
      dernier = null;
      if (rappel) zone.insertAdjacentHTML('beforeend', '<p class="res-note">' + esc(rappel) + '</p>');
      $('lot-etat').textContent = 'Les données ont changé. Relancez le contrôle.';
    }
  }
  function surChangement(e) {
    var x = e.target;
    if (!x.closest || x.closest('.gate') || x.id === 'fichier') return;
    if (x.closest('.reglages')) perimerTout();
    else if (x.closest('#form-un')) perimer(res);
    else if (x.closest('#pan-an')) perimer(resAn);
    else if (x.closest('#pan-lot')) perimer(sortieLot);
  }
  function perimerTout() { perimer($('res-un')); perimer(resAn); perimer(sortieLot); }
  var boite = d.querySelector('.tool-box');
  boite.addEventListener('input', surChangement);
  boite.addEventListener('change', surChangement);
  $('recopier').addEventListener('click', function () { perimer(resAn); });

  /* ---------- Être prévenu des valeurs 2027 ---------- */
  $('alerte').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var email = this.email.value.trim(), msg = $('alerte-msg');
    if (!MAIL.test(email)) { msg.textContent = 'Saisissez un e-mail valide.'; return; }
    if (!this.website.value) { cap('notify_inscrit', { place: 'simulateur_rgdu_2027' }); envoyer('Alerte 2027', email, 'Simulateur RGDU : alerte valeurs 2027', 'Page : ' + location.pathname); }
    msg.textContent = 'C\'est noté. Nous vous écrirons quand les valeurs 2027 seront intégrées.';
    this.reset();
  });
})();

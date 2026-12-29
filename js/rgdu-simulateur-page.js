/* ============================================
   ACOMPIA. Simulateur RGDU 2026 : la page
   Les données de paie saisies ou importées restent dans le navigateur.
   Mesure : jamais aucune valeur saisie, seulement des états.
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
    zone.innerHTML = '<span class="badge b-n"><i></i>Hors périmètre</span><h3>Ce cas sort du simulateur.</h3><p class="say">Aucun montant n\'est affiché, pour ne pas vous donner un chiffre faux.</p>' + liste(r);
    cap('rgdu_comparaison', { etat: 'hors_perimetre' });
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
  }
  tabs.forEach(function (n, i) {
    $('tab-' + n).addEventListener('click', function () { onglet(i); });
    $('tab-' + n).addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault(); var k = (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3; onglet(k); $('tab-' + tabs[k]).focus();
    });
  });

  /* ---------- Coordonnées : le détail et les exports ---------- */
  var CLE = 'acompia_rgdu_ouvert';
  var LOCAL = ['127.0.0.1', 'localhost', ''].indexOf(location.hostname) > -1 || location.protocol === 'file:';
  function ouvert() { try { return localStorage.getItem(CLE) === '1'; } catch (e) { return window.__rgduOuvert === true; } }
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
    if (bloqueSituations(res)) return;
    var type = radio('typebull');
    if (!type) {
      res.innerHTML = '<span class="badge b-wa"><i></i>Calcul incomplet</span><h3>Il manque une donnée.</h3>' + liste(['Précisez en haut s\'il s\'agit d\'un mois courant, ou de décembre ou du dernier mois du contrat.']);
      cap('rgdu_comparaison', { etat: 'incomplet' }); return;
    }
    if (type === 'fin') {
      res.innerHTML = '<span class="badge b-n"><i></i>À contrôler sur l\'année</span><h3>Ce bulletin porte la régularisation.</h3><p class="say">Un mois pris seul pourrait paraître juste et être faux. Aucun montant n\'est affiché ici.</p><div class="actions"><button class="btn" type="button" data-annee>Contrôler l\'année</button></div>';
      res.querySelector('[data-annee]').addEventListener('click', function () { onglet(1); $('tab-an').focus(); });
      cap('rgdu_comparaison', { etat: 'regularisation' }); return;
    }
    var e = lireBulletin(), r = S.calculerBulletin(e, options()), html;
    if (r.etat !== 'calcule') {
      html = '<span class="badge ' + (r.etat === 'incomplet' ? 'b-wa' : 'b-n') + '"><i></i>' + R.LIBELLES_ETAT[r.etat] + '</span><h3>' + (r.etat === 'incomplet' ? 'Il manque une donnée.' : 'Ce cas sort du simulateur.') + '</h3>' + liste(r.manques || r.raisons);
      res.innerHTML = html; cap('rgdu_comparaison', { etat: r.etat }); return;
    }
    var paie = val('paie'), comp = paie !== undefined && isFinite(paie), ecart = comp ? R.arrondir(paie - r.reduction, 2) : null;
    var badge, titre, dire, cls = '', base = null;
    if (comp && Math.abs(ecart) > 0.01) base = r.variantes.filter(function (v) { return Math.abs(R.arrondir(paie - v.reduction, 2)) <= 0.01; })[0] || null;
    if (!comp) { badge = 'b-n|Recalcul seul'; titre = 'Voici la réduction du mois.'; dire = 'Ajoutez la réduction portée en paie pour voir l\'écart.'; }
    else if (Math.abs(ecart) <= 0.01) { badge = 'b-ok|' + (ecart === 0 ? 'Aucun écart' : 'Écart d\'arrondi'); titre = 'Votre paie concorde avec le mois.'; dire = ecart === 0 ? 'Le montant en paie est celui du calcul du mois.' : 'Un centime sépare la paie du recalcul. Il n\'est pas compté.'; cls = 'calm'; }
    else if (base) { badge = 'b-n|Autre base mensuelle'; titre = 'L\'écart vient peut-être de la base.'; dire = 'Le montant en paie est compatible avec une base de ' + base.libelle + '. La base réellement utilisée reste à vérifier.'; }
    else { badge = (ecart > 0 ? 'b-ko' : 'b-wa') + '|Écart à examiner'; titre = ecart > 0 ? 'La paie applique plus que le recalcul.' : 'La paie applique moins que le recalcul.'; dire = ecart > 0 ? 'Cherchez la cause avant la prochaine paie.' : 'Avant de compléter, vérifiez que la réduction n\'est pas limitée par les cotisations dues, et qu\'aucun abattement d\'anticipation de 15 % au plus n\'est appliqué (BOSS § 1120).'; cls = 'hot'; }
    var b = badge.split('|');
    html = '<span class="badge ' + b[0] + '"><i></i>' + b[1] + '</span><h3>' + titre + '</h3><p class="say">' + esc(dire) + '</p>';
    html += '<div class="kpis"><div><small>Réduction recalculée</small><b>' + euro(r.reduction) + '</b></div><div><small>En paie</small><b>' + (comp ? euro(paie) : 'non saisie') + '</b></div><div class="' + cls + '"><small>Écart</small><b>' + (comp ? signe(ecart) : '·') + '</b></div></div>';
    html += repartitionHtml(r.repartition);
    html += '<p class="res-note">Contrôle d\'un mois isolé. La régularisation de l\'année se vérifie dans « Une année ».</p>';
    var det = '<p class="sub">Le calcul, ligne par ligne</p><dl class="hyp">'
      + '<dt>Rémunération retenue' + (r.ppv ? ', PPV comprise' : '') + '</dt><dd>' + euro(r.remuneration) + '</dd>'
      + '<dt>SMIC de référence du mois</dt><dd>' + euro(r.smicReference) + '</dd>'
      + (r.rapportAbsence < 1 ? '<dt>Rapport d\'absence</dt><dd>' + r.rapportAbsence.toLocaleString('fr-FR', { minimumFractionDigits: 6, maximumFractionDigits: 6 }) + '</dd>' : '')
      + '<dt>Plafond, 3 SMIC de référence</dt><dd>' + euro(r.plafondIndividuel) + '</dd>'
      + '<dt>Sous le plafond</dt><dd>' + (r.rapportAbsence === 0 ? 'Absence sur tout le mois' : r.eligible ? 'Oui' : 'Non, réduction nulle') + '</dd>'
      + '<dt>Tdelta</dt><dd>' + coef(r.tdelta) + '</dd><dt>Coefficient</dt><dd>' + coef(r.coefficient) + '</dd>'
      + (r.dfs ? '<dt>Sans abattement</dt><dd>' + euro(r.dfs.sansAbattement) + '</dd><dt>Limite de 130 %</dt><dd>' + euro(r.dfs.limite) + '</dd>' : '')
      + '</dl><p class="sub">Points à vérifier</p>' + liste(pointsBulletin(r, e, ecart));
    html += ouvert() ? det + BOUTON_IMPRIMER : porte('un');
    res.innerHTML = html + pied();
    brancher(res, afficherBulletin); imprimer(res);
    cap('rgdu_comparaison', { etat: 'calcule', methode: 'mois', sens: !comp ? 'sans_comparaison' : Math.abs(ecart) <= 0.01 ? 'aucun' : ecart > 0 ? 'paie_superieure' : 'paie_inferieure' });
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
    h += '<p class="say">Cumul de ' + r.premierMois.toLowerCase() + ' à ' + r.dernierMois.toLowerCase() + '.' + (comp && !concorde && !base && r.ecart > 0 ? ' Si la paie régularise en une fois en fin d\'année, cet écart peut être normal en cours d\'année. Sinon, une reprise est à préparer.' : '') + (comp && !concorde && r.ecart < 0 ? ' Avant de compléter, vérifiez que la réduction n\'est pas limitée par les cotisations dues, ni abattue par anticipation.' : '') + '</p>';
    h += '<div class="kpis"><div><small>Droit sur les cumuls</small><b>' + euro(r.droit) + '</b></div><div><small>Appliqué en paie</small><b>' + (comp ? euro(r.paie) : 'incomplet') + '</b></div><div class="' + (!comp ? '' : concorde ? 'calm' : 'hot') + '"><small>Écart cumulé</small><b>' + (comp ? signe(r.ecart) : '·') + '</b></div></div>';
    h += repartitionHtml(r.repartition);
    var det = '<p class="sub">Mois par mois, en régularisation progressive</p><div class="tbl-wrap"><table><thead><tr><th>Mois</th><th>Brut cumulé</th><th>SMIC cumulé</th><th>Coefficient</th><th>À appliquer, selon la paie</th><th>En paie</th><th>Écart cumulé</th></tr></thead><tbody>'
      + r.lignes.map(function (l) {
        return '<tr><td>' + l.mois + '</td><td>' + euro(l.cumulRemuneration) + '</td><td>' + euro(l.cumulSmic) + '</td><td>' + coef(l.coefficient) + '</td><td>' + (l.aAppliquer === null ? 'paie antérieure manquante' : signe(l.aAppliquer)) + '</td><td>' + (l.reductionPaie === null ? '·' : euro(l.reductionPaie)) + '</td><td>' + (l.ecartCumule === null ? '·' : signe(l.ecartCumule)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    det += '<p class="res-note">Les cumuls portent sur un même contrat, depuis janvier ou depuis l\'embauche. Un nouveau contrat distinct repart de zéro : contrôlez-le à part. Un CDD renouvelé ou transformé en CDI continue les mêmes cumuls. Un mois sans salaire se saisit à 0 avec le mois complet et la retenue.</p>';
    h += ouvert() ? det + BOUTON_IMPRIMER : porte('an');
    resAn.innerHTML = h + pied();
    brancher(resAn, afficherAnnee); imprimer(resAn);
    cap('rgdu_annee', { mois: r.mois > 6 ? '7-12' : '1-6', ecart: comp && !concorde });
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
  var sortieLot = $('res-lot'), dernier = null;
  var PILL = { base: 'b-n', aucun: 'b-ok', paie_superieure: 'b-ko', paie_inferieure: 'b-wa' };
  var LECTURE = { aucun: 'Concorde', base: 'Autre base', paie_superieure: 'Au-dessus du recalcul', paie_inferieure: 'Sous le recalcul' };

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
            if (type === 's') valeur = chaines[+valeur] || '';
            else if (brut && (!type || type === 'n')) valeur = Math.round(parseFloat(valeur) * 1e6) / 1e6;
            if (format && typeof valeur === 'number' && valeur >= 0 && valeur % 1 === 0) valeur = String(valeur).padStart(format, '0');   /* matricule 0001 */
            if (opaques[+c.getAttribute('s') || 0] && typeof valeur === 'number' && col > 0) formats[col - 1] = true;
            if (col > 200 && String(valeur).trim() !== '') throw new Error('Des données dépassent la colonne GR : réduisez le fichier. Rien n\'a été contrôlé.');
            if (col > 0 && col <= 200) ligne[col - 1] = valeur;
          });
          return ligne;
        });
        lues.feuilles = feuilles;
        lues.formats = formats;
        return lues;
      });
    });
  }

  function erreurLot(message) { sortieLot.innerHTML = '<p class="gate-err" role="alert">' + esc(message) + '</p>'; }
  function controler(rangs) {
    if (bloqueSituations(sortieLot)) return;
    var o = options();
    if (!o.fnal) return erreurLot("Choisissez d'abord le taux de FNAL.");
    if (!$('lot-ok').checked) return erreurLot('Cochez la confirmation avant de lancer le contrôle.');
    var t = S.lireTableau(rangs);
    if (t.erreur) return erreurLot(t.erreur);
    o.debutConfirme = $('lot-entrees').checked;
    var s = S.controlerFichier(t, o);
    dernier = s;
    var h = '<div class="kpis" style="margin-top:24px"><div><small>Salariés ou contrats contrôlés</small><b>' + s.total + '</b></div><div class="' + (s.aReprendre ? 'hot' : '') + '"><small>Au-dessus du recalcul</small><b>' + euro(s.aReprendre) + '</b></div><div class="' + (s.aVerser ? 'hot' : 'calm') + '"><small>Sous le recalcul, avant plafond</small><b>' + euro(s.aVerser) + '</b></div></div>';
    h += '<p class="lot-sum"><span style="color:var(--ok)">' + s.concordants + ' sans écart</span>' + (s.arrondis ? '<span>' + s.arrondis + ' à l\'arrondi (' + signe(s.totalArrondis) + ', un centime par mois toléré)</span>' : '') + (s.autreBase ? '<span>' + s.autreBase + ' sur une autre base mensuelle</span>' : '') + '<span style="color:var(--ko)">' + s.enEcart + ' avec écart</span><span style="color:var(--grey)">' + s.nonCompares + ' non comparé' + (s.nonCompares > 1 ? 's' : '') + '</span><span style="color:var(--grey)">' + (s.annuel ? 'Régularisation sur les mois du fichier' : 'Mois isolé') + '</span></p>';
    if (rangs.feuilles > 1) h += '<p class="res-note"><strong>Seule la première feuille du classeur a été lue.</strong></p>';
    if (s.aVerser) h += '<p class="res-note">« Sous le recalcul » ne veut pas dire indu : vérifiez le plafond des cotisations dues et un éventuel abattement d\'anticipation de 15 % au plus (BOSS § 1120).</p>';
    if (t.ignorees.length) h += '<p class="res-note">Colonnes sans effet sur le calcul, non lues : ' + esc(t.ignorees.join(', ')) + '.</p>';
    h += '<div class="tbl-wrap"><table><thead><tr><th>Matricule</th><th>Mois</th><th>Rémunération</th><th>Recalcul</th><th>En paie</th><th>Écart</th><th>Lecture</th></tr></thead><tbody>'
      + s.resultats.slice(0, 200).map(function (r) {
        if (r.etat !== 'calcule') return '<tr><td>' + esc(r.identifiant) + '</td><td colspan="5" style="text-align:left;white-space:normal">' + esc(r.detail) + '</td><td><span class="pill b-n">' + R.LIBELLES_ETAT[r.etat] + '</span></td></tr>';
        return '<tr><td>' + esc(r.identifiant) + '</td><td>' + r.mois + '</td><td>' + euro(r.remuneration) + '</td><td>' + euro(r.droit) + '</td><td>' + (r.paie === null ? '·' : euro(r.paie)) + '</td><td>' + (r.ecart === null ? '·' : signe(r.ecart)) + '</td><td>' + (r.sens ? '<span class="pill ' + PILL[r.sens] + '">' + LECTURE[r.sens] + '</span>' : '<span class="pill b-n">Non comparé</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    if (s.resultats.length > 200) h += '<p class="res-note">Les 200 plus gros écarts sont affichés. L\'export contient tout.</p>';
    h += '<div class="actions" style="margin-top:18px"><button class="btn btn--ghost" type="button" id="csv">Exporter tous les résultats</button></div>';
    sortieLot.innerHTML = h + pied();
    $('csv').addEventListener('click', exporter);
    cap('rgdu_lot', { lignes: s.total <= 10 ? '1-10' : s.total <= 50 ? '11-50' : '51+', avec_ecart: s.enEcart > 0, annuel: s.annuel });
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
    if (f.size > 8e6) return erreurLot('Fichier trop volumineux : 8 Mo au maximum.');
    $('nom-fichier').textContent = f.name;
    var lecture = /\.xlsx$/i.test(f.name)
      ? f.arrayBuffer().then(lireXlsx)
      : f.arrayBuffer().then(function (b) {
        var t = new TextDecoder('utf-8').decode(b);
        if (t.indexOf('�') >= 0) t = new TextDecoder('windows-1252').decode(b);
        return S.lireTexte(t);
      });
    sortieLot.innerHTML = '';
    lecture.then(controler).catch(function (e) { dernier = null; erreurLot(e && / /.test(e.message || '') && /[.]$/.test(e.message) ? e.message : 'Ce fichier n\'a pas pu être lu. Enregistrez-le en .xlsx ou en .csv, puis recommencez.'); });
  }
  var depot = $('depot');
  $('fichier').addEventListener('change', function () { lireFichier(this.files[0]); this.value = ''; });
  ['dragenter', 'dragover'].forEach(function (n) { depot.addEventListener(n, function (e) { e.preventDefault(); depot.classList.add('survol'); }); });
  ['dragleave', 'drop'].forEach(function (n) { depot.addEventListener(n, function (e) { e.preventDefault(); depot.classList.remove('survol'); }); });
  depot.addEventListener('drop', function (e) { lireFichier(e.dataTransfer.files[0]); });
  $('go-lot').addEventListener('click', function () { controler(S.lireTexte($('lot').value)); });

  var MODELE = 'Matricule;Contrat;Mois;Heures hebdo;Heures sup;Rémunération brute hors PPV;PPV;Rémunération sans absence;Rémunération due;Réduction en paie\n';
  function exemple() {
    var du = function (m) { return String(S.calculerBulletin(m, { fnal: 'fnal010' }).reduction).replace('.', ','); };
    var l = [MODELE.trim()];
    ['01', '02', '03'].forEach(function (m) {
      l.push('A01;;' + m + ';35;0;2200;;;;' + du({ remuneration: 2200 }));
      l.push('A02;;' + m + ';28;8;1691,73;;;;633,38');
      l.push('A03;;' + m + ';35;0;2650;;;;300');
    });
    return l.join('\n');
  }
  $('modele').addEventListener('click', function () { telecharger('modele-controle-rgdu.csv', '﻿' + MODELE); cap('rgdu_modele', {}); });
  $('exemple-lot').addEventListener('click', function () {
    perimerTout();
    d.querySelector('input[name="fnal"][value="fnal010"]').checked = true; $('lot-ok').checked = true;
    $('lot').value = exemple(); controler(S.lireTexte($('lot').value));
  });

  /* ---------- Une donnée change : le résultat affiché n'est plus valable ---------- */
  var PERIME = '<p class="res-note"><strong>Les données ont changé.</strong> Relancez le contrôle.</p>';
  function perimer(zone) {
    if (!zone.innerHTML || zone.innerHTML === PERIME || zone.querySelector('.res-empty')) return;
    zone.innerHTML = PERIME;
    if (zone === sortieLot) dernier = null;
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

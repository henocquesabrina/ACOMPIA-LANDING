/* ============================================
   ACOMPIA. Simulateur RGDU 2026 : situations, année et fichier (calcul pur)
   S'appuie sur js/rgdu-comparateur.js (formule, arrondis, éligibilité au centime).
   Aucune dépendance au DOM, aucun envoi réseau.
   Sources : docs/outils/comparateur-rgdu_regles.md, section « Simulateur ».
   Tests : tests/rgdu-simulateur.test.js
   ============================================ */
(function (racine) {
  'use strict';
  var R = racine.RGDU;
  if (!R) return;
  var P = R.PARAMETRES_2026;

  var MAJ = '29 décembre 2026';                 /* date de la dernière relecture des règles */
  var TAUX_RETRAITE = 0.0601;                  /* BOSS § 1160 : part imputée à la retraite complémentaire */
  var MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

  function nb(x) { return typeof x === 'number' && isFinite(x); }
  function donne(x) { return x !== undefined && x !== null && x !== ''; }
  function n0(x) { return donne(x) ? x : 0; }
  var a = R.arrondir;
  function txt(x) { return String(a(x, 8)); }

  /* Situation d'un mois : SMIC de référence et rémunération. Renvoie {manques}, {raisons} ou le mois. */
  function preparerMois(m, o) {
    var manques = [], raisons = [];
    var noms = { remuneration: 'la rémunération brute', heuresHebdo: 'la durée hebdomadaire', heuresSup: 'les heures supplémentaires ou complémentaires',
      heuresStructurelles: 'les heures supplémentaires structurelles', forfaitJours: 'les jours du forfait', ppv: 'la prime de partage de la valeur',
      remuDue: 'la rémunération due', remuTheorique: "la rémunération sans l'absence", remuAvantDfs: "la rémunération avant l'abattement" };
    Object.keys(noms).forEach(function (k) { if (donne(m[k]) && !nb(m[k])) manques.push('En chiffres : ' + noms[k] + '.'); });
    if (o.fnal !== 'fnal010' && o.fnal !== 'fnal050') manques.push("Le taux de FNAL de l'employeur : 0,10 % ou 0,50 %.");
    if (!donne(m.remuneration)) manques.push('La rémunération brute du mois.');
    if (donne(m.remuDue) !== donne(m.remuTheorique)) manques.push("Les deux montants de l'absence : la rémunération due et celle qui aurait été due sans l'absence.");
    if (m.remuneration === 0 && !donne(m.remuDue)) manques.push("Mois à 0 € : indiquez le salaire d'un mois complet et la retenue pour absence, ou retirez le mois s'il est hors contrat.");
    if (manques.length) return { manques: manques };
    if (!R.exact) return { raisons: ["Ce navigateur est trop ancien pour trancher le seuil de 3 SMIC au centime. Utilisez un navigateur à jour."] };

    var h = donne(m.heuresHebdo) ? m.heuresHebdo : 35;
    var hs = n0(m.heuresSup), struct = n0(m.heuresStructurelles), forfait = n0(m.forfaitJours), ppv = n0(m.ppv);
    var equivalence = o.equivalence || '';
    if (h <= 0 || h > 35) raisons.push('La durée hebdomadaire doit être comprise entre 0 et 35 heures. Le surplus se saisit en heures supplémentaires.');
    if (hs < 0 || hs > 300 || struct < 0 || struct > 100) raisons.push("Nombre d'heures supplémentaires hors de la plage acceptée.");
    if (struct > 0 && h !== 35) raisons.push("Des heures supplémentaires structurelles supposent un temps plein.");
    if (forfait !== 0 && (forfait < 1 || forfait > 218)) raisons.push('Forfait annuel en jours hors de la plage 1 à 218.');
    if (forfait !== 0 && (h !== 35 || hs > 0 || struct > 0)) raisons.push('Un forfait en jours ne se combine ni avec une durée réduite ni avec des heures supplémentaires.');
    if (equivalence && (forfait !== 0 || struct > 0 || h !== 35)) raisons.push("Équivalence : le simulateur traite le temps plein établi sur la durée d'équivalence, sans forfait ni heures structurelles.");
    if (m.remuneration < 0 || m.remuneration > 1000000 || ppv < 0 || ppv > 1000000) raisons.push('Montant négatif ou hors de la plage acceptée.');

    var rapport = 1;
    if (donne(m.remuDue)) {
      if (m.remuTheorique < 0.01 || m.remuDue < 0) raisons.push("Montants de l'absence incohérents.");
      else {
        rapport = m.remuDue / m.remuTheorique;
        if (rapport > 1 + 1e-12) raisons.push("La rémunération due dépasse celle qui aurait été due sans l'absence : vérifiez les deux montants.");
      }
    }
    if (raisons.length) return { raisons: raisons };

    /* Heures structurelles : ajoutées à la base, donc corrigées de l'absence (BOSS § 760 et 810).
       Heures ponctuelles : ajoutées après, sans correction. Équivalence : base multipliée par 45/35 ou 40/35. */
    var eq = equivalence === '45' ? 45 : equivalence === '40' ? 40 : 35;
    var numerateur = (1820 + 12 * struct) * eq;
    var remuneration = a(m.remuneration + ppv, 2);
    var baseMensuelle = P.smicHoraire * numerateur / 420;
    var baseExacte = [String(P.smicHoraire), txt(numerateur), '420'];
    if (o.base) {                                  /* autre base mensuelle, pour lire un écart */
      baseMensuelle = a(o.base * eq / 35 + struct * P.smicHoraire, 6);
      baseExacte = [txt(baseMensuelle), '1', '1'];
    }
    var donnees = {
      fnal: o.fnal, heuresHebdo: h, forfaitJours: forfait, heuresSup: hs, remuneration: remuneration,
      baseMensuelle: baseMensuelle,
      baseExacte: baseExacte,
      rapportAbsence: rapport,
      rapportExact: donne(m.remuDue) ? [m.remuDue, m.remuTheorique] : null,
      facteurB: o.caisseConges ? 100 / 90 : 1
    };
    var mois = R.calculBrut(donnees);
    if (remuneration === 0 && donne(m.remuDue) && mois.smicReference > 0) {
      return { manques: ["Rémunération à 0 € avec un salaire dû ou des heures : le SMIC du mois ne peut pas être maintenu. Vérifiez la rémunération, les heures et la retenue pour absence."] };
    }
    return {
      remuneration: remuneration, ppv: ppv, smic: mois.smicReference, prorata: mois.prorata, rapport: rapport,
      tdelta: mois.tdelta, donnees: donnees, brut: mois
    };
  }

  /* BOSS § 1160 : part URSSAF = réduction × (T − 6,01 %) / T, le solde sur la retraite complémentaire. */
  function repartition(reduction, tdelta, msa) {
    if (msa) return { msa: reduction };
    var t = a(P.tmin + tdelta, 4);
    var urssaf = a(reduction * (t - TAUX_RETRAITE) / t, 2);
    return { urssaf: urssaf, retraite: a(reduction - urssaf, 2) };
  }

  /* Somme exacte de fractions d'entiers longs : le seuil de 3 SMIC se teste sans arrondi. */
  function ajouterFraction(x, y) {
    if (!x) return y;
    if (!y) return null;
    var n = x.n * y.d + y.n * x.d, d = x.d * y.d, u = n < 0 ? -n : n, v = d;
    while (u) { var t = v % u; v = u; u = t; }
    return { n: n / v, d: d / v };
  }
  function droit(remu, smic, tdelta, caisse, fraction) {
    if (remu <= 0 || smic <= 0) return { coefficient: 0, reduction: 0, eligible: false, plafond: a(3 * smic, 2) };
    var c = R.coefficient(remu, smic, tdelta, caisse ? 100 / 90 : 1, undefined, fraction || undefined);
    return { coefficient: c.coefficient, eligible: c.eligible, plafond: c.plafondIndividuel, reduction: c.eligible ? a(remu * c.coefficient + 1e-9, 2) : 0 };
  }

  /* Un bulletin, mois isolé. */
  function calculerBulletin(m, options) {
    var o = options || {};
    var s = preparerMois(m, o);
    if (s.manques) return { etat: 'incomplet', manques: s.manques };
    if (s.raisons) return { etat: 'hors_perimetre', raisons: s.raisons };
    if (s.remuneration <= 0 && s.rapport > 0) return { etat: 'hors_perimetre', raisons: ['Mois sans rémunération : il se traite dans la vue « Une année ».'] };
    var b = s.brut;
    var r = {
      etat: 'calcule', remuneration: s.remuneration, ppv: s.ppv, smicReference: a(s.smic, 2), smicReferenceExact: s.smic,
      prorata: s.prorata, rapportAbsence: s.rapport, tdelta: s.tdelta,
      coefficientMaximal: a(a(P.tmin + s.tdelta, 4) * (o.caisseConges ? 100 / 90 : 1), 4),
      plafondIndividuel: b.plafondIndividuel, eligible: s.remuneration > 0 && b.eligible,
      coefficient: s.remuneration > 0 ? b.coefficient : 0, reduction: s.remuneration > 0 ? b.reduction : 0, variantes: []
    };
    /* Déduction forfaitaire spécifique : la réduction est limitée à 130 % de celle calculée sans l'abattement. */
    if (donne(m.remuAvantDfs)) {
      if (m.remuAvantDfs <= 0 || m.remuAvantDfs > 1000000) return { etat: 'hors_perimetre', raisons: ['Assiette sans la déduction hors de la plage acceptée.'] };
      var sans = droit(a(m.remuAvantDfs + s.ppv, 2), s.smic, s.tdelta, o.caisseConges, s.brut.smicFraction);
      var limite = a(1.3 * sans.reduction + 1e-9, 2);
      r.dfs = { sansAbattement: sans.reduction, limite: limite, calculAbattu: r.reduction, plafonnee: r.reduction > limite };
      r.reduction = Math.min(r.reduction, limite);
    } else if (s.remuneration > 0 && !o.equivalence) {
      /* Mêmes données avec les autres bases mensuelles rencontrées en paie : sert à lire un écart. */
      var struct = n0(m.heuresStructurelles);
      [{ code: '1823_03', libelle: '1 823,03 € par mois', v: 1823.03 }, { code: '151_67', libelle: '151,67 heures', v: a(P.smicHoraire * 151.67, 6) }].forEach(function (x) {
        var d = {}; Object.keys(s.donnees).forEach(function (k) { d[k] = s.donnees[k]; });
        d.baseMensuelle = a(x.v + struct * P.smicHoraire, 6); d.baseExacte = [txt(d.baseMensuelle), '1', '1'];
        r.variantes.push({ code: x.code, libelle: x.libelle, reduction: R.calculBrut(d).reduction });
      });
    }
    r.repartition = repartition(r.reduction, s.tdelta, o.msa);
    return r;
  }

  /* Une année : régularisation progressive mois par mois (D. 241-9). Le total des droits mensuels
     est égal au droit calculé sur les cumuls du dernier mois saisi.
     mois[i] = null (hors contrat ou non saisi) ou les données du mois, avec reductionPaie facultative. */
  function calculerAnnee(mois, options) {
    var o = options || {};
    var lignes = [], cumulRemu = 0, cumulSmic = 0, dejaDu = 0, cumulPaie = 0, paieComplete = true, saisis = 0, erreurs = [], fraction = null;
    var presents = [];
    for (var k = 0; k < 12; k++) if (mois[k]) presents.push(k);
    for (var j = presents[0] + 1; j < presents[presents.length - 1]; j++) {
      if (!mois[j]) erreurs.push({ mois: MOIS[j], messages: ["Mois manquant entre deux mois saisis. Saisissez-le, à 0 € avec l'absence si rien n'a été payé. S'il s'agit de deux contrats distincts, contrôlez-les séparément."] });
    }
    if (presents.length && presents[0] > 0 && !o.debutConfirme) {
      erreurs.push({ mois: MOIS[presents[0]], messages: ["Le premier mois saisi n'est pas janvier. Saisissez les mois précédents, ou confirmez que le contrat commence ce mois-là."] });
    }
    for (var i = 0; i < 12; i++) {
      var m = mois[i];
      if (!m) continue;
      var s = preparerMois(m, o);
      if (s.manques || s.raisons) { erreurs.push({ mois: MOIS[i], messages: s.manques || s.raisons }); continue; }
      if (donne(m.reductionPaie) && !nb(m.reductionPaie)) { erreurs.push({ mois: MOIS[i], messages: ['En chiffres : la réduction portée en paie.'] }); continue; }
      saisis++;
      cumulRemu = a(cumulRemu + s.remuneration, 2);
      cumulSmic += s.smic;
      fraction = saisis === 1 ? s.brut.smicFraction : ajouterFraction(fraction, s.brut.smicFraction);
      var c = droit(cumulRemu, cumulSmic, s.tdelta, o.caisseConges, fraction);
      /* À appliquer ce mois : le droit cumulé moins ce que la paie a réellement déjà appliqué. */
      var aAppliquer = paieComplete ? a(c.reduction - cumulPaie, 2) : null;
      var du = a(c.reduction - dejaDu, 2);
      dejaDu = c.reduction;
      var paie = donne(m.reductionPaie) ? m.reductionPaie : null;
      if (paie === null) paieComplete = false; else cumulPaie = a(cumulPaie + paie, 2);
      lignes.push({
        index: i, mois: MOIS[i], remuneration: s.remuneration, smic: a(s.smic, 2), cumulRemuneration: cumulRemu, cumulSmic: a(cumulSmic, 2),
        coefficient: c.coefficient, reductionDue: du, aAppliquer: aAppliquer, droitCumule: c.reduction, reductionPaie: paie,
        ecartCumule: paieComplete ? a(cumulPaie - c.reduction, 2) : null
      });
    }
    if (erreurs.length) return { etat: 'incomplet', erreurs: erreurs };
    if (!saisis) return { etat: 'incomplet', erreurs: [{ mois: 'Année', messages: ['Saisissez au moins un mois.'] }] };
    var dernier = lignes[lignes.length - 1];
    var tdelta = P.tdelta[o.fnal];
    var variante = null;
    if (!o.base && !o.equivalence && paieComplete && Math.abs(cumulPaie - dernier.droitCumule) > 0.01 * saisis) {
      [{ libelle: '1 823,03 € par mois', v: 1823.03 }, { libelle: '151,67 heures', v: a(P.smicHoraire * 151.67, 6) }].forEach(function (x) {
        if (variante) return;
        var o2 = { fnal: o.fnal, caisseConges: o.caisseConges, base: x.v, debutConfirme: o.debutConfirme };
        var r2 = calculerAnnee(mois, o2);
        if (r2.etat === 'calcule' && Math.abs(cumulPaie - r2.droit) <= 0.01 * saisis) variante = x.libelle;
      });
    }
    return {
      etat: 'calcule', variante: variante, premierMois: lignes[0].mois, lignes: lignes, mois: saisis, droit: dernier.droitCumule, remuneration: cumulRemu, smic: a(cumulSmic, 2),
      coefficient: dernier.coefficient, plafond: a(3 * cumulSmic, 2), repartition: repartition(dernier.droitCumule, tdelta, o.msa),
      paie: paieComplete ? cumulPaie : null, ecart: paieComplete ? a(cumulPaie - dernier.droitCumule, 2) : null,
      dernierMois: dernier.mois
    };
  }

  /* ---------- Fichier : reconnaissance des colonnes ---------- */
  /* Titres acceptés, à l'identique (accents, majuscules et « (€) » indifférents). Aucun mot-clé deviné :
     un titre inconnu fait refuser le fichier, pour ne jamais prendre une colonne pour une autre. */
  var IDENTIFIANTS = ['matricule', 'matricule salarie', 'identifiant', 'code salarie', 'id', 'salarie', 'nom', 'nom salarie'];
  var SANS_EFFET = ['nom', 'nom salarie', 'prenom', 'nom prenom', 'nom et prenom', 'salarie', 'service', 'etablissement'];
  var COLONNES = {
    societe: ['societe', 'employeur', 'siren', 'siren employeur', 'entreprise'],
    contrat: ['contrat', 'numero de contrat', 'n° de contrat', 'no de contrat', 'n. de contrat'],
    mois: ['mois', 'periode', 'mois de paie', 'periode de paie', 'mois d.emploi', 'periode d.emploi'],
    reductionPaie: ['reduction en paie', 'reduction', 'reduction portee en paie', 'reduction appliquee', 'reduction appliquee en paie', 'reduction generale', 'reduction rgdu', 'reduction rgdu en paie', 'rgdu', 'rgdu en paie', 'rgdu appliquee', 'montant rgdu', 'allegement', 'allegement en paie', 'fillon'],
    remuTheorique: ['remuneration sans absence', 'salaire sans absence', 'brut sans absence', 'remuneration theorique', 'salaire theorique', 'remuneration habituelle', 'salaire habituel'],
    remuDue: ['remuneration due', 'salaire du', 'brut du apres absence', 'salaire du apres absence'],
    remuAvantDfs: ['brut avant abattement', 'remuneration avant abattement', 'brut avant dfs', 'assiette avant abattement', 'assiette sans dfs', 'assiette sans deduction forfaitaire specifique'],
    ppv: ['ppv', 'montant ppv', 'prime de partage de la valeur'],
    heuresStructurelles: ['heures structurelles', 'heures sup structurelles', 'heures supplementaires structurelles'],
    heuresSup: ['heures sup', 'heures sup.', 'heures supplementaires', 'heures complementaires', 'heures sup ou compl', 'heures sup ou compl.', 'heures sup ou complementaires', 'heures supplementaires ou complementaires', 'heures sup et complementaires', 'hs', 'hc'],
    heuresHebdo: ['heures hebdo', 'heures hebdomadaires', 'duree hebdo', 'duree hebdomadaire', 'horaire hebdo', 'horaire hebdomadaire', 'h hebdo', 'heures par semaine', 'heures / semaine', 'heures/semaine', 'h / semaine', 'h/semaine'],
    forfaitJours: ['forfait jours', 'forfait en jours', 'jours du forfait'],
    remuneration: ['remuneration', 'remuneration brute', 'remuneration hors ppv', 'remuneration brute hors ppv', 'brut', 'brut hors ppv', 'brut mensuel', 'brut soumis', 'salaire', 'salaire brut', 'salaire brut hors ppv', 'assiette', 'assiette des cotisations']
  };
  function titreDe(s) { return nettoyer(s).replace(/\s*\((?:€|eur|euros|en euros)\)$/, '').replace(/\s+/g, ' '); }
  function nettoyer(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '.').trim(); }

  function lireMois(v) {
    var s = nettoyer(v);
    if (/^4[56]\d{3}$/.test(s)) {                 /* date de tableur enregistrée en nombre */
      var d = new Date(Date.UTC(1899, 11, 30) + parseInt(s, 10) * 86400000);
      return d.getUTCFullYear() === 2026 ? d.getUTCMonth() : -1;
    }
    var noms = ['janv', 'fevr', 'mars', 'avri', 'mai', 'juin', 'juil', 'aout', 'sept', 'octo', 'nove', 'dece'];
    var jm = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](?:20)?26$/.exec(s);
    if (jm) {
      var mo = parseInt(jm[2], 10), jour = parseInt(jm[1], 10);
      return mo >= 1 && mo <= 12 && jour >= 1 && jour <= new Date(Date.UTC(2026, mo, 0)).getUTCDate() ? mo - 1 : -1;
    }
    var m = /^(\d{1,2})$/.exec(s) || /^(\d{1,2})[\/.-](20)?26$/.exec(s);
    if (m) { var k = parseInt(m[1], 10); return k >= 1 && k <= 12 ? k - 1 : -1; }
    m = /^2026[-\/](\d{1,2})(?:[-\/](\d{1,2}))?$/.exec(s);
    if (m) {
      var k2 = parseInt(m[1], 10), j = m[2] ? parseInt(m[2], 10) : 1;
      return k2 >= 1 && k2 <= 12 && j >= 1 && j <= new Date(Date.UTC(2026, k2, 0)).getUTCDate() ? k2 - 1 : -1;
    }
    if (/(19|20)\d\d/.test(s) && !/2026/.test(s)) return -1;
    for (var i = 0; i < 12; i++) if (s.indexOf(noms[i]) === 0 && /^[a-z]+\.?( 2026)?$/.test(s)) return i;
    return -1;
  }

  /* rangs : tableau de lignes, chaque ligne étant un tableau de cellules (texte ou nombre). */
  function lireTableau(rangs) {
    if (rangs.erreur) return { erreur: rangs.erreur };
    var utiles = rangs.filter(function (r) { return r && r.some(function (c) { return String(c === undefined ? '' : c).trim() !== ''; }); });
    if (!utiles.length) return { erreur: 'Le fichier ne contient aucune ligne.' };
    var tete = Array.prototype.map.call(utiles[0], titreDe), carte = {}, ignorees = [], inconnues = [], prises = {}, doubles = [];
    IDENTIFIANTS.some(function (nom) {
      var i = tete.indexOf(nom);
      if (i < 0) return false;
      carte.identifiant = i; prises[i] = 1; return true;
    });
    /* La largeur vient de toutes les lignes : une donnée sous un titre absent doit être vue. */
    var largeur = utiles.reduce(function (n, r) { return Math.max(n, r.length); }, 0);
    for (var c = 0; c < largeur; c++) examiner(tete[c] || '', c);
    function examiner(t, i) {
      if (prises[i]) return;
      var titre = String(utiles[0][i] === undefined ? '' : utiles[0][i]).trim();
      if (!t) {
        if (utiles.some(function (r, k) { return k && r[i] !== undefined && r[i] !== null && String(r[i]).trim() !== ''; })) inconnues.push('colonne ' + (i + 1) + ' sans titre');
        return;
      }
      var champ = Object.keys(COLONNES).filter(function (c) { return COLONNES[c].indexOf(t) >= 0; })[0];
      if (champ) {
        if (carte[champ] === undefined) carte[champ] = i;
        else doubles.push('« ' + utiles[0][carte[champ]] + ' » et « ' + titre + ' »');
      } else if (SANS_EFFET.indexOf(t) >= 0) ignorees.push(titre);
      else inconnues.push(titre);
    }
    if (inconnues.length) return { erreur: 'Colonne non reconnue : « ' + inconnues.join(' », « ') + ' ». Reprenez les titres du modèle, à l\'identique, ou retirez la colonne. Rien n\'a été contrôlé.' };
    if (doubles.length) return { erreur: 'Deux colonnes pour la même donnée : ' + doubles.join(', ') + '. Gardez-en une seule, ou utilisez le modèle.' };
    if (carte.remuneration === undefined) return { erreur: 'Aucune colonne de rémunération reconnue. La première ligne doit porter les titres : utilisez le modèle.' };
    if (carte.identifiant === undefined) return { erreur: 'Aucune colonne « Matricule » reconnue : utilisez le modèle.' };
    /* Classeur : un matricule dont l'affichage dépend d'un format de nombre non lu ne se devine pas. */
    var formats = rangs.formats || {};
    if (formats[carte.identifiant] || (carte.contrat !== undefined && formats[carte.contrat])) {
      return { erreur: 'La colonne du matricule ou du contrat porte un format de nombre particulier. Mettez-la au format Texte, puis recommencez. Rien n\'a été contrôlé.' };
    }
    var lignes = [];
    for (var i = 1; i < utiles.length; i++) {
      var r = utiles[i], l = { ligne: i + 1 };
      Object.keys(carte).forEach(function (k) {
        var v = r[carte[k]];
        if (v === undefined || v === null || String(v).trim() === '') return;
        if (k === 'identifiant' || k === 'contrat' || k === 'societe') l[k] = String(v).trim();
        else if (k === 'mois') l[k] = lireMois(v);
        else l[k] = typeof v === 'number' ? v : R.lireNombre(String(v));
      });
      if (!l.identifiant) return { erreur: 'Ligne ' + (i + 1) + ' : matricule vide. Chaque ligne doit en porter un.' };
      /* Colonne de durée présente mais cellule vide : on ne suppose pas un temps plein (BOSS, § 670). */
      if (carte.heuresHebdo !== undefined && l.heuresHebdo === undefined && !(l.forfaitJours > 0)) l.dureeVide = true;
      /* Colonne société présente : une cellule vide mélangerait deux employeurs (BOSS, § 1070). */
      if (carte.societe !== undefined && !l.societe) return { erreur: 'Ligne ' + (i + 1) + ' : société vide. Quand la colonne existe, chaque ligne doit la renseigner. Rien n\'a été contrôlé.' };
      lignes.push(l);
    }
    var formes = {};
    for (var q = 0; q < lignes.length; q++) {
      var brut = lignes[q].identifiant, cle = '$' + (lignes[q].societe || '') + '|' + (/^\d+$/.test(brut) ? brut.replace(/^0+(?=\d)/, '') : brut);
      if (formes[cle] !== undefined && formes[cle] !== brut) return { erreur: 'Un même matricule est écrit de deux façons : « ' + formes[cle] + ' » et « ' + brut + ' ». Harmonisez la colonne.' };
      formes[cle] = brut;
    }
    return { carte: carte, ignorees: ignorees, lignes: lignes, annuel: carte.mois !== undefined };
  }

  function lireTexte(texte) {
    var s = String(texte || '').replace(/^\ufeff/, '');
    var premiere = s.split(/\r\n|\n|\r/).filter(function (l) { return l.trim(); })[0] || '';
    var sep = premiere.indexOf('\t') >= 0 ? '\t' : ';';
    var rangs = [], rang = [], champ = '', guillemets = false, ferme = false, malForme = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (guillemets) {
        if (c === '"' && s[i + 1] === '"') { champ += '"'; i++; }
        else if (c === '"') { guillemets = false; ferme = true; }
        else champ += c;
      } else if (ferme && c !== sep && c !== '\n' && c !== '\r') {
        if (c !== ' ' && !malForme) malForme = rangs.length + 1;      /* texte après le guillemet fermant */
      } else if (c === '"' && champ.trim() === '') { guillemets = true; champ = ''; }
      else if (c === sep) { rang.push(champ.trim()); champ = ''; ferme = false; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        rang.push(champ.trim()); rangs.push(rang); rang = []; champ = ''; ferme = false;
      } else champ += c;
    }
    rang.push(champ.trim()); rangs.push(rang);
    if (guillemets) { rangs.erreur = 'Un guillemet n\'est jamais refermé dans le fichier. Rien n\'a été contrôlé.'; return rangs; }
    if (malForme) { rangs.erreur = 'Ligne ' + malForme + ' : du texte suit un guillemet fermant. Rien n\'a été contrôlé.'; return rangs; }
    var attendu = 0;
    for (var n = 0; n < rangs.length; n++) {
      if (!rangs[n].some(function (x) { return x !== ''; })) continue;
      if (!attendu) attendu = rangs[n].length;
      else if (rangs[n].length !== attendu) { rangs.erreur = 'Ligne ' + (n + 1) + ' : ' + rangs[n].length + ' colonnes au lieu de ' + attendu + '. Rien n\'a été contrôlé.'; break; }
    }
    return rangs;
  }

  function sens(ecart, tolerance) { return Math.abs(ecart) <= tolerance ? 'aucun' : ecart > 0 ? 'paie_superieure' : 'paie_inferieure'; }

  /* Contrôle d'un fichier. Sans colonne « mois » : une ligne par salarié, mois isolé.
     Avec une colonne « mois » : une ligne par salarié et par mois, régularisation sur l'année. */
  function controlerFichier(tableau, options) {
    var o = options || {};
    var sortie = { annuel: tableau.annuel, resultats: [], total: 0, aVerser: 0, aReprendre: 0, concordants: 0, arrondis: 0, totalArrondis: 0, autreBase: 0, enEcart: 0, nonCompares: 0 };
    function ajouter(res) {
      sortie.resultats.push(res); sortie.total++;
      if (res.ecart === null || res.ecart === undefined) { sortie.nonCompares++; return; }
      if (res.sens === 'aucun' && res.ecart === 0) sortie.concordants++;
      else if (res.sens === 'aucun') { sortie.arrondis++; sortie.totalArrondis = a(sortie.totalArrondis + res.ecart, 2); }
      else if (res.sens === 'base') sortie.autreBase++;
      else {
        sortie.enEcart++;
        if (res.ecart > 0) sortie.aReprendre = a(sortie.aReprendre + res.ecart, 2);
        else sortie.aVerser = a(sortie.aVerser - res.ecart, 2);
      }
    }
    /* Un même matricule dans deux sociétés désigne deux employeurs : les cumuls ne se mélangent pas. */
    function nomComplet(l) { return (l.societe ? l.societe + ' · ' : '') + l.identifiant + (l.contrat ? ' · ' + l.contrat : ''); }
    function cleDe(l) { return JSON.stringify([l.societe || '', l.identifiant, l.contrat || '']); }
    var DUREE_VIDE = 'Durée hebdomadaire vide. Indiquez 35 pour un temps plein, ou la durée du contrat.';
    if (!tableau.annuel) {
      var vus = {};
      tableau.lignes.forEach(function (l) { var c = cleDe(l); vus[c] = (vus[c] || 0) + 1; });
      var signales = {};
      tableau.lignes.forEach(function (l) {
        var nom = nomComplet(l);
        var cle = cleDe(l);
        if (vus[cle] > 1) {
          if (!signales[cle]) ajouter({ identifiant: nom, etat: 'incomplet', detail: 'Plusieurs lignes pour ce matricule. Ajoutez une colonne « Mois » ou « Contrat ».', ecart: null });
          signales[cle] = 1; return;
        }
        if (l.dureeVide) return ajouter({ identifiant: nom, etat: 'incomplet', detail: DUREE_VIDE, ecart: null });
        l = Object.assign({}, l, { identifiant: nom });
        var r = calculerBulletin(l, o);
        var paie = donne(l.reductionPaie) && nb(l.reductionPaie) ? l.reductionPaie : null;
        if (r.etat !== 'calcule') return ajouter({ identifiant: l.identifiant, etat: r.etat, detail: (r.manques || r.raisons).join(' '), ecart: null });
        var ecart = paie === null ? null : a(paie - r.reduction, 2);
        var base = ecart !== null && Math.abs(ecart) > 0.01 ? r.variantes.filter(function (v) { return Math.abs(a(paie - v.reduction, 2)) <= 0.01; })[0] : null;
        ajouter({ identifiant: l.identifiant, etat: 'calcule', mois: 1, remuneration: r.remuneration, droit: r.reduction, paie: paie, ecart: ecart, sens: ecart === null ? null : base ? 'base' : sens(ecart, 0.01), coefficient: r.coefficient, detail: base ? 'Compatible avec une base de ' + base.libelle + '.' : '' });
      });
    } else {
      var groupes = {}, ordre = [];
      tableau.lignes.forEach(function (l) {
        var cle = cleDe(l);
        if (!groupes[cle]) { groupes[cle] = { identifiant: nomComplet(l), mois: new Array(12), erreurs: [] }; ordre.push(cle); }
        var g = groupes[cle];
        if (l.dureeVide) g.erreurs.push('Ligne ' + l.ligne + ' : ' + DUREE_VIDE);
        if (l.mois === undefined || l.mois < 0) g.erreurs.push('Ligne ' + l.ligne + ' : mois illisible ou hors 2026.');
        else if (g.mois[l.mois]) g.erreurs.push('Ligne ' + l.ligne + ' : deux lignes pour le même mois.');
        else g.mois[l.mois] = l;
      });
      ordre.forEach(function (cle) {
        var g = groupes[cle];
        if (g.erreurs.length) return ajouter({ identifiant: g.identifiant, etat: 'incomplet', detail: g.erreurs.join(' '), ecart: null });
        if (g.mois.some(function (m) { return m && donne(m.remuAvantDfs); })) return ajouter({ identifiant: g.identifiant, etat: 'hors_perimetre', detail: 'Déduction forfaitaire spécifique : à contrôler mois par mois dans « Un bulletin ».', ecart: null });
        var r = calculerAnnee(g.mois, o);
        if (r.etat !== 'calcule') return ajouter({ identifiant: g.identifiant, etat: 'incomplet', detail: r.erreurs.map(function (e) { return e.mois + ' : ' + e.messages.join(' '); }).join(' '), ecart: null });
        ajouter({ identifiant: g.identifiant, etat: 'calcule', mois: r.mois, remuneration: r.remuneration, droit: r.droit, paie: r.paie, ecart: r.ecart,
          sens: r.ecart === null ? null : r.variante ? 'base' : sens(r.ecart, 0.01 * r.mois), coefficient: r.coefficient,
          detail: r.paie === null ? 'Réduction en paie absente sur au moins un mois.' : 'Cumul de ' + r.premierMois.toLowerCase() + ' à ' + r.dernierMois.toLowerCase() + '.' + (r.variante ? ' Compatible avec une base de ' + r.variante + '.' : '') });
      });
    }
    /* Les plus gros écarts d'abord. */
    sortie.resultats.sort(function (x, y) { return Math.abs(y.ecart || 0) - Math.abs(x.ecart || 0); });
    return sortie;
  }

  function csv(sortie) {
    function champ(v) {
      var s = v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v).replace(/[\u0000-\u001f]/g, ' ');
      if (typeof v !== 'number' && /^\s*[=+\-@]/.test(s)) s = "'" + s;
      return /[";]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var out = ['Matricule;Mois contrôlés;Rémunération;Réduction recalculée avant plafond des cotisations dues;Réduction en paie;Écart (paie moins recalcul);Lecture;Détail'];
    sortie.resultats.forEach(function (r) {
      var lecture = r.etat !== 'calcule' ? R.LIBELLES_ETAT[r.etat] : r.sens === 'aucun' ? (r.ecart === 0 ? 'Aucun écart' : "Écart d'arrondi") : r.sens === 'base' ? 'Compatible avec une autre base mensuelle' : r.sens === 'paie_superieure' ? 'Paie supérieure au recalcul' : r.sens === 'paie_inferieure' ? 'Paie inférieure au recalcul, avant plafond des cotisations dues et abattement d\'anticipation éventuel' : 'Non comparé';
      out.push([r.identifiant, r.mois, r.remuneration, r.droit, r.paie, r.ecart, lecture, r.detail].map(champ).join(';'));
    });
    return '﻿' + out.join('\r\n') + '\r\n';
  }

  racine.RGDUSim = {
    MAJ: MAJ, MOIS: MOIS, calculerBulletin: calculerBulletin, calculerAnnee: calculerAnnee, repartition: repartition,
    lireTexte: lireTexte, lireTableau: lireTableau, lireMois: lireMois, controlerFichier: controlerFichier, csv: csv
  };
})(typeof window !== 'undefined' ? window : globalThis);

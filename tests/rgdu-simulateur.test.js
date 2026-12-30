const test = require('node:test');
const assert = require('node:assert');
const { chargerScripts } = require('./charger');

const { RGDUSim: S, RGDU: R } = chargerScripts('js/rgdu-comparateur.js', 'js/rgdu-simulateur.js');
const o = { fnal: 'fnal010' };
const o50 = { fnal: 'fnal050' };
const bul = (m, opt = o) => S.calculerBulletin(m, opt);

test('parité avec le moteur existant : temps partiel et heures complémentaires', () => {
  const r = bul({ heuresHebdo: 28, heuresSup: 8, remuneration: 1691.73 });
  assert.equal(r.reduction, 543.55);
});
test('plafond de 3 SMIC', () => {
  assert.equal(bul({ remuneration: 5469.10 }).reduction, 0);
  assert.ok(bul({ remuneration: 5469.09 }).reduction > 0);
});
test('au SMIC, le coefficient atteint 0,4021 avec un FNAL à 0,50 %', () => {
  const r = bul({ remuneration: 1823.03 }, o50);
  assert.equal(r.coefficient, 0.4021);
});
test('absence : rapport des rémunérations', () => {
  const r = bul({ remuneration: 2035.71, remuDue: 2035.71, remuTheorique: 2375 });
  assert.equal(r.reduction, R.calculerMois({ fnal: 'fnal010', remuneration: 2035.71, remuDue: 2035.71, remuTheorique: 2375 }).reduction);
});
test('heures structurelles corrigées de l’absence, heures ponctuelles non', () => {
  const h = 12.02;
  const r = bul({ remuneration: 1500, heuresStructurelles: 17.33, heuresSup: 5, remuDue: 1500, remuTheorique: 2000 });
  const attendu = (12.02 * 1820 / 12 + 17.33 * h) * 0.75 + 5 * h;
  assert.ok(Math.abs(r.smicReferenceExact - attendu) < 1e-9);
});
test('caisse de congés payés : facteur 100/90 après le plafond', () => {
  assert.equal(bul({ remuneration: 1823.03 }, { fnal: 'fnal010', caisseConges: true }).coefficient, 0.4423);
  assert.equal(bul({ remuneration: 1823.03 }, { fnal: 'fnal050', caisseConges: true }).coefficient, 0.4468);
  assert.equal(bul({ remuneration: 2500 }, { fnal: 'fnal010', caisseConges: true }).reduction, 477.50);
});
test('conducteur grand routier, équivalence 45/35, comme le classeur', () => {
  assert.equal(bul({ remuneration: 2500 }, { fnal: 'fnal010', equivalence: '45' }).reduction, 845.75);
});
test('forfait jours', () => {
  const r = bul({ remuneration: 3000, forfaitJours: 109 });
  assert.ok(Math.abs(r.smicReferenceExact - 12.02 * 1820 / 12 / 2) < 1e-9);
});
test('PPV : ajoutée à la rémunération', () => {
  assert.equal(bul({ remuneration: 2000, ppv: 500 }).reduction, bul({ remuneration: 2500 }).reduction);
});
test('déduction forfaitaire spécifique : limite de 130 %', () => {
  const r = bul({ remuneration: 2200, remuAvantDfs: 2444.44 });
  const sans = bul({ remuneration: 2444.44 }).reduction;
  const avec = bul({ remuneration: 2200 }).reduction;
  assert.equal(r.reduction, Math.min(avec, Math.round(sans * 130) / 100));
  assert.equal(r.dfs.plafonnee, avec > r.dfs.limite);
});
test('répartition URSSAF et retraite : exemple du BOSS § 1160', () => {
  assert.deepEqual({ ...S.repartition(473.42, 0.3781) }, { urssaf: 401.95, retraite: 71.47 });
});

const plein = (remu, paie) => ({ remuneration: remu, reductionPaie: paie });

test('année : le total des mois égale le droit annuel', () => {
  const mois = Array.from({ length: 12 }, (_, i) => plein(i === 11 ? 6000 : 2300));
  const r = S.calculerAnnee(mois, o);
  const somme = r.lignes.reduce((s, l) => s + l.reductionDue, 0);
  assert.ok(Math.abs(somme - r.droit) < 0.001);
  const remu = 11 * 2300 + 6000;
  const c = R.coefficient(remu, 12.02 * 1820, 0.3781, 1);
  assert.equal(r.coefficient, c.coefficient);
  assert.equal(r.droit, Math.round(remu * c.coefficient * 100 + 1e-6) / 100);
});
test('année : une prime de décembre reprend de la réduction', () => {
  const mensuel = bul({ remuneration: 2300 }).reduction;
  const mois = Array.from({ length: 12 }, (_, i) => plein(i === 11 ? 6300 : 2300, i === 11 ? 0 : mensuel));
  const r = S.calculerAnnee(mois, o);
  assert.ok(r.ecart > 0, 'la paie a trop appliqué');
});
test('année : mois hors contrat ignorés, mois sans salaire accepté', () => {
  const mois = new Array(12);
  mois[2] = plein(2200); mois[3] = { remuneration: 0, remuDue: 0, remuTheorique: 2200 };
  const r = S.calculerAnnee(mois, { ...o, debutConfirme: true });
  assert.equal(r.etat, 'calcule');
  assert.equal(r.mois, 2);
  assert.equal(r.droit, bul({ remuneration: 2200 }).reduction);
});
test('année : paie incomplète, aucun écart annoncé', () => {
  const r = S.calculerAnnee([plein(2200, 100), plein(2200)], o);
  assert.equal(r.ecart, null);
});

test('fichier : colonnes reconnues dans le désordre', () => {
  const t = S.lireTableau(S.lireTexte('Réduction RGDU en paie;Salaire brut;Matricule;Heures hebdo\n538,56;2 200,00;A01;35'));
  assert.equal(t.annuel, false);
  const r = S.controlerFichier(t, o);
  assert.equal(r.resultats[0].identifiant, 'A01');
  assert.equal(r.resultats[0].droit, bul({ remuneration: 2200 }).reduction);
});
test('fichier annuel : un résultat par salarié, plus gros écart en tête', () => {
  const du = bul({ remuneration: 2200 }).reduction;
  const f = ['Matricule;Mois;Brut;Réduction en paie'];
  for (const m of [1, 2, 3]) { f.push(`A;${m};2200;${String(du).replace('.', ',')}`); f.push(`B;0${m}/2026;2200;100`); }
  const r = S.controlerFichier(S.lireTableau(S.lireTexte(f.join('\n'))), { ...o, contratUniqueConfirme: true });
  assert.equal(r.resultats.length, 2);
  assert.equal(r.resultats[0].identifiant, 'B');
  assert.equal(r.resultats[1].sens, 'aucun');
  assert.equal(r.concordants, 1);
  assert.ok(r.aVerser > 0);
});
test('fichier : année étrangère et doublons refusés', () => {
  assert.equal(S.lireMois('03/2025'), -1);
  assert.equal(S.lireMois('mars 2026'), 2);
  assert.equal(S.lireMois('2026-12-01'), 11);
  const r = S.controlerFichier(S.lireTableau(S.lireTexte('Matricule;Mois;Brut\nA;1;2000\nA;1;2000')), o);
  assert.equal(r.resultats[0].etat, 'incomplet');
});
test('fichier : export sans formule injectée', () => {
  const r = S.controlerFichier(S.lireTableau(S.lireTexte('Matricule;Brut\n=cmd();2000')), o);
  assert.match(S.csv(r), /'=cmd\(\)/);
});
test('fichier : sans titres, message clair', () => {
  assert.ok(S.lireTableau(S.lireTexte('A01;35;0;2200;538')).erreur);
});
test('saisie illisible : jamais remplacée', () => {
  assert.equal(bul({ remuneration: NaN }).etat, 'incomplet');
  assert.equal(S.calculerBulletin({ remuneration: 2000 }, {}).etat, 'incomplet');
});

/* Cas de la contre-vérification Codex du 8 décembre 2026. */
const fichier = (t, opt = o) => S.controlerFichier(S.lireTableau(S.lireTexte(t)), opt);
test('année : à exactement 3 SMIC, aucun droit', () => {
  assert.equal(S.calculerAnnee([plein(5469.10), plein(5469.10)], o).droit, 0);
  assert.equal(S.calculerAnnee([{ remuneration: 2734.55, heuresHebdo: 17.5 }], o).droit, 0);
});
test('année : à appliquer selon ce que la paie a déjà appliqué', () => {
  const r = S.calculerAnnee([plein(2200, 500), plein(2200, 0)], o);
  assert.equal(r.lignes[1].aAppliquer, 577.12);
});
test('année : mois manquant refusé, mois à zéro non qualifié refusé', () => {
  assert.equal(S.calculerAnnee([plein(2200), null, plein(2200)], o).etat, 'incomplet');
  assert.equal(S.calculerAnnee([plein(2200), plein(0)], o).etat, 'incomplet');
});
test('année : autre base mensuelle reconnue', () => {
  const r = S.calculerAnnee([plein(1830, 721.75), plein(1830, 721.75)], o);
  assert.equal(r.variante, '151,67 heures');
});
test('caisse : un seul arrondi, comme le classeur', () => {
  assert.equal(bul({ remuneration: 1831 }, { fnal: 'fnal010', caisseConges: true }).coefficient, 0.4375);
});
test('MSA : toute la réduction à la MSA', () => {
  assert.equal(bul({ remuneration: 2200 }, { fnal: 'fnal010', msa: true }).repartition.msa, 538.56);
});
test('DFS avec frais : le calcul sans déduction part de l’assiette sans frais', () => {
  assert.equal(bul({ remuneration: 1920, remuAvantDfs: 2200 }, o50).reduction, 677.57);
});
test('fichier : un taux ou une réduction recalculée ne remplace jamais le montant en paie', () => {
  const lu = S.lireTableau(S.lireTexte('Matricule;Taux réduction RGDU;Réduction recalculée;Brut;Réduction en paie\nA;0,2448;538,56;2200;0'));
  assert.match(lu.erreur, /non reconnue/);
});
test('fichier : deux colonnes de réduction, refus', () => {
  assert.ok(S.lireTableau(S.lireTexte('Matricule;Brut;Réduction Fillon;Allègement\nA;2200;1;2')).erreur);
});
test('fichier : guillemets et point-virgule dans un champ', () => {
  const r = fichier('Matricule;Service;Rémunération brute;Réduction en paie\nA;"foo;2200;538,56;bar";2200;0');
  assert.equal(r.resultats[0].paie, 0);
});
test('fichier : matricule vide ou écrit de deux façons, refus', () => {
  assert.ok(S.lireTableau(S.lireTexte('Matricule;Brut\n;2200')).erreur);
  assert.ok(S.lireTableau(S.lireTexte('Matricule;Mois;Brut\n1;1;2200\n0001;2;6000')).erreur);
});
test('fichier : le matricule passe avant le nom', () => {
  assert.equal(fichier('Nom salarié;Matricule;Brut\nDupont;A7;2200').resultats[0].identifiant, 'A7');
});
test('fichier : deux contrats distincts ne sont pas cumulés', () => {
  const r = fichier('Matricule;Contrat;Mois;Brut;Réduction en paie\nA;1;1;2200;538,56\nA;2;2;6000;0', { ...o, debutConfirme: true });
  assert.equal(r.resultats.length, 2);
  assert.equal(r.concordants, 2);
});
test('fichier : doublons sans mois, aucun montant', () => {
  const r = fichier('Matricule;Brut;Réduction en paie\nA;2200;600\nA;2200;600');
  assert.equal(r.total, 1);
  assert.equal(r.aReprendre, 0);
});
test('fichier : date impossible refusée', () => {
  assert.equal(S.lireMois('2026-02-31'), -1);
  assert.equal(S.lireMois('mars 2027'), -1);
});

test('fichier : les titres du modèle à télécharger sont tous reconnus', () => {
  const t = S.lireTableau(S.lireTexte('Matricule;Contrat;Mois;Heures hebdo;Heures sup;Rémunération brute hors PPV;PPV;Rémunération sans absence;Rémunération due;Réduction en paie\nA;;1;35;0;2200;;;;538,56'));
  assert.equal(t.erreur, undefined);
  assert.deepEqual([...t.ignorees], []);
  assert.equal(Object.keys(t.carte).length, 10);
  assert.equal(S.controlerFichier(t, o).concordants, 1);
});

/* Contre-vérification Codex, tour 2. */
test('début après janvier : à confirmer', () => {
  const m = [null, plein(2200, 538.56)];
  assert.equal(S.calculerAnnee(m, o).etat, 'incomplet');
  assert.equal(S.calculerAnnee(m, { ...o, debutConfirme: true }).etat, 'calcule');
});
test('fichier : guillemet non fermé ou colonne en trop, refus', () => {
  assert.ok(S.lireTableau(S.lireTexte('Matricule;Brut;Réduction en paie;Commentaire\nA;2200;538,56;"\nB;2200;1000;')).erreur);
  assert.ok(S.lireTableau(S.lireTexte('Matricule;Brut\nA;2200;5')).erreur);
});
test('DFS avec beaucoup de frais : pas de refus', () => {
  assert.equal(bul({ remuneration: 2560, remuAvantDfs: 2200 }, o50).reduction, 414.98);
});
test('dates françaises impossibles refusées', () => {
  assert.equal(S.lireMois('31/02/2026'), -1);
  assert.equal(S.lireMois('00/01/2026'), -1);
  assert.equal(S.lireMois('28/02/2026'), 1);
});
test('fichier : autre base et arrondis ne sont pas des reprises', () => {
  const b = fichier('Matricule;Mois;Brut;Réduction en paie\nA;1;1830;721,75\nA;2;1830;721,75', { ...o, contratUniqueConfirme: true });
  assert.equal(b.autreBase, 1);
  assert.equal(b.aReprendre, 0);
  const lignes = ['Matricule;Mois;Brut;Réduction en paie'];
  for (let m = 1; m <= 12; m++) lignes.push(`A;${m};2200;538,57`);
  const r = fichier(lignes.join('\n'), { ...o, contratUniqueConfirme: true });
  assert.equal(r.concordants, 0);
  assert.equal(r.arrondis, 1);
});
test('fichier : matricule et contrat ne se confondent pas', () => {
  const r = fichier('Matricule;Contrat;Mois;Brut;Réduction en paie\nA · B;C;1;2200;538,56\nA;B · C;2;6000;0', { ...o, debutConfirme: true });
  assert.equal(r.resultats.length, 2);
  assert.equal(r.aReprendre, 0);
});

/* Contre-vérification Codex, tour 3. */
test('fichier : texte après un guillemet fermant, refus', () => {
  assert.ok(S.lireTableau(S.lireTexte('Matricule;Rémunération brute;Réduction en paie\nA;"2200"0;0')).erreur);
  assert.equal(S.lireTableau(S.lireTexte('Matricule;Rémunération brute;Réduction en paie\nA;"2200" ;0')).erreur, undefined);
});
test('classeur : matricule au format de nombre particulier, refus', () => {
  const rangs = [['Matricule', 'Brut'], [1, 2200]];
  rangs.formats = { 0: true };
  assert.ok(S.lireTableau(rangs).erreur);
  rangs.formats = { 1: true };
  assert.equal(S.lireTableau(rangs).erreur, undefined);
});

test('fichier : « h / semaine » est lu comme la durée hebdomadaire', () => {
  const t = S.lireTableau([['Matricule', 'Brut hors PPV', 'h / semaine', 'Réduction en paie'], ['A01', 1500, 28, 597.15]]);
  assert.ok(!t.erreur);
  assert.strictEqual(S.controlerFichier(t, o).resultats[0].droit, 556.5);
});

test('fichier : une colonne non reconnue qui peut changer le calcul bloque le contrôle', () => {
  for (const titre of ['Temps de travail', 'Retenue absence', 'Mois complet', 'Quotité', 'H travaillées']) {
    const t = S.lireTableau([['Matricule', 'Rémunération brute', titre], ['A01', 2200, 1]]);
    assert.match(t.erreur || '', /non reconnue|Deux colonnes/, titre);
  }
  assert.ok(!S.lireTableau([['Matricule', 'Nom', 'Prénom', 'Service', 'Rémunération brute (€)'], ['A01', 'X', 'Y', 'paie', 2200]]).erreur);
});

test('conducteur avec coupures rémunérées : hors périmètre', () => {
  assert.ok(R.SITUATIONS_HORS_PERIMETRE.coupure_conducteur);
});

test('fichier : aucun titre voisin n’est deviné', () => {
  for (const titre of ['Taux de temps partiel (%)', 'Retraite complémentaire patronale', 'Durée mensuelle', 'Taux horaire', 'Commentaire', 'Heures', 'Cotisations patronales', 'Brut abattu', 'Date de sortie']) {
    const t = S.lireTableau([['Matricule', 'Brut hors PPV', titre, 'Réduction en paie'], ['A01', 1500, 80, 597.15]]);
    assert.match(t.erreur || '', /non reconnue/, titre);
  }
});
test('fichier : une colonne sans titre qui porte des données bloque le contrôle', () => {
  assert.ok(S.lireTableau([['Matricule', 'Brut', ''], ['A01', 2200, 28]]).erreur);
  assert.ok(!S.lireTableau([['Matricule', 'Brut', ''], ['A01', 2200, '']]).erreur);
});
test('fichier : le modèle téléchargeable est reconnu en entier', () => {
  const titres = 'Matricule;Contrat;Mois;Heures hebdo;Heures sup;Rémunération brute hors PPV;PPV;Rémunération sans absence;Rémunération due;Réduction en paie';
  const t = S.lireTableau(S.lireTexte(titres + '\nA;1;1;35;0;2200;;;;538,56'));
  assert.ok(!t.erreur);
  assert.equal(Object.keys(t.carte).length, 8 + 2);
  assert.equal(t.ignorees.length, 0);
});

test('année : un mois à 0 € ne garde pas de SMIC par les heures ou le salaire dû', () => {
  const zero = { remuneration: 0, remuDue: 0, remuTheorique: 2200 };
  assert.equal(S.calculerAnnee([plein(2200), zero], o).etat, 'calcule');
  assert.equal(S.calculerAnnee([plein(2200), { ...zero, heuresSup: 17.33 }], o).etat, 'incomplet');
  assert.equal(S.calculerAnnee([plein(2200), { remuneration: 0, remuDue: 500, remuTheorique: 2200 }], o).etat, 'incomplet');
});

test('fichier : une colonne sans titre au-delà du dernier titre est vue, même avec des cellules absentes', () => {
  assert.match(S.lireTableau([['Matricule', 'Brut hors PPV', 'Réduction en paie'], ['A01', 1500, 597.15, 28]]).erreur || '', /sans titre/);
  const trou = ['Matricule', 'Brut hors PPV']; trou[3] = 'Réduction en paie';
  assert.match(S.lireTableau([trou, ['A01', 1500, 28, 597.15]]).erreur || '', /sans titre/);
});

/* Contrôle du 29 décembre 2026 : import multi-sociétés et durée hebdomadaire vide. */
test('fichier : deux sociétés avec le même matricule ne sont pas fusionnées', () => {
  const t = S.lireTableau(S.lireTexte('Société;Matricule;Mois;Rémunération brute hors PPV\nA;01;janvier;2000\nB;01;janvier;5000\n'));
  assert.equal(t.erreur, undefined);
  const s = S.controlerFichier(t, { fnal: 'fnal010' });
  assert.equal(s.total, 2);
  assert.ok([...s.resultats].every(r => r.etat === 'calcule' && r.mois === 1));
  assert.deepEqual([...s.resultats].map(r => r.droit).sort(), [109, 629.4]);
});

test('fichier : une durée hebdomadaire vide n\'est pas comptée 35 heures', () => {
  const t = S.lireTableau(S.lireTexte('Matricule;Heures hebdo;Rémunération brute hors PPV\n01;;2000\n02;35;2000\n'));
  const s = S.controlerFichier(t, { fnal: 'fnal010' });
  const r1 = [...s.resultats].find(r => r.identifiant === '01'), r2 = [...s.resultats].find(r => r.identifiant === '02');
  assert.equal(r1.etat, 'incomplet');
  assert.match(r1.detail, /Durée hebdomadaire vide/);
  assert.equal(r2.etat, 'calcule');
});

test('fichier : un forfait jours sans durée hebdomadaire reste calculé', () => {
  const t = S.lireTableau(S.lireTexte('Matricule;Heures hebdo;Forfait jours;Rémunération brute hors PPV\n01;;218;3000\n'));
  const s = S.controlerFichier(t, { fnal: 'fnal010' });
  assert.equal([...s.resultats][0].etat, 'calcule');
});

test('fichier : les matricules 01 et 1 sont admis dans deux sociétés différentes', () => {
  const t = S.lireTableau(S.lireTexte('Société;Matricule;Rémunération brute hors PPV\nA;01;2000\nB;1;2000\n'));
  assert.equal(t.erreur, undefined);
});

test('fichier : une société vide est refusée quand la colonne existe', () => {
  const t = S.lireTableau(S.lireTexte('Société;Matricule;Mois;Rémunération brute hors PPV\nA;01;janvier;2000\n;01;février;5000\n'));
  assert.match(t.erreur, /société vide/);
});

test('fichier : un forfait jours à zéro ne dispense pas de la durée hebdomadaire', () => {
  const t = S.lireTableau(S.lireTexte('Matricule;Heures hebdo;Forfait jours;Rémunération brute hors PPV\n01;;0;2000\n'));
  assert.equal([...S.controlerFichier(t, { fnal: 'fnal010' }).resultats][0].etat, 'incomplet');
});

/* ---------- 30 décembre 2026 : contrats incomplets, décomptes, export, invitation ---------- */
const lire = nom => require('node:fs').readFileSync(require('node:path').join(__dirname, 'donnees-rgdu', nom), 'utf8');
const entree = { ...o, debutConfirme: true };
const EN_TETE = 'Matricule;Contrat;Mois;Rémunération brute;Réduction en paie\n';
const A01 = (c1, c2) => `A01;${c1};8;2000;629,40\nA01;${c1};9;2000;629,40\nA01;${c2};10;3000;299,70\nA01;${c2};11;3000;299,70\n`;
const compter = r => [r.salaries, r.compares, r.aCompleter, r.aReprendre, r.aVerser];
const colonnes = r => S.csv(r).replace(/^\ufeff/, '').trim().split('\r\n').map(l => l.split(';'));

function verifierA(r) {
  assert.deepEqual(compter(r), [2, 1, 1, 139.2, 0]);
  const a = r.resultats.find(x => x.salarie === 'A01');
  assert.equal(a.statut, 'contrat_a_confirmer');
  assert.equal(a.paieImportee, 1858.2);
  assert.equal(a.droit, undefined);
  assert.equal(a.ecart, null);
  assert.equal(a.sens, undefined);
  assert.equal(a.inclus, false);
  assert.deepEqual([...a.moisACompleter], ['Octobre', 'Novembre']);
  assert.deepEqual([...a.lignesACompleter], [4, 5]);
  assert.equal(a.detail, 'Le numéro de contrat manque en octobre et novembre, lignes 4 et 5.');
  assert.equal(r.partiel, true);
  assert.equal(r.concordants, 0);
}
function verifierB(r) {
  assert.deepEqual(compter(r), [2, 2, 0, 278.4, 0]);
  for (const x of r.resultats) assert.deepEqual([x.paie, x.droit, x.ecart], [1858.2, 1719, 139.2]);
}
function verifierC(r) {
  assert.deepEqual(compter(r), [2, 3, 0, 139.2, 0]);
  const a = r.resultats.filter(x => x.salarie === 'A01');
  assert.deepEqual([...a].map(x => [x.contrat, x.paie, x.droit, x.ecart]), [['1', 1258.8, 1258.8, 0], ['2', 599.4, 599.4, 0]]);
}
test('scénarios A, B, C, puis A de nouveau', () => {
  const [a, b, c] = ['01-Contrats-incomplets.csv', '02-Meme-contrat.csv', '03-Contrats-distincts.csv'].map(lire);
  verifierA(fichier(a, entree)); verifierB(fichier(b, entree)); verifierC(fichier(c, entree)); verifierA(fichier(a, entree));
});
test('scénario A : même résultat depuis un classeur (cellules numériques)', () => {
  const rangs = S.lireTexte(lire('01-Contrats-incomplets.csv')).map((l, i) => i ? l.map((x, k) => k && x !== '' ? parseFloat(x.replace(',', '.')) : x || undefined) : l);
  verifierA(S.controlerFichier(S.lireTableau(rangs), entree));
});
test('scénario A : export, recalcul et écart vides, montants en paie gardés, titres anciens inchangés', () => {
  const l = colonnes(fichier(lire('01-Contrats-incomplets.csv'), entree));
  assert.deepEqual(l[0].slice(0, 8), ['Matricule', 'Mois contrôlés', 'Rémunération', 'Réduction recalculée avant plafond des cotisations dues', 'Réduction en paie', 'Écart (paie moins recalcul)', 'Lecture', 'Détail']);
  const a = l.find(x => x[0] === 'A01'), b = l.find(x => x[0] === 'B02 · 1');
  assert.deepEqual([a[1], a[3], a[4], a[5], a[6], a[8], a[10], a[11], a[12], a[13]], ['', '', '1858,2', '', 'Contrat à confirmer', '', 'Contrat à confirmer', 'Octobre, Novembre', '4, 5', 'Non']);
  assert.deepEqual([b[3], b[4], b[5], b[13]], ['1719', '1858,2', '139,2', 'Oui']);
  assert.match(b[7], /La réduction en paie dépasse le recalcul de 139,20\u00a0€\./);
});
test('ordre inversé, espaces seuls et ligne vide : mêmes conclusions, numéros de la source', () => {
  const l = (EN_TETE + A01('1', '   ')).trim().split('\n');
  const r = fichier([l[0], '', ...l.slice(1).reverse()].join('\n'), entree);
  assert.equal(r.resultats[0].statut, 'contrat_a_confirmer');
  assert.deepEqual([...r.resultats[0].moisACompleter], ['Octobre', 'Novembre']);
  assert.deepEqual([...r.resultats[0].lignesACompleter], [3, 4]);
});
test('fichier entièrement en attente : aucun total, invitation sur le contrat', () => {
  const r = fichier(EN_TETE + A01('1', ''), entree);
  assert.deepEqual(compter(r), [1, 0, 1, 0, 0]);
  assert.equal(S.invitation({ ecart: r.enEcart > 0, contrat: r.contratsAConfirmer > 0, concorde: r.compares > 0 && !r.partiel }).code, 'contrat');
});
test('aucun numéro sur plusieurs mois : hors des totaux sans confirmation, comparé avec', () => {
  const t = 'Matricule;Mois;Brut;Réduction en paie\nA;8;2000;629,40\nA;9;2000;629,40\nA;10;3000;299,70\nA;11;3000;299,70';
  const sans = fichier(t, entree);
  assert.deepEqual([sans.resultats[0].statut, sans.resultats[0].paieImportee, sans.resultats[0].droit, sans.compares], ['contrat_unique', 1858.2, undefined, 0]);
  const avec = fichier(t, { ...entree, contratUniqueConfirme: true });
  assert.deepEqual([avec.resultats[0].droit, avec.aReprendre, avec.aCompleter], [1719, 139.2, 0]);
  assert.equal(fichier(t, entree).compares, 0);
});
test('la confirmation d\'un contrat unique ne lève pas une saisie partielle', () => {
  verifierA(fichier(lire('01-Contrats-incomplets.csv'), { ...entree, contratUniqueConfirme: true }));
});
test('une ligne isolée sans numéro est comparée sans confirmation', () => {
  const r = fichier('Matricule;Mois;Brut;Réduction en paie\nA;1;2000;629,40', o);
  assert.deepEqual([r.compares, r.concordants, r.aCompleter], [1, 1, 0]);
});
test('sans colonne « Mois » : comportement inchangé', () => {
  const r = fichier('Matricule;Contrat;Brut;Réduction en paie\nA;1;2000;629,40\nA;;3000;299,70', o);
  assert.deepEqual([r.salaries, r.compares, r.aCompleter], [1, 2, 0]);
});
test('sans numéro : un doublon ou un mois manquant est signalé avant toute confirmation', () => {
  for (const c of [false, true]) {
    assert.match(fichier('Matricule;Mois;Brut;Réduction en paie\nA;1;2000;1\nA;1;2000;1', { ...o, contratUniqueConfirme: c }).resultats[0].detail, /deux lignes pour le même mois/);
    assert.match(fichier('Matricule;Mois;Brut;Réduction en paie\nA;1;2000;1\nA;3;2000;1', { ...o, contratUniqueConfirme: c }).resultats[0].detail, /Mois manquant/);
  }
});
test('« 0 » est un numéro, les zéros initiaux sont gardés', () => {
  const r = fichier(EN_TETE + A01('0', '0').replaceAll('A01', '007'), entree);
  assert.deepEqual([r.resultats[0].identifiant, r.resultats[0].statut, r.aReprendre], ['007 · 0', 'calcule', 139.2]);
});
test('« 1 » et « 01 » pour un même salarié : ni fusion ni séparation, à confirmer', () => {
  const r = fichier(EN_TETE + A01('1', '01'), entree);
  assert.deepEqual([r.resultats[0].statut, r.compares], ['contrat_a_confirmer', 0]);
  assert.match(r.resultats[0].detail, /« 1 » et « 01 »/);
  assert.equal(fichier(EN_TETE + A01('1', '10'), entree).compares, 2);
});
test('deux sociétés : la saisie partielle de l\'une ne suspend pas l\'autre', () => {
  const r = fichier('Société;Matricule;Contrat;Mois;Brut;Réduction en paie\nX;A;1;1;2000;629,40\nX;A;;2;2000;629,40\nY;A;1;1;2000;629,40', o);
  assert.deepEqual([r.salaries, r.compares, r.aCompleter], [2, 1, 1]);
});
test('réduction absente : non comparée, jamais lue comme zéro', () => {
  const r = fichier(EN_TETE + 'A;1;1;2000;629,40\nA;1;2;2000;', o);
  assert.deepEqual([r.resultats[0].statut, r.resultats[0].ecart, r.compares, r.aCompleter], ['paie_absente', null, 0, 1]);
  const s = fichier(EN_TETE + 'A;1;1;2000;629,40\nA;;2;2000;', o);
  assert.equal(s.resultats[0].paie, null);
});
test('deux écarts opposés ne se compensent pas, y compris chez un même salarié', () => {
  const r = fichier(EN_TETE + 'A;1;1;2000;729,40\nA;2;1;2000;529,40', o);
  assert.deepEqual(compter(r), [1, 2, 0, 100, 100]);
  assert.equal(S.sensEnClair(-100), 'La réduction en paie est inférieure de 100,00\u00a0€ au recalcul avant plafond.');
});
test('export : la somme des lignes incluses redonne les totaux', () => {
  const r = fichier(EN_TETE + 'A;1;1;2000;729,40\nB;1;1;2000;529,40\nC;1;1;2000;629,41\nD;1;1;1830;360,88\nE;1;1;2000;629,40\nE;;2;2000;629,40', o);
  const inclus = colonnes(r).slice(1).filter(l => l[13] === 'Oui').map(l => parseFloat(l[5].replace(',', '.')));
  const somme = f => Math.round(inclus.filter(f).reduce((x, y) => x + y, 0) * 100) / 100;
  assert.deepEqual([somme(x => x > 0), somme(x => x < 0)], [r.aReprendre, -r.aVerser]);
});
test('hors périmètre et données à compléter : compteurs distincts', () => {
  const r = fichier('Matricule;Contrat;Mois;Brut;Brut avant abattement;Réduction en paie\nA;1;1;2000;2200;629,40\nB;1;1;;;1', o);
  assert.deepEqual([r.salaries, r.horsPerimetre, r.aCompleter, r.compares], [2, 1, 1, 0]);
});
test('invitation : une seule, jamais « concordent » sur un dossier partiel', () => {
  assert.equal(S.invitation({ ecart: true, partiel: true, contrat: true }).code, 'ecart');
  assert.match(S.invitation({ ecart: true, partiel: true }).texte, /total est partiel/);
  assert.equal(S.invitation({ donnees: true, contrat: false }).code, 'donnees');
  assert.equal(S.invitation({ concorde: true }).code, 'aucun');
  assert.equal(S.invitation({}), null);
});
test('export : un numéro de contrat ne devient pas une formule', () => {
  const r = fichier(EN_TETE + 'A;=1+1;1;2000;629,40', o);
  assert.equal(colonnes(r)[1][8], "'=1+1");
});

/* ---------- Contre-exemples de la revue indépendante du 30/12/2026 ---------- */
test('un même contrat sous deux établissements n\'est jamais comparé en silence', () => {
  const t = 'Établissement;Matricule;Contrat;Mois;Brut;Réduction en paie\nX;A;1;1;2000;629,40\n';
  const r = fichier(t + 'Y;A;1;2;3000;299,70', o);
  assert.deepEqual([r.compares, r.aCompleter, r.aReprendre, r.aVerser], [0, 1, 0, 0]);
  assert.match(r.resultats[0].detail, /Plusieurs établissements pour ce matricule, « X » et « Y »/);
  assert.equal(r.resultats[0].paieImportee, 929.1);
  assert.equal(fichier(t + 'X;A;1;2;2000;629,40', o).concordants, 1);
  assert.equal(fichier(t + 'Y;A;2;2;3000;299,70', entree).compares, 2);
});
test('autre base mensuelle : ni incluse, ni total présenté comme complet', () => {
  const r = fichier('Matricule;Contrat;Mois;Brut;Réduction en paie\nA;1;1;1830;721,75\nA;1;2;1830;721,75', o);
  assert.deepEqual([r.autreBase, r.inclus, r.partiel, r.concordants], [1, 0, true, 0]);
});
test('dossier suspendu : les montants connus restent, tous les manques sont dits', () => {
  const r = fichier('Matricule;Contrat;Mois;Brut;Réduction en paie\nA;1;1;2000;629,40\nA;;2;2000;', o), x = r.resultats[0];
  assert.deepEqual([x.paieImportee, x.remunerationImportee, x.importPartiel, x.ecart], [629.4, 4000, true, null]);
  assert.match(x.detail, /numéro de contrat manque en février, ligne 3\. Réduction en paie absente ou illisible, ligne 3\./);
  const l = colonnes(r)[1];
  assert.deepEqual([l[2], l[3], l[4], l[5]], ['4000', '', '629,4', '']);
  assert.match(l[7], /Montants importés partiels/);
  const m = fichier('Matricule;Contrat;Mois;Brut;Réduction en paie\nA;1;1;2000;629,40\nA;1;3;2000;629,40', o);
  assert.deepEqual([m.compares, m.resultats[0].paieImportee], [0, 1258.8]);
});
test('réduction absente sans colonne « Mois » : le motif et la ligne sont donnés', () => {
  assert.equal(fichier('Matricule;Brut;Réduction en paie\nA;2000;', o).resultats[0].detail, 'Réduction en paie absente ou illisible, ligne 2.');
});
test('un fichier de titres seuls est refusé', () => {
  assert.match(S.lireTableau(S.lireTexte('Matricule;Contrat;Mois;Brut;Réduction en paie\n')).erreur, /que les titres/);
});
test('un retour à la ligne entre guillemets ne décale pas les numéros de ligne', () => {
  for (const nl of ['\n', '\r\n', '\r']) {
    const r = fichier(['Matricule;Nom;Contrat;Mois;Brut;Réduction en paie', 'A;"Du', 'pont";1;1;2000;629,40', 'A;Dupont;;2;2000;629,40'].join(nl), o);
    assert.deepEqual([...r.resultats[0].lignesACompleter], [4]);
  }
});
test('« 1 » et « 01 » : la sortie est expliquée pour deux contrats réellement distincts', () => {
  assert.match(fichier('Matricule;Contrat;Mois;Brut;Réduction en paie\nA;1;1;2000;629,40\nA;01;2;2000;629,40', o).resultats[0].detail, /par exemple « Contrat 1 » et « Contrat 2 »/);
});
test('établissement vide sur une partie des lignes : jamais concordant', () => {
  const r = fichier('Établissement;Matricule;Contrat;Mois;Brut;Réduction en paie\nX;A;1;1;2000;629,40\n;A;1;2;3000;230,10', o);
  assert.deepEqual([r.compares, r.concordants], [0, 0]);
  assert.match(r.resultats[0].detail, /Établissement vide, ligne 3/);
});
test('établissement ou société au format de nombre particulier : refus', () => {
  for (const titre of ['Établissement', 'Société']) {
    const rangs = [[titre, 'Matricule', 'Brut'], [1, 'A', 2000]]; rangs.formats = { 0: true };
    assert.match(S.lireTableau(rangs).erreur, /format de nombre particulier/);
  }
});
test('les noms proposés ne sont jamais déjà pris par le salarié', () => {
  const r = fichier('Matricule;Contrat;Mois;Brut;Réduction en paie\nE;contrat 1;1;2000;629,40\nE;1;2;3000;299,70\nE;01;3;3000;299,70', o);
  assert.match(r.resultats[0].detail, /« Contrat 2 » et « Contrat 3 »/);
});
test('dossier suspendu : PPV illisible et durée vide sont signalées', () => {
  const x = fichier('Matricule;Contrat;Mois;Heures hebdo;Brut;PPV;Réduction en paie\nA;1;1;35;2000;abc;629,40\nA;;2;;2000;;629,40', o).resultats[0];
  assert.equal(x.importPartiel, true);
  assert.match(x.detail, /Durée hebdomadaire vide, ligne 3\. PPV illisible, ligne 2\./);
});
test('doublons nombreux : temps de contrôle proportionnel', () => {
  let t = 'Matricule;Brut;Réduction en paie\n';
  for (let i = 0; i < 9000; i++) t += `S${i};2000;1\nS${i};2000;1\n`;
  const T = S.lireTableau(S.lireTexte(t)), d = Date.now();
  assert.equal(S.controlerFichier(T, o).aCompleter, 9000);
  assert.ok(Date.now() - d < 2000);
});
test('erreur de colonnes après un champ sur deux lignes : ligne physique', () => {
  assert.match(S.lireTexte('Matricule;Nom;Brut\nA;"Du\npont";2000\nB;2000').erreur, /^Ligne 4 :/);
});
test('plusieurs mois identifiés par un nom : refus, deux homonymes seraient mélangés', () => {
  for (const t of ['Nom;Prénom;Contrat;Mois;Brut', 'Nom;Contrat;Mois;Brut', 'Salarié;Prénom;Contrat;Mois;Brut']) {
    assert.match(S.lireTableau(S.lireTexte(t + '\n' + t.split(';').map((c, i, l) => i === l.length - 1 ? '2000' : i === l.length - 2 ? '1' : 'x').join(';'))).erreur, /un nom ne suffit pas/);
  }
  assert.equal(S.lireTableau(S.lireTexte('Matricule;Nom;Prénom;Mois;Brut\nA;Martin;Alice;1;2000')).erreur, undefined);
  assert.equal(S.lireTableau(S.lireTexte('Nom;Prénom;Brut\nMartin;Alice;2000')).erreur, undefined);
});
test('une erreur de tableur ne devient jamais un matricule ni un contrat', () => {
  for (const e of ['#N/A', '#REF!', '#VALEUR!']) {
    assert.match(S.lireTableau(S.lireTexte('Matricule;Contrat;Mois;Brut\nA;' + e + ';1;2000')).erreur, /^Ligne 2 : la cellule « Contrat »/);
    assert.match(S.lireTableau(S.lireTexte('Matricule;Mois;Brut\n' + e + ';1;2000')).erreur, /erreur de tableur/);
  }
});
test('« Salarié » avec un nom sur plusieurs mois : refus, avec un code : accepté', () => {
  assert.match(S.lireTableau(S.lireTexte('Salarié;Service;Contrat;Mois;Brut\nMartin;A;1;1;2000\nMartin;B;1;2;3000')).erreur, /un nom ne suffit pas/);
  assert.equal(S.lireTableau(S.lireTexte('Salarié;Contrat;Mois;Brut\nS01;1;1;2000')).erreur, undefined);
});
test('erreur Excel de tout type refusée, texte voisin accepté', () => {
  const rangs = [['Matricule', 'Contrat', 'Mois', 'Brut'], ['A', '#NOUVELLE!', 1, 2000]]; rangs[1].erreurs = { 1: true };
  assert.match(S.lireTableau(rangs).erreur, /erreur de tableur/);
  assert.equal(S.lireTableau(S.lireTexte('Matricule;Contrat;Mois;Brut\nA;#N/A-42;1;2000')).erreur, undefined);
});

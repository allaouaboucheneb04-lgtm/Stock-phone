# Audit d'exécution — Stock Phone V2
29 décembre 2026 — périmètre stock-phone-v2, référence 036bd84b1571c6c615e01cefaedbe2c2a85805ea.
Document de preuve et de réemploi; le backlog unique reste EXECUTION_PLAN.md.

## Inventaire de l'existant
| Lot | Réemploi constaté | Écart / état |
|---|---|---|
| 00 | 001–016, 53 tables privées RLS forcée, 0 accès direct anon/authenticated; tests historiques présents | Partiel : restauration et base vide dédiée non vérifiées |
| 01 | accounts/memberships/store_permissions, invitations, acteur vérifié, API/RLS | 017 ajoute profil, inscription privée, filtrage de données et contrôle des replays; approbation admin, délégations, Auth Google/MFA/récupération à compléter |
| 02 | PWA, vues et CSS | Tokens et composants regroupés, thèmes/densité, navigation et scan global; traduction intégrale et accessibilité élargie à compléter |
| 03 | command_results, approvals, audit, draft vault | Journal chiffré d'identifiants persistants et contrôle de relecture; centre d'action, push, différences et conflits complets à faire |
| 04 | inventory, products, serial/quantity tracking, scanner local, stock alerts, recherche | Double IMEI, pays commercial explicite, diagnostics et prix à compléter |
| 05 | ledger, wallets, coûts, taux moyens, allocations, dettes, avances, contrats | C01–C04/C06 restent à vérifier et modifier selon nouvelle spécification, ne pas remplacer les calculs déjà testés à l'aveugle |
| 06 | import facture PDF local, QR et reçu imprimable | Document original mixte, accès/export filtré, formats et API IMEI à compléter |
| 07 | lot, achats, réception partielle, transport, import, fournisseur | Commande/facture unifiée, panier et réception physique par ligne à compléter |
| 08 | ventes, paiements, échéancier, clients, réservations, acomptes | C08, facture multi-lignes et allocation mixte à développer |
| 09 | pertes, incident, correction montant, retour fournisseur, transfert partenariat, clôture | C05/C07 et clôtures déficitaires/réouverture selon nouvelles règles |
| 10 | lecture rapports et tableaux de bord, registre finance | Dictionnaire d'indicateurs, agrégats/BI/filtres et isolation de facture mixte à compléter |
| 11 | PWA, script backup, index, cron, pagination existante partielle | C15, tests de charge, isolation et restauration démontrée, pipeline de déploiement |
| 12 | Copie historique réelle déjà présente dans Supabase | Rapprochement et bascule non autorisés; aucune donnée réelle écrite par cette intervention |

## Preuves de recette
- Supabase PostgreSQL : 37/37 scénarios de business_phase2_regression.sql sur le schéma 001–016; ROLLBACK.
- Migration 017 : exécutée uniquement à l'intérieur d'une transaction de test; trois scénarios access_workflow.sql (inscription privée/profil sans élévation; relecture après révocation, confidentialité attributs, noyau interne non accessible; invitation partenaire avec email correspondant). ROLLBACK effectué.
- 37/37 scénarios historiques également reproduits avec 017 dans la transaction annulée. Les fixtures de cette suite activent temporairement l'inscription publique uniquement dans la transaction de test.
- Chromium réel : ui_smoke.cjs, local_tools.cjs PASS. 390px, 9 pages, parcours d'opération et profil/thème, RTL, QR généré/décodé, PDF synthétique, coffre chiffré, réutilisation d'UUID sur nouvelle instance de coffre; réseau Supabase simulé pour les tests d'interface.
- CSS : fichiers source dans app/styles, style.css généré par ops/build-css.mjs. Une modification commune ne demande plus de recopier chaque page.

## Limites et portes de sécurité
- Pas de DDL persistant ni de publication UI vers un environnement en service. La nouvelle PWA dépend de 017, appliquer ensemble uniquement en recette isolée lorsque la restauration a été vérifiée.
- Supabase Auth réel, OAuth, MFA, caméra iPhone, push, accessibilité sur toutes tailles et montée en charge non testés. Politique de 15 caractères sur nouvelle inscription seulement côté formulaire à ce stade, pas une politique Auth serveur.
- L'approbation propriétaire n'a pas encore d'interface superadmin ni de procédure support consentie; aucune identité réelle ou approbation fictive persistée.
- Les scénarios SQL simulent des claims vérifiés, ils ne prouvent pas la configuration du fournisseur d'identité.
- Journal local chiffré et Web Locks si disponible : ne garantit pas la synchronisation entre appareils. Les erreurs métier définitives doivent encore être gérées dans le centre de rapprochement des requêtes.
- Pas de numéro de progression artificiel : le master comporte 255 décisions; les critères ne sont pas tous terminés. Les états partiels sont conservés dans EXECUTION_PLAN.md.


## Nouvelle recette locale — migrations 018–019
- Laboratoire reproductible : `cd v2/tests/lab && npm ci && npm test`; PostgreSQL 17.12 natif jetable, authentification synthétique, 001–015 et 017–019 installées dans une base vide. 016 (extension pg_cron) non installée localement ; fonction du job couverte par la régression.
- 48 scénarios SQL distincts réussis (37 historiques, 3 accès, 4 ventes sans client, 4 destination). Contrôles différés forcés dans les tests. La sauvegarde froide et restauration du cluster ont préservé deux reçus fictifs et leurs 2000 unités mineures; les 48 tests ont réussi de nouveau.
- C08 : un marqueur technique « Vente comptant — sans client » par entreprise conserve le FK historique sans inventer une personne. La caisse, le stock et l'historique utilisent le moteur existant; vente anonyme à crédit, échéancier, réservation au marqueur et correction créant un crédit sont interdits. Une réservation sans acompte reste nominative. Le marqueur peut apparaître dans la liste des clients : une identification réelle est obligatoire pour le crédit.
- C09 : pays commercial conservé dans la ligne de stock ; vérifié à la réception, au déplacement et lors de l'insertion d'une vente. Si le magasin de destination n'est pas déterminable par une seule nation, le pays doit être indiqué à l'achat/import. Les anciens articles sont rapprochés par magasin connu ou pays unique de l'entreprise, sinon laissés indéterminés et vente bloquée. La vue stock affiche le pays autorisé, mais pas encore tous les filtres séparés ni le workflow de rectification historique. Aucun rapprochement de données réelles effectué.
- Aucun nouveau service facturé, aucun changement du schéma Supabase existant. Le laboratoire ne prouve pas la restauration Supabase hébergée, ni Google/MFA réels. Les migrations 017–019 et la PWA doivent être intégrées ensemble en recette après sauvegarde vérifiée.

- Chromium réel, API simulée : ui_smoke.cjs et local_tools.cjs PASS, dont refus crédit anonyme et envoi vente comptant sans client, destination DZ des lignes importées, 9 pages et RTL.


## Recette migrations 020–021 — identité et historique de change
- C10 : paire d'IMEI portée par l'UUID de l'article, IMEI2 distinct et facultatif pour quantité 1 sérialisée. Contrainte d'unicité des deux slots dans l'espace entreprise et dans chaque partenariat actif (aucune interrogation globale des entreprises indépendantes). Registre privé RLS forcée; collision générique, sans identifiant du propriétaire ou du partenariat. Articles vendus/retournés conservés dans l'historique, alias réutilisables par un nouvel achat. L'IMEI2 n'est plus une propriété du catalogue.
- Recherche par IMEI1, IMEI2, série, UUID ou nom avec pagination 50; autorisation et masquage coût des employés conservés; l'alias est exposé seulement aux lignes autorisées. Réception, transfert interpartenariat et remplacement fournisseur conservent la paire ou l'historique du remplacement. Le scan réception reconnaît les deux IMEI dans les articles chargés; réception par scan au-delà de la page et caméra iPhone réelle restent à tester/développer (C11).
- Migration d'un IMEI2 historique testé avec fixture pré-020. Toute donnée invalide ou collision lors d'un backfill doit faire échouer la migration en entier; la copie Supabase réelle n'a pas été vérifiée pour ces conflits. L'unicité n'est pas globale entre entreprises indépendantes, y compris deux entreprises sans partenariat commun appartenant au même compte.
- C01 partiel : journal des transferts confirmés avec taux réel, destination et montants, moyenne historique pondérée des transferts de récupération et réserve actuelle (une seule requête paginée). Exemple (5 000×173 + 3 000×175 + 2 000×190) / 10 000 = 177 DA/CAD. Les transferts hors récupération sont visibles mais exclus du calcul. Test après clôture : historique 182, réserve 185, taux du lot clôturé inchangé 177,5. L'historique n'est pas une allocation de provenance des fonds et ne déclenche aucune écriture. FIFO et réinvestissement avant fin commerciale restent à traiter avec C01–C04/C06.
- 57 scénarios SQL PASS sur base locale et après restauration froide, 37 historiques enrichis + 3 accès + 4 comptant + 4 destination + 6 IMEI + 3 change. Chromium réel, API simulée : ui_smoke.cjs et local_tools.cjs PASS, recherche IMEI2, import paire, remplacement, affichage 177/185, 9 pages FR/RTL. Aucun déploiement Supabase ni Firebase. Pas de preuve des données réelles, Auth hébergée, caméra iPhone, tests de charge ou concurrence multi-connexions.


## Recette migration 022 — FIFO isolé (C02, C03 partiel)

- Journal privé immuable des allocations réelles par transfert, reçu, vente et lot; montants CAD/DZD conservés au centime, priorité stable même après couverture du coût CAD.
- Prévisualisation et rapport paginé des lots réservés aux propriétaires. Aucune activation par client; activation DBA uniquement sur partenariat actif neuf sans lot, vente, transfert ni demande financière. Pas de backfill automatique.
- 8 nouveaux scénarios PASS : prévisualisation, priorité/arrondi, immutabilité, couverture CAD avec stock restant, rejet atomique si encaissements insuffisants, confidentialité, mode historique inchangé, blocage d'un transfert de bénéfice par l'ancien moteur. 65 au total, réexécutés après restauration froide des reçus synthétiques.
- Limites : mode testé en rollback; restauration des écritures FIFO persistantes et concurrence multi-session non testées. Le test local simule Auth et n'installe pas pg_cron. Reçus DZD ligne unique sur lots à coûts CAD seulement; pas de calcul de droits définitifs, provenance réinvestissement, fermeture déficitaire, compensation ou lignes multiples. Aucune activation ni migration réelle.


## Recette migration 023 — clôture FIFO isolée (C03/C04 partiels)

- Calcul depuis les encaissements uniques, coûts nets d'achat, transport et charges directement affectées ; taux pondéré propre au lot par montants effectivement alloués. Coûts récupérés avant la dernière vente, distincts du stock et de la disponibilité des bénéfices.
- Clôture après règlement des ventes (ou radiation confirmée), financement, stock et acomptes. Déficit possible même si le CAD n'est pas intégralement récupéré; pas de taux fictif en l'absence de transfert CAD. Dépenses générales séparées, pas de double déduction. Si déficit avec récupération CAD incomplète, recettes encore non affectées au-delà des charges DZD bloquent la clôture.
- Instantané identifié par empreinte SHA-256 côté serveur; demande obsolète refusée, confirmation selon contrat. Résultats par article/lot et parts positives ou négatives exactes, historique immuable. Retrait, avance, réinvestissement et compensation restent indisponibles en mode FIFO.
- 8 scénarios nouveaux PASS, 73 SQL au total ; deux exécutions, dont après restauration froide de sept encaissements fictifs et trois clôtures avec preuves identiques. Mode FIFO privé, aucun accès réel à Supabase, Firebase ou données migrées.
- Chromium réel, viewport mobile, API simulée : état FIFO récupéré avec stock restant, clôture masquée, puis autorisée avec requête correcte, aucune requête de lecture additionnelle, ancien affichage/avance préservés ; ui_smoke et local_tools PASS.
- Limites : C01 provenance et taux de repli, C03 droits et réinvestissement, C05 compensations, C06 allocations multi-lignes, test concurrence multi-session, Auth/pg_cron réels et activation restent à terminer. L'ancien moteur reste inchangé pour les partenariats existants.


## 024 — mise en service progressive
- Sauvegarde logique privée, rapprochement par article/vente et intégralité des identifiants d'événements importés ; aucune donnée source dans GitHub. Mise à jour du schéma hébergé, sans réimporter les écritures financières.
- Trois tests supplémentaires de revendication de propriété : mauvais courriel refusé, code correct sur identité vérifiée, replay et révocation; 76 au total avant/après restauration locale. Contrat historique non approuvé automatiquement, FIFO non activé pour données anciennes. Inscription Auth avec email confirmé nécessaire; livraison d'email réel non testée. Auth Google et protection des mots de passe compromis restent à configurer.

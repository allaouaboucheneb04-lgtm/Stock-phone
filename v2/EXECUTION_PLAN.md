# Stock Phone V2 — Checklist d'exécution optimisée (unique)

**29 décembre 2026 — branche `stock-phone-v2` — production Firebase/V1 et `main` protégées.**

## 1. Ce que ce document remplace (et ce qu'il ne remplace pas)

Cette checklist est le **seul ordre de développement et de validation**. Les 240 décisions de conception (16 modules × 15) et les 15 corrections métier C01–C15 sont conservées dans [MASTER_CHECKLIST.md (référence intégrale, figée au commit 4924677)](https://github.com/allaouaboucheneb04-lgtm/Stock-phone/blob/4924677fcab0729f026755380cbf7f4ba6ee828f/v2/MASTER_CHECKLIST.md). Aucun besoin de voter à nouveau sur une règle déjà validée. L'[ancienne checklist technique](https://github.com/allaouaboucheneb04-lgtm/Stock-phone/blob/stock-phone-v2/v2/CHECKLIST.md) reste le registre des preuves et fonctions existantes, pas un deuxième backlog.

**255 identifiants uniques, chacun attribué à un seul lot d'exécution (voir matrice §6).** Les références entre lots indiquent une dépendance, pas une seconde implémentation. Les cases LOG01–LOG15 cochées dans le master signifient « conception validée », et non « code livré ». Les sections historiques A–L et K du master restent des contraintes/critères d'acceptation, pas des tickets additionnels. Toute règle non identifiable par un ID devient un critère du lot propriétaire, jamais une tâche dupliquée. Les décisions de conception ne constituent pas une preuve de sécurité, performance ou compatibilité.

### État vérifié avant ce plan
- [x] Référence GitHub : branche au commit `4924677fcab0729f026755380cbf7f4ba6ee828f` lors de la lecture ; migrations 001–016, PWA et tests existants.
- [x] Contrôle en lecture seule du projet Supabase de développement, 29/12 : 53/53 tables privées RLS forcée, 0 table avec accès direct anon/authenticated. Cela ne remplace pas les tests d'autorisation métier.
- [x] Une copie historique est déjà présente dans la base de développement. **Cette base n'est pas vide**. Ne jamais y appliquer un script de remise à zéro ou un test destructif. Ne pas publier de données privées dans GitHub. Les tests et répétitions de migration se font dans une base de test isolée ou avec rollback.
- [~] Les 37 scénarios SQL et tests Chromium antérieurs sont des preuves historiques ; pas de réexécution dans ce travail de planification. L'API de la copie importée a été vérifiée lors de la migration précédente, mais l'identité réelle, les confirmations, la caisse reconstituée et la classification des avances restent à rapprocher. Ne pas supposer l'intégralité des données migrée.
- [ ] Vérification complète de l'état des fonctions finales et de l'interface réelle lors du lot 00. Ne développer que les écarts.

## 2. Architecture : un propriétaire par moteur

| Source de vérité | Responsabilité unique | Consommateurs (ne recalculent pas et ne copient pas) |
|---|---|---|
| Auth / droits / espaces | Identité Supabase, appartenance, permissions, invitations, limites, délégations, support consenti, flags et configuration typée | Toutes les pages, RPC, fichiers, exports et synchronisation |
| Design system | Tokens CSS, composants, layout, thème, RTL, formulaires, erreurs, accessibilité ; point d'entrée stable | Toutes les vues ; pas de feuille de style autonome par page |
| Commandes / workflow | Idempotence, transaction, approbation versionnée contextualisée, audit append-only, notifications/outbox et synchronisation | Achat, vente, lot, finance, contrôle, admin |
| Inventaire / identité / scanner | Produit/référence, identité interne, IMEI1+IMEI2, états, destination commerciale, emplacement, transitions, scan local, prix et diagnostic ; recherche et cache sécurisés | Panier achat/vente, réception, expédition, inventaire physique, étiquettes |
| Comptabilité opérationnelle | Journal, encaissements et décaissements, ventilation exacte, comptes individuels, fonds, taux/provenance, FIFO, coûts, réserves, dettes/créances et résultats | Ventes, achats, caisses, partenaires, logistique, rapports |
| Documents / import/export | Original unique et versions, extraits filtrés par scope, modèles, parseur et aperçu ; QR, impression, intégrations payantes contrôlées | Tous les menus ; aucun export ne reconstitue une facture mixte pour le partenaire |
| Commerce / logistique | Commande, facture originale multi-lignes, panier et allocation, flux achat/vente, réception/expédition, réconciliation, clients/fournisseurs | Menu commerce, partenaires, outils, POS |
| Corrections / règlement | Actions compensatoires, avant/après, retours, reprises, pertes, clôture/réouverture, droits acquis ; utilise workflow et journal | Historique, contrôle, finances, commerces |
| BI / lecture | Dictionnaire versionné des indicateurs, agrégats reconstruisibles, filtres, totaux exacts côté serveur, visualisations | Dashboard, rapports, finances, partenaires et employés |
| Exploitation | Tests, migrations, supervision, sauvegardes, budgets/quota et release | Toute la plateforme |

**Règle de code :** conserver les migrations SQL déjà publiées immuables. Les nouvelles migrations apportent des deltas. Au lot 00, repérer les redéfinitions successives de l'API ; extraire progressivement les règles réutilisées vers des fonctions métier privées, avec contrat RPC stable et transaction atomique. Une seule règle d'autorisation et de calcul centrale. Préférer composition de modules JS/CSS à une reconstruction complète du PWA. Aucun framework supplémentaire sans bénéfice prouvé. Aucun accès brut aux tables privées ; secrets serveur uniquement.

## 3. Ordre de développement (une seule séquence)

### Lot 00 — Audit et préparation (bloquant)
- [ ] Figer un état de départ : commit, migrations réellement appliquées, RLS/privilèges, fonctions actives, schéma, API, données de test déjà présentes ; inventorier chaque décision avec états **existant à retester / partiel / absent / périmètre futur / bloqué**.
- [ ] Tracer la dépendance des tables et des handlers actuels, contraintes et index, tests disponibles, appels réseau et duplication de calculs / CSS. Conserver toutes les fonctionnalités testées compatibles ; choisir la correction minimale.
- [ ] Préparer une base isolée de recette, fixtures fictives déterministes, sauvegarde protégée et essai de restauration avant modifications du schéma ; séparer copie réelle, V1, dev et environnement destructible.
- [ ] Exécuter la suite existante (migrations 001–016 sur base vide, 37 scénarios et RLS/cron, ui_smoke et local_tools) ; établir baseline et erreurs connues. Aucun changement de main.

### Lot 01 — Identité, espaces, droits et configuration
- [ ] Auth centralisée : Google + email vérifié, récupération et MFA facultative, sessions/appareils, onboarding par rôle et invitation code+email vérifié, politique mot de passe, inscription privée configurable. Passkeys/biométrie seulement si testées.
- [ ] Modèle multi-entreprise/magasin/partenariat, rôles granulaires, limites, anti-fractionnement, délégation et révocation, habilitation support temporaire, superadmin technique isolé. Registre config typé, portée et état actif/en règlement/désactivé.
- [ ] Contrôles serveur et accès fichiers/export/rejeu ; tests JWT, tentative d'auto-élévation, changement de contexte, rôle révoqué, accès hors périmètre. Réutiliser RLS et API existantes.
- **Sortie :** un système de droits utilisable par tous les lots, sans compte réel fabriqué ni sécurité seulement visuelle.

### Lot 02 — Design system et squelette PWA
- [ ] Tokens uniques, composants cartes, formulaires, tableaux, boutons, statuts, confirmations, dialogues, skeletons, erreurs, thèmes et densités. Palette et logo validés, FR/AR logique, responsive mobile/tablette/desktop.
- [ ] Navigation Commerce/Finance/Administration ; scanner central, favoris, recherche, sélecteur espace, compte et réglages. Galerie de composants pour tester une seule fois les variantes ; vues branchées sur modules métier au fur et à mesure.
- **Sortie :** une modification du bouton/thème/RTL se répercute sur toutes les pages; tests clavier/contraste/320–1440px, zoom, tactile et revue iPhone.

### Lot 03 — Workflow / audit / notifications / hors ligne
- [ ] Commandes atomiques avec UUID persisté dès création, revalidation des droits/payload/version, exact-once logique au retry et conflit, outbox et journal immuable. Approbation des parties concernées, refus/contre-proposition, captures avant/après et litiges ciblés.
- [ ] Un centre d'action : urgent/à traiter/info, résolution séparée de lecture, rappels événementiels, push facultatif, préférences, aucune divulgation sur écran verrouillé. Pas de polling permanent.
- [ ] Cache et brouillons chiffrés et cloisonnés, conflit explicite, synchro delta, purge lors de révocation, session online requise selon politique. Aucune opération financière sensible définitive hors ligne. Définir le contrat de vente provisoire avant lot 08.
- **Sortie :** double clic, coupure/réessai, vote concurrent, retrait d'accès, refus de version obsolète et notification dédupliquée.

### Lot 04 — Inventaire, scanner, prix
- [ ] Identité unique et alias IMEI1/IMEI2/série/quantité ; destination commerciale, propriété, emplacement physique, disponibilité et état qualité distincts. Contraintes et index, recherche exacte sans fuite, historique après vente.
- [ ] Catalogue universel et privé, catégories/champs typés, articles génériques, variantes, prix détail/gros/minimum et seuils/remises, grades ; vues groupées et unité, passeport, stock minimum, inventaire physique, corrections justifiées.
- [ ] Scanner unique QR/EAN/Code128/IMEI, caméra/lecteur/saisie, multi-scan local et dédoublonnage, bips/vibration ; diagnostic et contrôle avant achat/réception. Zéro appel API externe ordinaire. Exposer un seul service de scanner aux modules.
- **Sortie :** double IMEI = un article, magasin Canada ne vend jamais un téléphone destiné à Algérie ; tests 100 scans, contrôle physique et recherche par chacun des alias, permissions et stock concurrent.

### Lot 05 — Moteur financier commun (priorité métier)
- [ ] Journal et contreparties par devise, apports/avances/retraits/réinvestissements, caisses et sous-soldes privés/communs, dettes/créances, paiements réels et flux sans double comptage ; centimes entiers, taux décimaux et allocation d'arrondis reproductible.
- [ ] **C01–C04, C06 :** provenance des capitaux et taux pondérés, transferts FIFO par lot et téléphone seulement sur encaissements admissibles non affectés, partiels et surplus ; capital récupéré distinct de fin commerciale, bénéfice distribuable après capital+charges, clôture déficitaire possible après obligations réglées. Taux indicatif vs réel historique ; aucune réécriture.
- [ ] Contrats et droits individuels (capital distinct des bénéfices et des pertes), approbations, paiements fournisseur/client multi-lignes et allocations, charges directes vs exploitation, frais transport, avances remboursables, rapprochement et caisses employé. EUR/USD extensions uniquement taux convenu ; pas de conversion inventée.
- [ ] Reprendre et étendre les fonctions testées (apport en nature, dette fournisseur, retraits différés, réinvestissement, avances et lots), remplacer les anciennes règles incompatibles. Publier un contrat de données calculé serveur pour tous les écrans et rapports.
- **Sortie :** moyenne 177 pour 5k@173 + 3k@175 + 2k@190 sous même provenance admissible ; FIFO 6k/2k ; 28k récupérés avec 8/40 restants ; perte 2k ; encaissement 300k ventilé, non triplé ; arrondis, avances et réserve en concurrence. Résultats réalisés immuables, bilan opérationnel rapproché.

### Lot 06 — Documents / import/export / impression / fournisseurs externes
- [ ] Original unique, métadonnées/empreinte, lecture locale PDF texte/CSV puis OCR local évalué ; fichier photo/Excel/texte, mapping, revue humaine, doublons, totaux ; parseur alimente les paniers au lieu de créer une seconde logique achats. Données historiques non inventées. Import générique idempotent, rapport d'erreurs.
- [ ] Modèles document communs (facture, devis, reçu, bordereau, garantie, avoir, relevé, étiquette), numérotation/version, extraits stricts par partenaire, autorisation téléchargement ; export CSV/Excel/PDF/JSON/ZIP, QR opaque, impression système selon matériel réel 58/80/A4 ; partage sur action utilisateur.
- [ ] Adaptateurs IMEI/OCR externes derrière budget, cache autorisé, coût annoncé, confirmation, secrets serveur et journal coût ; pas d'appel de scan normal. Budgets et flags extensibles, aucun nouvel abonnement facturé sans décision.
- **Sortie :** test d'original mixte inaccessible à l'autre partenaire (même API/URL export), PDF réel, CSV, image/OCR si compatible, QR réel et impressions testées ; aucune fuite de données ou de clés.

### Lot 07 — Achats et logistique
- [ ] Panier commun réutilisable (achat puis vente), facture achat mixte unique, lignes IMEI/quantité avec propriétaire/lot/destination/devise, fournisseurs/commandes facultatives, réception partielle et dette indépendante. Contrôle avant achat, validation groupée et financement via moteur financier.
- [ ] Expédition physique pouvant regrouper plusieurs lots sans les fusionner ni exposer les partenaires ; colis, transporteur, préparation/départ/transit/distribution/réception, contrôles scan/manuels et écarts, frais répartis exactement ; réception conforme confirmée destinataire, incident traité séparément.
- [ ] Transferts de lieux/magasins sans CA fictif ; changement de propriété distinct, règles de vente au Canada, achats locaux, réapprovisionnement et calendrier facultatif sans achat automatique.
- **Sortie :** facture 40, reçus 35, 5 en attente sans dette dupliquée ; deux partenariats même transport, allocations exactes et accès isolés ; contrôle double scan, arrivée mauvaise destination, quantité/stock disponible.

### Lot 08 — Ventes, panier mixte et clients
- [ ] POS et facture client multi-lignes, panier partagé, remises et ventilation exacte par ligne/lot/propriétaire, modes selon pays/contrat, encaissements partiels/multiples, échéanciers, client anonyme si intégralement payé ; identifié crédit/acompte.
- [ ] Réservation, acompte comme passif jusqu'à vente ou remboursement, expiration planifiée, CRM client régulier/pro, historique et droits. Prix/limites/activation module crédit ; clôture du crédit existant autorisée quand module en règlement.
- [ ] Vente provisoire hors ligne avec ID stable et contrôle serveur au retour ; aucun second encaissement, risque de vente concurrente présenté explicitement.
- **Sortie :** panier mixte 300k = une seule recette réconciliée, part partenaire limitée à ses lignes ; client facultatif/obligatoire selon situation ; conflit stock, double paiement, acompte et devises, facture filtrée, réserve, impayé.

### Lot 09 — Corrections / retours / litiges / clôtures
- [ ] C05/C07 : corriger exactement la ligne touchée (prix/IMEI/affectation/frais/paiement/date), motif et approbation des seuls concernés, version et flux compensatoire ; remboursement distinct si encaissé > prix, régulariser après clôture ou distribution par remboursement/déduction future.
- [ ] Retours fournisseurs privé/commun, sérialisé/quantité, dette ouverte, remboursement réel/avoir/remplacement/différence ; reprise privée invisible au partenaire, reprise commune ou échange interpropriétaire, ajustement ventes et garanties/SAV externe. Atelier réparation/microsoudure reporté.
- [ ] Incidents pertes/vol/dommages, indemnités attendues et reçues, recouvrement après impayé, litige ciblé ; transfert entre partenariats et annulation coordonnée selon contrat ; toutes les approbations requises et révalidation atomique.
- [ ] Rachat/entrée/sortie, contrat versionné et droits acquis reliquat, liquidation vente/rachat/partage, clôtures lot/partenariat/mensuelle distinctes, instantanés et corrections post-clôture. Pas de fermeture fictive, stock non soldé attribué explicitement.
- **Sortie :** correction 600 après distribution, lot déficitaire, retour partiel multi-propriétaire, recouvrement, rachat et retrait différé concurrents, historique financier non modifié, aucune responsabilité automatique.

### Lot 10 — BI, dashboard, rapports
- [ ] Dictionnaire unique d'indicateurs (CA net vs encaissé, stock au coût, capital récupéré, bénéfice réalisé/potentiel/distribué, liquidité, rotation, dettes, créances, frais, taux d'origine), agrégats reconstruisibles, totaux sur ensemble filtré, fuseau et période.
- [ ] Widgets, filtres/dates/comparaisons, préférences par rôle, centres finance/partenariat, stock/ventes/achats/logistique/employés, objectifs et prévisions avec hypothèses, graphiques, détail et exports via moteurs existants. Aucun recalcul indépendant des bénéfices.
- **Sortie :** mêmes totaux entre dashboard, finance, détail lot, ventes et export pour même périmètre ; comparaison période et consolidation sans compter deux fois transfert ; données non autorisées jamais chargées.

### Lot 11 — Plateforme, exploitation, performance et préparation à la recette
- [ ] Administrer tenant/config/quotas/feature flags, budgets 50/75/90/100, mesure réelle DB/API/stockage, opérations payantes plafonnées et contrôle serveur (pas de restriction sur sécurité/obligations). Prévoir les plans, sans abonnement ni paiement initial.
- [ ] Pagination serveur 50, index ciblés, totaux et agrégats, cache isolé, abonnement événementiel limité à écran actif, absence de N+1/polling, mesure requêtes et taille réponse par scénario, charge 1k/10k/50k/100k et panier 100. Pas de promesse de gratuité.
- [ ] Sauvegardes SQL + Auth distinctes, Firebase conservé, quotidien/avant release, chiffrement, rétention et restauration isolée. Logs sans secrets et plan rollback compatible. Revue sécurité indépendante, compatibilité PWA, API et matériel avant décision.
- **Sortie :** tests restaurables, rapport charge/coût/latence, sécurité, budget et environnement HTTPS de test distinct ; ne pas fusionner avec main.

### Lot 12 — Recette et migration (porte finale, pas de redéveloppement)
- [ ] Exécuter la suite intégrée totale et réconcilier toute modification avec le master (255 IDs) ; preuves SQL API/Playwright/réel, refus inter-entreprises, concurrence, exactitude financière, RLS, cron, imports, exports, offline, notifications et hardware.
- [ ] Tester sur iPhone, Android, tablette et desktop, deux vrais comptes vérifiés (magasin + partenaire), caméra, réseau faible, impression et langues. Démo fictive isolée. Validation utilisateur par parcours métier, pas un nouveau questionnaire pour 255 décisions.
- [ ] Sur copie de migration isolée : vérifier source, mapping identité et propriétaires, doubles IMEI, dates historiques, paiements, cash, avances/apports, coûts et taux, soldes et historique, pertes d'information explicites. Rejouer idempotent, rapport écart et sauvegarde originale, pas de transfert inventé ; vraie migration finale uniquement après autorisation explicite.
- [ ] Traiter les incertitudes de la copie déjà migrée (solde théorique vs comptage, type avances/capital, historique non repris, contrat et identité). Même si la copie existe, **aucune bascule Firebase ni `main` sans accord utilisateur**, sauvegarde et plan de retour arrière.

## 4. Règles de livraison et économie de crédits

1. **Audit une fois, développement par dépendances, tests intégrés.** Pas de réécriture de la PWA à chaque demande ni de ticket par menu quand un même moteur couvre plusieurs pages. Les lots ne sont pas 11 applications : un seul codebase. Implémenter la fonction réutilisable, ses tests ciblés, puis ses consommateurs dans le même lot.
2. Un commit cohérent par lot (ou sous-commit isolable si risque), migration additive, pas de fusion principale. Avant changement, lire le moteur propriétaire et les tests qui l'encadrent. Pas d'étape « esthétique » qui duplique la fonction.
3. Préparer les fixtures de bout en bout réutilisables : deux partenaires et deux magasins, fournisseur, achat/vente mixtes, 40 téléphones, solde et taux historique, deux IMEI, lot partiel, dette/acompte/retour ; utiliser des valeurs fictives et ne pas mettre la sauvegarde privée au repo. Un scénario couvre plusieurs IDs ; un test de régression reste nécessaire lorsqu'un moteur change.
4. Collecter les preuves : test ciblé puis suite touchée, analyse statique, vrai navigateur si possible, test réel des intégrations et réplication des bugs. N'exécuter la grande charge et recette globale qu'aux portes prévues ou après changement affectant ces invariants. Ne pas qualifier « passé » un test simulant le réseau réel.
5. Optimiser le code et les crédits : limiter les consultations redondantes, grouper les lectures, traiter les erreurs à leur source, sauvegarder l'état, faire une mise à jour de checklist et rapport groupé par lot. Si une décision manque et pourrait changer la comptabilité, la confidentialité ou engager des frais, grouper les seules questions bloquantes ; avancer le reste. Pas de fausse estimation de crédit.
6. Statuts standards : **V** validé en conception, **E** existant à retester, **P** partiel, **D** développé (commit), **T** test prouvé (rapport/commande/résultat/date), **U** validé en situation réelle, **I** intégré en dev, **B** bloqué (motif), **F** futur/hors périmètre explicite. Aucun statut T/U/I sans preuve. Un ticket est terminé seulement si les critères liés sont vérifiés ; garder les limitations non couvertes.
7. Recevoir/valider les décisions métier contradictoires sans réinventer : C01–C07 priment sur l'ancien calcul et les anciennes restrictions de clôture/correction ; C08 client facultatif comptant ; C09 destination séparée ; C10 alias IMEI ; C13 états de module ; C14 idempotence persistante. Pour une même règle, une seule source de vérité.
8. Ne pas déployer automatiquement. Garder production V1 Firebase intacte jusqu'à décision explicite de bascule. Ne pas engager de frais externes, paiement, abonnement ni modifier compte utilisateur sans accord.

## 5. Critères de clôture et journal

| Lot | État au 29/12/2026 | Preuve / code | Recette / blocage |
|---|---|---|---|
| 00 Audit | P/T | [AUDIT_BASELINE.md](AUDIT_BASELINE.md) ; 37/37 réexécutés, 53/53 RLS et 0 accès direct vérifiés | Base locale vide et restauration de reçus fictifs vérifiées (hors pg_cron/Auth hébergés) |
| 01 Identité | P/D/T | 017_access_workflow.sql, access_workflow.sql : 3/3 scénarios fictifs ; L03/L04/L09/L11/L12/L15, ADM04/05/11, CTR14 partiels | 017 testé en rollback, pas intégré ; Auth réel et administration à terminer |
| 02 Design system | P/D/T | styles/*.css, générateur CSS, preferences.mjs, interface ; Chromium 390px et RTL PASS | Contraste, toutes tailles, iPhone, FR/AR intégral et autres critères CSS restent à vérifier |
| 03 Workflow | P/D/T | C14 partiel, journal chiffré des identifiants ; validation du replay serveur ; 37/37 sans régression en rollback | Outbox, notifications et synchronisation delta à compléter ; pas d'intégration réelle |
| 04 Inventaire | P/D/T | C09 : 019, contrôle pays ; C10 : 020_dual_imei.sql, paire/UUID, recherche, registre actif, transfert, remplacement, import ; 6 nouveaux scénarios PASS | C09 filtres séparés et rapprochement historique ; C10 contrôle des alias existants avant déploiement, pas de validation caméra iPhone réelle |
| 05 Finance | P/D/T | C01 partiel (021) ; C02 partiel (022) ; C03/C04 partiels (023, couverture des coûts article, taux du lot, clôture bénéficiaire/déficitaire, partage exact, preuve immuable), 8 scénarios supplémentaires PASS | Provenance/réinvestissement C01/C03, compensation C05, reçus multi-lignes C06, droits financiers et taux de repli pour un lot CAD sans transfert ; mode privé uniquement |
| 06–07 | E/P | Réemploi et écarts documentés dans AUDIT_BASELINE.md | Corrections restantes, preuves à compléter |
| 08 Ventes | P/D/T | C08 : 018_cash_sales.sql ; vente comptant sans client, crédit anonyme refusé, 4 scénarios PASS | Facture mixte et autres critères ; réservations restent nominatives, correction anonyme vers crédit interdite |
| 09–11 | E/P | Réemploi et écarts documentés dans AUDIT_BASELINE.md ; MASTER_CHECKLIST intact | Pas de statut livré sur la seule conception |
| 12 Recette | B | Copie historique réelle déjà présente, préservée | Base locale isolée validée ; restauration réelle Supabase et rapprochement restent requis avant intégration ; V1 protégée |

Dernière intervention : 023 et laboratoire local. 73 scénarios SQL distincts (37 + 3 + 4 + 4 + 6 + 3 + 8 + 8) réussis sur PostgreSQL 17.12, réexécutés après restauration froide de sept reçus et trois clôtures FIFO synthétiques avec empreintes et montants identiques. Clôture par confirmation contractuelle, instantané contrôlé côté serveur, calcul par téléphone et lot avec arrondis exacts, pertes selon contrat, ancien résultat inchangé. La couverture porte sur les coûts d'achat nets, transport et charges affectées aux articles; les dépenses générales restent distinctes du lot pour éviter une double déduction. Pour un lot CAD sans taux propre, aucune clôture automatique; les ventes en DZD à ligne unique et les lots locaux DZD sont supportés, multi-lignes reportées à C06. Si le lot est déficitaire et que le CAD n'est pas récupéré, toutes les obligations doivent être réglées et les recettes non transférées ne peuvent dépasser les charges DZD enregistrées. Les droits de retrait et de réinvestissement FIFO restent bloqués. Fiche lot FR/AR : coûts récupérés, motifs de blocage, résultat distinct, demande de clôture conditionnelle via RPC existant; Chromium mobile avec API simulée et outils locaux PASS. Aucun bouton d'activation, aucun changement de Supabase hébergé, Firebase, main ou données migrées.

**À mettre à jour à chaque lot :** ajouter ligne ID / statut / commit / test+résultat / date / limites / validation utilisateur. Utiliser cette checklist pour le développement, et garder le master comme décision de référence, non comme deuxième liste à cocher. Si un critère a déjà une preuve compatible avec la nouvelle règle, le retester de manière ciblée et réutiliser son code.

## 6. Matrice de traçabilité — chaque décision a un seul propriétaire

Les intervalles ci-dessous sont inclusifs. Chaque ID apparaît exactement dans un seul lot propriétaire ; les autres lots consomment l'interface correspondante. Les 240 décisions et les 15 corrections restent décrites au master. Les lots 00 et 12 sont des portes de contrôle, sans réimplémentation.

| Lot propriétaire | Dépendances (00 commun à tous) | IDs uniques | Nombre |
|---|---|---|---:|
| 01 — Identité, espaces, droits et configuration | 00 | L01-L15, ADM01-ADM08, ADM11-ADM13, ADM15, PAR01-PAR02, PAR07, PAR15, SUP02-SUP03, SUP07, SUP13, C13, D12, P10, ACH14, V14, LOG13, CTR14 | 42 |
| 02 — Design system, navigation et composants | 01 | CSS01-CSS15, D02, D14-D15, DB11, OUT01, PAR03-PAR05, PAR11 | 24 |
| 03 — Workflow unique, audit, notifications et synchronisation | 01 | C14, D09, DB09, DB13, INV14, P11, OUT13, ADM14, CTR01-CTR05, CTR09-CTR13, CTR15, PAR06, PAR13 | 21 |
| 04 — Identité produit, catalogue, inventaire, scanner et prix | 01,03 | C09-C10, D01, D04, D11, INV01-INV11, INV13, INV15, ACH04, ACH11, V03, LOG14, OUT02, OUT04, PAR09, SUP04-SUP06 | 28 |
| 05 — Moteur financier, contrats, avances et allocation FIFO | 01,03,04 | C01-C04, C06, D07-D08, P01, P03-P08, ACH08, ACH10, V05, V13, LOG07, OUT08-OUT09, FIN01-FIN11, FIN14-FIN15, ADM09, PAR08 | 36 |
| 06 — Documents, intégrations, impression et import/export | 01,02,03,04,05 | C12, INV12, ACH03, ACH13, V10, LOG10, OUT03, OUT05-OUT07, OUT11-OUT12, OUT15, PAR10, PAR12, SUP11 | 16 |
| 07 — Achats, réception, commandes et logistique | 01,03,04,05,06 | C11, D05-D06, ACH01-ACH02, ACH05-ACH07, ACH15, LOG01-LOG06, LOG09, LOG11, LOG15 | 18 |
| 08 — Ventes, panier mixte, clients, crédit et réservations | 01,03,04,05,06,07 | C08, P09, V01-V02, V04, V06, V15 | 7 |
| 09 — Corrections, retours, reprises, litiges et clôtures | 01,03,04,05,06,07,08 | C05, C07, P12-P13, ACH09, ACH12, V07-V09, V12, LOG08, OUT10, FIN12, CTR06-CTR08 | 16 |
| 10 — Rapports, tableaux de bord et indicateurs | 01,02,03,04,05,06,07,08,09 | D03, D10, D13, DB01-DB08, DB10, DB12, DB14-DB15, P02, P14, V11, LOG12, FIN13, RAP01-RAP15, ADM10 | 36 |
| 11 — Plateforme, coûts, sauvegardes, qualité et déploiement | 01,02,03,04,05,06,07,08,09,10 | C15, P15, OUT14, PAR14, SUP01, SUP08-SUP10, SUP12, SUP14-SUP15 | 11 |
| **Total** | | **Aucun ID manquant ou attribué deux fois** | **255** |


### Mise en service progressive (024)
- V2 publiée via GitHub Pages sous /v2/app/; schéma 017–024 appliqué à la cible autorisée après sauvegarde logique privée. V1 conservée. Les données déjà migrées sont rapprochées avant tout ajout; les historiques de vérification manquants sont ajoutés sans doubler les écritures.
- Revendication d'une entreprise importée : code aléatoire individuel haché, expiration, courriel Supabase vérifié, journal, idempotence et refus de réactivation après révocation. Les codes et identités ne sont jamais dans le dépôt. Contrat importé toujours en attente des véritables confirmations; jamais d'approbation fictive. FIFO privé, aucune activation sur l'historique.
- 76 scénarios SQL locaux distincts réussis et réexécutés après restauration (3 supplémentaires pour les droits de migration). Vérifications hébergées : RLS sur toutes les tables métier, aucun accès brut anon/authenticated, RPC anon refusé. Recette de connexion et de contrat par les propriétaires réels encore nécessaire.

### Entrée principale et authentification Google
- GitHub Pages : seule l'origine GitHub Pages redirige la racine vers /Stock-phone/v2/app/; aucun changement de Firebase ou de données.
- OAuth Google via Supabase PKCE : le vérificateur est temporaire, supprimé au retour; aucun jeton dans le cache. Le journal de requêtes local conserve son chiffrement; la phrase locale reste sur l'appareil.
- Configuration Google : fournisseur activé par le propriétaire dans Supabase Auth, départ OAuth vers Google vérifié. Identifiant et secret du client OAuth Web configurés (jamais dans le dépôt). URI de rappel Google : https://jeobjmenhpctigjpzbod.supabase.co/auth/v1/callback ; autoriser dans les URLs de redirection Supabase https://allaouaboucheneb04-lgtm.github.io/Stock-phone/v2/app/. Tester un compte propriétaire réel via Safari.

### Refonte Premium Business
- Couche CSS unique, connexion responsive, trois groupes de navigation, scanner central, tableau de bord avec soldes réels autorisés, thème et RTL conservés. Tests navigateur simulés des parcours existants et contrôle responsive réussis. Les exigences détaillées D01–D15 et DB01–DB15 restent à compléter selon la checklist maîtresse; pas de validation générale anticipée.

### Correction de recette du 29 décembre 2026 — état partiel
- Le contrôle du magasin importé a révélé un doublon de nom avec des appartenances distinctes : autorisation explicitement demandée de partager le magasin importé, ajout ciblé et audité de l'appartenance manquante du second compte vérifié. Deux propriétaires du magasin et deux accès au partenariat vérifiés ; 40 fiches inchangées. Le magasin homonyme vide n'a pas été supprimé ; aucun contrat approuvé ni édité.
- D02 : navigation groupée, recherche du menu, favoris mémorisés sur l'appareil pour le compte et l'espace. D03/DB04–05 : blocs masquables et indicateurs mensuels autorisés ; placement/redimensionnement et synchronisation des préférences non intégrés. D04/D11 : cartes, filtre et groupement dans la page courante, fiche produit partielle, pas de sélection de masse. D07/D13 : rapport mensuel séparé et opérations financières existantes préservées. OUT03/OUT08 : contrôle de format Luhn et simulation de change locaux uniquement. Les autres critères détaillés restent ouverts.
- Ne pas confondre les tests navigateur à réseau simulé avec une validation en production. Aucun test destructif sur la base importée. Voir CHECKLIST.md pour les preuves et les limites.

### Révision transverse de présentation
- Mutualiser les styles dans app/styles/premium.css et le composant de section/tables, compiler via node v2/ops/build-css.mjs. Les sous-sections sont locales, sans appels supplémentaires ; garder « Vue complète » pour toutes les opérations. Cache PWA shell-21. La recette automatisée DESIGN_AUDIT=1 de tests/ui_smoke.cjs couvre les 13 pages et complète la suite métier ; voir CHECKLIST.md. Ne pas considérer les critères maîtres non testés comme achevés.

### Fiche téléphone et encaissements — branche de développement, 29 décembre 2026

- [x] Depuis une fiche sérialisée, vendre au comptant ou à crédit, réserver avec ou sans acompte, afficher les versements et solder une vente. En Algérie, proposer uniquement les caisses DZD. Utiliser les écritures existantes.
- [x] Lecture ciblée device.commerce par identifiant de stock, entreprise, magasin et partenariat. Test local sur données fictives avec rapprochement de caisse et refus pour un autre magasin.
- [x] node v2/tests/design_render.cjs et node v2/tests/lab/run.mjs avec restauration locale. Le premier simule les formulaires et le second teste PostgreSQL.
- [ ] Vérifier en préproduction la migration 030 après 029 avant de publier le nouveau client. Tester sur iPhone les droits vendeur, le changement de magasin, les réservations expirées et le rendu FR/AR.
- [ ] Compléter la recherche client au-delà des 50 premiers résultats. La fiche affiche les versements de la vente active, pas les ventes annulées. Le prix proposé est désormais disponible dans la fiche.

### Prix proposé et présentation mobile

- [x] Fiche avec identité, montant proposé par magasin, prix final modifiable, aperçu de l’encaissement, solde et historique de la vente active. Édition du prix proposé réservée au propriétaire de l’entreprise qui détient le téléphone. Aucun prix déduit du coût d’achat.
- [x] Migrations 030 et 031 appliquées ensemble sur Supabase. Vérification avant et après de 40 fiches, 14 ventes et 14 paiements. Aucun prix renseigné automatiquement.
- [x] 94 scénarios PostgreSQL locaux, restauration, rendu simulé et panier.
- [ ] Essai réel sur Safari iPhone. Les tests Chromium automatisés sont prévus dans la recette GitHub, leur résultat doit être vérifié.

# Stock Phone V2 — état de livraison (28 décembre 2026)

**Suivi actuel :** [EXECUTION_PLAN.md](./EXECUTION_PLAN.md) est la checklist d'exécution unique (255 IDs, 11 lots de développement et 2 portes). Le présent fichier conserve les preuves historiques ; le [MASTER_CHECKLIST.md](./MASTER_CHECKLIST.md) conserve les décisions. Ne pas redévelopper les éléments historiquement testés sans vérifier les écarts. Une copie de migration de test existe déjà : ne pas réinitialiser cette base.

**Développement uniquement**. Ne pas connecter des données réelles ni fusionner avec `main` avant les étapes bloquantes ci-dessous. L'ancien PWA reste en production sur Firebase. Les migrations 001–016 sont dans la branche `stock-phone-v2`.

## Implémenté et vérifié sur PostgreSQL de test

- [x] Entreprises et magasins multiples ; un compte peut posséder plusieurs entreprises.
- [x] Partenariats indépendants, invitations par code et courriel vérifié, parties multiples, contrats versionnés, pourcentages bénéfices et pertes totalisant chacun 100 %, activation par toutes les parties.
- [x] Règle configurable de votes financiers (au moins deux, unanimité pour deux parties) ; refus avec motif, opération bloquée, possibilité de nouvelle demande. Les demandes sont idempotentes et la dernière approbation déclenche une transaction atomique.
- [x] Permissions distinctes par magasin, révocation avec historique conservé, coût caché aux employés, partenaires ne voyant pas les autres branches ou partenariats.
- [x] Caisses distinctes par devise, soldes non négatifs, apports réels en espèces, avances et remboursements, demande de retrait du capital ou des bénéfices clôturés, financement d'un achat/transport depuis caisse commune ou avance/apport personnel.
- [x] Lots par destination et partenariat, expédition, réception partielle et globale, déplacement interne, IMEI unique en stock, quantités, produit/catégorie/attributs libres, achats locaux en DZD.
- [x] Vente avec client obligatoire, prix libre, paiements comptants ou à crédit, échéance simple, remboursement/annulation avant clôture avec confirmations communes, blocage d'une double vente ou d'un surpaiement.
- [x] Réservation sans acompte (expiration vérifiée à la vente), incident, réparation ou perte à confirmer, frais additionnels affectés à un article.
- [x] Transfert CAD/DZD avec choix de destination : récupération du coût, capital, bénéfices, autre. Seule la récupération du coût entre dans la moyenne.
- [x] Moyenne pondérée, valeur indicative du stock, coûts originaux conservés, fermeture après paiement et financement complet, bénéfices par téléphone et lot, bénéfices/pertes répartis, taux verrouillé, recalcul du fonds restant. Lots DZD seuls sans incidence sur le taux CAD.
- [x] Journal d'opérations et écritures financières append-only pour les chemins applicatifs ; protections contre mutations ordinaires, sans prétendre qu'un administrateur de base ne pourrait jamais intervenir.
- [x] 53 tables : toutes RLS activées/forcées, aucun accès direct anon/authenticated aux tables privées. RPC anonyme interdit, identité validée et autorisation par portée. 37 scénarios d'intégration SQL réussis et annulés (fixtures fictives, aucune donnée de test conservée).
- [x] Pages de 50 lignes côté API, index principaux, pas de synchronisation par interrogation répétitive, aucune clé de service incorporée au client.

## Phase 2 — ajouts vérifiés

- [x] Apport en marchandises : valeur du coût d'achat enregistrée comme capital après confirmation de toutes les parties, sans crédit fictif en caisse. Financement unique de l'article.
- [x] Achat fournisseur à crédit : fournisseur, devise, échéance, dette et remboursements partiels confirmés ; surpaiement et double financement refusés ; clôture du lot bloquée jusqu'au financement complet.
- [x] Retrait différé de capital ou bénéfice clôturé : droit réservé sans sortir de cash, confirmation du paiement ou de l'annulation ; double paiement bloqué.
- [x] Réinvestissement des bénéfices clôturés DZD : transfert du droit au bénéfice vers le capital, sans créer de mouvement de caisse ; confirmation de toutes les parties.
- [x] Échéanciers clients multi-dates à la vente, somme exacte de la dette, paiements affectés par ordre d'échéance, solde et retards consultables.
- [x] Reprise privée : vente normale entièrement encaissée dans la caisse du partenariat, achat du téléphone repris payé depuis la caisse personnelle du magasin ; opération atomique ; le partenaire ne voit ni le téléphone repris ni son coût. Test d'isolation.
- [x] Recherche exacte IMEI/série et recherche par nom dans la base paginée, seuils de stock minimum par magasin/nom/catégorie avec alerte à la consultation.
- [x] Rapport mensuel de flux de caisse par devise et type d'écriture. Ce n'est pas un bilan comptable complet.
- [~] Clôture de partenariat : garde et clôture finale si toute la caisse, les droits, les avances, les lots, les réserves de change, les dettes et les demandes sont réglés. Liquidation avec versements convenus et renonciation explicite aux droits non versés : réalisée ; reprise en nature du stock non soldé à développer.
- [~] Étiquettes Code128/QR imprimables avec les bibliothèques déjà présentes dans le dépôt. Scanner caméra via BarcodeDetector ou ZXing local ; décodage QR vérifié sur image réelle générée. Caméra physique iPhone/Android non testée.
- [x] Réservation avec acompte : cash reçu réservé, application au paiement sans double encaissement, remboursement confirmé après annulation/expiration, blocage des doubles remboursements. Expiration libérée à la nouvelle réservation ou vente et tâche pg_cron toutes les 15 minutes ; acompte réservé jusqu’au remboursement ou à son application.
- [x] Impayés : constatation de la dette résiduelle après confirmation, chiffre d’affaires du lot réduit à la recette réelle, pertes réparties selon le contrat, pas de paiement fictif. Recouvrement ultérieur après clôture non prévu.
- [x] Clôture finale d’un partenariat entièrement réglé : scénario positif testé.
- [x] Tests SQL de bout en bout : 37 scénarios, y compris les 12 précédents, dettes, échéanciers, retraits, reprise, avances sur bénéfices, variation défavorable de change, transferts entre partenariats, retours fournisseurs, corrections de vente et confidentialité ; transaction avec ROLLBACK.

- [x] Bénéfices progressifs : coût total du lot (achat, transport, réparations et frais affectés), montant réellement encaissé, dette restante, part estimée par propriétaire. Avance DZD possible après financement et récupération du coût, avec unanimité ; réserve CAD/DZD et taux moyen courant requis pour les coûts CAD. Écritures distinctes, déduction automatique des avances des droits définitifs, solde négatif visible si le taux change, remboursement confirmé. Scénarios DZD et CAD testés, y compris double avance, dépassement et régularisation. La trésorerie commune et les acomptes réservés sont protégés.
- [x] Transfert sérialisé entre deux partenariats chez le même commerçant algérien : prix convenu DZD, lot local de destination et caisses du commerçant, demandes de confirmation indépendantes et unanimité de chaque contrat. Aucune écriture avant toutes les confirmations, vente et achat atomiques et financés, refus annule les deux demandes, aucun accès à l’identité ou à la caisse de l’autre partenaire. Annulation unilatérale interdite. Scénario intégral à trois identités testé.
- [~] Transfert entre partenariats : ce premier flux couvre les articles sérialisés disponibles, dans un même magasin en Algérie ; transfert en quantité, entre commerçants distincts ou autres devises et annulation coordonnée après application à développer. Le stock n'est pas réservé pendant le vote : le dernier vote revalide la disponibilité et la trésorerie, sans écriture partielle si elles ont changé.

- [x] Retour fournisseur d’un article sérialisé non vendu d’un partenariat : remboursement réel (partiel, intégral ou nul) dans la devise d’achat après confirmation de toutes les parties. Coût d’origine conservé, coût net utilisé pour le bénéfice provisoire et définitif et pour le fonds de récupération CAD, transport et frais non remboursés conservés. Protection contre double remboursement, remboursement supérieur au coût ou achat non financé. Historique et confidentialité testés.
- [x] Remplacement fournisseur sans nouvelle dépense : ancien/nouvel IMEI ou série, coût et financement conservés, confirmation unanime, historique non modifiable. Article disponible ou en incident, avant toute vente, sans acompte détenu.
- [x] Correction de prix d’une vente commune à un article dans un lot ouvert : ancienne valeur et versions conservées, montant déjà encaissé inchangé, nouvel échéancier simple ou multi-dates, confirmation unanime. Prix inférieur à l’encaissement refusé (remboursement distinct nécessaire), demande devenue obsolète après paiement refusée, dette, impayé et bénéfice recalculés à partir du prix corrigé. Annulation unilatérale du transfert et correction des lots clôturés toujours interdites.
- [~] Retours et corrections : traitement des achats personnels, des quantités, des retours avec une dette fournisseur encore ouverte, des remplacements avec différence de prix et des corrections après clôture à compléter. Les modifications de vente autres que le prix et l’échéancier restent à développer.

## Phase 2 — migrations 014–016 et modules locaux

- [x] Dépenses générales communes DZD : confirmation des propriétaires, attribution des pertes selon contrat et contrôle du solde ; rapport distinct des coûts de lot.
- [x] Perte exceptionnelle par incident : quote-part convenue par entreprise, séparée du résultat ordinaire ; calcul par article et clôture testés. Avances de bénéfice bloquées si exception non réglée.
- [x] Liquidation finale par versements convenus avec consentement unanime : tous les lots et obligations doivent être soldés ; instantané des droits et des caisses, renonciation explicite aux droits résiduels avant clôture. Pas de distribution automatique d’un stock non vendu.
- [x] Rapports mensuels opérationnels : cash, ventes, encaissements, lots clôturés, parts et charges générales ; clôture manuelle unanime d'un mois passé avec instantané conservé. Ce n'est pas une comptabilité réglementaire.
- [x] Import atomique de facture fournisseur : 1–100 lignes revues, référence unique par fournisseur/contexte, historique, suivi sérialisé ou quantité. Lecture locale de PDF texte et CSV ; aucun fichier transmis à Supabase. OCR des factures scannées et extraction garantie de tous les formats non réalisés.
- [x] Catalogue réutilisable, catégories suggérées et personnalisables, stock disponible agrégé et coût d'achat moyen pondéré par devise.
- [x] Réception employé par autorisation magasin, accès aux lots/items sans coûts, sélection et scan ; revalidation serveur des articles sélectionnés et du magasin d'origine des déplacements avant application.
- [x] Préférences de rappels dans l'application, confirmations, échéances clients et fournisseurs ; notifications push serveur non intégrées.
- [x] Expiration automatique des réservations : fonction testée et tâche active pg_cron toutes les 15 minutes dans le projet Supabase de développement. Acompte non remboursé automatiquement.
- [x] Tests réels SQL 37 scénarios transactionnels annulés, 53/53 tables RLS forcée, zéro accès direct anon/authenticated. Test navigateur mobile avec API simulée, plus lecture d'un PDF fictif, QR décodé, contrôle des doublons et chiffrement/relecture des brouillons dans Chromium.

## Interface écrite (à valider en situation réelle)

- [x] PWA séparée `v2/app/`, pages Accueil, Entreprises, Partenariats, Lots, Stock, Ventes, Caisses, Confirmations, Historique, Réglages. Formulaires sur RPC réel, pas une application de démonstration statique.
- [x] Connexion native Supabase de test par courriel/mot de passe, déconnexion. Les comptes de production Firebase ne sont pas automatiquement migrés.
- [~] Français et arabe : sélection de langue, direction RTL et traduction de nombreux libellés. Reste à compléter la traduction des états, erreurs et libellés secondaires.
- [~] Reçu imprimable minimal. PDF/partage natif et facture détaillée non finalisés.
- [~] Hors ligne : shell PWA statique, lectures déjà consultées conservées en mémoire, brouillons réception/déplacement chiffrés localement + synchronisation manuelle avec ID de requête. Aucun état financier finalisé hors ligne. Brouillons de réception et déplacement stockés durablement chiffrés AES-GCM après connexion, sans jetons ni données financières ; revalidation du magasin d’origine et des articles. Réauthentification en ligne nécessaire après fermeture.
- [~] La liste est paginée sur stock/lots/ventes ; sélection et recherche globale de grandes quantités à compléter. Découverte des partenariats et réception des employés selon permissions du magasin, sans coûts financiers ; navigation et autres droits encore à approfondir.
- [x] Test navigateur automatisé réussi sur écran mobile 390 px : connexion simulée, 9 pages, détail lot, montant 100,25 converti en 10 025 centimes, demande d'approbation, avance sur bénéfice, choix de destination et demande de transfert, demande de remplacement fournisseur et correction de vente, arabe RTL, absence de débordement horizontal et d'erreur JavaScript, déconnexion. Réseau simulé ; pas de preuve de connexion réelle.

## À terminer avant mise en service

- [ ] Intégration Firebase Auth tierce (projet `stock-phone-8179e`, rôle authenticated avec custom claim administrateur, jeton, configuration Supabase, tests Google et iPhone) OU migration d'identités explicitement autorisée. Tester MFA facultative et sessions réelles.
- [ ] Sauvegarde Firebase intégrale avant migration, export comptes/auth, règles et données, déduplication IMEI, mapping source → destination, rapprochement vente/lot/caisse, validation manuelle des incohérences. Aucune migration réelle exécutée. Script `ops/backup.sh` pour schéma SQL fourni, pas de planification active ou d'essai de restauration.
- [ ] Étendre les retours/remplacements fournisseur aux achats personnels, quantités, dette ouverte et différence de prix ; étendre le transfert entre partenariats aux quantités, autres commerçants/devises et retour coordonné. Transfert sérialisé DZD chez le même commerçant, apports marchandises, dettes fournisseurs et réinvestissement clôturé : réalisés (voir Phase 2).
- [ ] Reprise en nature à la liquidation, autres devises de dépenses générales, règles de contrat plus fines et cas d’indemnités avancés. Liquidation des droits en cash, répartition exceptionnelle par incident et dépenses générales DZD réalisées. Les pourcentages nouveaux peuvent être appliqués aux lots **sans vente** ; répartition du reliquat d'un lot partiellement vendu à développer.
- [ ] Ventes à crédit : rappels push. Distribution progressive par avance confirmée avec régularisation du taux : réalisée. Calendrier multi-échéances et créances irrécouvrables confirmées réalisés ; récupération d’une créance déjà passée en perte à développer.
- [ ] Échange/reprise avec affectation au stock partagé (reprise privée intégrée), retour après clôture par ajustement comptable, modifications de vente au-delà du prix et de l’échéancier (correction financière avant clôture réalisée).
- [ ] Frais en EUR et autres devises : le coût est enregistré, mais la clôture refuse les devises sans conversion convenue. Pas de conversion arbitraire. DZD/CAD seuls fonctionnent pour clôturer.
- [ ] Validation caméra physique iPhone et Android, OCR / formats de facture complexes, vérification IMEI externe à réintégrer. PDF texte, CSV et révision des lignes réalisés. Recherche, seuils d’alerte et étiquettes imprimables intégrés.
- [ ] Caractéristiques personnalisées structurées par catégorie et enrichissement du catalogue ; catégories suggérées, catalogue réutilisable et coût d’achat pondéré par devise réalisés.
- [ ] Notifications push serveur, amélioration des rappels multi-échéances, tableaux de rentabilité consolidés et relevés de caisse. Rappels paramétrables en application, rapport mensuel et clôture mensuelle opérationnelle réalisés.
- [ ] Administration technique et tickets d'accès temporaire consentis (aucun superadmin applicatif financier exposé actuellement), audit complet des modifications de valeur.
- [ ] Déploiement HTTPS de test distinct, test navigateur réel avec deux comptes et téléphones, tests de charge et concurrence, test de restauration et revue de sécurité indépendante avant publication.
- [ ] Sauvegardes quotidiennes vérifiées sur un stockage protégé, politique de rétention, sauvegarde avant chaque publication, aucun coût d'hébergement supplémentaire sans décision du propriétaire.

## Réexécution des tests

Appliquer les migrations dans l'ordre à une base de développement vide Supabase (PG17). Exécuter `tests/business_phase2_regression.sql` avec le compte administrateur du projet **de test** : le script simule des JWT dans une transaction, passe au rôle authenticated, appelle l'API publique puis ROLLBACK. Le résultat attendu est 37 scénarios réussis. Vérifier aussi que la tâche `stock-phone-v2-expire-reservations` est active dans `cron.job` et que toutes les tables du schéma privé ont RLS forcée.

Serveur local : `python -m http.server 8765 --directory v2/app`. Exécuter `node v2/tests/ui_smoke.cjs` avec Playwright et Chromium installés (`CHROMIUM_PATH` facultatif). Ce test intercepte le réseau : il vérifie l'interface, pas la configuration réelle de connexion. Exécuter aussi `node v2/tests/local_tools.cjs` pour les tests PDF, QR et chiffrement dans Chromium (sans données réelles).

## Décisions provisoires explicites

- Montants enregistrés en centimes, taux CAD/DZD calculés en décimal PostgreSQL ; la comptabilité officielle et les obligations fiscales restent hors périmètre.
- Aucun changement de configuration ni de données dans Firebase de production.
- Un remboursement fournisseur est déduit du coût d’achat et crédité dans la caisse dans sa devise d’origine ; il ne constitue pas une vente. Un remplacement sans différence de prix ne crée aucune écriture de caisse. La correction de prix conserve les paiements déjà reçus et les anciennes versions de l’échéancier.
- Le backend refuse les clôtures incomplètes et les opérations non implémentées plutôt que d'inventer les résultats.
- Les retraits ordinaires et le réinvestissement restent fondés sur les droits des lots clôturés, nets des avances déjà versées. Les avances sur bénéfice sont possibles après récupération du coût complet du lot (et non téléphone par téléphone), unanimité, contrôle du cash disponible et, pour CAD, récupération suffisante au taux courant. Une avance n’est pas un bénéfice définitif : la réserve de change est commune et non réservée par lot avant clôture, et une régularisation peut être nécessaire après une hausse du taux ou un retour. Le calcul est conservateur en arrondissant chaque part provisoire vers le bas.
- L'absence de politique RLS sur les tables privées est volontaire : refus par défaut. Le point d'entrée RPC effectue l'autorisation et n'accorde pas de droits bruts sur les tables. Ne pas exposer le schéma privé au Data API.
- Le script de sauvegarde couvre le schéma Stock Phone SQL, pas le système Auth ni Firebase : ces exports sont à planifier et tester séparément.


### Dernière preuve — moteur FIFO (022–023)
- [x] Journal d'allocation isolé, montants exacts, priorité par lot, confidentialité, 8 scénarios locaux réussis.
- [x] Clôture isolée bénéficiaire ou déficitaire, résultat par article/lot, taux verrouillé, partage selon contrat et preuve de restauration de trois clôtures fictives (023, 8 scénarios).
- [ ] Activation utilisateur après intégration C01–C06, droits de retrait et réinvestissement, compensations, factures multi-lignes et recette de migration réelle. Voir [EXECUTION_PLAN.md](./EXECUTION_PLAN.md), lot 05.


### Mise en service 024
- [x] Rapprochement de la sauvegarde importée, sauvegarde logique privée avant mise à jour, schéma 017–024, historique des contrôles récupéré sans doublon.
- [x] Accès propriétaire migré sur courriel vérifié et code individuel, 3 tests locaux PASS.
- [x] PWA HTTPS servie depuis GitHub Pages.
- [ ] Connexion des propriétaires réels, confirmation du contrat, validation des opérations dans la V2 et contrôle d'envoi des emails Auth. Pas de bascule automatique depuis Firebase.

### Page principale et Google
- [x] Entrée GitHub Pages dirigée vers V2 (V1 Firebase inchangée); traitement de l'ancien service worker.
- [x] Bouton Google, OAuth Supabase PKCE, retour sécurisé, protection locale et connexion courriel conservée. Test navigateur avec fournisseur simulé et régression UI réussis.
- [x] Fournisseur Google activé par le propriétaire dans Supabase; configuration publique confirmée et départ OAuth HTTP 302 vers Google testé.
- [ ] Connexion Google complète avec chacun des deux propriétaires réels.

### Design Premium Business — 29 décembre 2026
- [x] Identité visuelle vert forêt/sauge/or, écran de connexion, navigation groupée et barre mobile avec scanner central, recherche du menu, tableau de bord avec caisses par devise et raccourcis selon le rôle.
- [x] Régression navigateur simulée : neuf pages, parcours métier, Google PKCE, thème et arabe RTL; contrôle de largeur 375/768/1024/1440 px. Aucune modification des données.
- [ ] Compléter les douze espaces, widgets personnalisables, recherche métier globale, écrans détaillés de la checklist maîtresse et recette sur appareils réels.

### Recette et correction du rattachement — 29 décembre 2026
- [x] Supabase réel, contrôle en lecture seule avant et après correction : 40 fiches de stock présentes dans le magasin importé, mais deux entreprises homonymes avaient été utilisées par les deux comptes. Rattachement explicite demandé par le propriétaire, limité à l'appartenance du second compte vérifié au magasin importé. Deux propriétaires vérifiés, 2 accès au partenariat et 40 fiches préservées. Trace d'administration sans usurper un acteur ; ni écriture comptable, ni suppression, ni modification Firebase. Identités privées exclues du dépôt.
- [x] Navigation : 12 pages distinctes hors accueil (Stock, Achats, Ventes, Lots, Partenariats, Caisses, Rapports, Confirmations, Outils, Entreprises, Historique, Réglages). Séparation des écrans d'achats et de rapports à partir des handlers existants ; pas de duplication du moteur financier.
- [x] Accueil : sélection explicite des espaces, suffixe de distinction des noms homonymes, mémorisation locale du dernier espace autorisé, favoris et activation/désactivation locale de quatre blocs, rapport mensuel réel du périmètre sélectionné. Présentation des états de contrat en attente. Menu financier et prix d'achat masqués au niveau présentation pour les employés (autorisations serveur inchangées).
- [x] Stock : cartes, fiche article, vue groupée et filtre de statut sur la page chargée (50 fiches au maximum), recherche serveur IMEI1/IMEI2 conservée, étiquettes existantes. Pas de total global calculé à partir d'une page.
- [x] Outils locaux : Luhn (contrôle du format seulement) et simulation CAD/DZD, sans API payante ni écriture.
- [x] Protection de la vue pendant le rechargement d'espace ; pas d'action sur un formulaire devenu obsolète pendant ce chargement.
- [ ] Contrat réel importé toujours en brouillon et non approuvé artificiellement. Vérifier la dernière version et recueillir les confirmations distinctes autorisées. Les deux propriétaires du magasin partagent désormais les droits de ce magasin ; ne pas assimiler cette appartenance à une approbation contractuelle.
- [ ] Recette réelle sur iPhone (Google, caméra, impression), parcours métier complets avec fixtures séparées, panier multi-lignes et isolation des factures mixtes, intégration complète des droits FIFO/réinvestissements, filtres/graphes et widgets redimensionnables, push, exports, administration avancée et tests de charge : non validés. La checklist maîtresse reste la référence ; aucun lot déclaré intégralement livré à tort.

### Révision transverse du design — 29 décembre 2026
- [x] Revue des 13 écrans connectés et de la connexion : palette Premium Business conservée, hiérarchie visuelle homogène, alignement haut sur ordinateur, entêtes/icônes, actions primaires/confirmation/destructives distinctes, états vides, erreurs sous les formulaires.
- [x] Huit écrans denses organisés en sous-sections fonctionnelles et option « Vue complète » : Stock, Achats, Ventes, Lots, Caisses, Partenariats, Entreprises, Réglages. Navigation locale sans requête serveur supplémentaire et brouillon préservé en changeant de sous-section.
- [x] Tableaux adaptés aux petits écrans (cartes libellées pour les tableaux larges), champs et boutons agrandis, disposition à une colonne sur petit écran, navigation mobile avec scanner central et saisie manuelle toujours accessible. Arrêt de la caméra en cas d'erreur/annulation ; aucune API supplémentaire.
- [x] Tests Chromium avec API simulée : 13 écrans × 2 configurations (clair FR / sombre AR) × 5 tailles (320, 375, 768, 844 paysage, 1440 px), texte à 125 %, absence de débordement horizontal, cibles d'action, champs libellés, alignement, accès à toutes les sous-sections sans RPC ; contrôle supplémentaire connexion, fiche produit, lot et dialogue scanner. Suites UI métier et OAuth Google simulé réussies.
- [x] CSS source mutualisé puis recompilé, cache PWA shell-21. Aucun changement de données, de logique financière, de permissions ou de configuration Firebase/Supabase.
- [ ] Recette sur appareils réels (Safari iPhone, caméra, installation PWA, impression), traduction arabe exhaustive, contrôle complet lecteur d'écran et contraste, fonctionnalités maîtresses non livrées : restent ouverts. Cette revue porte sur les écrans existants, pas sur la réalisation intégrale de toutes les fonctionnalités du cahier des charges.

### Correctif de recette réelle — erreur 42702 sur l'accueil
- [x] Journaux PostgreSQL : référence ambiguë à id dans la sous-requête des dettes fournisseurs de stock_v2.api_core_016, opération reminders. Migration 025 appliquée : qualification explicite de toutes les colonnes de cette sous-requête, sans modifier les droits ni les données métier.
- [x] Recette Supabase sous contexte de lecture des sessions propriétaires existantes, transaction annulée : 18 lectures accueil/stock/partenariat/rapports réussies sur deux périmètres autorisés ; 34 lectures complémentaires réussies. Le refus attendu des clients dans un périmètre partenariat a été vérifié, et la lecture avec le périmètre magasin a réussi. 40 articles inchangés.
- [x] L'accueil reste accessible si le service des rappels échoue ; message localisé et actualisation existante. Suite navigateur avec erreur 42702 simulée et récupération réussie. Cache shell-22.
- [x] Régression locale PostgreSQL : rappels des dettes à échéance après remboursement partiel, disparition après règlement complet, refus de lecture hors partenariat.
- [ ] Recette Safari avec le compte réel par le propriétaire ; l'option de protection des mots de passe compromis Supabase est toujours désactivée (alerte préexistante).

### Simplification du déverrouillage local
- [x] Après authentification Google ou courriel, activation automatique du coffre local via une clé AES-GCM non exportable conservée par le navigateur dans IndexedDB, séparée par compte. Pas de code supplémentaire pour l'usage normal ; brouillons autorisés et journal d'idempotence toujours chiffrés. Aucun jeton d'authentification ni montant financier en clair ajouté au stockage.
- [x] Ancienne phrase demandée seulement si des opérations ou identifiants de requêtes restent chiffrés par l'ancien système. Copie et vérification des brouillons/identifiants avant retrait des anciens enregistrements, refus en cas de conflit ou phrase erronée. Une fois récupérés, les connexions suivantes ne demandent plus la phrase.
- [x] Tests navigateur : Google simulé, prochaine connexion sans phrase y compris après migration, sauvegarde/restauration chiffrée, idempotence, comptes séparés et régression métier. Cache shell-23.
- [ ] Safari iPhone réel : stockage IndexedDB de la clé à vérifier. La protection automatique dépend du navigateur et de la connexion au compte ; elle ne procure plus la barrière indépendante d'une phrase secrète. Ne pas effacer les données du site en présence de brouillons non synchronisés.

### Centre des invitations — code partenaire
- [x] Migration 026 : liste des invitations envoyées par l'entreprise propriétaire dans le périmètre sélectionné, code disponible jusqu'à acceptation/expiration ou proposition du contrat. Les invitations reçues ne révèlent plus leur code ; saisie par le destinataire obligatoire et courriel vérifié correspondant. Les nouveaux journaux d'audit ne contiennent pas le code généré. Les droits contractuels ne sont pas élargis.
- [x] Partenariats : génération et affichage persistant du code, copier, état/date d'expiration, sélection immédiate du nouveau partenariat. Message explicite lorsqu'un contrat a déjà été proposé ; création d'un autre partenariat possible sans modifier l'existant. Équipe : codes envoyés accessibles également.
- [x] Réglages → Invitations : saisie du code, choix d'une entreprise propriétaire, aide à créer une entreprise avec invitation valide pour un nouveau compte. Pas d'acceptation automatique.
- [x] Tests : régression locale PostgreSQL complète avec restauration, code retrouvé par l'expéditeur, non divulgué au destinataire ni à un tiers, masqué après acceptation ; navigateur simulé génération/retour au partenariat/code persistant ; quatre lectures réelles autorisées validées en transaction annulée, 40 téléphones inchangés. Cache shell-24.
- [ ] Un ajout de partie à un contrat déjà proposé nécessite un workflow distinct de modification contractuelle et consentement des parties ; non livré. Aucun code fictif ou invitation réelle créé pour la recette.

### Recomposition des espaces Premium Business (recette, shell-25)
- [x] Accueil : indicateurs de caisse et rapports mensuels issus des RPC existantes, centre d'action, actions rapides, inventaire, lots, activité et sélecteur d'espaces. Personnalisation conservée, sans polling. Les compteurs paginés sont identifiés comme tels.
- [x] Stock : indicateurs de fiches et filtre de destination sur la page chargée, maintien de la recherche et du détail. Achats : historique séparé, catalogue et formulaire dédiés. Ventes : liste en premier, actions de vente/client et indicateurs sur la page chargée. Lots : cartes avec progression de vente, détail existant. Partenariats : tableau de synthèse et contrats séparés. Caisses : synthèse par devise sans agrégation multidevise. Rapports : comparaison facturation/encaissement. Entreprises : synthèse avec gestion des équipes séparée.
- [x] Cohérence graphique partagée, navigation mobile existante conservée, palette validée et CSS responsive. Aucune migration SQL ni mutation de données.
- [x] Test de rendu des 13 vues avec fixtures existantes (Node VM), filtres de destination, désactivation des rappels, absence de lecture des finances pour les employés. Syntaxe JS contrôlée et CSS régénéré.
- [ ] Navigation et interaction réelles, captures à 320/375/768/1440 px, Safari iPhone et recette de tous les écrans : Chromium absent dans l'environnement d'exécution; ne pas assimiler le test de rendu à une recette navigateur.
- [ ] Le master reste la référence : panier multi-produits transactionnel, filtres globaux serveur, recherche globale, assistant de contrat complet, widgets réordonnables, rapports avancés et traduction exhaustive FR/AR à terminer. Ne pas présenter la V2 comme achevée.

### Panier et filtres — recette isolée shell-26
- [x] Migration locale 027 : vente groupée de 1 à 100 fiches disponibles, même magasin/partenariat/caisse/devise, transaction unique, revalidation serveur des droits et du stock, verrous ordonnés, refus des doublons et replay idempotent. Les ventes unitaires et leur moteur financier sont conservés; chaque ligne possède son propre identifiant de vente. Les réservations avec acompte passent toujours par le parcours unitaire.
- [x] Interface vente : sélection, recherche ou scan, quantités, prix individuels / commun, encaissement intégral ou partiel, allocation proportionnelle au centime, client et échéance pour le crédit, récapitulatif et confirmation. Panier en mémoire par utilisateur et espace (pas encore de brouillon persistant).
- [x] Interface achat : panier avec lignes saisies/scannées ou importées depuis PDF texte/CSV, IMEI2, coûts par devise, destination, fournisseur et référence, validation par la RPC d'import existante, explicitement distincte du financement commun. Achat personnel payé par caisse, transport personnel séparé. Formulaires unitaires conservés dans leur onglet distinct.
- [x] Filtres de stock statut/destination/catégorie appliqués côté serveur avant pagination ; curseurs réinitialisés au changement de filtre. Le compteur affiche toujours les fiches de la page et non un total global.
- [x] Tests de calcul exact (dont 100 lignes) et rendu des 13 vues ; 7 scénarios SQL de panier intégrés à la suite de régression et rejoués avec succès après restauration locale. Aucun test sur les données réelles.
- [ ] Recette navigateur + iPhone réel. Nouveau test Playwright du panier et intégration continue préparés ; ne pas considérer l'interaction comme vérifiée tant que les tests ne sont pas effectivement passés.
- [ ] Encore ouverts : recherche globale multi-espaces, filtres globaux multi-pages et agrégats, reçu groupé persistant/rapport de panier moyen, achats à crédit dans le panier, modification d'une ligne d'achat, brouillons persistants, assistant contrat, personnalisation avancée et traduction complète.
- [x] Sauvegarde logique privée des 61 tables stock_v2 + définitions des deux fonctions remplacées avant migration (40 téléphones ; empreinte SHA256 7a266b7d0bd955bab0a56d31f935b6dd53b216be4b75b81ad0e1e5dbf8bbadf5). Auth et stockage externes hors périmètre.
- [x] Migration 027 appliquée à Supabase V2 après réussite de la recette. Comparaison des empreintes avant/après : 61 tables inchangées, 40 téléphones conservés. RPC activée, rôle anon refusé. Aucun changement Firebase ni import de données.
- [ ] Vérification de l'app principale déployée et Safari réel.
### Correctif espaces / mises de fonds (migration 028, 29 décembre 2026)
- [x] Audit des deux comptes propriétaires : un partenariat actif avec 40 téléphones ; les espaces brouillons sont conservés et séparés.
- [x] Sélecteur limité aux entreprises parties au partenariat ; rôle explicite pour un compte multi-entreprises.
- [x] Mise de fonds versée, marchandises, capital retiré, bénéfices réinvestis, avances et droits nets par partie et devise ; caisses séparées avec rapprochement du journal.
- [x] Version active du contrat et répartition bénéfices/pertes visibles sur la page partenaires.
- [x] Protection SQL contre la double signature par le même compte pour les deux parties ; les votes historiques ne sont pas modifiés.
- [x] Confirmations en attente prioritaires par rapport à l'historique.
- [x] Recette SQL : 39 scénarios métier principaux, plus 46 autres scénarios, répétition sur restauration ; vues rendues localement avec API simulée.
- [x] Migration 028 appliquée en Supabase : 61 empreintes identiques avant/après, 40 téléphones inchangés. Session réelle existante du compte magasin : montants et soldes du journal vérifiés ; accès du compte 04 aux deux parties confirmé dans les adhésions, session réelle à renouveler.
- [x] Recette navigateur GitHub Actions 52588551260 : 13 vues × 2 thèmes/langues × 5 tailles, agrandissement du texte et parcours simulés.
- [ ] Vérification de la session Google du compte 04 et Safari iPhone réel (aucune session Supabase active pour ce compte lors du contrôle).
### Centre partenaires (migration 029)
- [x] Navigation séparée : vue d'ensemble, mes partenariats, mises de fonds, contrats, confirmations, invitations, historique et création.
- [x] Création depuis un magasin propriétaire ; invitation partenaire refusée par PostgreSQL sans magasin enregistré. Invitations déjà émises conservées.
- [x] Contrat actuel et proposition en attente différenciés ; parts, seuil, politique de stock et conditions textuelles préremplis ; total de 100 % vérifié ; confirmation indépendante de toutes les parties.
- [x] Conditions commerciales documentaires versionnées (4000 caractères) ; aucune condition n'est inventée pour les contrats existants et le texte libre ne déclenche pas de règles automatiques.
- [x] Synthèse par devise : stock, encaissements, créances, dettes fournisseurs et caisses ; accès borné au partenariat et rôle sélectionné.
- [x] Historique replié, dernière version active toujours visible et 50 dernières versions consultables.
- [x] Tests PostgreSQL isolés : 41 scénarios principaux + 46 autres, et restauration ; tests de rendu locaux.
- [ ] Vérification GitHub Actions, sauvegarde rapprochée, publication et vérification Supabase.


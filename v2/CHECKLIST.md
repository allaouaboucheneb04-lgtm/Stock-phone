# Stock Phone V2 — état de livraison (28 décembre 2026)

**Développement uniquement**. Ne pas connecter des données réelles ni fusionner avec `main` avant les étapes bloquantes ci-dessous. L'ancien PWA reste en production sur Firebase. Les migrations 001–010 sont dans la branche `stock-phone-v2`.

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
- [x] 45 tables : toutes RLS activées/forcées, aucun accès direct anon/authenticated aux tables privées. RPC anonyme interdit, identité validée et autorisation par portée. 29 scénarios d'intégration SQL réussis et annulés (fixtures fictives, aucune donnée de test conservée).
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
- [~] Clôture de partenariat : garde et clôture finale si toute la caisse, les droits, les avances, les lots, les réserves de change, les dettes et les demandes sont réglés. Liquidation active des pertes et reprise de stock non soldé à développer.
- [~] Étiquettes Code128/QR imprimables avec les bibliothèques déjà présentes dans le dépôt. Scanner caméra via BarcodeDetector si pris en charge ; saisie manuelle sinon. Pas de validation caméra iPhone.
- [x] Réservation avec acompte : cash reçu réservé, application au paiement sans double encaissement, remboursement confirmé après annulation/expiration, blocage des doubles remboursements. Expiration libérée à la nouvelle réservation ou vente ; pas de tâche planifiée.
- [x] Impayés : constatation de la dette résiduelle après confirmation, chiffre d’affaires du lot réduit à la recette réelle, pertes réparties selon le contrat, pas de paiement fictif. Recouvrement ultérieur après clôture non prévu.
- [x] Clôture finale d’un partenariat entièrement réglé : scénario positif testé.
- [x] Tests SQL de bout en bout : 29 scénarios, y compris les 12 précédents, dettes, échéanciers, retraits, reprise, avances sur bénéfices, variation défavorable de change, transferts entre partenariats, retours fournisseurs, corrections de vente et confidentialité ; transaction avec ROLLBACK.

- [x] Bénéfices progressifs : coût total du lot (achat, transport, réparations et frais affectés), montant réellement encaissé, dette restante, part estimée par propriétaire. Avance DZD possible après financement et récupération du coût, avec unanimité ; réserve CAD/DZD et taux moyen courant requis pour les coûts CAD. Écritures distinctes, déduction automatique des avances des droits définitifs, solde négatif visible si le taux change, remboursement confirmé. Scénarios DZD et CAD testés, y compris double avance, dépassement et régularisation. La trésorerie commune et les acomptes réservés sont protégés.
- [x] Transfert sérialisé entre deux partenariats chez le même commerçant algérien : prix convenu DZD, lot local de destination et caisses du commerçant, demandes de confirmation indépendantes et unanimité de chaque contrat. Aucune écriture avant toutes les confirmations, vente et achat atomiques et financés, refus annule les deux demandes, aucun accès à l’identité ou à la caisse de l’autre partenaire. Annulation unilatérale interdite. Scénario intégral à trois identités testé.
- [~] Transfert entre partenariats : ce premier flux couvre les articles sérialisés disponibles, dans un même magasin en Algérie ; transfert en quantité, entre commerçants distincts ou autres devises et annulation coordonnée après application à développer. Le stock n'est pas réservé pendant le vote : le dernier vote revalide la disponibilité et la trésorerie, sans écriture partielle si elles ont changé.

- [x] Retour fournisseur d’un article sérialisé non vendu d’un partenariat : remboursement réel (partiel, intégral ou nul) dans la devise d’achat après confirmation de toutes les parties. Coût d’origine conservé, coût net utilisé pour le bénéfice provisoire et définitif et pour le fonds de récupération CAD, transport et frais non remboursés conservés. Protection contre double remboursement, remboursement supérieur au coût ou achat non financé. Historique et confidentialité testés.
- [x] Remplacement fournisseur sans nouvelle dépense : ancien/nouvel IMEI ou série, coût et financement conservés, confirmation unanime, historique non modifiable. Article disponible ou en incident, avant toute vente, sans acompte détenu.
- [x] Correction de prix d’une vente commune à un article dans un lot ouvert : ancienne valeur et versions conservées, montant déjà encaissé inchangé, nouvel échéancier simple ou multi-dates, confirmation unanime. Prix inférieur à l’encaissement refusé (remboursement distinct nécessaire), demande devenue obsolète après paiement refusée, dette, impayé et bénéfice recalculés à partir du prix corrigé. Annulation unilatérale du transfert et correction des lots clôturés toujours interdites.
- [~] Retours et corrections : traitement des achats personnels, des quantités, des retours avec une dette fournisseur encore ouverte, des remplacements avec différence de prix et des corrections après clôture à compléter. Les modifications de vente autres que le prix et l’échéancier restent à développer.

## Interface écrite (à valider en situation réelle)

- [x] PWA séparée `v2/app/`, pages Accueil, Entreprises, Partenariats, Lots, Stock, Ventes, Caisses, Confirmations, Historique, Réglages. Formulaires sur RPC réel, pas une application de démonstration statique.
- [x] Connexion native Supabase de test par courriel/mot de passe, déconnexion. Les comptes de production Firebase ne sont pas automatiquement migrés.
- [~] Français et arabe : sélection de langue, direction RTL et traduction de nombreux libellés. Reste à compléter la traduction des états, erreurs et libellés secondaires.
- [~] Reçu imprimable minimal. PDF/partage natif et facture détaillée non finalisés.
- [~] Hors ligne : shell PWA statique, lectures déjà consultées conservées en mémoire, brouillons réception/déplacement en mémoire + synchronisation manuelle avec ID de requête. Aucun état financier finalisé hors ligne. Pas de stockage durable des brouillons hors session ni de résolution avancée de conflits.
- [~] La liste est paginée sur stock/lots/ventes ; sélection et recherche globale de grandes quantités à compléter. Interface employés à compléter notamment la découverte de leurs partenariats, les permissions de réception et la navigation.
- [x] Test navigateur automatisé réussi sur écran mobile 390 px : connexion simulée, 9 pages, détail lot, montant 100,25 converti en 10 025 centimes, demande d'approbation, avance sur bénéfice, choix de destination et demande de transfert, demande de remplacement fournisseur et correction de vente, arabe RTL, absence de débordement horizontal et d'erreur JavaScript, déconnexion. Réseau simulé ; pas de preuve de connexion réelle.

## À terminer avant mise en service

- [ ] Intégration Firebase Auth tierce (projet `stock-phone-8179e`, rôle authenticated avec custom claim administrateur, jeton, configuration Supabase, tests Google et iPhone) OU migration d'identités explicitement autorisée. Tester MFA facultative et sessions réelles.
- [ ] Sauvegarde Firebase intégrale avant migration, export comptes/auth, règles et données, déduplication IMEI, mapping source → destination, rapprochement vente/lot/caisse, validation manuelle des incohérences. Aucune migration réelle exécutée. Script `ops/backup.sh` pour schéma SQL fourni, pas de planification active ou d'essai de restauration.
- [ ] Étendre les retours/remplacements fournisseur aux achats personnels, quantités, dette ouverte et différence de prix ; étendre le transfert entre partenariats aux quantités, autres commerçants/devises et retour coordonné. Transfert sérialisé DZD chez le même commerçant, apports marchandises, dettes fournisseurs et réinvestissement clôturé : réalisés (voir Phase 2).
- [ ] Clôture complète d'un partenariat (liquidation ou reprise), répartition exceptionnelle des pertes/indemnités par incident, règles de contrat plus fines, dépenses générales hors lot. Les pourcentages nouveaux peuvent être appliqués aux lots **sans vente** ; répartition du reliquat d'un lot partiellement vendu à développer.
- [ ] Ventes à crédit : rappels push. Distribution progressive par avance confirmée avec régularisation du taux : réalisée. Calendrier multi-échéances et créances irrécouvrables confirmées réalisés ; récupération d’une créance déjà passée en perte à développer.
- [ ] Libération automatique en arrière-plan des réservations expirées (réservation avec acompte réalisée), échange/reprise avec affectation au stock partagé (reprise privée intégrée), retour après clôture par ajustement comptable, modifications de vente au-delà du prix et de l’échéancier (correction financière avant clôture réalisée).
- [ ] Frais en EUR et autres devises : le coût est enregistré, mais la clôture refuse les devises sans conversion convenue. Pas de conversion arbitraire. DZD/CAD seuls fonctionnent pour clôturer.
- [ ] Scan caméra fiable iPhone et Android, import PDF fournisseurs multi-fournisseurs, vérification IMEI existante à réintégrer. Recherche, seuils d’alerte et étiquettes imprimables intégrés.
- [ ] Catégories prédéfinies et catalogue réutilisable, coût moyen des stocks non sérialisés agrégés ; aujourd'hui les catégories sont saisies au niveau produit et le coût est au niveau de chaque ligne de quantité.
- [ ] Rappels, notifications push configurables, rapports mensuels complets (flux de caisse réalisé), clôture comptable manuelle, tableaux de rentabilité consolidés et relevés de caisse.
- [ ] Administration technique et tickets d'accès temporaire consentis (aucun superadmin applicatif financier exposé actuellement), audit complet des modifications de valeur.
- [ ] Déploiement HTTPS de test distinct, test navigateur réel avec deux comptes et téléphones, tests de charge et concurrence, test de restauration et revue de sécurité indépendante avant publication.
- [ ] Sauvegardes quotidiennes vérifiées sur un stockage protégé, politique de rétention, sauvegarde avant chaque publication, aucun coût d'hébergement supplémentaire sans décision du propriétaire.

## Réexécution des tests

Appliquer les migrations dans l'ordre à une base de développement vide Supabase (PG17). Exécuter `tests/business_phase2_regression.sql` avec le compte administrateur du projet **de test** : le script simule des JWT dans une transaction, passe au rôle authenticated, appelle l'API publique puis ROLLBACK. Le résultat attendu est 29 scénarios réussis.

Serveur local : `python -m http.server 8765 --directory v2/app`. Exécuter `node v2/tests/ui_smoke.cjs` avec Playwright et Chromium installés (`CHROMIUM_PATH` facultatif). Ce test intercepte le réseau : il vérifie l'interface, pas la configuration réelle de connexion.

## Décisions provisoires explicites

- Montants enregistrés en centimes, taux CAD/DZD calculés en décimal PostgreSQL ; la comptabilité officielle et les obligations fiscales restent hors périmètre.
- Aucun changement de configuration ni de données dans Firebase de production.
- Un remboursement fournisseur est déduit du coût d’achat et crédité dans la caisse dans sa devise d’origine ; il ne constitue pas une vente. Un remplacement sans différence de prix ne crée aucune écriture de caisse. La correction de prix conserve les paiements déjà reçus et les anciennes versions de l’échéancier.
- Le backend refuse les clôtures incomplètes et les opérations non implémentées plutôt que d'inventer les résultats.
- Les retraits ordinaires et le réinvestissement restent fondés sur les droits des lots clôturés, nets des avances déjà versées. Les avances sur bénéfice sont possibles après récupération du coût complet du lot (et non téléphone par téléphone), unanimité, contrôle du cash disponible et, pour CAD, récupération suffisante au taux courant. Une avance n’est pas un bénéfice définitif : la réserve de change est commune et non réservée par lot avant clôture, et une régularisation peut être nécessaire après une hausse du taux ou un retour. Le calcul est conservateur en arrondissant chaque part provisoire vers le bas.
- L'absence de politique RLS sur les tables privées est volontaire : refus par défaut. Le point d'entrée RPC effectue l'autorisation et n'accorde pas de droits bruts sur les tables. Ne pas exposer le schéma privé au Data API.
- Le script de sauvegarde couvre le schéma Stock Phone SQL, pas le système Auth ni Firebase : ces exports sont à planifier et tester séparément.

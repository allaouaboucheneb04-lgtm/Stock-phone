# Stock Phone V2 — état de livraison (28 décembre 2026)

**Développement uniquement**. Ne pas connecter des données réelles ni fusionner avec `main` avant les étapes bloquantes ci-dessous. L'ancien PWA reste en production sur Firebase. Les migrations 001–006 sont dans la branche `stock-phone-v2`.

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
- [x] 33 tables : toutes RLS activées/forcées, aucun accès direct anon/authenticated aux tables privées. RPC anonyme interdit, identité validée et autorisation par portée. 12 scénarios d'intégration SQL réussis et annulés (fixtures fictives, aucune donnée de test conservée).
- [x] Pages de 50 lignes côté API, index principaux, pas de synchronisation par interrogation répétitive, aucune clé de service incorporée au client.

## Interface écrite (à valider en situation réelle)

- [x] PWA séparée `v2/app/`, pages Accueil, Entreprises, Partenariats, Lots, Stock, Ventes, Caisses, Confirmations, Historique, Réglages. Formulaires sur RPC réel, pas une application de démonstration statique.
- [x] Connexion native Supabase de test par courriel/mot de passe, déconnexion. Les comptes de production Firebase ne sont pas automatiquement migrés.
- [~] Français et arabe : sélection de langue, direction RTL et traduction de nombreux libellés. Reste à compléter la traduction des états, erreurs et libellés secondaires.
- [~] Reçu imprimable minimal. PDF/partage natif et facture détaillée non finalisés.
- [~] Hors ligne : shell PWA statique, lectures déjà consultées conservées en mémoire, brouillons réception/déplacement en mémoire + synchronisation manuelle avec ID de requête. Aucun état financier finalisé hors ligne. Pas de stockage durable des brouillons hors session ni de résolution avancée de conflits.
- [~] La liste est paginée sur stock/lots/ventes ; sélection et recherche globale de grandes quantités à compléter. Interface employés à compléter notamment la découverte de leurs partenariats, les permissions de réception et la navigation.
- [x] Test navigateur automatisé réussi sur écran mobile 390 px : connexion simulée, 9 pages, détail lot, montant 100,25 converti en 10 025 centimes, demande d'approbation, arabe RTL, absence de débordement horizontal et d'erreur JavaScript, déconnexion. Réseau simulé ; pas de preuve de connexion réelle.

## À terminer avant mise en service

- [ ] Intégration Firebase Auth tierce (projet `stock-phone-8179e`, rôle authenticated avec custom claim administrateur, jeton, configuration Supabase, tests Google et iPhone) OU migration d'identités explicitement autorisée. Tester MFA facultative et sessions réelles.
- [ ] Sauvegarde Firebase intégrale avant migration, export comptes/auth, règles et données, déduplication IMEI, mapping source → destination, rapprochement vente/lot/caisse, validation manuelle des incohérences. Aucune migration réelle exécutée. Script `ops/backup.sh` pour schéma SQL fourni, pas de planification active ou d'essai de restauration.
- [ ] Apport de marchandises évalué et accepté, dettes fournisseurs et retours/remplacements fournisseur, achats à crédit ; réinvestissement explicite de bénéfices et transferts de stock entre partenariats avec tous les propriétaires.
- [ ] Retraits différés, clôture complète d'un partenariat (liquidation ou reprise), répartition exceptionnelle des pertes/indemnités par incident, règles de contrat plus fines, dépenses générales hors lot. Les pourcentages nouveaux peuvent être appliqués aux lots **sans vente** ; répartition du reliquat d'un lot partiellement vendu à développer.
- [ ] Ventes à crédit : calendrier multi-échéances, rappels, définition de bénéfice distribuable progressivement après récupération du coût, traitement des créances irrécouvrables.
- [ ] Réservations avec acompte et libération automatique, échange/reprise (une vente normale + achat local distinct, mais flux guidé non intégré), retour après clôture par ajustement comptable, modification de vente avec validation au lieu de seule annulation.
- [ ] Frais en EUR et autres devises : le coût est enregistré, mais la clôture refuse les devises sans conversion convenue. Pas de conversion arbitraire. DZD/CAD seuls fonctionnent pour clôturer.
- [ ] Scans caméra rapides IMEI/QR, import PDF fournisseurs multi-fournisseurs, impression codes-barres, vérification IMEI existante à réintégrer ; seuils de stock et alertes.
- [ ] Catégories prédéfinies et catalogue réutilisable, coût moyen des stocks non sérialisés agrégés ; aujourd'hui les catégories sont saisies au niveau produit et le coût est au niveau de chaque ligne de quantité.
- [ ] Rappels, notifications push configurables, rapports mensuels, clôture comptable manuelle, tableaux de rentabilité consolidés et relevés de caisse.
- [ ] Administration technique et tickets d'accès temporaire consentis (aucun superadmin applicatif financier exposé actuellement), audit complet des modifications de valeur.
- [ ] Déploiement HTTPS de test distinct, test navigateur réel avec deux comptes et téléphones, tests de charge et concurrence, test de restauration et revue de sécurité indépendante avant publication.
- [ ] Sauvegardes quotidiennes vérifiées sur un stockage protégé, politique de rétention, sauvegarde avant chaque publication, aucun coût d'hébergement supplémentaire sans décision du propriétaire.

## Réexécution des tests

Appliquer les migrations dans l'ordre à une base de développement vide Supabase (PG17). Exécuter `tests/business_extended.sql` avec le compte administrateur du projet **de test** : le script simule des JWT dans une transaction, passe au rôle authenticated, appelle l'API publique puis ROLLBACK. Le résultat attendu est 12 scénarios réussis.

Serveur local : `python -m http.server 8765 --directory v2/app`. Exécuter `node v2/tests/ui_smoke.cjs` avec Playwright et Chromium installés (`CHROMIUM_PATH` facultatif). Ce test intercepte le réseau : il vérifie l'interface, pas la configuration réelle de connexion.

## Décisions provisoires explicites

- Montants enregistrés en centimes, taux CAD/DZD calculés en décimal PostgreSQL ; la comptabilité officielle et les obligations fiscales restent hors périmètre.
- Aucun changement de configuration ni de données dans Firebase de production.
- Le backend refuse les clôtures incomplètes et les opérations non implémentées plutôt que d'inventer les résultats.
- Les bénéfices utilisables pour les retraits, à ce stade, sont ceux des lots clôturés. Le versement progressif en cas de crédit reste à construire.
- L'absence de politique RLS sur les tables privées est volontaire : refus par défaut. Le point d'entrée RPC effectue l'autorisation et n'accorde pas de droits bruts sur les tables. Ne pas exposer le schéma privé au Data API.
- Le script de sauvegarde couvre le schéma Stock Phone SQL, pas le système Auth ni Firebase : ces exports sont à planifier et tester séparément.

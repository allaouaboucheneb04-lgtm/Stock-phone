# Stock Phone V2 — Checklist maîtresse consolidée

**Exécution :** utiliser [EXECUTION_PLAN.md](./EXECUTION_PLAN.md), la checklist de développement unique. Ce document reste le cahier des décisions de conception. Les 240 décisions des 16 modules + les 15 corrections C01–C15 (255 IDs au total) y sont attribuées une seule fois. Une case cochée de conception (notamment LOG01–LOG15) n'est pas une preuve de livraison.
29 décembre 2026 | Branche stock-phone-v2 | V1 protégée

**Suivi :** chaque ligne doit être développée, testée, validée puis intégrée. Les cases non cochées ne signifient pas nécessairement que le code est absent. Aucun nouveau test ni déploiement confirmé à cette date. Conserver le commit, le résultat du test et la date de validation pour chaque élément.

## 0. Référence historique et règles de consolidation
Source : [ancienne checklist GitHub du 28 décembre](https://github.com/allaouaboucheneb04-lgtm/Stock-phone/blob/stock-phone-v2/v2/CHECKLIST.md). Les résultats historiques ci-dessous sont déclarés dans cette source, non réexécutés. Les décisions C01–C15 priment sur les anciennes règles incompatibles.

| Domaine | Existant déclaré | Travail restant |
|---|---|---|
| Sécurité | 53 tables RLS forcée, RPC privé, 37 scénarios SQL | Retester isolation, factures mixtes, permissions |
| Finance | Caisses, avances, apports, dettes, taux pondéré, bénéfices progressifs | C01–C07, rapprochement et clôture |
| Commerce | Vente unitaire, crédit, échéanciers, acomptes, reprise privée | Panier mixte, client facultatif, corrections par ligne |
| Logistique | Lots, réception partielle, déplacements | Destination commerciale, contrôle facture et lots mixtes |
| Interface | PWA, 9 pages testées avec réseau simulé, RTL partiel | Nouveau design, appareils réels |
| Hors ligne | Brouillons réception/déplacement AES-GCM, ID requête serveur | Vente hors ligne, retry et conflits |
| Import | PDF texte/CSV local, 1–100 lignes, référence unique | OCR, formats complexes, affectation mixte |
| Exploitation | Script backup SQL, cron réservations 15 min déclaré actif en dev | Sauvegardes Auth/Firebase, restauration, vérification cron |

## A. Les 15 corrections validées (prioritaires)
- [ ] C01 — Taux moyen pondéré par provenance du capital réinvesti; modification manuelle approuvée; historique et résultats définitifs préservés.
- [ ] C02 — Transferts FIFO par lot ancien, uniquement ventes encaissées non affectées; allocation par téléphone, partielle possible; surplus vers lot suivant; priorité maintenue après récupération du capital.
- [ ] C03 — Capital récupéré distinct du lot commercial terminé; réinvestissement possible avant dernière vente; bénéfices après récupération du capital et charges.
- [ ] C04 — Clôture déficitaire après règlement de toutes obligations; perte répartie selon contrat.
- [ ] C05 — Correction après distribution: approbation, motif, remboursement ou déduction future, historique immuable.
- [ ] C06 — Paiements comptés une seule fois; allocation par ligne, lot et partenariat; paiements partiels; rapprochement exact.
- [ ] C07 — Correction par téléphone sur facture mixte; seuls partenaires concernés approuvent; régularisation paiement. Partenaire voit uniquement fiche de vente de son partenariat, jamais facture originale, total global ou autres lignes; mêmes restrictions PDF, exports, API et statistiques.
- [ ] C08 — Client facultatif pour vente intégralement payée; obligatoire crédit ou réservation avec acompte.
- [ ] C09 — Vente Canada uniquement via magasin Canada; affectation commerciale à l'achat; téléphones destinés au magasin algérien exclus du stock commercial Canada, non vendables au Canada; accessibles pour préparation et expédition.
- [ ] C10 — Identifiant interne unique; IMEI1/IMEI2 liés, recherche par chacun, unicité entre espaces autorisés sans fuite interentreprise.
- [ ] C11 — Réception partielle sur facture unique; contrôle scan ou manuel; seuls reçus en stock physique; dette fournisseur séparée.
- [ ] C12 — API IMEI payante sur demande autorisée uniquement; scan interne sans appel externe; cache si autorisé.
- [ ] C13 — Modules actifs / en désactivation (règlement des obligations uniquement) / désactivés (historique conservé).
- [ ] C14 — Identifiant idempotent persistant dès création hors ligne; retry sans doublon; vérifier protection serveur existante.
- [ ] C15 — Pagination 50, index, cache, synchronisation différentielle, temps réel ciblé, coûts par entreprise, tests de charge.

## B. Architecture et sécurité
- [ ] Audit complet des scripts 001–016 et des fonctions finales redéfinies; inventorier code réutilisable et écarts.
- [ ] Confirmer PostgreSQL/Supabase après audit; environnement dev/test séparé; V1 et production intactes.
- [ ] Authentification sécurisée, Google et courriel vérifié; invitations par code acceptées dans réglages; contrôle serveur; 2FA facultative.
- [ ] Multi-entreprises, multi-magasins Canada/Algérie, multi-partenariats; rôles par espace et affectation manuelle multi-magasins.
- [ ] Superadmin plateforme distinct des propriétaires; support temporaire autorisé et audité; aucun accès libre aux données clients.
- [ ] Permissions personnalisées par magasin et employé; révocation immédiate, historique conservé; confidentialité des coûts et bénéfices.
- [ ] Isolation serveur de chaque entreprise, partenariat, magasin et document; tests négatifs API/RLS avec comptes distincts et identifiants manipulés.
- [ ] Approbations des opérations communes sensibles; refus motivé et correction proposée; rappels; audit immuable; transactions atomiques.
- [ ] Sauvegardes quotidiennes et avant mises à jour; restauration testée; export sélectif/complet Excel CSV ZIP selon droits.

## C. Inventaire, catalogue et scanner
- [ ] Catalogue hybride commun et références privées, catégories configurables, dédoublonnage; prix privés.
- [ ] Suivi IMEI, numéro de série ou quantité; accessoires et autres produits; activation par magasin.
- [ ] Stock global, Canada, Algérie, transit, privé/commun; localisation physique distincte de propriété et destination commerciale.
- [ ] Vue groupée modèle/variante et individuelle; filtres, recherche, sélection multiple; fiche passeport (infos, finance, historique, documents).
- [ ] Scanner central caméra directe, QR/code-barres/IMEI, saisie manuelle, actions selon statut et droits; scan lot rapide, validation finale.
- [ ] Sons/vibrations conformes, non conformes, doublons; contrôle interne gratuit; étiquettes QR/code-barres et impression.
- [ ] Inventaire physique complet/partiel; écarts, investigation et corrections justifiées; aucune perte automatique.
- [ ] Prix par modèle, état, magasin, partenariat, IMEI; détail/gros, minimum, remises autorisées, historique et alerte perte.

## D. Achats, ventes et clients
- [ ] Panier intelligent achat/vente; scan multiple, prix commun/individuel, brouillon, récapitulatif.
- [ ] Import facture PDF/image/CSV selon formats réellement supportés; OCR à évaluer; validation manuelle ou scan par article; doublons fournisseurs.
- [ ] Facture achat mixte unique; affectation par IMEI aux espaces privés/communs; coûts et dettes répartis; vue partenaire limitée.
- [ ] Fournisseurs, historique, dettes, paiements, retours et avoirs.
- [ ] Vente mixte: une facture client, allocation par ligne, prix global/remise de gros répartis et affichés avant confirmation.
- [ ] Vente comptant/carte/crédit/partielle; échéances, encaissements, limites crédit, impayés; client occasionnel anonyme.
- [ ] Réservations, acomptes, expiration, remboursement; reprises, retours, échanges, garanties configurables et légales.
- [ ] Clients réguliers/pro, prix personnalisés, relevés, historique et confidentialité.
- [ ] Factures, reçus, devis, bons livraison, avoirs, garanties; logo, numérotation, taxes configurables; PDF A4, thermique 58/80 mm; partage WhatsApp/courriel, QR sécurisé, réimpression.
- [ ] Réparation/microsoudure reportée (hors périmètre initial).

## E. Logistique
- [ ] Sélection ou scan du lot à expédier; lots mixtes et transporteurs; contrôle avant départ et à arrivée.
- [ ] Suivi Canada → transit → Algérie; réception partielle, confirmation destinataire; écarts, incidents, preuves, historique.
- [ ] Frais transport répartis par quantité par défaut, valeur ou manuel; somme exacte, ventilation par téléphone et partenariat.
- [ ] Pertes/vols/dommages, remboursements et responsabilité selon contrat ou accord exceptionnel; pas de responsabilité automatique.

## F. Finances et partenariats
- [ ] Comptes CAD/DZD, caisses multiples, cash par défaut Algérie, banque/cartes Canada; séparation privé/commun.
- [ ] Journal financier équilibré et auditable; capital, recettes, dépenses, dettes, créances, avances personnelles, remboursements et transferts distincts.
- [ ] Capital initial par partenaire, bénéfices, retraits, réinvestissements, valeur actuelle; capital distinct des bénéfices; pourcentages selon contrat.
- [ ] Lots indépendants et capital tournant; valorisation par taux moyen uniquement; taux réels des transferts conservés; pas de réécriture rétroactive.
- [ ] Risque de change jusqu'à récupération Canada ou retrait définitif; allocation FIFO sur encaissements disponibles; bénéfices récupérés après capital et charges; marge téléphone distincte.
- [ ] Charges privées ou communes au choix du magasin selon accord; financements personnels à régulariser; rapprochement et soldes.
- [ ] Contrats versionnés, approbations, plusieurs partenaires, investisseurs passifs, droits personnalisés; droits antérieurs préservés.
- [ ] Entrée/sortie partenaire, apport/rachat, règlement individuel; clôture partenariat par liquidation/rachat/partage; archive.
- [ ] Litiges isolés, preuves et décisions auditées; autres opérations continuent.
- [ ] Caisse employé configurable: ouverture, recettes, écarts justifiés, remise et confirmation, dépenses selon droits.
- [ ] Rapports de rentabilité, ventes, stock, rotation, employés, fournisseurs, partenaires, pertes et dépenses; filtres et exports autorisés.

## G. Design et expérience (15 décisions validées)
- [ ] D01 Scanner central permanent, caméra directe, actions contextuelles.
- [x] D02 Menu moderne par espaces Commerce/Finance/Administration, favoris locaux par compte/espace et recherche du menu. Recette navigateur simulée du 29/12/2026 ; voir CHECKLIST.md.
- [ ] D03 Tableau de bord par rôle, widgets personnalisables.
- [ ] D04 Inventaire groupé/individuel, filtres et opérations multiples.
- [ ] D05 Panier intelligent achats/ventes.
- [ ] D06 Centre logistique avec progression, suivi/contrôle/finances.
- [ ] D07 Centre financier type banque, CAD/DA, filtres, détails, privé/commun.
- [ ] D08 Espace indépendant par partenariat, résumé/capital/activité/contrat; partenaire acheteur actif au Canada.
- [ ] D09 Centre d'action notifications à traiter/activité/historique; push et internes personnalisables.
- [ ] D10 Recherche globale et locale, factures visibles selon droits, totaux filtrés, pagination.
- [ ] D11 Passeport numérique par téléphone.
- [ ] D12 Centre de gestion magasins/employés, invitations et permissions.
- [ ] D13 Centre analytique et rapports.
- [ ] D14 Mobile navigation basse, tablette POS, desktop sidebar; PWA responsive; tester caméra et imprimantes réelles.
- [ ] D15 Premium Business: #142c23, #8dbda1, #d6ad70, #f5f6f8; stockphone. logo téléphone/check; clair/sombre, FR/AR RTL, accessibilité, animations désactivables, chargement progressif, erreurs explicites.
- [ ] Configuration modulaire à la création magasin/partenariat et réglages ultérieurs; menus dynamiques, dépendances et accords communs.
- [ ] Onboarding simple, raccourcis, interface adaptée au rôle, brouillons et indicateur de synchronisation.

## H. Hors ligne, exploitation et coûts
- [ ] Cache local isolé par compte et espace; purge à déconnexion; brouillons persistants; synchronisation différentielle et idempotence.
- [ ] Vente hors ligne provisoire, conflits détectés; responsable vérifie statut réel, réservation ou erreur et corrige selon droits; pas de préaffectation obligatoire aux employés.
- [ ] Approbations financières sensibles en ligne uniquement; conflits sans double comptabilisation.
- [ ] Superadmin: modules, catégories, champs, quotas, feature flags, maintenance et futurs abonnements configurables dans les limites des fonctions existantes.
- [ ] Lancement privé, isolation multi-entreprise prête pour commercialisation; pas d'inscription publique ni paiement abonnement initial.
- [ ] Alertes consommation 50/75/90/100 %, quotas configurables, limiter fonctions non essentielles; surveiller API externes, stockage et coûts.

## I. Tests et migration — portes de validation
- [ ] Reproduire les tests SQL existants (37 scénarios et 53 tables RLS annoncés dans ancien checklist, non revérifiés).
- [ ] Tests C01–C15: taux 177 sur 5k@173 + 3k@175 + 2k@190; FIFO 6k/2k; capital 28k récupéré avec 8/40 restants; perte 2k; correction 600; facture 300k non triplée; confidentialité mixte; client anonyme; destination Canada; double IMEI; réception 35/40; zéro appel API ordinaire; désactivation crédit; retry; charge.
- [ ] Tests concurrence, arrondis CAD/DZD, remboursements, paiements partiels, changements de contrat, pertes, restauration, refus accès interentreprises.
- [ ] Tests iPhone/Android/tablette/desktop, FR/AR RTL, scanner réel, impression, offline/reconnexion, accessibilité et performance.
- [ ] Inventaire Firebase, sauvegarde intégrale, sélection des données utiles, mapping, dédoublonnage, migration à blanc et rapprochement stock/finance.
- [ ] Validation utilisateur module par module; plan retour arrière; migration et production uniquement après accord explicite.

## J. Journal de suivi
| ID | Développé (commit) | Test (preuve) | Validation utilisateur | Intégré (version/date) |
|---|---|---|---|---|
| C01–C15 | À faire / vérifier | À exécuter | Règles validées | Non confirmé |

Décisions techniques encore à vérifier : architecture définitive après audit, modalités de transfert de propriété privé/partenariat, compatibilité imprimantes et API, données réelles à migrer. Ne pas inventer les règles manquantes. Mettre à jour cette checklist à chaque modification; ne jamais cocher sans preuve.

## K. Compléments récupérés de l’ancienne checklist — à conserver et retester
- [ ] Apports en marchandises sans crédit fictif en caisse; financement unique; avances personnelles et remboursements; dette fournisseur avec échéances et blocage du surpaiement.
- [ ] Retraits différés de capital/bénéfice : réserver le droit, confirmer paiement ou annulation; éviter double paiement; réinvestissement DZD sans mouvement fictif de caisse.
- [ ] Échéanciers multi-dates : somme exacte, affectation par échéance; impayés approuvés sans paiement fictif; recouvrement après passage en perte à développer.
- [ ] Reprise privée atomique : vente commune encaissée, reprise payée en caisse privée, invisible au partenaire; reprise commune à compléter.
- [ ] Seuils de stock minimum par magasin/modèle/catégorie; recherche exacte IMEI/série; alertes.
- [ ] Acompte réservé jusqu’à application ou remboursement confirmé; expiration automatique toutes les 15 minutes (cron dev à vérifier); pas de remboursement automatique.
- [ ] Transfert entre partenariats : conserver flux sérialisé DZD même commerçant avec approbations des deux contrats, revalidation stock/caisse au dernier vote, atomicité, refus coordonné; étendre quantités, commerçants/devises et annulation coordonnée selon règles validées.
- [ ] Retour fournisseur : remboursement réel partiel/intégral/nul dans devise originale, coût original conservé, coût net recalculé; remplacement IMEI sans frais sans écriture fictive; étendre privé, quantités, dette ouverte, différence de prix.
- [ ] Corrections : conserver versions prix/échéancier, motif, paiements; remboursement distinct si prix inférieur à encaissé; revalidation des demandes devenues obsolètes; étendre après clôture et multi-articles.
- [ ] Dépenses générales communes distinctes des coûts du lot; répartition exceptionnelle des pertes par incident; autres devises uniquement avec conversion convenue.
- [ ] Liquidation : instantané droits/caisses, consentement explicite pour renonciation résiduelle; reprise en nature à développer.
- [ ] Rapports mensuels par devise/type, clôture mensuelle passée avec instantané approuvé; ne pas présenter comme comptabilité réglementaire complète.
- [ ] Montants en unités mineures entières, taux décimaux PostgreSQL, arrondis déterministes et somme exacte des parts; aucune clé de service côté client.
- [ ] Auth : choisir intégration Firebase tierce (claims, jetons, Google/iPhone) ou migration explicitement autorisée; tester sessions réelles et MFA.
- [ ] Vérifier sécurité des brouillons chiffrés, purge et réauthentification; ne pas conserver jetons ou données financières non protégées.
- [ ] Réexécuter migrations 001–016 sur base dev vide PG17, tests/business_phase2_regression.sql avec ROLLBACK, vérifier RLS et cron.job; tests/ui_smoke.cjs et tests/local_tools.cjs avec Chromium/Playwright. Réseau simulé ne vaut pas test réel.
- [ ] Déploiement HTTPS de test séparé, deux comptes et appareils réels, revue sécurité indépendante, restauration et concurrence avant publication.
- [ ] Sauvegarde SQL + Auth + Firebase séparées, rétention protégée, aucun coût supplémentaire sans décision propriétaire.

## L. Arbitrages et dépendances
- C01–C04 remplacent réserve globale seule, clôture exigeant stock épuisé et récupération intégrale. Conserver historiques et calculs d’origine.
- C05/C07 remplacent interdiction de correction après clôture et limitation à une ligne.
- C08 remplace client obligatoire; C09 impose destination commerciale et magasin Canada pour vente Canada.
- C14 réutilise idempotence serveur existante; vérifier persistance du même identifiant côté client.
- Ne pas étendre automatiquement les anciennes fonctions de réparation : module réparation reporté; incidents et frais restent suivis.
- Ordre : sécurité et modèle de données → moteur financier → commerce/stock/logistique → interface/offline → tests → migration.
- Chaque ticket référence les ID concernés et la preuve de test; aucune case cochée sur la seule base d’une ancienne déclaration.

## M. Design System CSS — 15 décisions validées
Référence unique pour l'implémentation visuelle de D01–D15; ne pas dupliquer les styles dans chaque page. Choix utilisateur approuvés; cases réservées à l'implémentation et aux tests.
- [ ] CSS01 Cartes Premium : métriques vert profond/or, valeurs blanches, tendances sauge; cartes secondaires sobres.
- [ ] CSS02 Boutons partagés : scanner vert, confirmation or, secondaire contour, destructif rouge; icônes, focus, états désactivé/chargement.
- [ ] CSS03 Listes/grilles réutilisables, recherche/filtres, prix selon droits.
- [ ] CSS04 Formulaires : essentiels visibles, sections facultatives repliables, préremplissage connu, brouillons et validation accessible.
- [ ] CSS05 Confirmation contextuelle : panneau bas mobile, modal desktop, résumé des opérations sensibles, erreurs explicites et notifications discrètes.
- [ ] CSS06 Typographie adaptative FR/AR, chiffres tabulaires, hiérarchie des montants, taille ajustable; polices système compatibles.
- [ ] CSS07 Statuts sémantiques : couleur + icône + texte; disponible, transit, réservé, vendu, incident et autres états métier; version compacte.
- [ ] CSS08 Graphiques interactifs, périodes comparées, filtres et détails; réutiliser les données chargées, respecter permissions.
- [ ] CSS09 Thèmes clair/sombre/auto, identité Premium et contrastes accessibles.
- [ ] CSS10 Densité compact/normal (défaut)/confort, cibles tactiles préservées.
- [ ] CSS11 Thèmes professionnels prédéfinis et logo entreprise/documents; identité Stock Phone conservée; préférences isolées par espace/utilisateur selon leur portée.
- [ ] CSS12 Transitions 150–200 ms, skeletons, retours visuels; désactivation et prefers-reduced-motion.
- [ ] CSS13 Tableaux : en-têtes fixes, colonnes personnalisables, tri, filtres, sélection, pagination et export autorisé; préférences mémorisées.
- [ ] CSS14 Scanner Premium : cadre, lampe si disponible, compteur, résultats continus, doublons, sons/vibrations, saisie manuelle et validation finale.
- [ ] CSS15 Architecture modulaire et composants partagés; un seul point d'entrée CSS en production.

### Règle de maintenance : modifier une seule fois
- [ ] Source unique des valeurs : tokens.css (palette #142c23, #8dbda1, #d6ad70, #f5f6f8; couleurs sémantiques, tailles, rayons, espacements, ombres, typographie, durées, niveaux de superposition). Utiliser des variables CSS sémantiques dans les composants; aucune couleur de marque répétée dans les pages.
- [ ] Modules : base.css, layout.css, components.css, tables.css, themes.css, responsive.css, scanner.css, animations.css, print.css, rtl.css. Chaque règle a un propriétaire unique; composants spécialisés seulement si nécessaire.
- [ ] Composants HTML/JS réutilisables (cartes, boutons, champs, tableaux, statuts, modals, notifications, skeletons, navigation) avec variantes et états standardisés. Les pages composent ces éléments, sans recopier leurs styles ou leur logique visuelle.
- [ ] Thèmes et densités via attributs racine et surcharge de tokens; propriétés logiques CSS pour RTL; pas de duplication intégrale par thème, langue ou appareil. Préférences locales sans lecture réseau à chaque rendu.
- [ ] Conserver style.css comme point d'entrée stable; assembler/minifier les modules en un bundle de production reproductible, sans dépendance lourde inutile. Versionner le cache PWA avec les ressources livrées; vérifier mise à jour et retour arrière.
- [ ] Migrer progressivement les styles existants vers les composants; supprimer une règle héritée uniquement après vérification de tous ses usages. Préserver les fonctions, droits, calculs, données et V1.
- [ ] Créer une galerie de composants avec variantes, états, thèmes, densités et RTL; tester les composants une fois puis vérifier leur intégration sur les pages. Tests de régression visuelle, clavier, contraste, zoom, mobile/tablette/desktop, impression A4/58/80 et scanner réel. Ne pas confondre masquage CSS et autorisation serveur.
- [ ] Pour chaque modification : identifier le token/composant propriétaire, modifier sa source unique, reconstruire le bundle, exécuter tests ciblés et régressions concernées, mettre à jour la checklist avec commit et preuves. Éviter les correctifs page par page, les !important non justifiés et les styles inline répétés.

État initial : palette CSS partiellement intégrée précédemment; architecture et composants complets non vérifiés. Aucune case CSS cochée avant preuve.


## N. Authentification et compte — 15 décisions validées

Statut : approuvé, à implémenter et tester sur V2 uniquement.

- [ ] L01 — Connexion Premium Business : design commun, FR/AR RTL, responsive, email/mot de passe, visibilité du mot de passe, récupération, Google, inscription et invitation.
- [ ] L02 — Google et email/mot de passe dès le lancement ; MFA facultative, appareils de confiance ; biométrie/passkeys selon compatibilité réelle PWA et fournisseur. Aucune réauthentification Google forcée si session valide.
- [ ] L03 — Inscription privée configurable par superadmin : invitation ou demande approuvée ; ouverture publique future. Employé/partenaire rejoint un espace existant par invitation sécurisée.
- [ ] L04 — Identité personnelle unique, prénom/nom/email, inscription progressive selon rôle ; propriétaire configure entreprise et magasins, employé sans données entreprise superflues.
- [ ] L05 — Vérification email par code ou lien selon capacités Auth ; Google vérifié reconnu côté serveur ; jetons temporaires à usage unique, renvoi limité, changement d'adresse sécurisé.
- [ ] L06 — Assistant première connexion adapté aux droits : créer/configurer magasin ou partenariat, accepter invitation ; tutoriel facultatif et accessible ultérieurement.
- [ ] L07 — Sessions et appareils : verrouillage personnalisable, appareil de confiance, révocation individuelle, exigences minimales employeur, blocage serveur immédiat des accès retirés ; biométrie si compatible.
- [ ] L08 — Centre récupération : mot de passe, appareil perdu, MFA et codes de secours selon capacités, email inaccessible avec vérification rigoureuse ; assistance auditée sans accès aux mots de passe ni contournement des protections.
- [ ] L09 — Centre invitations : code obligatoire, email vérifié correspondant, acceptation explicite, historique en attente/accepté/refusé/expiré ; compte existant via réglages, sans nouvelle identité.
- [ ] L10 — Sélecteur espaces : dernier espace, favori ou choix à chaque connexion ; accès direct si un seul espace ; changement sans déconnexion, isolation des données et permissions.
- [ ] L11 — Centre compte Premium : profil, accès, invitations, sécurité, préférences, notifications, confidentialité/export et aide ; indépendant des réglages commerciaux.
- [ ] L12 — Politique mot de passe serveur unique : minimum 15 caractères sans MFA, refus des mots de passe courants/compromis, gestionnaires compatibles, indicateur de robustesse, limitation des tentatives, sans rotation périodique arbitraire.
- [ ] L13 — Export autorisé, désactivation et demande de suppression ; traiter engagements commerciaux séparément, préserver droits financiers et historiques légalement requis, supprimer/anonymiser données personnelles selon obligations applicables.
- [ ] L14 — Attente d'autorisation : suivi du statut, invitation valide sans approbation générale supplémentaire, démo fictive isolée, assistance et notification de changement ; actualisation à la demande sans polling.
- [ ] L15 — Architecture unique Supabase Auth/PostgreSQL/RLS sous réserve de vérification technique ; service Auth, composants et règles communs, permissions serveur, cache local sécurisé, protection abus/doublons, tests centralisés, FR/AR et tous formats d'écran.

### Maintenance et optimisation transversales

- Réutiliser le Design System de la section M : formulaires, boutons, messages, états de chargement et erreurs, thèmes et RTL ; aucune duplication par page.
- Une source de vérité pour identité, sessions, permissions et invitations ; aucune confiance dans le rôle fourni par le client. Vérifier les droits serveur même lors des retries/idempotence et changements d'espace.
- Charger seulement le profil et les accès nécessaires, réutiliser les données en mémoire, invalider au changement de droits/session/espace ; pas de polling ni de listeners redondants. Ne jamais utiliser le cache comme autorisation serveur.
- Utiliser les mécanismes natifs Auth lorsque disponibles ; vérifier faisabilité MFA, récupération, passkeys, révocation, email et coûts avant implémentation ; ne pas stocker les mots de passe dans les tables métier.
- Tester inscription, connexion, récupération, invitation expirée/réutilisée, email différent, révocation, isolation multi-espace, sessions expirées, hors ligne, abus et non-divulgation des comptes ; tests réels iPhone/Android/desktop et FR/AR.
- Développer et tester en environnement V2 séparé ; aucune migration de données ni modification V1/main dans cette étape. Mettre à jour cette checklist après tests et consigner le commit. Une modification centrale doit bénéficier à tous les écrans.


## O. Dashboard — 15 décisions validées

Statut : approuvé, à implémenter et tester sur V2 uniquement.

- [ ] DB01 — Dashboard complet Premium Business : situation nette estimée, bénéfices, liquidités, ventes, stock, logistique, créances, graphiques, actions rapides et alertes.
- [ ] DB02 — Filtres communs aujourd'hui/hier/semaine/mois/année/personnalisé, comparaison période précédente ou année précédente, préférence mémorisée, fuseau du magasin ; distinguer soldes instantanés et flux de période.
- [ ] DB03 — Consolidation multi-magasins avec sélection multiple, comparaison, CAD/DZD, activités privées et communes séparées ; éliminer doubles comptages et transferts internes ; conversion d'affichage sans modifier taux historiques ni résultats réalisés.
- [ ] DB04 — Moteur unique de widgets selon rôle, espace et permissions ; propriétaire, partenaire, gérant, employé ; ne jamais télécharger les données non autorisées.
- [ ] DB05 — Widgets autorisés activables, déplaçables, redimensionnables ; raccourcis et graphiques personnalisables par utilisateur/espace, restauration défaut, préférences locales synchronisées au changement ; alertes critiques accessibles.
- [ ] DB06 — Bénéfices brut/net, réalisé/potentiel, privé/part commune, distribué/restant, comptable/liquidités ; détails et masquage visuel ; moteur financier unique, capital récupéré distinct du bénéfice.
- [ ] DB07 — Stock au coût et valeur de vente estimée, quantités, marge potentielle, ancienneté, rotation, seuils stock faible/dormant, accès inventaire filtré ; localisation physique distincte destination commerciale et propriété, catégories sans double comptage.
- [ ] DB08 — Trésorerie par caisse/compte/devise, privé/commun, disponible/réservé/transit, dettes/créances/acompte/échéances ; registre et rapprochement centralisés, transferts sans double comptage, soldes saisis dans Stock Phone et non bancaires en direct.
- [ ] DB09 — Centre action urgent/à traiter/information, rappels jusqu'au traitement, lecture distincte de résolution ; notifications internes/push communes, événements et échéances sans polling inutile.
- [ ] DB10 — Graphiques ventes/bénéfices/dépenses/quantités, comparaisons, modèles vendus/rentables, panier moyen, marge, rotation, filtres magasin/employé/catégorie/partenariat selon droits, accès détails ; moteur graphique commun et agrégats.
- [ ] DB11 — Raccourcis contextuels personnalisables, scanner permanent, reprise brouillons, suggestions fondées sur tâches réelles ; ouvrir formulaires existants sans duplication.
- [ ] DB12 — Fil chronologique des dix dernières activités autorisées, date/heure/acteur/espace, filtres et pagination à la demande, accès opération originale/justificatifs, corrections/annulations/validations ; audit permanent non modifiable et isolation privé/commun.
- [ ] DB13 — Cache sécurisé, actualisation ciblée, synchronisation différentielle, abonnements essentiels seulement et arrêt arrière-plan ; afficher fraîcheur et opérations provisoires séparément, idempotence et résolution conflits ; validations financières sensibles en ligne.
- [ ] DB14 — Objectifs facultatifs par période/espace/utilisateur autorisé : ventes, bénéfice, quantité, capital récupéré, dépenses, stock dormant, recouvrement ; progression et notifications configurables à partir des indicateurs existants.
- [ ] DB15 — Architecture modulaire unique : moteur financier, filtres, agrégats, graphiques, widgets, permissions, cache/synchronisation et Design System communs ; tests centralisés.

### Optimisation et critères de validation

- Une définition canonique versionnée par indicateur, partagée entre Dashboard, Finances, Partenariats, Rapports, Objectifs et Statistiques ; aucun calcul financier métier dupliqué côté interface.
- Agrégats incrémentaux transactionnels ou reconstruisibles selon besoin, rapprochement avec registres sources, tests des corrections, annulations, devises, droits et consolidation. Mesurer avant de choisir la stratégie ; éviter agrégats incohérents ou double comptage.
- Requêtes regroupées et indexées, pagination, chargement différé des widgets, cache cloisonné par identité/espace/droits, invalidation ciblée ; permissions serveur à chaque accès, y compris agrégats. Aucun cache utilisé comme autorisation.
- Réutiliser composants CSS section M et Auth section N ; tester mobile/tablette/desktop, FR/AR RTL, thèmes, accessibilité, erreurs, données vides, fraîcheur, hors ligne et conflits.
- Mesurer latence, volume réseau, charge PostgreSQL, coût réel Supabase et régressions avec données représentatives ; ne pas promettre gratuité sans mesure. Modifier la source commune une seule fois, tester ses consommateurs et consigner les preuves.
- Préserver V1/main et données de production ; aucune migration ni implémentation dans cette mise à jour documentaire.


## P. Inventaire — 15 décisions validées

Statut : approuvé, à implémenter et tester sur V2 uniquement.

- [ ] INV01 — Centre unifié global/Canada/Algérie/transit, magasin et partenariat ; groupement modèle/variante ou unité IMEI, privé/commun, localisation physique distincte destination commerciale, valeurs selon droits.
- [ ] INV02 — Statuts multidimensionnels : localisation, destination, propriété, disponibilité, état physique ; transitions serveur, réception partielle, réservation, vente, retour, blocage et investigation. Stock destiné à l'Algérie non vendable dans le stock commercial canadien.
- [ ] INV03 — Recherche modèle, IMEI1/2, série, couleur, capacité, marque ; filtres combinables organisation, logistique, coûts/prix/marge, devise, état, statut, fournisseur/facture/lot/date/ancienneté ; favoris, tri, totaux filtrés globaux selon droits, index et pagination serveur, temporisation.
- [ ] INV04 — Passeport numérique unique, deux IMEI possibles, série, caractéristiques, grade/batterie si connus, coûts/charges/marge selon droits, historique après vente, photos, documents et contrôles ; onglets chargés à la demande, documents sources uniques avec accès cloisonné, aucune facture mixte originale visible au partenaire.
- [ ] INV05 — Opérations groupées : sélection manuelle, par scanner continu ou tous résultats filtrés, notamment vendre, modifier prix, affecter, expédier, imprimer, exporter, contrôler et corriger ; aperçu, incompatibilités, confirmation, droits et validations financières communes, contrôle concurrence.
- [ ] INV06 — Scanner universel avant ou après choix action, IMEI/QR/code-barres, panier local, dédoublonnage par identité interne même avec deux IMEI, sons/vibrations distincts, ajout manuel/retrait, brouillon, prix commun/individuel/pourcentage, vérification serveur groupée et validation finale idempotente.
- [ ] INV07 — Tarification unique détail/gros/minimum, modèle/variante/magasin/partenariat/IMEI, promotions temporaires, remises autorisées, exceptions individuelles, sélection scanner/manuelle/filtrée, historique auteur/date/ancien et nouveau prix ; pas de modification rétroactive des ventes.
- [ ] INV08 — Inventaire physique complet ou partiel par modèle, partenariat, lot, emplacement ; session locale reprenable, référence datée et rapprochement des mouvements concurrents, conformes/non scannés/inattendus/doublons, rapport et investigation ; aucune perte automatique ni écriture financière par scan.
- [ ] INV09 — Ancienneté depuis achat et disponibilité commerciale, rotation et durée de vente par modèle, capital immobilisé, seuils configurables, suggestions promotion/transfert/achat, sélection groupée ; aucun prix modifié automatiquement, calcul depuis dates sans écritures quotidiennes.
- [ ] INV10 — Seuils minimum, couverture et prévision de rupture selon ventes, transit et achats attendus, délai fournisseur, budget et partenariat ; liste d'achat accessible au partenaire autorisé, aucune commande automatique, prévisions de base sans IA payante.
- [ ] INV11 — Catalogue hybride références communes et produits privés ; suivi IMEI, série ou quantité/code-barres, catégories et champs personnalisables superadmin, activation par magasin, enrichissement API à la demande, confidentialité des données commerciales, extensibilité pièces/accessoires sans activer module réparation.
- [ ] INV12 — Étiquettes commerciales/internes/logistiques, logo/champs/langue FR/AR, QR/code-barres réellement scannables, formats 40x25/50x30/60x40 mm, thermique 58/80 et A4, PDF, sélection scanner/manuelle/filtrée, réimpression sans duplication produit ; QR sans données financières et accès authentifié ; compatibilité iOS/Android/desktop/imprimantes à tester.
- [ ] INV13 — Emplacements physiques facultatifs personnalisables, QR emplacement, mouvements internes groupés par scanner, contrôle physique par zone, permissions zones sécurisées et historique acteur/date ; déplacement interne sans changement propriété/coût/partenariat.
- [ ] INV14 — Centre anomalies : doublons IMEI, erreurs caractéristiques/coûts/affectations, appareils introuvables/endommagés, doubles ventes ; blocage ciblé si nécessaire, justificatifs, comparaison avant/après, corrections et validations des parties concernées, audit immuable, pas de suppression masquant une opération financière.
- [ ] INV15 — Moteur universel modulaire partagé par achats, ventes, expéditions, scanner, tarification, partenariats, contrôles, étiquettes et rapports ; identité unique, mouvements et transitions serveur, calcul financier canonique, droits/RLS, cache et synchronisation différentielle, composants CSS communs.

### Optimisation et critères de validation

- Une source de vérité pour identité, stock, mouvements, tarification et coûts ; réutiliser moteurs financiers, filtres, notifications, audit, validations, documents et Design System existants. Éviter pages et calculs dupliqués.
- Sélections locales pendant scan, requêtes groupées et bornées, index adaptés, pagination, agrégats cohérents, invalidation ciblée ; ne pas télécharger les données interdites. Pour sélection de tous résultats filtrés, figer ou vérifier le périmètre au serveur avant confirmation.
- Transactions atomiques pour opérations financières cohérentes, contrôle de concurrence et idempotence ; traiter explicitement les incompatibilités, ne jamais exclure silencieusement un appareil. Autorisations revérifiées à l'exécution et aux reprises.
- Tester scan 100 appareils, double IMEI, doublons, erreurs et reprises hors ligne, ventes concurrentes, stock mixte, corrections et droits, étiquettes réelles, FR/AR et appareils mobiles.
- Tests de charge représentatifs à 1 000, 10 000, 50 000 et 100 000 produits et employés simultanés ; mesurer latence, réseau, charge PostgreSQL et coût Supabase, sans promettre performances ou gratuité avant mesures.
- Préserver V1/main et données de production ; cette mise à jour est documentaire, sans migration ni implémentation.


## Q. Espace Partenaires — 15 décisions validées (C)

- [ ] P01 — Centre global et espace indépendant par partenariat : actifs/en clôture/archives, capital, stock, transit, résultats, validations, membres actifs ou investisseurs, contrats, lots, trésorerie et historique. Isolation stricte du privé et du commun.
- [ ] P02 — Dashboard personnalisable par partenariat : capital initial/net/récupéré/immobilisé, bénéfices réalisés/potentiels/attribués/disponibles/distribués/réinvestis, stock par destination et emplacement, dettes/créances, trésorerie par pays, taux pondéré, filtres période/lot, CAD/DZD, raccourcis et masquage des montants. Distinguer soldes actuels et flux de période.
- [ ] P03 — Assistant de création en six étapes : identité et magasins, membres/rôles, apports prévus puis confirmés, bénéfices et pertes indépendants du capital selon contrat, modules et dépendances, contrat versionné approuvé par toutes les parties avant activation. Invitations avec code et compte existant; responsabilités, dépenses, retraits, litiges, entrée/sortie/clôture; PDF, validité juridique à vérifier.
- [ ] P04 — Comptes individuels de capital et bénéfices : apports initiaux/additionnels/en nature, remboursements, pertes, bénéfices cumulés attribués, réinvestis, retirés et restants, provenance, date, devise, taux, preuve et validation. Réinvestissement conservé dans historique des bénéfices et transféré au capital sans double comptage. Aucun changement automatique des pourcentages.
- [ ] P05 — Lots simultanés : origine du financement, achats et IMEI, charges, expéditions, ventes, encaissements, transferts, dettes/créances et résultats. FIFO sur encaissements admissibles non déjà affectés; capital récupéré distinct de clôture commerciale; surplus vers lot suivant selon règles validées; corrections post-clôture approuvées. Sélection groupée par scanner.
- [ ] P06 — Transferts Canada/Algérie dans les deux sens, partiels, frais séparés, justificatifs, états enregistré/envoyé/reçu/affecté, confirmation du destinataire et traitement des écarts. Taux pondéré selon provenance réelle des fonds et réinvestissements; conserver taux historiques et résultats réalisés; correction manuelle approuvée; affectation FIFO et prévention du double comptage.
- [ ] P07 — Distribution individuelle : conserver, retirer, réinvestir ou combiner; distinguer bénéfices potentiels, réalisés, attribués et distribuables; disponibilité après récupération du capital et charges selon règles validées; retraits partiels/en attente, provenance et taux des fonds, réinvestissement admissible avant clôture commerciale; corrections distribuées par remboursement ou déduction future approuvée.
- [ ] P08 — Dépenses privées/communes/mixtes, répartition entre magasins/partenariats/lots/appareils par quantité (transport par défaut), valeur ou montant manuel; récurrence configurable, preuves, avances et remboursements, approbations contractuelles. Ne jamais déduire deux fois une charge incorporée au coût ni compter un remboursement comme nouvelle charge; confidentialité du privé.
- [ ] P09 — Commerce commun : achats, réception, stock Canada à expédier/transit/Algérie, ventes, paiements partiels, crédits, retours, filtres et exports autorisés, scanner groupé. Import facture mixte unique et affectation par IMEI; partenaire voit seulement sa fiche et ses lignes, jamais facture originale mixte, total global ni autres lignes. Destination commerciale distincte de localisation physique; stock destiné Algérie non vendable au Canada.
- [ ] P10 — Rôles et permissions par partenariat : modèles réutilisables, droits granulaires, limites d'achat/dépense, délégations temporaires, employés affectés, révocation immédiate et historique. Droits financiers et contractuels non modifiables unilatéralement; départ ne supprime pas droits acquis. Vérification serveur.
- [ ] P11 — Centre de validations : avant/après, impact, preuves, approbateurs concernés, refus motivé obligatoire et contre-proposition, rappels jusqu'au traitement, version exacte approuvée, nouvelle validation après modification. Corrections financières/annulations communes, réception, taux manuel, pertes, retraits et contrats selon règles validées. Litige limité aux ressources concernées; audit permanent.
- [ ] P12 — Entrée/sortie : apport ou rachat, valorisation et accord, date d'effet, version contractuelle, droits sur lots existants explicités, droits acquis préservés. Règlement total/partiel/progressif en argent ou marchandises, dettes et créances, révocation opérationnelle et accès historique autorisé. Aucun réécriture des anciennes transactions.
- [ ] P13 — Assistant de clôture : inventaire, vente/rachat/partage/mixte, règlement ou attribution approuvée des obligations, répartition capital et résultat, accord final, rapports PDF et archive. Statut en clôture limite aux opérations de règlement; perte définitive autorisée sans récupération intégrale si obligations réglées et pertes approuvées. Correction exceptionnelle post-clôture auditée; autres magasins et partenariats non affectés.
- [ ] P14 — Rapports interactifs : rentabilité, capital, lots, partenaires, ventes, achats, inventaire, trésorerie, transferts, dépenses, logistique, audit. Relevés individuels, comparaison, filtres mémorisés, drilldown, FR/AR, CAD/DZD (conversion d'affichage sans modifier historique), PDF/Excel/CSV/impression et envoi périodique configurable. Exports strictement autorisés; rapports de clôture conservés.
- [ ] P15 — Architecture mutualisée : mêmes moteurs finances, inventaire, commerce, change, contrats, validations, notifications, rapports, scanner, permissions, filtres, CSS et synchronisation. PostgreSQL/Supabase cible sous réserve de vérification technique; source unique, transactions atomiques, RLS, idempotence et contrôle des permissions même lors des retries, audit, cache cloisonné, pagination/index, agrégats incrémentaux réconciliables, sync différentielle, realtime limité, traitements et exports à la demande, documents uniques, quotas/alertes. Hors ligne provisoire uniquement pour opérations compatibles; sensible validé en ligne. Sauvegardes quotidiennes et avant mises à jour, tests restauration/concurrence et volumes 1k/10k/50k/100k (objectifs non vérifiés). Développement/test séparés, V1 protégée, aucune migration avant audit et validation.

### Règle de maintenance
Une modification métier doit être réalisée dans le moteur canonique puis réutilisée par toutes les vues autorisées; pas de duplication des calculs ou des écritures. Tester cohérence des soldes, FIFO, taux, bénéfices, permissions, factures mixtes, concurrence, idempotence et coûts avant publication. Les 15 décisions sont approuvées pour conception; les cases restent ouvertes jusqu'à implémentation et tests. Gratuité permanente non garantie.


## R — Achats : 15 décisions validées (conception)

- [ ] ACH01 — Centre achats unifié : synthèse période, montants, quantités, soldes, filtres date/statut/fournisseur/magasin/partenariat, historique, brouillons, commandes, réception, dettes, retours et réapprovisionnement. CAD/DZD, privé/commun/mixte, lots, IMEI/série/quantité. Réception distincte du paiement.
- [ ] ACH02 — Panier intelligent : saisie, scanner continu et import combinables; fournisseur/date, IMEI1/2, modèle/couleur/capacité/grade/batterie, prix individuel, destination/propriétaire/lot, garantie, notes/photos facultatives. Sélection manuelle/modèle/filtre/scanner, prix et affectations groupés, aperçu des ventilations, paiement intégral/partiel/crédit. Brouillon local, validation transactionnelle serveur, seuls appareils contrôlés disponibles selon destination.
- [ ] ACH03 — Import PDF texte/scanné, photo, Excel/CSV, texte collé; extraction fournisseur/date/numéro/devise/statut à confirmer, lignes IMEI/modèle/quantité/prix/remises/taxes/frais. Analyse locale prioritaire, modèles fournisseurs, OCR local si possible, OCR/IA payants sur autorisation et quotas. Détection doublons facture/IMEI, champs manquants, écarts de totaux; ne jamais inventer les données illisibles. Aperçu corrigible, original unique, alimentation du panier existant.
- [ ] ACH04 — Contrôle avant achat groupé : scanner, format et doublons autorisés, catalogue, API externe facultative (blacklist/FMI/opérateur/garantie selon couverture réelle), coût annoncé, cache limité. Checklist physique batterie/grade/écran/Face ID/caméras/micro/réseau/recharge/verrouillage. Acceptation/refus/négociation, transfert des appareils acceptés au panier; estimation marge, prix maximal cible, historique et rotation. Aucun achat automatique ni garantie de conformité par IMEI seul.
- [ ] ACH05 — Fournisseurs : fiche entreprise à accès cloisonné, coordonnées/pays/devise/conditions/garantie/retours/catalogue/prix historiques/modèles de facture/achats/dettes/paiements/avoirs/qualité/délais/notes/documents/favoris/désactivation. Comparer produits et conditions équivalents; agrégats existants, aucun abonnement externe obligatoire, données privées invisibles aux partenaires.
- [ ] ACH06 — Commandes facultatives : devis/négociation, modèles et quantités sans IMEI préalable, prix/destination/partenariat, engagement et échéance, acompte, livraison partielle, reliquat/annulation/remboursement, alertes retard, PDF. Conversion au panier et rapprochement facture; distinguer commande, achat facturé, réception et paiement. Acompte = avance, pas stock ni dette facturée automatique, pas double débit.
- [ ] ACH07 — Réception complète/partielle : scanner continu, rapprochement IMEI ou lignes modèle/quantité avec confirmation si ambiguïté, doublons et double IMEI, manquants, excédents, mauvais modèle, défauts, quarantaine, sons/vibrations distincts. Brouillon local reprenable, validation groupée serveur, traçabilité employé/date/magasin, prix masqués selon droits. Moteur partagé avec réception logistique; aucune dette/paiement en double.
- [ ] ACH08 — Paiements et dettes : échéances, espèces/virement/carte/crédit/acomptes/avoir/mixte, règlements multiples et groupés, allocation factures anciennes d'abord/proportionnelle/manuelle, excédent en avance après confirmation, rapprochement. Achats mixtes : avances privées/communes selon contrat, remboursement sans nouvelle charge. Précision monétaire et arrondis réconciliés, moteur financier unique, pas de double débit ni double impact bénéfice.
- [ ] ACH09 — Retours/échanges/remboursements : sélection scanner/manuelle, motif/photos/preuves, dossier et étapes physiques/financières, blocage vente, remboursement complet/partiel, avoir, remise sans retour, refus, perte approuvée, dette ajustée. Remplacement nouvel IMEI lié à ancien, réception contrôlée, écarts de prix/frais, pas deuxième achat fictif. Affectation lot/partenariat, correction bénéfices distribués avec approbation. Original et historique conservés.
- [ ] ACH10 — Coût de revient : prix original, remises, frais estimés/réels, transport/douane/taxes non récupérables et autres frais incorporables selon nature; taxes récupérables et charges exploitation séparées. Répartition quantité (défaut transport), valeur ou manuelle, par appareil/lot/propriétaire; frais tardifs et corrections postvente approuvées. Références uniques, moteur valorisation commun, taux historiques préservés, pas double charge.
- [ ] ACH11 — Réapprovisionnement : stock vendable, transit attendu, commandes sans doublons, réservations, ventes/rotation/marge/ancienneté/budget/délais/prix fournisseurs. Prévisions simples sans IA payante obligatoire, priorités rupture/rentabilité/budget, listes d'achat partagées Canada–Algérie, prix cible, propositions modifiables et conversion panier/commande. Aucun achat automatique; moteur inventaire commun.
- [ ] ACH12 — Corrections : prix/IMEI/caractéristiques/fournisseur/date/destination/partenariat/lot/frais/paiement/doublon, individuelles ou groupées scanner/filtre/modèle. Aperçu avant/après stock/dette/bénéfice/ajustement fournisseur; pas mouvement trésorerie fictif. Brouillon libre, achat validé jamais supprimé définitivement, annulation contrôlée, motif/preuves/auteur/date/approbations/audit immuable. Seuls partenaires concernés approuvent leurs lignes; régularisation bénéfices distribués et lots clôturés selon règles communes.
- [ ] ACH13 — Documents : factures, commandes, livraison, preuves paiement, avoirs, retours, transport, contrôle, garantie. Recherche numéro/fournisseur/IMEI/modèle/montant/date/magasin/partenariat, rapprochement, original unique et références, détection doublons, compression adaptée, chargement à la demande. PDF/A4/thermique compatible, WhatsApp/courriel, export individuel/groupé, logo FR/AR. Facture mixte originale réservée aux responsables autorisés; partenaire reçoit uniquement son relevé sans total global ni autres lignes. Contrôle serveur des fichiers et liens.
- [ ] ACH14 — Permissions : profils personnalisables par utilisateur/magasin/partenariat, préparer/valider/voir prix/réceptionner/commander/payer/corriger/voir dettes. Plafonds facultatifs par opération/période/fournisseur, engagements en cours et contrôle anti-fractionnement, délégation temporaire, révocation immédiate. Approbations selon contrat et limites, refus motivé, contreproposition, notifications, audit; aucune approbation redondante si déjà autorisée. Contrôles serveur y compris synchronisation/rejeu, aucune donnée interdite téléchargée.
- [ ] ACH15 — Architecture : réutiliser scanner, panier, stock, valorisation/finance, documents, permissions/validation, notifications/audit, cache/synchronisation et CSS. PostgreSQL/Supabase cible sous réserve audit technique. Scans locaux, validation groupée transactionnelle, idempotence persistante et recontrôle des droits, conflits explicites; brouillons hors ligne, opérations définitives sensibles en ligne. Index, pagination, agrégats incrémentaux réconciliables, synchronisation différentielle, temps réel ciblé, quotas/coûts, exports à la demande. Tests achat 1/100 appareils, facture mixte, IMEI1/2, réception partielle, paiements groupés, retours, corrections après distribution, concurrence, coupure/rejeu, isolation des droits, charge 100 000 appareils, sauvegarde/restauration. Mesurer coûts réels; aucune garantie gratuité. Développement/test séparés, V1 protégée, aucune migration avant audit.

Statut : 15/15 décisions Achats approuvées pour la conception; 105/105 sur les sept sections définies. Cases non cochées = implémentation et tests à réaliser, pas décisions non validées. Aucun changement de code, de données ou de production par cette mise à jour documentaire.



## S — Ventes : 15 décisions validées (conception)

- [ ] V01 — Centre commercial unifié : ventes, clients, crédits, réservations, retours, reprises, SAV, documents et brouillons. Filtres période/magasin/pays/employé/partenariat/lot/devise, indicateurs CA, marge, quantité, encaissé et restant. Facture mixte unique, relevés partenaires limités à leurs lignes; destination commerciale obligatoire, pas de vente Canada du stock destiné à l'Algérie.
- [ ] V02 — POS panier intelligent : scanner continu, sélection manuelle/modèle/filtre/IMEI, prix individuels ou groupés, remises fixes/%/globales, seuils, paiement comptant/partiel/crédit, client occasionnel anonyme si soldé, identifié si crédit. Brouillon local, contrôle serveur disponibilité/destination/réservation/permissions, transaction atomique et idempotente, allocation exacte par ligne/propriétaire.
- [ ] V03 — Prix centralisés : détail/gros/revendeur/partenaire/IMEI, paliers quantité modèle ou panier, magasin/pays/grade/capacité, promotions, négociation, prix minimum et approbation, sélection scanner groupée, historique sans modification rétroactive. Remise globale proportionnelle à la valeur ou allocation manuelle autorisée, arrondis exacts; moteur partagé inventaire/devis/réservations.
- [ ] V04 — CRM clients : contacts particuliers/grossistes/revendeurs, historique ventes/IMEI/paiements/créances/avances/avoirs, prix personnalisés, réservations, garanties, retours, notes, documents, fréquence et marge autorisée. Client identifié pour crédit et réservation avec acompte. Contacts partagés selon autorisation, transactions cloisonnées; structure commune clients/fournisseurs, recherche indexée et pagination.
- [ ] V05 — Créances : échéanciers, paiements partiels/groupés, affectation FIFO par échéance ou proportionnelle/manuelle, ventilation exacte facture/ligne/lot/propriétaire, plafonds, avances distinctes, excédent remboursé ou avance, pertes approuvées, relevé PDF, comptes et rappels configurables, relance WhatsApp préparée. Encaissements réels seuls admissibles à FIFO de récupération; capital récupéré uniquement selon règles de transfert/retrait définitif. Pas de double CA ni bénéfice.
- [ ] V06 — Réservations : IMEI précis ou quantité/modèle, précommande/transit/liste d'attente distincts du stock disponible, client identifié avec acompte, échéance et prolongation, rappels, libération contrôlée du stock, acompte passif jusqu'à vente, remboursement/avoir/conservation uniquement selon conditions légales et approbation, jamais automatique. Conversion unique en vente et affectation de l'acompte sans double encaissement; ventilation mixte, confidentialité, brouillon hors ligne non garanti, validation atomique.
- [ ] V07 — Retours/échanges : recherche facture/client/IMEI, scan groupé partiel, contrôle physique et quarantaine, remboursement total/partiel/avoir, échange avec différence et écritures interpropriétaires, annulation de créance non payée avant remboursement du réellement encaissé, dépréciation si nécessaire, retour fournisseur ou perte approuvée. Correction capital/bénéfices distribués, facture originale conservée, document lié, pas de double remboursement.
- [ ] V08 — Reprises : estimation selon modèle/état/batterie/historique/stock/rotation/frais/marge, prix négocié, diagnostic IMEI/propriété/verrouillage, reprise individuelle/groupée ou achat seul, affectation personnelle/commune autorisée, différence à payer/restituer/avoir, dette interne entre propriétaires si nécessaire. Valeur en nature distincte du cash, marge potentielle distincte du résultat réalisé, achat et vente liés atomiquement, justificatif de cession, stock bloqué avant contrôle; module configurable.
- [ ] V09 — SAV et garanties : par IMEI, magasin/fournisseur/constructeur/batterie/revendeur, durée et conditions configurables sans limiter droits légaux, réception/diagnostic/décision/traitement/restitution/clôture, suivi Canada–Algérie, preuves et délais, remplacement/retour/remboursement/réparation externe, coûts et remboursements attendus distincts des encaissements, responsabilité contractuelle et régularisation des bénéfices. Appareil client hors stock commercial; atelier complet reporté.
- [ ] V10 — Documents : factures/reçus/devis/pro forma/livraison/avoirs/garantie/relevés/acompte, modèles magasin logo/couleurs/mentions/taxes/numérotation/langue, FR/AR/EN, A4/80/58 mm, PDF/partage WhatsApp/courriel, QR sécurisé, impression selon compatibilité testée. Numéro serveur, versions définitives et corrections historisées; partenaire uniquement son relevé, jamais facture mixte originale ni total global. Moteur unique, génération à la demande.
- [ ] V11 — Historique : filtres combinés et favoris, date/magasin/pays/propriétaire/lot/produit/IMEI1-2/client/employé/paiement/montant/marge/statut/devise, vues facture/appareil/modèle/employé/partenaire/client, recherche scanner, exports PDF/CSV/Excel autorisés, totaux sur tous résultats filtrés et non seulement page courante. Distinguer encaissements de période et paiements des ventes de période, intégrer corrections/retours. Index, pagination, cache sécurisé, détails à la demande.
- [ ] V12 — Corrections/annulations : motif obligatoire, preuve, avant/après, prix/remise/date/client/IMEI/paiement/employé/lot, rapprochement financier, correction par ligne, seuls partenaires concernés approuvent, refus motivé et contreproposition, blocage ciblé, remboursement/avoir/créance sans flux fictif, retour physique contrôlé avant stock, réouverture contrôlée lot et régularisation bénéfices distribués. Audit permanent, aucune suppression définitive, moteur commun.
- [ ] V13 — Caisses : caisse commune ou individuelle, sessions employé, fond initial, mouvements réels automatiquement repris, comptage billets/pièces CAD/DZD, comptage aveugle optionnel, rapprochement et clôture configurable, écarts justifiés et approuvés, pas d'imputation automatique aux partenaires/salaires. Séparation comptable des propriétaires dans une caisse physique; transferts internes sans CA/dépense/bénéfice supplémentaire. Moteur trésorerie partagé.
- [ ] V14 — Permissions : rôles et droits par magasin/partenariat/utilisateur, vente/gros/remise/crédit/réservation/reprise/remboursement/prix/coûts/bénéfices/export/correction, plafonds par opération et période, contrôle anti-fractionnement, délégation temporaire, demande d'approbation à distance liée à la version exacte, refus/contreproposition, révocation serveur immédiate, recontrôle lors de synchronisation et rejeu. Routage automatique des demandes, pas d'approbation humaine présumée. Aucun téléchargement de données interdites.
- [ ] V15 — Architecture : composants CSS et moteurs vente/prix/scanner/finance/documents/permissions/notifications/corrections/filtres/sync communs. PostgreSQL/Supabase cible sous réserve de vérification technique. Panier local et validation groupée transactionnelle, idempotence persistante, contrôle concurrent, hors ligne provisoire, opérations sensibles en ligne, index/pagination/cache/delta sync/agrégats réconciliables/realtime limité. Tests 1k/10k/50k/100k appareils, panier 100, ventes simultanées, mixte, crédit, reprise, remboursement, interruption, RLS et restauration. Quotas et alertes 50/75/90/100 %, restriction non essentielle seulement, sauvegardes quotidiennes et avant mise à jour, environnement test séparé, V1 protégée. Aucun engagement de gratuité ni performance sans mesure.

Bilan : 120 décisions de conception validées sur les huit sections étudiées. Cette section documente les exigences, pas leur implémentation. La question 14 répétée est fusionnée en une décision. Aucun changement de code ni migration de production dans cette mise à jour.

## T. Logistique — 15 décisions validées

- [x] LOG01 — Centre logistique unique : Canada à expédier, transit, réception, anomalies, transporteurs, documents, statistiques ; expédition physique mixte avec propriétaires, lots et destinations distincts ; confidentialité par partenariat ; suivi événementiel sans GPS.
- [x] LOG02 — Panier d'expédition manuel, filtres ou scanner continu ; colis multiples et QR individuels, poids/photos facultatifs, destinataires, contrôles d'éligibilité et destination commerciale ; brouillon local, validation groupée, préparation distincte du départ réel.
- [x] LOG03 — Contrôle départ par colis, IMEI doubles dédupliqués, sons/vibrations conformes, doublons, anomalies et mauvais colis ; checklist physique facultative hors identité obligatoire ; départ partiel justifié, preuve de remise configurable, bordereau sans données financières privées ; transaction finale au départ réel.
- [x] LOG04 — Timeline préparation, remise, transit, arrivée, distribution, réception partielle/complète, incident, clôture ; étapes intermédiaires facultatives, ETA et alertes événementielles, distribution indépendante par magasin, corrections tracées et approbations si impact commun.
- [x] LOG05 — Réception continue comparée aux IMEI attendus, doublons dédupliqués, inconnus isolés, mauvaise destination bloquée, dommages en quarantaine, manquants recherchés sans perte automatique ; réception partielle et complémentaire ; seuls conformes validés disponibles ; confirmation du destinataire sans seconde approbation expéditeur pour réception conforme ; brouillon hors ligne et transaction serveur sur appareils existants.
- [x] LOG06 — Répertoire transporteurs, coordonnées, destinations, conditions, tarifs par appareil/colis/poids/forfait, CAD/DZD, historique des tarifs, documents, dettes et paiements partiels/avances ; comparaison coûts/délais/qualité distinguant transit et incidents ; accès facultatif limité aux opérations autorisées.
- [x] LOG07 — Frais estimés/définitifs, répartition quantité par défaut, valeur, poids ou personnalisé ; allocation exacte par appareil/lot/propriétaire, payeur distinct, avances et remboursements, dettes sans double charge ; frais incorporables distincts des charges et taxes récupérables ; taux historiques conservés, corrections approuvées si impact commun ou bénéfices distribués ; moteur unique de coût de revient.
- [x] LOG08 — Incidents manquants/dommages/vol suspecté/retards/erreurs, enquête, preuves, responsabilité, résolution et approbation ; blocage ciblé, pertes selon contrat, indemnisation attendue distincte de l'encaissement ; récupération ultérieure avec même identifiant et régularisation, y compris remboursement éventuel ; dossier PDF et audit.
- [x] LOG09 — Transferts locaux magasins/entrepôts/emplacements, retours logistiques, scanner groupé, départ et réception partielle confirmés ; emplacement distinct de propriété et destination commerciale, changement de propriétaire séparé et approuvé ; suggestions de rééquilibrage sans transfert automatique ; aucun chiffre d'affaires fictif.
- [x] LOG10 — Documents bordereaux, colisage, IMEI, transfert, réception, écarts, incidents, frais et extraits partenaires ; QR sans secrets, accès autorisé, signatures et preuves versionnées, FR/AR/EN, A4/58/80 mm et étiquettes personnalisables, PDF et partage ; compatibilité imprimantes à tester ; original unique, compression, génération à la demande.
- [x] LOG11 — Calendrier départ/arrivée/contrôles, capacités déclarées, regroupement multi-achats sans fusion des lots, estimation tarifs négociés, priorités selon réservations/ruptures/rotation, modèles récurrents et rappels ; propositions uniquement, aucune réservation transporteur ou modification physique/financière automatique.
- [x] LOG12 — Rapports filtrés période/magasin/pays/partenaire/transporteur/modèle/statut ; coût unitaire pondéré, délais, ponctualité, conformité, pertes, indemnisations, dettes, capital immobilisé et ancienneté ; comparaison périodes, marge via moteur financier, exports PDF/Excel/CSV, agrégats réutilisables et droits serveur.
- [x] LOG13 — Permissions granulaires par magasin/partenariat/opération/montant, responsabilités départ/réception, délégation temporaire, validations à distance sur version exacte, refus motivé et contreproposition, approbations concernées uniquement, révocation immédiate et contrôle serveur y compris synchronisation/rejeu ; données interdites non transmises.
- [x] LOG14 — Recherche universelle IMEI1/2, QR, colis, expédition, transporteur, lot, facture, magasin, incident ; passeport numérique et timeline, filtres favoris, pagination, index, export autorisé, archivage sans suppression des mouvements, journal d'audit permanent avant/après/auteur/motif/approbations.
- [x] LOG15 — Architecture mutualisée scanner/inventaire/finance/permissions/documents/notifications/synchronisation/audit/CSS ; PostgreSQL/Supabase cible à confirmer ; brouillons hors ligne sécurisés, validation sensible en ligne, opérations groupées transactionnelles et idempotentes avec recontrôle des droits, concurrence et conflits ; correction/annulation selon étape sans retour physique fictif ni suppression des écritures, régularisation postvente/postdistribution approuvée ; index, pagination, cache, delta sync, agrégats, quotas 50/75/90/100 et restriction non essentielle seulement ; sauvegardes quotidiennes et avant mise à jour, tests restauration/RLS/concurrence/100 scans/1k-100k appareils, environnements séparés, V1 protégée.

Statut : 15/15 décisions logistiques validées ; 135 décisions de conception cumulées sur neuf sections. Aucun code, test, déploiement ni migration réalisé par cette validation. Performances, coûts et compatibilité à vérifier avant production.

## U. Module Outils — 15 décisions validées (C)

- [ ] **OUT01 — Centre universel :** favoris, recherche, outils récents, catégories identification/documents/calculs/données, visibilité par rôle et module. Outils locaux prioritaires; réparation complète reportée.
- [ ] **OUT02 — Scanner commun :** IMEI1/2, série, QR interne/colis, EAN/UPC, Code128, OCR si nécessaire; scan continu avant/après choix d'action, panier local, dédoublonnage par appareil, sons/vibration distincts, ajout manuel, actions groupées compatibles (vente, prix, achat, réception, expédition, inventaire, étiquettes). Caméra et lecteurs clavier à tester. Destination commerciale et permissions vérifiées côté serveur; validation finale groupée et idempotente, pas d'appel payant automatique.
- [ ] **OUT03 — IMEI externe :** format/Luhn local sans prétendre authentifier, recherche interne autorisée, adaptateurs fournisseurs configurables (iFreeiCloud envisagé), services selon disponibilité réelle, prix avant appel, cache selon volatilité, source/date/coût/validité, quotas et clés serveur. Ne remplir que les champs réellement fournis; état physique manuel. Éviter appels facturés répétés.
- [ ] **OUT04 — Diagnostic :** checklists configurables par modèle et étape, individuel/groupé, batterie, écran, biométrie, caméras, audio, réseau, charge, boutons, châssis, verrouillage, pièces; grade esthétique distinct du fonctionnel, photos compressées, rapport et historique comparatif. Tests manuels lorsque PWA incapable; estimation réparations sans écriture financière; quarantaine/investigation et contrôles obligatoires configurables.
- [ ] **OUT05 — Étiquettes :** modèles commercial/interne/logistique/emplacement, logo/langue/champs, aperçu, QR/code-barres réels générés localement, sélection scanner/manuelle/lot, copies et réimpression sans doublon stock. Formats 40x25, 50x30, 60x40, 100x150, personnalisés, A4, 58/80 mm. QR sans données confidentielles, accès authentifié aux fiches internes.
- [ ] **OUT06 — Impression :** profils par appareil/magasin/type de document, A4/thermique/étiquettes, FR/AR/EN, file locale et reprise, dédoublonnage, distinction envoyé/imprimé confirmé, versions originales immuables. AirPrint/PDF/impression système et applications intermédiaires (BR RawPrint/RawBT) selon compatibilité réelle; tests USB/Bluetooth/Wi-Fi, aucun cloud payant obligatoire.
- [ ] **OUT07 — Documents/OCR :** caméra multipage, recadrage/perspective/rotation, extraction PDF texte puis OCR local puis externe facultatif autorisé; modèles fournisseurs réutilisables, contrôle totaux/devise/IMEI/doublons, correction humaine, aucun champ inventé. Factures, reçus, transferts, transport, dépenses, avoirs; FR/AR/EN selon tests. Original unique, extraits partenaires sans facture mixte, brouillon avant validation.
- [ ] **OUT08 — Devises :** CAD/DZD prioritaires, USD/EUR extensibles, taux officiel indicatif/personnalisé/réel/historique/pondéré distincts, source/date, simulation frais et comparaison offres, provenance des fonds selon moteur financier validé. Calcul local, cache des taux, aucune modification automatique des taux historiques ou bénéfices; correction commune approuvée.
- [ ] **OUT09 — Rentabilité :** simulation individuelle/mixte, prix maximum selon objectif, coûts transport/charges/réparations, marge et rendement, scénarios de prix/taux/rotation, gros/détail, délai récupération estimé, parts prévisionnelles selon contrat. Sauvegarde facultative et brouillon achat, aucun bénéfice distribuable ni écriture réelle créée par simulation.
- [ ] **OUT10 — Reprises :** grille par modèle/capacité/état/magasin, historique ventes et rotation, prix externe facultatif, diagnostic et dépréciation sans double déduction, offre négociable selon droits, validité/PDF/partage. Achat et vente liés mais distincts, reprise non assimilée à encaissement, règles de propriété et dette interne conservées.
- [ ] **OUT11 — Importation :** Excel/CSV/JSON/PDF selon type, correspondance colonnes et modèles, simulation, rapports des lignes conformes/exclues/conflits, reprise idempotente par lots, pas d'écrasement silencieux. Inventaire/catalogue/contacts/achats/ventes/dépenses/emplacements/soldes/historique partenariats selon droits et validations. Migration V1 uniquement après audit, sauvegarde intégrale, tests séparés et rapprochement.
- [ ] **OUT12 — Exportation :** Excel/CSV/PDF/JSON/ZIP, colonnes/filtres/périmètre/modèles, rapports programmés facultatifs avec quotas et liens sécurisés expirables, autorisation à la génération et au téléchargement, révocation, extraits communs sans originaux mixtes. Petits exports locaux autorisés, gros exports progressifs cohérents, annulation et historique; export distinct d'une sauvegarde restaurable.
- [ ] **OUT13 — Anomalies :** contraintes/index et contrôles transactionnels ciblés, contrôle différentiel et audit périodique, niveaux critique/attention/info, comparaison des fiches et justificatifs, investigation ciblée, correction avant/après approuvée, historique permanent. Pas de fusion automatique en conflit de propriété, perte automatique ou suppression financière. Vente à perte autorisée distincte d'une erreur.
- [ ] **OUT14 — Administration outils :** activation par magasin/module sans perte d'historique, permissions individuelles et rôle, fournisseurs API configurables, budgets/quota utilisateur/magasin/partenariat/global, alertes 50/75/90/100, réservation atomique du budget avant appel concurrent, blocage nouveaux appels payants au plafond, gratuit autorisé maintenu. Statistiques agrégées, attribution des coûts selon règles, secrets serveur, cache respectant confidentialité.
- [ ] **OUT15 — Architecture :** moteurs communs scanner/diagnostic/documents/impression/étiquettes/calculs/import/export/contrôle/devises/prix/API, composants CSS communs, chargement à la demande, brouillons locaux protégés et synchronisation différentielle, validation sensible en ligne, transactions/idempotence et permissions serveur même en reprise. PostgreSQL/Supabase cible sous réserve de validation. Tests scanner 100 appareils, inventaire 100000, import interrompu, concurrence, double clic, hors ligne, confidentialité, impression réelle, FR/AR RTL, budgets, sauvegarde/restauration et régressions. Mesurer requêtes, charge et coûts réels; pas de promesse de gratuité.

**Maintenance :** modifier une seule source de vérité, tester tous les consommateurs du moteur, éviter les copies de code et les appels réseau par scan, réutiliser les agrégats et configurations. Développement progressif en environnement séparé, sauvegarde et retour arrière avant publication. V1/main intacte. Les 15 décisions sont validées en conception, non implémentées ni testées à ce stade.

## V. Module Finances — 15 décisions C (validation globale utilisateur)

- [ ] **FIN01 — Centre financier :** vue multimagasin, multidevise, privé/commun, trésorerie disponible/réservée/transit, stock au coût, dettes/créances, bénéfice réalisé/potentiel/distribuable distincts, filtres période et périmètre, consolidation sans double compte, agrégats et accès aux justificatifs.
- [ ] **FIN02 — Caisses et comptes :** comptes multiples par devise et propriétaire, espèces/banque/portefeuille/employé/transit/attente, caisse physique mixte avec sous-soldes séparés, ouverture justifiée, archivage sans suppression, clôture employé configurable, écarts investigués sans retenue automatique, soldes négatifs selon règles autorisées.
- [ ] **FIN03 — Transferts :** origine/destination, montant envoyé/reçu, devises, taux réel, frais distincts, justificatifs, transit et confirmation destinataire, partiels, correction/annulation selon état, aucun revenu fictif; changement de propriété distinct du déplacement de fonds, validations communes.
- [ ] **FIN04 — Change :** CAD/DZD prioritaires, taux réels historiques immuables, affichage indicatif distinct, moyenne pondérée selon provenance des fonds réinvestis/transférés/nouveaux, règles de partenariat déjà validées, dérogation approuvée et traçable, aucune réévaluation rétroactive silencieuse.
- [ ] **FIN05 — Dépenses :** privées/communes/mixtes, catégories, récurrences, justificatifs, frais directs au coût ou charges d'exploitation sans double déduction, allocation quantité/valeur/manuelle selon règles, avances et remboursements distincts, échéances et approbations.
- [ ] **FIN06 — Dettes fournisseurs :** facture, échéances, paiements partiels, avoirs, retours, avances, allocation par propriétaire et lot, historique et balance âgée, dette indépendante de réception, pas de double paiement.
- [ ] **FIN07 — Créances :** client identifié pour crédit, échéances, paiements partiels, balance âgée, rappels configurables, litiges et pertes approuvées, réservations/acompte distincts, allocation par ligne/lot et propriétaire; confidentialité des factures mixtes.
- [ ] **FIN08 — Règlements :** multi-comptes et modes, paiement groupé/partiel, allocation FIFO/proportionnelle/manuelle selon règles métier (FIFO de récupération du capital non contournable), rapprochement, idempotence, preuve, correction sans flux fictif, aucune double attribution.
- [ ] **FIN09 — Capital :** comptes individuels, mises de fonds et bénéfices distincts, lots indépendants, FIFO sur ventes effectivement encaissées et non déjà attribuées, récupération réelle selon transfert/retrait définitif validé, capital récupéré distinct de clôture commerciale, pertes et clôture selon obligations et contrat, réinvestissement avec provenance, corrections après distribution.
- [ ] **FIN10 — Résultat :** marge brute/nette, réalisé/potentiel, trésorerie distincte, coût de revient et charges sans double déduction, parts selon contrat, bénéfice disponible/distribué/réinvesti, distribution après récupération et charges selon règles validées; corrections approuvées et remboursement ou déduction future, calcul canonique partagé.
- [ ] **FIN11 — Rapprochement :** solde théorique vs comptage/relevé importé autorisé, appariement et écarts, justificatifs, caisse employé, rapprochement par devise/propriétaire, correction approuvée, aucune modification directe du solde ni connexion bancaire présumée.
- [ ] **FIN12 — Clôtures :** périodes et fuseaux magasin, contrôles dettes/créances/stock/transit/écarts, instantanés versionnés, réouverture/correction autorisée et auditée, historique conservé; clôture mensuelle distincte de clôture lot/partenariat, aucune distribution automatique.
- [ ] **FIN13 — Prévisions :** budgets et trésorerie par période/devise/espace, échéances et scénarios, alertes de liquidité, engagements vs estimations, stock immobilisé et recouvrement prévu, aucune écriture ni transfert automatique.
- [ ] **FIN14 — Journal et sécurité :** écritures équilibrées par devise avec contreparties explicites et liens aux opérations, historique immuable, corrections compensatoires, droits granulaires et limites, validation version exacte par parties concernées, RLS et contrôles serveur y compris reprises, exports autorisés et confidentialité des originaux mixtes.
- [ ] **FIN15 — Architecture :** moteur financier unique, précision décimale et arrondis explicites, transactions atomiques, idempotence, index, pagination, agrégats incrémentaux reconstructibles et rapprochement, cache cloisonné, synchronisation ciblée, brouillons hors ligne et validations sensibles en ligne, quotas/mesures réelles, sauvegarde/restauration et tests concurrence, change, FIFO, paiements mixtes, corrections après distribution, confidentialité. PostgreSQL/Supabase cible sous réserve de validation technique; V1 protégée.

Validation globale C donnée par l'utilisateur; FIN03–FIN15 détaillées par synthèse des règles antérieurement validées, sans vote individuel. Choix de conception, pas d'implémentation ni de tests effectués. Les règles comptables/fiscales locales et les cas limites devront être vérifiés avant production; ne pas présenter comme comptabilité réglementaire certifiée.

## W. Module Rapports — 15 décisions C (validation globale utilisateur)

- [ ] **RAP01 — Business Intelligence :** centre personnalisable, widgets et graphiques interactifs, filtres communs période/magasin/pays/partenariat/devise, périmètre autorisé, détail des opérations, distinction stocks instantanés et flux de période, comparaison cohérente et consolidation sans double compte.
- [ ] **RAP02 — Ventes :** chiffre d'affaires net des retours/remises, quantités, panier moyen, gros/détail, modèles/variantes, magasins, employés, clients et modes de paiement selon droits; ventes distinctes des encaissements et crédits; détail et export.
- [ ] **RAP03 — Achats/fournisseurs :** volumes, prix unitaires pondérés, coût rendu, délais, conformité, retours, dettes et paiements distincts, comparaison par modèle/devise/période; allocation des achats mixtes sans révéler les originaux aux partenaires.
- [ ] **RAP04 — Rentabilité :** marge brute/nette, coût réel et charges allouées sans double déduction, par IMEI/modèle/lot/magasin/partenariat, réalisé vs potentiel, rendement du capital, taux historiques et estimations distincts, corrections et retours intégrés, moteur financier canonique.
- [ ] **RAP05 — Stock :** quantité et valeur au coût, valeur de vente estimée, âge achat/disponibilité, rotation et jours de couverture avec définitions explicites, stock dormant/réservé/transit, capital immobilisé, destination commerciale distincte du lieu physique, alertes et détail filtré.
- [ ] **RAP06 — Magasins :** comparaison CA/marges/charges/rotation/recouvrement/logistique par période comparable, devises d'origine et conversion d'affichage datée, consolidation des transferts internes sans double comptage, privé/commun séparés.
- [ ] **RAP07 — Employés :** ventes, quantités, retours, encaissements, remises et écarts de caisse selon attribution et droits, contexte des heures/services si disponible, objectifs configurables, aucune sanction automatique ni exposition des coûts privés; accès limité et audit.
- [ ] **RAP08 — Partenariats :** capital individuel/commun, parts contractuelles, résultat réalisé/potentiel, disponible/distribué/réinvesti, stock, trésorerie, dettes/créances, taux pondéré et historique, relevés individuels et communs autorisés, aucune facture mixte originale ni donnée privée tierce.
- [ ] **RAP09 — Finances :** journal, flux, soldes, charges, balances âgées, rapprochements, clôtures versionnées, devise d'origine et affichage converti, trésorerie distincte du bénéfice, liens aux écritures et justificatifs; rapports de gestion non présentés comme comptabilité réglementaire certifiée.
- [ ] **RAP10 — Récupération capital :** suivi par lot et apporteur, FIFO sur encaissements éligibles non déjà attribués, transferts/retraits définitifs selon règles validées, capital récupéré vs clôture commerciale, charges, pertes, réinvestissement et corrections postdistribution, rapprochement au moteur financier.
- [ ] **RAP11 — Logistique :** coût pondéré par appareil/colis, délais, ponctualité, conformité, incidents, pertes et indemnités attendues/réelles distinctes, transporteurs, transit et capital immobilisé, allocation des frais selon règles validées.
- [ ] **RAP12 — Tendances :** comparaison période précédente/année précédente, périodes personnalisées, fuseaux magasins, granularité jour/semaine/mois/trimestre/année, variation absolue et relative avec gestion des bases nulles, données manquantes explicites, historique non réécrit silencieusement.
- [ ] **RAP13 — Prévisions/objectifs :** objectifs ventes/marge/rotation/recouvrement, scénarios basés sur données disponibles et hypothèses explicites, saisonnalité si historique suffisant, incertitude affichée, aucune commande, écriture ou distribution automatique.
- [ ] **RAP14 — Rapports personnalisés :** modèles réutilisables, colonnes/indicateurs/filtres, Excel/CSV/PDF selon moteur export commun, programmation facultative et quotas, liens sécurisés expirables, permissions vérifiées à la génération et au téléchargement, historique et conservation configurable.
- [ ] **RAP15 — Architecture :** dictionnaire versionné des indicateurs et formules, moteur statistique partagé dashboard/finances/partenariats/rapports, agrégats incrémentaux reconstructibles et rapprochés au journal, index/pagination/cache cloisonné, chargement différé, synchronisation ciblée, pas de polling ni scan complet systématique, contrôles serveur/RLS, tests de cohérence, confidentialité, concurrence, corrections, multi-devises et volumes jusqu'à 100000 appareils, mesure réelle des coûts. V1 protégée.

Validation globale C donnée par l'utilisateur; RAP02–RAP15 détaillées par synthèse des décisions existantes sans vote individuel. Conception uniquement, aucune implémentation ni test de performance réalisé. Définitions exactes des indicateurs, prévisions et performances à vérifier avant production.

## X. Administration — 15 décisions C

- [ ] **ADM01 :** centre multimagasin, recherche, filtres, synthèse des équipes et actions selon droits.
- [ ] **ADM02 :** création magasin, pays, fuseau, devise, identité légale, modules, propriétaire et archivage sans perte historique.
- [ ] **ADM03 :** identité unique, fiche employé, statut, affectations et historique; données personnelles minimisées.
- [ ] **ADM04 :** rôles modèles et personnalisés, droits par action et périmètre, refus par défaut, contrôle serveur/RLS, aucune auto-élévation.
- [ ] **ADM05 :** invitation à code obligatoire, expiration, usage unique, courriel vérifié correspondant, révocation; compte existant sans Google forcé.
- [ ] **ADM06 :** affectations multiples et indépendantes par magasin/partenariat, changement de contexte sans déconnexion, aucune fuite inter-espace.
- [ ] **ADM07 :** limites par montant/action/devise/période, approbation dépassement, prévention fractionnement artificiel.
- [ ] **ADM08 :** délégation bornée en droits et durée, révocable, sans dépasser les droits du délégant, audit.
- [ ] **ADM09 :** services, caisse initiale, clôture configurable, comptage et écarts justifiés, aucun prélèvement salarial automatique.
- [ ] **ADM10 :** indicateurs employés autorisés, objectifs et contexte, réutilisation RAP07, aucune sanction automatique.
- [ ] **ADM11 :** départ avec révocation immédiate serveur, sessions et invitations invalidées, transfert des tâches, historique conservé.
- [ ] **ADM12 :** sessions/appareils, révocation individuelle/globale, verrouillage et MFA facultative selon politique; pas de confiance dans cache ancien.
- [ ] **ADM13 :** modules par magasin avec dépendances, actif/clôture/désactivé, obligations réglables, historique conservé; accord commun si contrat affecté.
- [ ] **ADM14 :** audit permanent des changements de droits, affectations, invitations et paramètres, auteur/date/motif/avant-après, accès limité.
- [ ] **ADM15 :** moteur unique identité/permissions/configuration, transactions, RLS, invalidation ciblée, tests révocation/concurrence/isolation, aucun code dupliqué.

## Y. Contrôle — 15 décisions C

- [ ] **CTR01 :** centre unique urgent/à traiter/info, filtres, affectation et liens aux opérations autorisées.
- [ ] **CTR02 :** file de validations avec état, échéance, responsable, version exacte et historique; lecture ne vaut pas approbation.
- [ ] **CTR03 :** approbation des parties concernées selon contrat, séparation des données privées, aucun contournement par import ou API.
- [ ] **CTR04 :** comparaison avant/après, conséquences stock/caisse/capital/bénéfices, justificatifs, extraits limités aux droits.
- [ ] **CTR05 :** refus avec motif obligatoire et contre-proposition versionnée; nouvelle approbation si contenu modifié.
- [ ] **CTR06 :** corrections par appareil ou groupe, scanner universel, prévisualisation, validations ciblées, écritures compensatoires et idempotence.
- [ ] **CTR07 :** annulation selon état réel, pas de retour ou remboursement fictif, approbations communes, corrections après clôture/distribution selon règles validées.
- [ ] **CTR08 :** litiges avec preuves, échanges, responsable, résolution tracée, blocage limité aux opérations affectées.
- [ ] **CTR09 :** audit append-only non modifiable par utilisateurs, auteur/date/version/motif, accès et export autorisés, conservation conforme aux obligations.
- [ ] **CTR10 :** notifications internes centralisées, préférences, regroupement, liens autorisés, statut lu distinct du traitement.
- [ ] **CTR11 :** push facultatif, consentement et compatibilité PWA à tester, contenu discret sans montants sensibles sur écran verrouillé, révocation des jetons.
- [ ] **CTR12 :** rappels événementiels et échéances, fréquence configurable, arrêt après résolution, pas de polling systématique ni spam.
- [ ] **CTR13 :** anomalies OUT13, seuils et règles explicites, doublons, conflits, écarts, investigation humaine, aucune accusation ou sanction automatique.
- [ ] **CTR14 :** contrôle serveur/RLS, accès temporaires audités, revalidation au téléchargement et retry, tests de fuite inter-entreprises et partenaires.
- [ ] **CTR15 :** moteur commun workflow/approbation/audit/notifications, transactions atomiques, outbox idempotente, index et agrégats, tests concurrence et révocation.

## Z. Paramètres — 15 décisions C

- [ ] **PAR01 :** centre de réglages recherché par catégorie, portée utilisateur/magasin/partenariat/entreprise/plateforme explicite, héritage et valeurs par défaut.
- [ ] **PAR02 :** profil personnel distinct des identités commerciales, coordonnées vérifiées, préférences et gestion des données personnelles.
- [ ] **PAR03 :** français/arabe, RTL logique, formats dates/nombres/devises, traductions centralisées, anglais extensible.
- [ ] **PAR04 :** clair/sombre/auto, densité, thèmes professionnels, accessibilité, tokens CSS communs, animations désactivables.
- [ ] **PAR05 :** favoris, ordre des widgets, raccourcis, dernier espace, réinitialisation, scanner central et actions critiques toujours accessibles.
- [ ] **PAR06 :** préférences internes/push par événement, horaires et regroupement, rappels critiques selon obligations, aucun secret dans notifications.
- [ ] **PAR07 :** mot de passe, MFA facultative selon politique, récupération, sessions, verrouillage, révocation serveur, journal sécurité.
- [ ] **PAR08 :** devises CAD/DZD et extensions, sources de taux, précision/arrondis, conversion d'affichage distincte des taux historiques; règles communes approuvées.
- [ ] **PAR09 :** prix gros/détail/minimum, remises, grades, seuils stock, garanties, réservations et limites selon droits; obligations légales à vérifier.
- [ ] **PAR10 :** logo, coordonnées, numérotation, taxes, langues, modèles A4/58/80, versions émises immuables, moteur documents commun.
- [ ] **PAR11 :** profils imprimantes/scanners, tests matériel, sons/vibration, formats étiquettes, préférences locales et alternatives PWA.
- [ ] **PAR12 :** fournisseurs API, budgets, quotas, clés exclusivement serveur, test connexion autorisé, aucune exposition de secret.
- [ ] **PAR13 :** cache cloisonné, état synchronisation, brouillons protégés, conflits, nettoyage sans supprimer brouillons non synchronisés, révocation et purge selon politique.
- [ ] **PAR14 :** export autorisé, sauvegarde distincte, restauration testée en environnement isolé, prévisualisation et rapprochement, aucune restauration écrasant silencieusement production.
- [ ] **PAR15 :** registre de configuration typé/versionné, validation serveur, dépendances et précédence explicites, audit et approbations communes, cache invalidé à la modification, composants réutilisables.

## AA. Super-administration — 15 décisions C

- [ ] **SUP01 :** tableau global agrégé entreprises actives, santé technique, consommation, incidents et coûts, sans données commerciales privées par défaut.
- [ ] **SUP02 :** gestion des tenants isolés, cycle création/activation/suspension/archivage, export et obligations de conservation, pas de suppression arbitraire.
- [ ] **SUP03 :** inscription privée initiale par invitation/approbation, ouverture publique future configurable, contrôle identité et abus, notifications.
- [ ] **SUP04 :** catalogue universel versionné marques/modèles/variantes, catalogue privé séparé, suggestions et validation, pas de réécriture historique des ventes.
- [ ] **SUP05 :** catégories IMEI/série/quantité, activation par entreprise/magasin, dépendances et archivage sans perte.
- [ ] **SUP06 :** champs personnalisés typés, requis/optionnels, validations, visibilité et traduction, limites/index sélectifs; aucun code arbitraire exécuté ni contournement métier.
- [ ] **SUP07 :** feature flags par tenant/module, déploiement progressif, dépendances, actif/clôture/désactivé, retour arrière et audit, droits serveur indépendants des flags UI.
- [ ] **SUP08 :** plans et abonnements futurs, droits et quotas configurables, essai/facturation/webhooks idempotents à intégrer ultérieurement, aucun paiement activé sans décision, export et obligations préservés.
- [ ] **SUP09 :** quotas utilisateurs/stockage/API/export selon plan et espace, alertes 50/75/90/100, réservation atomique budgets, restriction non essentielle sans bloquer sécurité ou accès légitime aux données.
- [ ] **SUP10 :** métriques DB/stockage/bande passante/compute/API, coûts réels vs estimés, alertes et budgets, agrégats, aucun engagement de gratuité.
- [ ] **SUP11 :** adaptateurs fournisseurs, secrets serveur, rotation clés, limites, cache autorisé, circuit breaker et secours sans double facturation, audit.
- [ ] **SUP12 :** maintenance annoncée, migrations versionnées et testées, staging séparé, sauvegarde avant mise à jour, déploiement progressif, rollback compatible, V1 protégée.
- [ ] **SUP13 :** assistance sur demande avec consentement, périmètre et durée limités, accès minimal et révocable, audit, pas d'accès permanent aux finances privées ni usurpation silencieuse.
- [ ] **SUP14 :** sauvegardes quotidiennes et avant mises à jour, chiffrement, rétention et accès restreints, tests restauration, supervision erreurs/latence et alertes sans secrets, objectifs de reprise à définir.
- [ ] **SUP15 :** isolation multi-tenant/RLS, identité plateforme distincte des rôles commerciaux, moteurs et configurations communs, tests sécurité/charge/coûts/restauration, architecture cible PostgreSQL/Supabase sous réserve de validation technique.

## AB. Bilan de conception et passage au développement

240 décisions sur 16 modules validées (60 dernières par choix global C explicite). Les détails ADM01–SUP15 sont une synthèse de conception des règles précédemment approuvées et de choix techniques proposés, sans vote individuel. Les cases restent non cochées tant que l'implémentation et les tests ne sont pas réalisés.

Avant développement : auditer V2 existante et écarts avec cette checklist, cartographier dépendances et sources de vérité, prioriser fondations sécurité/données/finance/design system, définir critères d'acceptation et tests, protéger main/V1. Aucun changement de production ni migration avant audit, sauvegarde intégrale, rapprochement et validation. Vérifier faisabilité PWA, fournisseurs, coûts, obligations légales et fiscales. Ne pas confondre validation de conception et disponibilité fonctionnelle.

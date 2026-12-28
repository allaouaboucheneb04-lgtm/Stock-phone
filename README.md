# Stock IMEI — application de gestion de téléphones

Application Web Progressive (PWA), entièrement en français, adaptée à l'iPhone et à Android.

## Fonctions

- Fiche individuelle avec IMEI 1 (obligatoire) et IMEI 2 (facultatif), contrôle Luhn et refus des doublons.
- Scanner les QR codes, codes-barres Code 128, Data Matrix, etc. avec la caméra arrière ; scan d'une photo ; saisie manuelle si nécessaire.
- Après un scan ou la saisie d'un IMEI valide, proposition automatique de la **marque** et du **modèle** à partir des 8 premiers chiffres (TAC). Les champs déjà remplis ne sont pas remplacés.
- Détails : marque, modèle, capacité, couleur, état, série, prix d'achat / vente, fournisseur, emplacement, photo et notes.
- États : **En stock**, **Réservé**, **Vendu** ; entrée et vente enregistrées dans un historique.
- Recherche par IMEI, IMEI 2, modèle, série, marque, etc. ; filtres et statistiques.
- Export JSON intégral (y compris les photos), restauration JSON et export CSV compatible Excel.
- Stockage local IndexedDB ou magasin partagé Firebase avec accès administrateur.
- Achat et vente au Canada, achat et vente en Algérie ou achat au Canada avec revente en Algérie. La fiche conserve le taux saisi en DZD pour 1 CAD. La commission est un pourcentage du prix d’achat converti. Les frais d’envoi sont un montant par téléphone en devise de vente. Les totaux CAD et DZD sont présentés séparément.

## Activer le magasin multiutilisateur

Le premier accès exige un choix de compte. Une session Firebase locale conserve ensuite la connexion jusqu’à la déconnexion ou à l’effacement des données du navigateur. À chaque ouverture le serveur vérifie le rôle. Un nouvel utilisateur Google ou un compte courriel vérifié peut demander l’ouverture d’un magasin. Un employé utilise le lien d’inscription ou le code fourni dans les paramètres du magasin. Les demandes apparaissent dans **Inscriptions à valider**. Seul le super admin peut activer un magasin. Seul l’admin de son magasin peut activer un employé. L’acceptation d’une invitation crée aussi une demande. La page en attente s’ouvre automatiquement sur le magasin lors de l’activation si elle reste ouverte.

Les liens sont partageables depuis le magasin. Les inscriptions, validations et ventes utilisent Firestore directement. Sur Spark, activer Authentication et Firestore, publier firestore.rules puis créer le document superAdmins/UID du propriétaire avec active égal à true. Le super admin peut ensuite créer son propre magasin ou inviter un responsable. Les quotas du forfait Spark s’appliquent.

## Installer sur iPhone

1. Placez **tous les fichiers** de ce dossier sur un hébergement statique HTTPS, par exemple Netlify Drop, Cloudflare Pages ou GitHub Pages. Il faut conserver la structure du dossier `icons`.
2. Ouvrez l'adresse HTTPS dans Safari sur l'iPhone.
3. Touchez **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
4. Ouvrez l'icône Stock IMEI, puis touchez **Scanner** et autorisez la caméra.

**Attention :** ouvrir `index.html` directement depuis l'application Fichiers de l'iPhone ne donne pas les permissions caméra ni le mode PWA requis. L'hébergement HTTPS est indispensable.

La bibliothèque de scan `html5-qrcode@2.3.8` est chargée à la première utilisation du scanner depuis jsDelivr, avec un secours unpkg. Elle est mise en cache pour les scans suivants dans la mesure où Safari autorise ce cache. La gestion du stock et les sauvegardes fonctionnent sans connexion une fois l'application installée et ses fichiers mis en cache.

## Identification automatique par TAC

Une fois l'IMEI lu, la fiche lance une recherche dans une **base publique communautaire de TAC**. Si la référence existe, la marque et le modèle sont proposés ; vérifiez le modèle indiqué sur la boîte avant l'enregistrement. La **capacité**, la **couleur**, le **statut de blocage** et l'authenticité du téléphone ne sont **pas** déduits du TAC.

Source : [MoazEb/tac-database](https://github.com/MoazEb/tac-database), version d'octobre 2026 (licence affichée MIT ; données compilées à partir de sources variées, dont Osmocom). L'IMEI complet n'est jamais envoyé à cette source : l'application récupère **la même liste publique** pour chaque utilisateur, puis la recherche se fait localement sur l'appareil.

**Première utilisation :** une connexion Internet est requise pour télécharger environ 12,6 Mo de CSV avant l'identification. Le navigateur peut conserver la liste en cache pour les recherches suivantes ; si ce cache est effacé, le téléchargement sera nécessaire à nouveau. Une erreur réseau ou une référence inconnue n'empêche pas de saisir la marque et le modèle manuellement. Ce service n'est **pas** une vérification GSMA officielle.

## Sauvegardes

- **Réglages → Télécharger la sauvegarde (.json)** au moins une fois par jour ou après chaque série d'entrées/ventes.
- Stockez une copie hors de l'iPhone (iCloud Drive, ordinateur, autre disque).
- **Restaurer** remplace toutes les données existantes. Vérifiez la sauvegarde avant de confirmer.
- CSV est destiné à Excel et ne remplace **pas** le JSON pour une restauration complète.

## Tester sur ordinateur

Depuis le dossier du projet :

```bash
python3 -m http.server 8080
```

Ouvrir `http://localhost:8080` dans le navigateur. `localhost` est un contexte sécurisé reconnu par les navigateurs, mais pour scanner depuis l'iPhone, il faut un site HTTPS.

## Limitations

- Les informations du modèle ne sont **pas** déduites automatiquement du seul IMEI (il faudrait un service externe de base TAC, souvent payant).
- Un QR code doit contenir un IMEI valide pour être associé à un téléphone. Les autres QR codes (liens, numéros de série seuls) ne suffisent pas.
- En mode local, chaque appareil conserve son inventaire.
- Le scanner nécessite l'autorisation de la caméra et HTTPS ; sinon la saisie manuelle reste disponible.
- Stockage iOS : Safari peut supprimer les données locales dans certaines circonstances. Exportez régulièrement.

## Partenaires & capital (v70)

Dans **Menu → Finances → Partenaires & capital**, un administrateur complet peut créer plusieurs relations partenaire/magasin dans son magasin Firebase. Les magasins et comptes existants demeurent indépendants. Les téléphones existants ne sont pas affectés automatiquement : sélectionnez-les par IMEI/modèle, par groupes de 100 maximum. Les ventes déjà attribuées restent liées à leur partenariat. Une vente ancienne non attribuée peut être affectée explicitement.

- Chaque partenariat conserve un taux initial, une répartition du résultat et une source de transferts (choix immuables, afin de ne pas réécrire l'historique). Saisissez les mises initiales et apports supplémentaires de chaque partie, en CAD ou DZD ; en DZD, saisissez le taux réel de l'apport.
- Le mode **transferts partiels** accepte le montant CAD réellement reçu et le montant DZD réellement sorti à chaque envoi. Ne ressaisissez pas ces transferts dans la comptabilité du partenariat par IMEI. Le mode **par téléphone** reprend plutôt les remises existantes confirmées ; il n'accepte pas de transferts manuels.
- Taux moyen = somme DZD envoyés / somme CAD reçus. Avant le premier transfert, le taux initial reste provisoire. Les coûts historiques ne sont jamais écrasés ; la valeur DZD du stock et l'équivalent CAD des coûts DZD sont recalculés.
- Caisse théorique par devise = apports - achats et frais des téléphones affectés + ventes - dépenses hors téléphone ± transferts effectivement enregistrés. Capital actuel estimé = caisse théorique convertie + stock au coût. Bénéfice conservé (ou perte) = capital actuel estimé - total des apports au taux historique. La marge commerciale est affichée séparément. Les deux parties conservent leur mise plus leur part du résultat, y compris les pertes, selon la clé de répartition choisie. Une caisse négative ou des fiches incomplètes déclenchent une alerte. Ces totaux sont des estimations opérationnelles, pas des relevés bancaires ou une comptabilité fiscale.
- Corrigez une opération financière avec son annulation motivée, puis enregistrez la nouvelle opération. Aucun mouvement de capital n'est supprimé. Les frais déjà inclus dans une fiche ne doivent pas être resaisis en dépenses.
- Le registre est enregistré séparément dans `stores/{shop}/partnershipFinance` : une restauration de l'ancien inventaire n'efface pas le registre. Une affectation dont le téléphone manque après une restauration est signalée. Export JSON autonome disponible dans la page Partenaires ; le fichier n'est pas importé par l'ancien outil de restauration du stock.

**Déploiement obligatoire :** publier les nouvelles règles `firestore.rules` dans le projet Firebase avant l'utilisation du module. Les règles précédentes refusent l'accès à la nouvelle collection (le reste de l'application reste utilisable). Accès réservé aux administrateurs complets de leur propre magasin ; pas d'accès finance employé ni administrateur limité.

Tests : `node --test *.test.mjs tests.mjs`.

Le super administrateur dispose d’une vue globale **en lecture seule** dans Équipe & invitations (ou son portail autonome). Les règles autorisent le super administrateur à lire le registre de partenariat et les téléphones/ventes du jeu de données actif de chaque magasin, mais ne lui attribuent aucun droit d’écriture dans un magasin dont il n’est pas administrateur complet.


### Accès Google partenaire (v71)

Un administrateur complet sélectionne un partenariat dans **Menu → Finances → Partenaires & capital**, renseigne l’adresse du compte Google du partenaire et confirme l’autorisation. Il peut préparer un courriel d’invitation ou copier le lien ; aucun courriel n’est envoyé automatiquement. Le partenaire ouvre Stock Phone et se connecte via Google avec l’adresse autorisée. Son portail est en lecture seule et peut regrouper plusieurs partenariats de plusieurs magasins avec un seul compte. Les chiffres globaux personnels additionnent uniquement les parts du partenaire ; chaque relation conserve ses propres taux, apports et pourcentage.

Les règles exigent une identité Google vérifiée, un lien exact vers le partenariat, et une affectation explicite pour chaque téléphone. Les requêtes de stock sont des lectures par identifiant, jamais une liste complète. Le changement d’adresse ou le retrait d’accès est transactionnel et ne supprime aucun apport ni vente. Un partenaire ne reçoit aucun droit d’écriture ou rôle employé/administrateur supplémentaire. Les comptes déjà administrateurs/employés conservent leurs propres permissions. Les documents Firestore de téléphone et de vente affectés sont accessibles en lecture (pas les autres téléphones ni les événements du magasin). Ne placez pas de données confidentielles étrangères au partenariat dans les fiches affectées.

**Déploiement :** publier les nouvelles règles de `firestore.rules` en plus de la mise à jour GitHub Pages. Tant que les règles v71 ne sont pas publiées, les autorisations de comptes ne peuvent pas être enregistrées.

### Rapports et pilotage multi-magasins (v72)

Dans **Partenaires & capital** et dans le portail personnel Google, ouvrir **Rapport d'activité par période**. Choisir aujourd'hui, semaine (lundi à aujourd'hui), mois, toutes les dates ou une période personnalisée. Les dates sont celles enregistrées dans les opérations, converties dans le calendrier local de l'appareil. Les totaux incluent toutes les opérations valides de la période, même si l'on filtre ensuite la liste par type ou texte. Les opérations annulées restent visibles dans l'historique mais sont exclues des totaux ; les annulations sont aussi listées à leur date. Les recettes de ventes et les remises sont datées séparément. Le mode manuel ignore les remises par IMEI pour éviter le double comptage. L'activité est basée sur les affectations et états **actuels** : elle ne reconstruit pas un bilan de capital à une date passée.

- Export CSV UTF-8 des lignes correspondant à tous les filtres (dates, type, texte), avec colonnes CAD/DZD séparées, protection des chaînes contre les formules de tableur, et sans données client provenant des fiches téléphone. L'impression ouvre une prévisualisation à imprimer ou enregistrer en PDF, limitée à 1 000 lignes ; en cas de fenêtre bloquée, utiliser le CSV. Les lignes sans date ne sont incluses que dans une période sans restriction.
- **Super-admin → Équipe & invitations → Vue financière de tous les magasins** : regrouper par magasin ou compte Google, rechercher le partenaire, voir les apports, résultat et capital personnels cumulés, stock, ventes, transferts et détails par magasin. Seule l'adresse Google exacte normalisée regroupe plusieurs partenariats ; les noms identiques non liés restent séparés. Les résultats estimés sont additionnés après calcul propre à chaque relation ; aucun taux global ne remplace ses taux individuels. Si un magasin n'est pas lisible, les totaux consolidés et leur export sont désactivés.
- Affectation de stock et portail partenaire : filtres par pays/statut et recherche IMEI secondaire, capacité, modèle. Le nombre sélectionné hors des filtres est affiché avant toute affectation. Dans le portail personnel, les chargements de magasins sont effectués par petits groupes de trois.

Pas de modification des règles Firestore v71, ni migration des données ou envoi automatique de documents. Les nouveaux rapports sont générés localement à partir des données que l'utilisateur peut déjà lire. Les tests automatisés couvrent les dates, l'isolation des partenaires, la consolidation, les remises et annulations, les exports et les interactions DOM simulées. Le rendu sur iPhone et l'impression réelle restent à vérifier sur un appareil.

### v73 — Partenaires dans le stock et comptes clients

Les administrateurs complets peuvent filtrer le stock par partenaire, par état de paiement et par nom du client (recherche). Dans **Menu → Finances → Clients & paiements**, créer un client, sélectionner jusqu’à trois téléphones par opération, indiquer le prix par appareil, réserver ou remettre les appareils, et inscrire le montant déjà reçu. Le nombre total d’appareils rattachés à un client n’est pas limité à trois. Les paiements en plusieurs fois sont répartis dans l’ordre des dossiers sélectionnés, avec un historique de chaque mouvement, une échéance facultative et le solde séparé CAD/DZD. Un remboursement motivé est possible tant que l’argent n’est pas lié à un transfert. Les anciennes ventes ne supposent pas l’existence d’un dossier client : les régulariser explicitement.

**Déploiement :** publier les nouvelles règles `firestore.rules` du projet Firebase avant d’utiliser les comptes clients. Le registre privé `customerLedger` est réservé aux administrateurs complets ; seuls les montants agrégés aux appareils sont visibles par les partenaires autorisés. Les écritures de paiement et la projection dans le stock s'effectuent dans une transaction unique. Après la première commande suivie, la restauration de sauvegardes stock seules est désactivée pour éviter de dissocier les créances. Les paiements suivis ne sont pas ajoutés automatiquement à la caisse manuelle ; les finances partenaires distinguent encaissé, créances et acomptes. Les historiques existants non régularisés conservent la convention financière antérieure.

Tests : `node --test *.test.mjs tests.mjs`.

### v74 — fiabilité des clients, de la caisse et du stock

- Les statuts physique et financier sont indépendants. Un appareil réservé intégralement payé apparaît aussi dans le filtre payé ; le stock valorise les réservations au prix convenu. Une ancienne vente dont le paiement n’est pas démontré est isolée dans **Ventes à régulariser** et exclue de la caisse théorique, des créances confirmées et des nouveaux transferts. Une déclaration de transfert, un reçu salarié existant ou une vente comptant explicitement confirmée est traitée comme preuve enregistrée. Les capitaux concernés sont provisoires jusqu’à régularisation.
- Les comptes clients permettent de corriger les coordonnées et, avec motif, un prix non lié à un transfert (jamais inférieur au payé), de programmer des échéances à fréquence hebdomadaire/mensuelle, d'afficher les retards dans l'application, d'imprimer les reçus et d'exporter un relevé CSV. Les anciennes commandes annulées restent archivées au moment d'une nouvelle affectation.
- Les paiements globaux acceptent jusqu'à **100 téléphones par groupe, une devise par groupe**. L’allocation est visible par IMEI ; un plan immutable est stocké avant exécution. Chaque versement individuel est atomique et dédupliqué. En cas de coupure, **reprendre** le groupe depuis la fiche client ou arrêter les étapes restantes sans effacer les montants encaissés. Les associations de téléphones restent limitées à trois par opération ; un premier versement sur plusieurs appareils est planifié atomiquement avec l'association puis traité via le même mécanisme récupérable. Régulariser une ancienne vente n'écrit pas dans la caisse du jour.
- Les **nouveaux versements en espèces du registre client**, et leurs remboursements, créent une écriture de caisse liée au reçu (la devise doit correspondre au pays de travail, la journée doit être ouverte). Les cartes et virements restent distingués du cash. Ne pas doubler ces mouvements manuellement. Les anciennes écritures ne sont pas automatiquement importées en caisse.
- La sauvegarde JSON complète inclut le stock, l'historique, le registre client et celui des partenariats dans un même instantané révisionné. Elle contient des données privées. La restauration automatique de la sauvegarde complète reste interdite : une reprise contrôlée du registre financier et de ses identifiants est nécessaire ; les sauvegardes stock seules ne doivent pas écraser un registre client existant.
- Les rapports partenaires montrent les ventes facturées, l'encaissement **à ce jour** des ventes sélectionnées, la créance et les ventes à vérifier ; ce n'est pas un rapport des versements encaissés strictement pendant la période. Le portail partenaire ne reçoit pas le registre privé. Les anciennes fiches contenant un nom dans le champ historique `saleCustomer` peuvent encore contenir cette donnée ; la régularisation déplace le nom historique vers le registre privé. Les nouveaux dossiers clients ne l'inscrivent pas dans les documents partagés.
- Les consultations de stock chargent seulement les affectations, coordonnées et dossiers nécessaires ; les reçus/archives sont chargés sur la page clients. Un paiement groupé lit uniquement les documents concernés par chaque étape.
- Publier les **règles Firestore v74** en même temps que la nouvelle version : elles protègent la projection du dossier client, les écritures de caisse et les corrections de prix. Les tests locaux utilisent un simulateur transactionnel en mémoire, pas une base de production. Tester une opération fictive dans un magasin de test avant d’utiliser les clôtures réelles.

### v75 — marges explicites
- Le tableau de bord distingue une marge nulle calculée d’une marge encore indisponible. Les ventes en attente de transfert, prix ou frais sont signalées et détaillées par devise de vente. Aucun taux estimé n’est inventé.
- Les rapports et détails suivent la même classification. Les règles Firebase v74 restent inchangées.

### v76 — marge projetée au taux moyen pondéré actuel
- Sur l’accueil, les ventes et les fiches, la marge réelle reste séparée de la marge totale estimée (marge calculée + estimation des exports non confirmés). Le taux est calculé en divisant la somme des DZD réellement transférés par la somme des CAD reçus. Les transferts annulés, les apports et les doubles sources manuel/IMEI ne sont pas comptés. Chaque partenariat utilise son propre taux ; avant son premier transfert, son taux initial est identifié comme provisoire. Pour les téléphones non affectés, le taux réel global du magasin est utilisé lorsqu’il existe. Sans taux ni données autorisées, aucune estimation n’est inventée. Une estimation inclut les frais saisis et ne constitue pas un encaissement. Les règles v74 restent inchangées.

### v77 — affectations intégrées au stock
- Stock : filtre partenaire directement visible, nombre de téléphones non affectés, partenaire/magasin et taux sur chaque fiche, et valorisation aux taux moyens (CAD et DZD sont des équivalents, pas des montants à additionner).
- Affecter jusqu’à 100 appareils depuis le stock, les détails des ventes et la fiche d’un téléphone ; la sélection et la destination sont confirmées avant la transaction. Une vente déjà affectée reste verrouillée. La création individuelle permet une affectation facultative atomique avec le téléphone et l’audit. L’import de factures reste affectable ensuite en groupe. Tous les écrans utilisent le registre existant, sans copier les affectations dans les documents de stock. Les rôles financiers existants sont inchangés.
- Les documents Firestore utilisent leur identifiant canonique pour les liens. Aucun téléphone déjà stocké n’est affecté automatiquement : le gestionnaire doit sélectionner le bon partenariat. Les règles Firebase v74 restent inchangées.

### v78 — valorisation CAD/DZD à l’accueil
- La carte de valeur du stock et ses détails utilisent le même registre de taux par téléphone que le stock et les partenariats, pour les disponibles, réservés et en transit. Les coûts dans leur devise d'origine restent visibles. Les montants convertis sont des équivalents (ne pas les additionner); un taux ou coût manquant produit un total partiel explicite.
- Les marges estimées affichent les équivalents CAD/DZD calculés par vente (taux actuel pour les estimations, taux historique du transfert confirmé pour la marge réelle d'un export). La marge réelle native, les ventes, paiements, transferts et écritures ne sont pas modifiés.

### v79 — magasins, équipe et accès Google des partenaires
- Le super-administrateur voit le répertoire des magasins et invite les responsables de nouveaux magasins ; il conserve le rapport global. Le responsable gère uniquement le magasin auquel le compte est rattaché. Les rôles d'administration existants ne sont pas modifiés automatiquement.
- Menu → Magasins & invitations (ou appuyer sur le nom du magasin dans l’en-tête) : liens d’inscription, état des invitations, approbation ou annulation, liens Google des partenaires. Le lien individuel partenaire désigne le partenariat ; l'accès reste réservé à l'adresse Google vérifiée explicitement autorisée. Un partenaire peut consulter plusieurs partenariats, sans droit d'écriture. Aucune invitation n’est envoyée automatiquement.
- Les invitations de l'équipe sont liées à une adresse, un magasin, un rôle et un délai de validité. Leur soumission et leur annulation passent par une transaction ; l'approbation vérifie l'invitation sur le serveur. Le nouveau fichier `firestore.rules` doit être publié dans Firebase pour renforcer les contrôles côté serveur (les contrôles existants restent en place avant publication). L'ancien schéma des données et l'inventaire sont conservés.

### v80 — acceptation obligatoire des nouvelles invitations partenaires
- Dans Partenaires & capital, le responsable crée un code individuel aléatoire (12 caractères, 7 jours), lié à l'adresse Google du destinataire et à un partenariat exact. Le code est partagé manuellement. Une invitation en attente ne crée aucun accès ni index de lecture.
- Sur n'importe quel compte Google, le partenaire ouvre Réglages → Accepter une invitation partenaire et saisit le code. L'acceptation atomique crée le rattachement, l'index et l'accès en lecture seule uniquement pour le destinataire vérifié. Les codes ne peuvent pas être listés par les destinataires et ne sont pas placés dans les URL.
- Les anciens accès actifs restent valides. Le responsable peut volontairement exiger une nouvelle acceptation (après confirmation, l'accès actuel est retiré), annuler un code, ou retirer l'accès sans toucher au registre financier.
- Déployer impérativement les règles Firestore de v80 : elles imposent la transition pending → accepted à l'identité Google correspondante et bloquent l'ancien chemin de liaison directe. Aucun changement aux données de stock, aux montants ou aux rôles existants.

### v81 — connexion Google accessible depuis l'invitation partenaire
- Le champ de code reste visible pour tout compte, même pour une session par courriel et mot de passe. Le bouton « Continuer avec Google » lance la connexion Google depuis Réglages ; une fois le compte vérifié, la page recharge les droits et active la saisie du code. Aucune invitation n'est acceptée automatiquement lorsque l'on change de compte.
- Une adresse Gmail n’est pas une preuve d’authentification Google. Les règles Firestore v80 restent strictement inchangées ; les sessions Google sont vérifiées à partir du jeton Firebase, rafraîchi lors de la connexion Google ou si sa vérification semble périmée.
- Les comptes sans magasin voient un accueil neutre : aucune demande d'inscription au magasin n'est nécessaire pour accepter une invitation partenaire.

### v82 — invitation sans popup Google sur iPhone
- La connexion Google reste disponible. Un partenaire déjà connecté par courriel/mot de passe peut également saisir le code si Firebase a vérifié exactement l’adresse invitée. S’il n’a pas confirmé son adresse, il peut envoyer le courriel de vérification depuis Réglages, ouvrir le lien et appuyer sur « J’ai confirmé mon courriel » pour actualiser son jeton Firebase sans se reconnecter.
- Les règles Firestore v82 admettent uniquement les fournisseurs Firebase Google et password avec email_verified=true et la correspondance exacte du courriel. Le code unique, sa durée, sa transaction d’acceptation, ses annulations, les liens existants et les droits en lecture seule sont conservés. La règle doit être publiée dans le projet Firebase avant de rendre la version disponible aux comptes par mot de passe.
- La méthode par courriel ne dépend pas de la fenêtre OAuth Google ; elle n'est pas une réparation du mécanisme Google sur les navigateurs qui partitionnent le stockage.

### v83 — économiser les lectures Firestore et gérer le quota
- Suppression du rechargement complet automatique toutes les 30 secondes. L'administrateur écoute le document de révision du magasin ; une lecture du stock complet est programmée seulement si la révision a changé, avec regroupement des modifications rapprochées et sans rafraîchissement pendant une saisie ou quand l'onglet est masqué. Les opérations d'écriture et le contrôle transactionnel de révision restent inchangés.
- Le bouton Actualiser permet de recharger manuellement ; les erreurs de quota mettent la synchronisation automatique en pause jusqu'à un rechargement manuel réussi ou à la réouverture. Les erreurs d'invitation sont affichées clairement sans faux message de réussite ; un code non accepté reste réutilisable s'il est toujours valide. Aucune modification des règles Firebase, ni passage à un forfait payant.


### v84 — cache de session par révision, lectures incrémentales

- Le premier chargement reste une lecture complète et cohérente du magasin. Ensuite, le cache en mémoire réutilise les données d'un même compte et magasin après vérification serveur du rôle, du pays, des permissions et de la révision. Aucun fichier de base de données ni donnée financière n'est conservé dans IndexedDB ou localStorage par ce mécanisme.
- Les transactions Firebase existantes sont inchangées côté données : on mémorise en mémoire les chemins des documents réellement modifiés par la dernière tentative **confirmée**. Les révisions locales contiguës permettent de récupérer uniquement ces documents, y compris les suppressions. Un changement distant inconnu, un changement de dataset/compte, plus de 80 documents à relire, 64 révisions manquantes ou un cache âgé de 5 minutes déclenchent un rechargement complet au prochain besoin. Aucun minuteur de rechargement n'est ajouté.
- Les projections d'affectation/taux et clients sont également mises en cache par révision. Les configurations partenaires sont toujours relues séparément car une acceptation d'invitation peut modifier leur état sans modifier la révision du stock. Les consultations directes des registres comptables et des comptes partenaires gardent leur comportement précédent. Les écritures, contrôles transactionnels, règles Firestore et méthodes de calcul des bénéfices restent inchangés.
- « Actualiser » force une lecture complète. Une sauvegarde complète force également la lecture de la base. Une erreur de lecture ne valide jamais un cache incomplet. Les droits sont revérifiés avant restitution et le cache est vidé lors d'une reconnexion, d'une déconnexion ou d'un changement d'accès.
- L'indicateur de synchronisation affiche une estimation des lectures de documents des vues stock/partenaires/clients pour le dernier chargement réussi. Il ne s'agit pas de la facturation Firebase : métadonnées, droits, requêtes d'index, listeners, requêtes parallèles échouées, autres écrans et opérations ne sont pas comptés.
- Test simulé avec 500 téléphones, 500 événements et 100 ventes : 1 100 lectures de documents de stock au premier chargement, 0 pour la même révision, 3 pour une modification ciblée (fiche, vente, événement). Les lectures de vérification serveur et les projections supplémentaires restent nécessaires.
- Aucun changement de schéma, de règles Firebase ni forfait payant. La v84 ne met pas en place un journal différentiel partagé entre appareils : une modification distante inconnue provoque un rechargement sûr. Le cache persistant après fermeture, la pagination serveur, les statistiques préagrégées et le durcissement des règles de sécurité nécessitent une prochaine étape avec tests d'émulateur. Les modifications manuelles hors de l'application doivent augmenter la révision du stock ou être suivies d'un clic sur « Actualiser ».
- Avant mise en production : tester sur un projet de recette avec deux administrateurs et un employé, vérifier l'ajout/vente/annulation/transfert par lot, les invitations partenaires, le calcul CAD/DZD et les clients, puis comparer les lectures réelles dans Firebase. Tests locaux : `node --test *.test.mjs tests.mjs`.

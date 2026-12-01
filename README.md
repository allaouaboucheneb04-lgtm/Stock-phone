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

Les invitations peuvent être partagées depuis l’application même sans fournisseur SMTP. L’expédition automatique par courriel utilise l’extension Trigger Email. Les comptes existants gardent leur rattachement.

### Configuration du projet stock-phone-8179e

1. Activer le fournisseur Adresse e-mail / Mot de passe et créer le premier compte dans Firebase Authentication. Ajouter le domaine du site aux domaines autorisés d’Authentication si nécessaire.
2. Dans Firestore (base par défaut), créer le document `superAdmins/UID_DU_COMPTE` avec le champ booléen `active` égal à true. Remplacer UID_DU_COMPTE par l’identifiant Firebase Authentication du propriétaire.
3. Si la précédente version partagée a déjà reçu des données sous shop/inventory, exporter son JSON avant de publier les nouvelles règles. L’ancien compte admins/UID ne confère aucun rôle global. Après la création du magasin, son responsable peut restaurer la sauvegarde depuis ses paramètres. Exporter également tout stock local encore utilisé.
4. Configurer dans le projet l’extension Firebase **Trigger Email from Firestore** (firebase/firestore-send-email) avec la collection `mail`, un expéditeur et un serveur SMTP autorisé. Seuls les services serveur écrivent dans cette collection. Consulter le champ delivery des documents mail dans la console pour diagnostiquer un échec d’envoi.
5. Installer les dépendances du dossier functions avec npm install, puis depuis la racine déployer avec `firebase deploy --only functions,firestore:rules --project stock-phone-8179e`. Renseigner le paramètre SHOP_SITE_URL avec l’adresse HTTPS réelle du site incluant le chemin du projet (par exemple /Stock-phone/). Le déploiement des fonctions et de l’extension nécessite un projet facturable.
6. Publier la branche du site, se connecter avec le super administrateur et envoyer une invitation. Le destinataire ouvre le lien sous sept jours, crée son compte, vérifie son courriel, puis se connecte depuis le lien initial. Un compte existant peut utiliser le même lien avec son adresse vérifiée.

Tester avec deux magasins et deux comptes employés distincts avant la mise en service. Vérifier le refus d’accès aux données de l’autre magasin, les ventes simultanées du même IMEI, la désactivation d’un employé, la remise en stock et les totaux personnels CAD/DZD.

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
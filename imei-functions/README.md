# Connexion iFreeiCloud — Stock Phone

## Déploiement unique

Le site est statique. La clé iFreeiCloud doit être conservée côté serveur et
jamais dans GitHub, dans le code du navigateur ni dans les sauvegardes du stock.

1. Installer Firebase CLI et ouvrir une session ayant les droits sur le projet
   `stock-phone-8179e`. Cloud Functions peut nécessiter le forfait Blaze.
2. Depuis la racine du dépôt :
   ```sh
   npm --prefix imei-functions install --omit=dev
   firebase deploy --only functions:imei-check,firestore:rules --project stock-phone-8179e
   ```
3. Publier le frontend correspondant à la même version.

Aucune clé iFreeiCloud ni aucun identifiant de magasin n'est nécessaire au
moment du déploiement. La clé est enregistrée dans chaque magasin via le
serveur authentifié, dans une collection Firestore privée dont tous les
accès clients sont interdits par les règles.

## Utilisation

- Dans iFreeiCloud, activer **PHP API** et copier la clé dans le panneau officiel :
  https://api.ifreeicloud.co.uk/setup/services
- Dans Stock Phone, ouvrir **Menu → Réglages → Vérification IMEI — iFreeiCloud**.
  Seul l’administrateur du magasin disposant des droits complets peut voir ce panneau.
- Coller la clé puis **Enregistrer et tester la connexion**. Le serveur vérifie
  la clé en téléchargeant le catalogue des services (pas de contrôle IMEI).
  La clé enregistrée n'est jamais renvoyée au navigateur.
- Dans **Vérification IMEI**, choisir un service et confirmer le tarif avant
  d'activer le contrôle automatique pour la session. Le serveur compare le
  tarif au catalogue actuel avant de lancer chaque contrôle. Maximum de
  30 contrôles par jour UTC et par magasin. Pas de relance automatique en cas
  de résultat incertain.
- Remplacer ou retirer la clé via la même page. Aucun changement de clé
  n'affecte les données d'inventaire.

La base TAC gratuite ne fournit qu'une indication de marque et de modèle.
Les autres champs restent inconnus tant qu'une réponse du fournisseur n'a
pas été reçue. Le rapport collé manuellement depuis le site est marqué comme
non authentifié et doit correspondre à l'IMEI saisi.

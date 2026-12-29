# Laboratoire PostgreSQL local (aucune connexion à Supabase)
```sh
cd v2/tests/lab
npm ci
npm test
```
Le paquet embarque PostgreSQL 17.12, version fixée dans le lockfile. Le script crée
un cluster jetable dans un dossier temporaire, écoute uniquement 127.0.0.1, installe
les migrations de l'application (sauf 016/pg_cron, extension d'hébergement),
exécute les suites avec identités et données fictives, insère un IMEI2 historique avant migration 020, conserve sept reçus fictifs et trois clôtures FIFO fictives (empreintes, taux et résultats vérifiés)
pour le test de sauvegarde, arrête le serveur, copie le cluster arrêté, le restaure
et répète les tests. Le dossier est supprimé à la fin. Ne jamais lui passer un
dossier de données ou des identifiants de production. Port local 55439.
Les claims et tables Auth sont simulés : ce n'est pas une recette de Supabase Auth,
de pg_cron hébergé, ni une preuve de restauration de données réelles Supabase.

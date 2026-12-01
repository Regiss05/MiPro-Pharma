# MiPro-PHARMA

Système de gestion de pharmacie. Technologies : Next.js (React), Node.js/Express, PostgreSQL, Redis, Nginx, Docker.

## Lancement
```
cp .env.example .env        # définir POSTGRES_PASSWORD et JWT_SECRET (openssl rand -hex 48)
docker compose up -d --build
```
Ouvrez http://localhost. La première visite affiche l'écran de configuration : la pharmacie choisit son nom, son adresse,
son logo et sa couleur de marque, puis crée le compte administrateur. Les administrateurs ajoutent le personnel dans Paramètres.

## Structure
- `backend/db/schema.sql` schéma PostgreSQL (chargé au premier démarrage ; audit_log est en ajout seul via un trigger)
- `backend/src/lib.js` connexion BD, transactions, permissions par rôle, journal d'audit, moteur de stock FEFO
- `backend/src/routes.js` API REST : authentification, paramètres, utilisateurs, catalogue, lots/stock, achats, ventes, caisse, tableau de bord, audit
- `frontend/` application Next.js (connexion/configuration, tableau de bord, point de vente, catalogue, stock, achats, caisse, audit, paramètres)
- `nginx/default.conf` redirige `/api` vers le backend et tout le reste vers le frontend
- `scripts/backup.sh` pg_dump quotidien avec rétention de 14 jours (à ajouter au cron)

## Devise et taux de change
Les prix sont enregistrés en dollars (USD). Chaque montant s'affiche aussi en francs congolais (FC) au taux de la pharmacie,
par défaut 1 $ = 2 350 FC. L'administrateur le modifie dans Paramètres. Les bases existantes reçoivent la colonne `rate`
automatiquement au démarrage du backend (voir `backend/db/migration_rate.sql`).

## Super administrateur
Compte de la plateforme, au-dessus des pharmacies. Il voit toutes les pharmacies, leurs ventes, transactions, caisses, stocks et journaux d'audit,
crée des pharmacies (avec leur administrateur), les suspend ou les réactive, change leur taux de change, désactive un utilisateur ou réinitialise son mot de passe.
Une pharmacie suspendue ne peut plus se connecter (les sessions en cours sont aussi refusées).

Ajoutez dans `.env` puis relancez `docker compose up -d --build` : le compte est créé une seule fois au démarrage.
```
SUPERADMIN_EMAIL=vous@exemple.com
SUPERADMIN_PASSWORD=un-mot-de-passe-solide-8+
SUPERADMIN_NAME=Votre nom        # facultatif
```
Les actions du super administrateur apparaissent dans le journal d'audit de la pharmacie concernée. Un administrateur de pharmacie ne peut ni créer de super administrateur ni accéder à ces écrans.

## Rôles
superadmin (plateforme), admin (administrateur), pharmacist (pharmacien), cashier (caissier), stock_manager (gestionnaire de stock), accountant (comptable). Les permissions sont dans `PERMS` de `backend/src/lib.js`.

## Notes de production
- Placez TLS devant (certbot avec Nginx, ou un proxy Cloudflare/hébergeur) ; n'exposez que les ports 80/443.
- Ne versionnez pas `.env`. Les changements de schéma après le premier démarrage nécessitent un outil de migration (ex. node-pg-migrate).
- Redis sert au blocage de connexion (5 échecs, 15 minutes).

## Pas encore développé
Patients et ordonnances, registre des stupéfiants, remboursements/annulations, comptes crédit clients,
factures fournisseurs, dépenses et rapports comptables, transferts inter-pharmacies, promotions/fidélité,
alertes et notifications, application mobile, tests automatisés.
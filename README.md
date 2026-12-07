# MiPro-PHARMA

Système de gestion de pharmacie **et de dépôt pharmaceutique (vente en gros)**. Technologies : Next.js (React), Node.js/Express, PostgreSQL, Redis, Nginx, Docker.

## Lancement
```
cp .env.example .env        # définir POSTGRES_PASSWORD et JWT_SECRET (openssl rand -hex 48)
docker compose up -d --build
```
Ouvrez http://localhost. Si `SUPERADMIN_EMAIL` est défini dès le premier démarrage, l'écran de configuration n'apparaît pas : connectez-vous en super administrateur et créez la première pharmacie ou le premier dépôt (voir plus bas). Sinon, la première visite affiche l'écran de configuration : la pharmacie choisit son nom, son adresse,
son logo et sa couleur de marque, puis crée le compte administrateur. Les administrateurs ajoutent le personnel dans Paramètres.

## Structure
- `backend/db/schema.sql` schéma PostgreSQL (chargé au premier démarrage ; audit_log est en ajout seul via un trigger)
- `backend/src/lib.js` connexion BD, transactions, permissions par rôle, journal d'audit, moteur de stock FEFO
- `backend/src/depot.js` API du dépôt : clients et crédit, devis, factures de gros, livraisons, retours, factures fournisseurs, rappels de lot, rapports
- `backend/src/migrations/depot.sql` tables du dépôt, appliquées automatiquement à chaque démarrage (idempotent ; copie de référence dans `backend/db/migration_depot.sql`)
- `backend/test/depot.test.js` tests d'intégration (voir Tests)
- `backend/src/routes.js` API REST : authentification, paramètres, utilisateurs, catalogue, lots/stock, achats, ventes, caisse, tableau de bord, audit
- `frontend/` application Next.js (connexion/configuration, tableau de bord, point de vente, ventes en gros, clients, catalogue, stock, achats, factures fournisseurs, retours, caisse, rapports, audit, paramètres ; les écrans du dépôt sont dans `frontend/components/depot.js`)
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

## Dépôt pharmaceutique (vente en gros)
- **Clients et crédit** : pharmacies, hôpitaux, centres de santé. Plafond de crédit (0 = paiement comptant uniquement), délai de paiement, remise permanente, prix spéciaux par produit. Seuls le pharmacien et l'administrateur accordent un crédit ou une remise permanente.
- **Prix de gros et colisage** : chaque produit peut avoir un prix de gros et un nombre d'unités par carton ; on vend en unités ou en cartons. Ordre des prix : prix spécial du client, puis prix de gros, puis prix de détail.
- **Devis et factures** : numérotation continue par dépôt (DV-, FA-). Le stock est prélevé au lot qui expire en premier (FEFO) à l'émission de la facture. Une facture est refusée si le plafond de crédit serait dépassé ou si le client a des factures échues ; le pharmacien ou l'administrateur peut passer outre (tracé dans l'audit). Un devis garde ses prix à la facturation et expire après sa durée de validité.
- **Bon de livraison** : imprimable depuis la facture, avec confirmation de livraison (nom de la personne qui reçoit). Une facture non payée, non livrée et sans avoir peut être annulée (le stock revient) ; sinon on passe par un avoir.
- **Paiements clients** : répartis sur les factures les plus anciennes ou sur une facture précise. Un paiement en espèces entre dans la caisse ouverte de l'utilisateur. Relevé de compte par client.
- **Retours et avoirs** : un retour client crée un avoir qui réduit le solde et place la marchandise dans un lot de quarantaine distinct (« LOT-RETn ») ; seul le pharmacien peut la remettre en stock vendable. Retour fournisseur : sort le lot du stock et enregistre l'avoir attendu.
- **Factures fournisseurs** : saisie, échéances, paiements (un paiement en espèces sort de la caisse), dettes par fournisseur, avoirs de retour déduits.
- **Lots** : quarantaine, blocage, rappel, destruction (le stock du lot est sorti, irréversible). Seul un lot « disponible » et non expiré est vendable.
- **Rapports** : péremptions (30 à 365 jours), rappel de lot (fournisseur, clients livrés avec téléphone, ventes au détail, reste en stock ; imprimable), âge des créances, valorisation du stock, résultat (chiffre d'affaires net, marge brute, pertes de stock, dépenses), dépenses.
- **Tableau de bord** : créances et dettes (dont échues), clients en retard, fournisseurs à payer sous 7 jours, lots expirés encore en stock.

| Rôle | Accès dépôt |
|---|---|
| admin | tout |
| pharmacist | ventes en gros, clients (crédit, remises), encaissements, retours, remise en stock, statut des lots, rapports, annulation de facture |
| stock_manager | ventes en gros, retours, prix spéciaux, saisie des factures fournisseurs, rapports |
| accountant | encaissements, factures et paiements fournisseurs, dépenses, rapports, résultat |
| cashier | encaissements clients, caisse, point de vente |

Autres changements : la vente au détail « à crédit » est supprimée (elle n'était rattachée à aucun client et n'était donc pas suivie) ; le crédit se fait uniquement par les factures de gros d'un client. `stock_movements.pharmacy_id` a maintenant sa clé étrangère.

## Tests
Les tests d'intégration créent leurs données dans une base **jetable** (le schéma `public` est vidé : le nom de la base doit contenir « test »).
```
cd backend && npm install
DATABASE_URL=postgres://utilisateur:mdp@localhost:5432/mipro_test npm test
```
Ils couvrent le crédit et les plafonds, FEFO, l'atomicité des factures, les paiements et la caisse, les retours, les rappels de lot, les dettes fournisseurs, les rapports et les permissions par rôle.

## Notes de production
- Placez TLS devant (certbot avec Nginx, ou un proxy Cloudflare/hébergeur) ; n'exposez que les ports 80/443.
- Ne versionnez pas `.env`. Les tables du dépôt sont créées par `migrations/depot.sql` au démarrage ; pour de futurs changements de schéma, prévoyez un outil de migration (ex. node-pg-migrate).
- Redis sert au blocage de connexion (5 échecs, 15 minutes).

## Pas encore développé
TVA et mentions fiscales sur les factures (à définir selon la réglementation locale), registre des stupéfiants et produits contrôlés,
chaîne du froid (relevés de température), emplacements d'entrepôt, patients et ordonnances, transferts inter-dépôts, promotions/fidélité,
notifications par e-mail ou SMS (les alertes sont dans le tableau de bord), application mobile, impression de factures sur modèle personnalisé.

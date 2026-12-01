-- Super administrateur : suspension des pharmacies et rôle superadmin.
-- Appliqué automatiquement au démarrage du backend (backend/src/index.js) ; ce fichier sert de référence.
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE users ALTER COLUMN pharmacy_id DROP NOT NULL;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK(role IN('superadmin','admin','pharmacist','cashier','stock_manager','accountant'));
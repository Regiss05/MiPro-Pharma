-- Taux de change (FC pour 1 USD). Appliqué automatiquement au démarrage du backend.
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS rate numeric(12,2) NOT NULL DEFAULT 2350 CHECK(rate>0);
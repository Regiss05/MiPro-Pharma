-- Modules dépôt pharmaceutique (vente en gros, comptes clients, retours, dettes fournisseurs, rappels, dépenses).
-- Idempotent : appliqué automatiquement à chaque démarrage du backend (voir src/index.js).

-- Produits : conditionnement en gros et prix de gros
ALTER TABLE products ADD COLUMN IF NOT EXISTS pack_size int NOT NULL DEFAULT 1 CHECK(pack_size>=1);
ALTER TABLE products ADD COLUMN IF NOT EXISTS wholesale_price numeric(12,2) CHECK(wholesale_price>=0);

-- Clients (pharmacies, hôpitaux, centres de santé...) et crédit
CREATE TABLE IF NOT EXISTS customers(
  id serial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'pharmacy' CHECK(type IN('pharmacy','hospital','clinic','depot','other')),
  phone text, email text, address text, tax_id text,
  credit_limit numeric(12,2) NOT NULL DEFAULT 0 CHECK(credit_limit>=0),   -- 0 = aucun crédit autorisé
  payment_terms_days int NOT NULL DEFAULT 30 CHECK(payment_terms_days>=0),
  discount_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK(discount_pct>=0 AND discount_pct<=100),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  UNIQUE(pharmacy_id,name));
CREATE TABLE IF NOT EXISTS customer_prices(
  customer_id int NOT NULL REFERENCES customers ON DELETE CASCADE,
  product_id int NOT NULL REFERENCES products,
  price numeric(12,2) NOT NULL CHECK(price>=0),
  PRIMARY KEY(customer_id,product_id));

-- Devis
CREATE TABLE IF NOT EXISTS quotes(
  id serial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  number int NOT NULL,
  customer_id int NOT NULL REFERENCES customers,
  user_id int NOT NULL REFERENCES users,
  status text NOT NULL DEFAULT 'open' CHECK(status IN('open','invoiced','cancelled')),
  subtotal numeric(12,2) NOT NULL, discount_pct numeric(5,2) NOT NULL DEFAULT 0, total numeric(12,2) NOT NULL,
  valid_until date NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(pharmacy_id,number));
CREATE TABLE IF NOT EXISTS quote_items(
  id serial PRIMARY KEY,
  quote_id int NOT NULL REFERENCES quotes ON DELETE CASCADE,
  product_id int NOT NULL REFERENCES products,
  qty int NOT NULL CHECK(qty>0),
  price numeric(12,2) NOT NULL);

-- Factures de gros (le stock est prélevé FEFO à l'émission) et bons de livraison
CREATE TABLE IF NOT EXISTS invoices(
  id serial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  number int NOT NULL,
  customer_id int NOT NULL REFERENCES customers,
  user_id int NOT NULL REFERENCES users,
  quote_id int REFERENCES quotes,
  status text NOT NULL DEFAULT 'issued' CHECK(status IN('issued','cancelled')),
  subtotal numeric(12,2) NOT NULL, discount_pct numeric(5,2) NOT NULL DEFAULT 0, total numeric(12,2) NOT NULL,
  paid numeric(12,2) NOT NULL DEFAULT 0 CHECK(paid>=0),
  credited numeric(12,2) NOT NULL DEFAULT 0 CHECK(credited>=0),
  due_date date NOT NULL,
  delivery_status text NOT NULL DEFAULT 'pending' CHECK(delivery_status IN('pending','delivered')),
  delivered_at timestamptz, received_by text,
  created_at timestamptz DEFAULT now(),
  UNIQUE(pharmacy_id,number));
CREATE INDEX IF NOT EXISTS invoices_customer ON invoices(customer_id,status);
CREATE INDEX IF NOT EXISTS invoices_due ON invoices(pharmacy_id,due_date);
CREATE TABLE IF NOT EXISTS invoice_items(
  id serial PRIMARY KEY,
  invoice_id int NOT NULL REFERENCES invoices ON DELETE CASCADE,
  product_id int NOT NULL REFERENCES products,
  lot_id int NOT NULL REFERENCES lots,
  qty int NOT NULL CHECK(qty>0),
  price numeric(12,2) NOT NULL,
  cost numeric(12,2) NOT NULL,
  returned int NOT NULL DEFAULT 0 CHECK(returned>=0 AND returned<=qty));
CREATE INDEX IF NOT EXISTS invoice_items_lot ON invoice_items(lot_id);

-- Paiements clients (une ligne par facture soldée ou partiellement soldée)
CREATE TABLE IF NOT EXISTS customer_payments(
  id bigserial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  customer_id int NOT NULL REFERENCES customers,
  invoice_id int REFERENCES invoices,
  amount numeric(12,2) NOT NULL CHECK(amount>0),
  method text NOT NULL CHECK(method IN('cash','mobile_money','card','transfer','cheque')),
  reference text,
  user_id int NOT NULL REFERENCES users,
  created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS customer_payments_customer ON customer_payments(customer_id);

-- Retours clients (avoirs) : la marchandise retournée va en quarantaine, sauf décision du pharmacien
CREATE TABLE IF NOT EXISTS customer_returns(
  id serial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  invoice_id int NOT NULL REFERENCES invoices,
  customer_id int NOT NULL REFERENCES customers,
  user_id int NOT NULL REFERENCES users,
  reason text NOT NULL,
  disposition text NOT NULL CHECK(disposition IN('quarantine','restock')),
  total numeric(12,2) NOT NULL,
  created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS customer_return_items(
  id serial PRIMARY KEY,
  return_id int NOT NULL REFERENCES customer_returns ON DELETE CASCADE,
  invoice_item_id int NOT NULL REFERENCES invoice_items,
  qty int NOT NULL CHECK(qty>0),
  amount numeric(12,2) NOT NULL);

-- Factures fournisseurs, paiements et retours fournisseurs
CREATE TABLE IF NOT EXISTS supplier_invoices(
  id serial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  supplier_id int NOT NULL REFERENCES suppliers,
  po_id int REFERENCES purchase_orders,
  invoice_no text NOT NULL,
  invoice_date date NOT NULL,
  due_date date NOT NULL,
  total numeric(12,2) NOT NULL CHECK(total>0),
  paid numeric(12,2) NOT NULL DEFAULT 0 CHECK(paid>=0),
  created_by int REFERENCES users,
  created_at timestamptz DEFAULT now(),
  UNIQUE(supplier_id,invoice_no));
CREATE TABLE IF NOT EXISTS supplier_payments(
  id bigserial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  supplier_id int NOT NULL REFERENCES suppliers,
  invoice_id int NOT NULL REFERENCES supplier_invoices,
  amount numeric(12,2) NOT NULL CHECK(amount>0),
  method text NOT NULL CHECK(method IN('cash','mobile_money','transfer','cheque')),
  reference text,
  user_id int NOT NULL REFERENCES users,
  created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS supplier_returns(
  id serial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  supplier_id int NOT NULL REFERENCES suppliers,
  product_id int NOT NULL REFERENCES products,
  lot_id int NOT NULL REFERENCES lots,
  qty int NOT NULL CHECK(qty>0),
  credit_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK(credit_amount>=0),
  reason text NOT NULL,
  user_id int NOT NULL REFERENCES users,
  created_at timestamptz DEFAULT now());

-- Dépenses (loyer, salaires, transport...)
CREATE TABLE IF NOT EXISTS expenses(
  id serial PRIMARY KEY,
  pharmacy_id int NOT NULL REFERENCES pharmacies,
  category text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK(amount>0),
  note text,
  spent_on date NOT NULL DEFAULT CURRENT_DATE,
  user_id int NOT NULL REFERENCES users,
  created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS expenses_date ON expenses(pharmacy_id,spent_on);

-- Intégrité : stock_movements.pharmacy_id n'avait pas de clé étrangère
DO $$ BEGIN
  ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_pharmacy_fk FOREIGN KEY(pharmacy_id) REFERENCES pharmacies;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS stock_movements_lot ON stock_movements(lot_id);

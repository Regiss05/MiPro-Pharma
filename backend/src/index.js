const express=require("express"),helmet=require("helmet"),rate=require("express-rate-limit");
const fs=require("fs"),path=require("path");
const app=express();app.set("trust proxy",1);
app.use(helmet(),express.json({limit:"1mb"}),rate({windowMs:60000,limit:300}));
app.get("/api/health",(q,s)=>s.json({ok:true}));
app.use("/api",require("./routes"));
app.use((e,q,s,n)=>{const st=e.status||(e.code==="23505"?409:500);if(st===500)console.error(e);
  s.status(st).json({error:st===500?"Erreur du serveur":(e.status?e.message:"Existe déjà")})});
// Migration légère (idempotente) : bases créées avant le taux de change, la suspension et le super administrateur
const lib=require("./lib");
const MIGRATE=`
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS rate numeric(12,2) NOT NULL DEFAULT 2350 CHECK(rate>0);
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS contact_email text;
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS city text;
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS tax_id text;
ALTER TABLE users ALTER COLUMN pharmacy_id DROP NOT NULL;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK(role IN('superadmin','admin','pharmacist','cashier','invoicer','stock_manager','accountant'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version int NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS platform_settings(key text PRIMARY KEY,value jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());`;
// Crée le super administrateur au démarrage à partir de SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD (une seule fois)
const seed=async()=>{const e=(process.env.SUPERADMIN_EMAIL||"").trim().toLowerCase(),p=process.env.SUPERADMIN_PASSWORD||"";
  if(!e||!p)return console.warn("SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD non définis : aucun super administrateur créé");
  if(p.length<8)return console.warn("SUPERADMIN_PASSWORD doit contenir au moins 8 caractères");
  const x=(await lib.pool.query("SELECT role FROM users WHERE email=$1",[e])).rows[0];
  if(x)return x.role!=="superadmin"&&console.warn("SUPERADMIN_EMAIL est déjà utilisé par un autre compte : choisissez un autre e-mail");
  await lib.pool.query("INSERT INTO users(pharmacy_id,name,email,pass_hash,role) VALUES(NULL,$1,$2,$3,'superadmin')",[process.env.SUPERADMIN_NAME||"Super administrateur",e,await require("bcryptjs").hash(p,12)]);
  console.log("Super administrateur créé :",e)};
// Base de données vide (hors Docker) : applique db/schema.sql une seule fois
const ensureSchema=async()=>{const r=await lib.pool.query("SELECT to_regclass('public.pharmacies') AS t");
  if(r.rows[0].t)return;const f=path.join(__dirname,"..","db","schema.sql");
  if(!fs.existsSync(f))throw new Error("Table pharmacies absente et db/schema.sql introuvable");
  await lib.pool.query(fs.readFileSync(f,"utf8"));console.log("Schéma initial créé (db/schema.sql)")};
ensureSchema().then(()=>lib.pool.query(MIGRATE)).then(()=>lib.pool.query(fs.readFileSync(path.join(__dirname,"migrations","depot.sql"),"utf8"))).then(seed).catch(e=>console.error("migration",e)).finally(()=>app.listen(4000,()=>console.log("MiPro API on :4000")));
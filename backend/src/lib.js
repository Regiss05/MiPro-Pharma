const {Pool,types}=require("pg"),jwt=require("jsonwebtoken"),Redis=require("ioredis");
types.setTypeParser(1700,parseFloat);types.setTypeParser(20,parseInt);
const pool=new Pool({connectionString:process.env.DATABASE_URL});
const mem=new Map(),memRedis={async get(k){const e=mem.get(k);return e&&e.x>Date.now()?e.v:null},multi(){return{incr(k){this.k=k;return this},expire(k,s){this.s=s;return this},async exec(){const e=mem.get(this.k),v=(e&&e.x>Date.now()?+e.v:0)+1;mem.set(this.k,{v,x:Date.now()+this.s*1000})}}},async del(k){mem.delete(k)}};
const redis=process.env.REDIS_URL?new Redis(process.env.REDIS_URL):memRedis;
const err=(status,message)=>Object.assign(new Error(message),{status});
const tx=async fn=>{const c=await pool.connect();try{await c.query("BEGIN");const r=await fn(c);await c.query("COMMIT");return r}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}};
const audit=(c,q,action,entity,detail)=>(c||pool).query("INSERT INTO audit_log(pharmacy_id,user_id,action,entity,detail,ip) VALUES($1,$2,$3,$4,$5,$6)",[q.user.ph,q.user.id,action,entity||null,q.user.sa?{...(detail||{}),via:"super administrateur"}:(detail||{}),q.ip]);
const PERMS={superadmin:[],admin:["*"],
  pharmacist:["dashboard","sell","cash","discount_big","product_write","stock_read","stock_adjust","audit","margin","wholesale","receivables","returns","reports","lot_release","credit_override","invoice_cancel"],
  cashier:["sell","cash","receivables"],
  invoicer:["wholesale","receivables","returns"],
  stock_manager:["dashboard","product_write","stock_read","stock_adjust","buy","margin","wholesale","returns","reports","payables"],
  accountant:["dashboard","cash","audit","margin","receivables","payables","payables_pay","reports","expenses"]};
// "sa" = permission réservée au super administrateur (jamais couverte par le "*" des administrateurs de pharmacie)
const has=(role,p)=>p==="sa"?role==="superadmin":!!PERMS[role]&&(PERMS[role].includes("*")||PERMS[role].includes(p));
const can=p=>(q,s,n)=>has(q.user.role,p)?n():n(err(403,"Vous n'avez pas la permission d'effectuer cette action"));
const canAny=(...ps)=>(q,s,n)=>ps.some(p=>has(q.user.role,p))?n():n(err(403,"Vous n'avez pas la permission d'effectuer cette action"));
const auth=async(q,s,n)=>{let u;try{u=jwt.verify((q.headers.authorization||"").slice(7),process.env.JWT_SECRET)}catch{return n(err(401,"Veuillez vous connecter"))}
  // contrôle en direct : compte désactivé, rôle modifié ou pharmacie suspendue prennent effet immédiatement
  try{const x=(await pool.query("SELECT u.active,u.role,u.token_version,p.active AS pharmacy_active FROM users u LEFT JOIN pharmacies p ON p.id=u.pharmacy_id WHERE u.id=$1",[u.id])).rows[0];
    if(!x||!x.active)return n(err(401,"Compte désactivé. Contactez votre administrateur."));
    if((u.v||0)!==x.token_version)return n(err(401,"Votre mot de passe a été modifié. Reconnectez-vous."));   // jeton émis avant un changement de mot de passe
    if(x.role!=="superadmin"&&!x.pharmacy_active)return n(err(403,"Cette pharmacie est suspendue. Contactez l'administrateur de la plateforme."));
    u.role=x.role;
    // le super administrateur peut ouvrir une pharmacie (en-tête X-Pharmacy) : il agit alors comme son administrateur, en son propre nom
    const ws=q.headers["x-pharmacy"];
    if(ws&&x.role==="superadmin"){const pid=+ws;if(!(pid>0&&(await pool.query("SELECT 1 FROM pharmacies WHERE id=$1",[pid])).rows[0]))return n(err(404,"Pharmacie introuvable"));u.ph=pid;u.role="admin";u.sa=true}}catch(e){return n(e)}
  q.user=u;n()};
const money=x=>Math.round(x*100)/100;
const move=(c,ph,pid,lot,type,qty,ref,uid,reason)=>c.query("INSERT INTO stock_movements(pharmacy_id,product_id,lot_id,type,qty,ref,user_id,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[ph,pid,lot,type,qty,ref,uid,reason||null]);
// FEFO: take stock from the lot expiring first; never from expired, blocked or quarantined lots
async function fefo(c,ph,pid,qty,ref,uid,type="sale"){let need=qty;const out=[];
  const {rows}=await c.query("SELECT id,qty,lot_no FROM lots WHERE pharmacy_id=$1 AND product_id=$2 AND status='available' AND expiry>=CURRENT_DATE AND qty>0 ORDER BY expiry,id FOR UPDATE",[ph,pid]);
  for(const l of rows){if(!need)break;const k=Math.min(need,l.qty);await c.query("UPDATE lots SET qty=qty-$1 WHERE id=$2",[k,l.id]);await move(c,ph,pid,l.id,type,-k,ref,uid);out.push({lotId:l.id,lotNo:l.lot_no,qty:k});need-=k}
  if(need)throw err(409,"Stock vendable insuffisant");return out}
module.exports={pool,redis,tx,audit,has,can,canAny,auth,err,money,move,fefo};
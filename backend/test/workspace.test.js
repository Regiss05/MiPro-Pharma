// Tests d'intégration : le super administrateur ouvre une pharmacie (en-tête X-Pharmacy) et gère son personnel. DESTRUCTIF : vide le schéma public.
// Usage : DATABASE_URL=postgres://user:mdp@localhost:5432/mipro_test node --test test/workspace.test.js   (le nom de la base doit contenir "test")
const test=require("node:test"),assert=require("node:assert/strict"),{spawn}=require("node:child_process"),fs=require("fs"),path=require("path"),{Pool}=require("pg");
const DB=process.env.DATABASE_URL;if(!DB||!/\/[^/?]*test[^/?]*(\?|$)|test[^/?]*$/i.test(DB))throw new Error("DATABASE_URL doit pointer vers une base jetable dont le nom contient « test »");
const API="http://127.0.0.1:4000/api";let srv;const T={},S={};
const call=async(tok,method,p,body,ph)=>{const r=await fetch(API+p,{method,headers:{"Content-Type":"application/json",...(tok?{Authorization:"Bearer "+tok}:{}),...(ph!==undefined?{"X-Pharmacy":String(ph)}:{})},body:body?JSON.stringify(body):undefined});return {s:r.status,j:await r.json().catch(()=>({}))}};
const ok=async(...a)=>{const r=await call(...a);assert.ok(r.s<300,`${a[1]} ${a[2]} -> ${r.s} ${JSON.stringify(r.j)}`);return r.j};
const bad=async(st,...a)=>{const r=await call(...a);assert.equal(r.s,st,`${a[1]} ${a[2]} -> ${r.s} ${JSON.stringify(r.j)}`);return r.j};
const login=async(email,password)=>(await ok(null,"POST","/auth/login",{email,password})).token;
const iso=d=>new Date(Date.now()+d*864e5).toISOString().slice(0,10);

test.before(async()=>{const pool=new Pool({connectionString:DB});await pool.query("DROP SCHEMA public CASCADE;CREATE SCHEMA public");
  await pool.query(fs.readFileSync(path.join(__dirname,"..","db","schema.sql"),"utf8"));await pool.end();
  srv=spawn("node",["src/index.js"],{cwd:path.join(__dirname,".."),env:{...process.env,JWT_SECRET:"x".repeat(64),SUPERADMIN_EMAIL:"sa@test.io",SUPERADMIN_PASSWORD:"superadmin1",SUPERADMIN_NAME:"Boss"},stdio:"ignore"});
  for(let i=0;i<60;i++){try{if((await fetch(API+"/health")).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  await new Promise(r=>setTimeout(r,800));
  T.sa=await login("sa@test.io","superadmin1");
  S.p1=(await ok(T.sa,"POST","/admin/pharmacies",{name:"Pharma Un",address:"Goma",adminName:"Admin Un",email:"a1@t.io",password:"password1"})).id;
  S.p2=(await ok(T.sa,"POST","/admin/pharmacies",{name:"Pharma Deux",address:"Bukavu",adminName:"Admin Deux",email:"a2@t.io",password:"password1"})).id;
  T.a1=await login("a1@t.io","password1");T.a2=await login("a2@t.io","password1")});
test.after(()=>srv&&srv.kill());

test("ouvrir une pharmacie : le super administrateur agit comme son administrateur",async()=>{
  const me=await ok(T.sa,"GET","/auth/me",undefined,S.p1);assert.equal(me.user.role,"admin");assert.equal(me.user.sa,true);assert.equal(me.user.name,"Boss");assert.equal(me.pharmacy.name,"Pharma Un");
  const top=await ok(T.sa,"GET","/auth/me");assert.equal(top.user.role,"superadmin");assert.equal(top.pharmacy.name,"MiPro-PHARMA");
  await bad(404,T.sa,"GET","/auth/me",undefined,99999);await bad(404,T.sa,"GET","/auth/me",undefined,"abc");
  await bad(403,T.sa,"GET","/users");                                     // sans ouvrir une pharmacie : pas d'accès aux données d'une pharmacie
  const us=await ok(T.sa,"GET","/users",undefined,S.p1);assert.deepEqual(us.map(u=>u.email),["a1@t.io"]);
  // l'en-tête est ignoré pour tout autre rôle : l'administrateur de la pharmacie 1 reste dans sa pharmacie
  const mine=await ok(T.a1,"GET","/users",undefined,S.p2);assert.deepEqual(mine.map(u=>u.email),["a1@t.io"]);
  assert.equal((await ok(T.a1,"GET","/auth/me",undefined,S.p2)).pharmacy.name,"Pharma Un")});

test("gestion du personnel depuis la pharmacie ouverte",async()=>{
  S.cash=(await ok(T.sa,"POST","/users",{name:"Caissier Un",email:"c1@t.io",password:"password1",role:"cashier"},S.p1)).id;
  await ok(T.sa,"POST","/users",{name:"Pharmacien",email:"ph@t.io",password:"password1",role:"pharmacist"},S.p1);
  const list=await ok(T.a1,"GET","/users");assert.deepEqual(list.map(u=>u.role).sort(),["admin","cashier","pharmacist"]);
  // nom, e-mail et rôle modifiables
  await ok(T.sa,"PATCH",`/users/${S.cash}`,{name:"Caissier Renommé",email:"Nouveau.C1@t.io",role:"invoicer"},S.p1);
  const u=(await ok(T.a1,"GET","/users")).find(x=>x.id===S.cash);assert.equal(u.name,"Caissier Renommé");assert.equal(u.email,"nouveau.c1@t.io");assert.equal(u.role,"invoicer");
  await ok(T.sa,"PATCH",`/users/${S.cash}`,{role:"cashier"},S.p1);
  await bad(400,T.sa,"PATCH",`/users/${S.cash}`,{email:"pas-un-email"},S.p1);await bad(400,T.sa,"PATCH",`/users/${S.cash}`,{role:"superadmin"},S.p1);
  await bad(409,T.sa,"PATCH",`/users/${S.cash}`,{email:"a1@t.io"},S.p1);
  // l'administrateur de la pharmacie peut aussi corriger l'e-mail d'un membre ; la connexion suit
  await ok(T.a1,"PATCH",`/users/${S.cash}`,{email:"c1@t.io"});T.cash=await login("c1@t.io","password1");
  // les actions du super administrateur sont signées dans le journal de la pharmacie
  const aud=await ok(T.a1,"GET","/audit"),x=aud.find(a=>a.action==="USER_CREATED");assert.equal(x.user,"Boss");assert.equal(x.detail.via,"super administrateur")});

test("activité et ventes d'un membre du personnel",async()=>{
  const p=(await ok(T.sa,"POST","/products",{name:"Paracétamol",cost:1,price:2},S.p1)).id;
  const sup=(await ok(T.sa,"POST","/suppliers",{name:"Grossiste"},S.p1)).id;
  const po=(await ok(T.sa,"POST","/purchase-orders",{supplierId:sup,items:[{productId:p,qty:50}]},S.p1)).id;await ok(T.sa,"POST",`/purchase-orders/${po}/send`,undefined,S.p1);
  const it=(await ok(T.sa,"GET","/purchase-orders",undefined,S.p1)).find(o=>o.id===po).items[0].id;
  await ok(T.sa,"POST",`/purchase-orders/${po}/receive`,{lines:[{itemId:it,lotNo:"L1",expiry:iso(300),qty:50}]},S.p1);
  await ok(T.cash,"POST","/cash/open",{openingFloat:0});
  const sale=await ok(T.cash,"POST","/sales",{items:[{productId:p,qty:3}],paymentMethod:"cash"});S.sale=sale.id||sale.saleId;assert.ok(S.sale);
  for(const [tok,ph] of [[T.sa,S.p1],[T.a1,undefined]]){
    const act=await ok(tok,"GET",`/users/${S.cash}/activity`,undefined,ph);assert.ok(act.items.some(x=>x.action==="SALE"),"SALE visible");assert.equal(act.stats.salesToday,1);
    const d=await ok(tok,"GET",`/users/${S.cash}/sales/${S.sale}`,undefined,ph);assert.equal(d.items.length,1);assert.equal(d.items[0].name,"Paracétamol");assert.equal(+d.total,6)}
  // jamais entre pharmacies, jamais pour un rôle sans droit « personnel »
  await bad(404,T.a2,"GET",`/users/${S.cash}/activity`);await bad(404,T.a2,"GET",`/users/${S.cash}/sales/${S.sale}`);
  await bad(403,T.cash,"GET",`/users/${S.cash}/activity`);
  // « Mon activité » du super administrateur (pharmacie ouverte) : seulement ses propres actions, pas la vente du caissier
  await bad(404,T.sa,"GET",`/me/sales/${S.sale}`,undefined,S.p1);
  const mine=await ok(T.sa,"GET","/me/activity",undefined,S.p1);assert.ok(mine.items.length>0&&mine.items.every(x=>x.action!=="SALE"))});

test("super administrateur : modifier un compte depuis la fiche pharmacie",async()=>{
  await ok(T.sa,"PATCH",`/admin/users/${S.cash}`,{name:"Caissier Final",email:"final@t.io",role:"stock_manager"});
  const u=(await ok(T.a1,"GET","/users")).find(x=>x.id===S.cash);assert.equal(u.name,"Caissier Final");assert.equal(u.email,"final@t.io");assert.equal(u.role,"stock_manager");
  await bad(400,T.sa,"PATCH",`/admin/users/${S.cash}`,{role:"superadmin"});await bad(400,T.sa,"PATCH",`/admin/users/${S.cash}`,{email:"x"});await bad(409,T.sa,"PATCH",`/admin/users/${S.cash}`,{email:"a2@t.io"});
  await ok(T.sa,"PATCH",`/admin/users/${S.cash}`,{active:false});await bad(401,T.cash,"GET","/auth/me");
  const au=await ok(T.sa,"GET","/admin/audit");assert.ok(au.some(x=>x.action==="ADMIN_USER_UPDATED"));
  // facture : lisible par le super administrateur (avec l'en-tête de la pharmacie), invisible depuis une autre pharmacie
  const cu=(await ok(T.sa,"POST","/customers",{name:"Comptoir",type:"other"},S.p1)).id;
  const prod=(await ok(T.sa,"GET","/products",undefined,S.p1))[0].id;
  const f=await ok(T.sa,"POST","/invoices",{customerId:cu,items:[{productId:prod,qty:2}],paidNow:4,paymentMethod:"transfer"},S.p1);
  const inv=await ok(T.sa,"GET",`/invoices/${f.id}`,undefined,S.p1);assert.equal(inv.items.length,1);assert.ok(inv.invoice.ref);
  await bad(404,T.a2,"GET",`/invoices/${f.id}`);await bad(404,T.sa,"GET",`/invoices/${f.id}`,undefined,S.p2)});

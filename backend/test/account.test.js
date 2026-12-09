// Tests d'intégration : mon compte (nom, e-mail, mot de passe) et paramètres de la plateforme. DESTRUCTIF : vide le schéma public.
// Usage : DATABASE_URL=postgres://user:mdp@localhost:5432/mipro_test node --test test/account.test.js   (le nom de la base doit contenir "test")
const test=require("node:test"),assert=require("node:assert/strict"),{spawn}=require("node:child_process"),fs=require("fs"),path=require("path"),{Pool}=require("pg");
const DB=process.env.DATABASE_URL;if(!DB||!/test/i.test(DB.split("/").pop().split("?")[0]))throw new Error("DATABASE_URL doit pointer vers une base jetable dont le nom contient « test »");
const API="http://127.0.0.1:4000/api";let srv;const T={};
const call=async(tok,method,p,body)=>{const r=await fetch(API+p,{method,headers:{"Content-Type":"application/json",...(tok?{Authorization:"Bearer "+tok}:{})},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));return {s:r.status,j}};
const ok=async(...a)=>{const r=await call(...a);assert.ok(r.s<300,`${a[1]} ${a[2]} -> ${r.s} ${JSON.stringify(r.j)}`);return r.j};
const bad=async(st,...a)=>{const r=await call(...a);assert.equal(r.s,st,`${a[1]} ${a[2]} -> ${r.s} ${JSON.stringify(r.j)}`);return r.j};
const login=async(email,password)=>(await ok(null,"POST","/auth/login",{email,password})).token;

test.before(async()=>{const pool=new Pool({connectionString:DB});await pool.query("DROP SCHEMA public CASCADE;CREATE SCHEMA public");
  await pool.query(fs.readFileSync(path.join(__dirname,"..","db","schema.sql"),"utf8"));await pool.end();
  srv=spawn("node",["src/index.js"],{cwd:path.join(__dirname,".."),env:{...process.env,JWT_SECRET:"x".repeat(64),SUPERADMIN_EMAIL:"sa@test.io",SUPERADMIN_PASSWORD:"superadmin1",SUPERADMIN_NAME:"Boss"},stdio:"ignore"});
  for(let i=0;i<60;i++){try{if((await fetch(API+"/health")).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  await new Promise(r=>setTimeout(r,800))});
test.after(()=>srv&&srv.kill());

test("paramètres de la plateforme (super administrateur)",async()=>{
  T.sa=await login("sa@test.io","superadmin1");
  const d=await ok(T.sa,"GET","/admin/platform");assert.equal(d.name,"MiPro-PHARMA");assert.equal(+d.rate,2350);
  await bad(400,T.sa,"PUT","/admin/platform",{name:"",rate:2350});
  await bad(400,T.sa,"PUT","/admin/platform",{name:"Agesta",rate:0});
  await bad(400,T.sa,"PUT","/admin/platform",{name:"Agesta",rate:2350,logo:"http://evil/x.png"});
  const v=await ok(T.sa,"PUT","/admin/platform",{name:"Agesta Pharma",address:"Plateforme Agesta",color:"#123abc",rate:2800});
  assert.equal(v.name,"Agesta Pharma");assert.equal(v.color,"#123abc");
  const me=await ok(T.sa,"GET","/auth/me");assert.equal(me.pharmacy.name,"Agesta Pharma");assert.equal(+me.pharmacy.rate,2800);assert.equal(me.user.name,"Boss");
  // une nouvelle pharmacie sans taux reprend le taux par défaut de la plateforme
  const {id}=await ok(T.sa,"POST","/admin/pharmacies",{name:"Pharma 1",address:"Goma",adminName:"Admin Un",email:"admin@t.io",password:"password1"});
  const ps=await ok(T.sa,"GET","/admin/pharmacies");assert.equal(+ps.find(p=>p.id===id).rate,2800);
  // un administrateur de pharmacie ne peut ni lire ni modifier la plateforme
  T.admin=await login("admin@t.io","password1");
  await bad(403,T.admin,"GET","/admin/platform");await bad(403,T.admin,"PUT","/admin/platform",{name:"Hack",rate:1});
  // la modification est tracée
  const a=await ok(T.sa,"GET","/admin/audit");assert.ok(a.some(x=>x.action==="PLATFORM_UPDATED"));
  // le logo (PNG/JPEG en data URL) est accepté
  const png="data:image/png;base64,iVBORw0KGgo=";const w=await ok(T.sa,"PUT","/admin/platform",{name:"Agesta Pharma",address:"Plateforme Agesta",color:"#123abc",rate:2800,logo:png});assert.equal(w.logo,png)});

test("nom et e-mail",async()=>{
  const r=await ok(T.sa,"PATCH","/account",{name:"Régis Boss"});assert.equal(r.name,"Régis Boss");
  assert.equal((await ok(T.sa,"GET","/auth/me")).user.name,"Régis Boss");
  await bad(400,T.sa,"PATCH","/account",{name:"R"});await bad(400,T.sa,"PATCH","/account",{email:"pas-un-email"});
  // changer l'e-mail de connexion exige le mot de passe actuel
  await bad(403,T.sa,"PATCH","/account",{email:"nouveau@test.io"});
  await bad(403,T.sa,"PATCH","/account",{email:"nouveau@test.io",currentPassword:"mauvais-mdp"});
  await bad(409,T.sa,"PATCH","/account",{email:"admin@t.io",currentPassword:"superadmin1"});
  const u=await ok(T.sa,"PATCH","/account",{email:"Nouveau@Test.io",currentPassword:"superadmin1"});assert.equal(u.email,"nouveau@test.io");
  await bad(401,null,"POST","/auth/login",{email:"sa@test.io",password:"superadmin1"});
  T.sa=await login("nouveau@test.io","superadmin1");
  // le nom seul ne demande pas de mot de passe ; un administrateur de pharmacie peut aussi modifier son propre nom
  await ok(T.admin,"PATCH","/account",{name:"Admin Renommé"});assert.equal((await ok(T.admin,"GET","/auth/me")).user.name,"Admin Renommé");
  const au=await ok(T.admin,"GET","/audit");assert.ok(au.some(x=>x.action==="ACCOUNT_UPDATED"))});

test("mot de passe",async()=>{
  const old=T.sa;
  await bad(403,old,"POST","/account/password",{currentPassword:"faux",newPassword:"nouveau-mdp-1"});
  await bad(400,old,"POST","/account/password",{currentPassword:"superadmin1",newPassword:"court"});
  await bad(400,old,"POST","/account/password",{currentPassword:"superadmin1",newPassword:"superadmin1"});
  const {token}=await ok(old,"POST","/account/password",{currentPassword:"superadmin1",newPassword:"nouveau-mdp-1"});
  assert.ok(token);
  // l'ancien jeton (autre appareil) est refusé, le nouveau fonctionne
  await bad(401,old,"GET","/auth/me");const me=await ok(token,"GET","/auth/me");assert.equal(me.user.email,"nouveau@test.io");
  await bad(401,null,"POST","/auth/login",{email:"nouveau@test.io",password:"superadmin1"});
  T.sa=await login("nouveau@test.io","nouveau-mdp-1");
  assert.ok((await ok(T.sa,"GET","/admin/audit")).some(x=>x.action==="PASSWORD_CHANGED"))});

test("limite d'essais sur le mot de passe actuel",async()=>{
  for(let i=0;i<5;i++)await bad(403,T.admin,"POST","/account/password",{currentPassword:"faux"+i,newPassword:"autre-mdp-123"});
  await bad(429,T.admin,"POST","/account/password",{currentPassword:"password1",newPassword:"autre-mdp-123"})});

test("réinitialisation par un administrateur : les sessions de la personne sont coupées",async()=>{
  await ok(T.admin,"POST","/users",{name:"Caissier",email:"caisse@t.io",password:"password1",role:"cashier"});
  const tok=await login("caisse@t.io","password1");await ok(tok,"GET","/auth/me");
  const us=await ok(T.admin,"GET","/users"),cu=us.find(x=>x.email==="caisse@t.io");
  await ok(T.admin,"POST",`/users/${cu.id}/password`,{password:"reset-mdp-123"});
  await bad(401,tok,"GET","/auth/me");await login("caisse@t.io","reset-mdp-123")});

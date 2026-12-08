// Tests d'intégration des modules dépôt. DESTRUCTIF : vide le schéma public de la base indiquée.
// Usage : DATABASE_URL=postgres://user:mdp@localhost:5432/mipro_test npm test   (le nom de la base doit contenir "test")
const test=require("node:test"),assert=require("node:assert/strict"),{spawn}=require("node:child_process"),fs=require("fs"),path=require("path"),{Pool}=require("pg");
const DB=process.env.DATABASE_URL;if(!DB||!/test/i.test(DB.split("/").pop()))throw new Error("DATABASE_URL doit pointer vers une base jetable dont le nom contient « test »");
const API="http://127.0.0.1:4000/api";let srv;const T={},S={};
const call=async(tok,method,p,body)=>{const r=await fetch(API+p,{method,headers:{"Content-Type":"application/json",...(tok?{Authorization:"Bearer "+tok}:{})},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));return {s:r.status,j}};
const ok=async(...a)=>{const r=await call(...a);assert.ok(r.s<300,`${a[1]} ${a[2]} -> ${r.s} ${JSON.stringify(r.j)}`);return r.j};
const bad=async(st,...a)=>{const r=await call(...a);assert.equal(r.s,st,`${a[1]} ${a[2]} -> ${r.s} ${JSON.stringify(r.j)}`);return r.j};
const iso=d=>{const x=new Date(Date.now()+d*864e5);return x.toISOString().slice(0,10)};
const lots=async()=>(await ok(T.admin,"GET","/lots"));

test.before(async()=>{const pool=new Pool({connectionString:DB});await pool.query("DROP SCHEMA public CASCADE;CREATE SCHEMA public");
  await pool.query(fs.readFileSync(path.join(__dirname,"..","db","schema.sql"),"utf8"));await pool.end();
  srv=spawn("node",["src/index.js"],{cwd:path.join(__dirname,".."),env:{...process.env,JWT_SECRET:"x".repeat(64),SUPERADMIN_EMAIL:"sa@test.io",SUPERADMIN_PASSWORD:"superadmin1"},stdio:"ignore"});
  for(let i=0;i<60;i++){try{if((await fetch(API+"/health")).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  await new Promise(r=>setTimeout(r,500))});
test.after(()=>srv&&srv.kill());

test("configuration et comptes",async()=>{
  // le super administrateur (créé au démarrage) crée la première pharmacie/dépôt et son administrateur
  const sa=(await ok(null,"POST","/auth/login",{email:"sa@test.io",password:"superadmin1"})).token;
  await ok(sa,"POST","/admin/pharmacies",{name:"Dépôt Test",address:"Goma",rate:2350,adminName:"Admin",email:"admin@t.io",password:"password1"});
  T.admin=(await ok(null,"POST","/auth/login",{email:"admin@t.io",password:"password1"})).token;
  for(const [role,email] of [["stock_manager","stock@t.io"],["accountant","compta@t.io"],["cashier","caisse@t.io"],["pharmacist","pharma@t.io"]]){
    await ok(T.admin,"POST","/users",{name:role,email,password:"password1",role});T[role]=(await ok(null,"POST","/auth/login",{email,password:"password1"})).token}});

test("personnel : facturier, changement de rôle, désactivation, mot de passe",async()=>{
  const login=(email,password="password1")=>call(null,"POST","/auth/login",{email,password});
  const u=await ok(T.admin,"POST","/users",{name:"Facturier",email:"fact@t.io",password:"password1",role:"invoicer"});
  const inv=(await login("fact@t.io")).j.token;
  await ok(inv,"GET","/customers");await ok(inv,"GET","/invoices");await ok(inv,"GET","/quotes");
  await bad(403,inv,"POST","/cash/open",{openingFloat:0});await bad(403,inv,"GET","/users");await bad(403,inv,"POST","/products",{name:"X",cost:1,price:2});
  await bad(403,T.cashier,"POST","/users",{name:"Z",email:"z@t.io",password:"password1",role:"cashier"});
  // le changement de rôle agit tout de suite (même jeton) : un caissier ne peut plus facturer en gros
  await ok(T.admin,"PATCH","/users/"+u.id,{role:"cashier"});
  await bad(403,inv,"POST","/invoices",{});
  await ok(T.admin,"PATCH","/users/"+u.id,{role:"invoicer"});await ok(inv,"GET","/quotes");
  // désactivation : le jeton existant est refusé immédiatement et la connexion aussi
  await ok(T.admin,"PATCH","/users/"+u.id,{active:false});
  await bad(401,inv,"GET","/customers");assert.equal((await login("fact@t.io")).s,401);
  await ok(T.admin,"PATCH","/users/"+u.id,{active:true});assert.equal((await login("fact@t.io")).s,200);
  // réinitialisation du mot de passe
  await bad(400,T.admin,"POST",`/users/${u.id}/password`,{password:"court"});
  await ok(T.admin,"POST",`/users/${u.id}/password`,{password:"nouveau-mdp-1"});
  assert.equal((await login("fact@t.io")).s,401);assert.equal((await login("fact@t.io","nouveau-mdp-1")).s,200);
  // garde-fous : rôle inconnu, soi-même, utilisateur inexistant
  await bad(400,T.admin,"PATCH","/users/"+u.id,{role:"superadmin"});
  const me=(await ok(T.admin,"GET","/auth/me")).user.id;await bad(400,T.admin,"PATCH","/users/"+me,{active:false});
  await bad(404,T.admin,"PATCH","/users/999999",{active:false});
  const log=(await ok(T.admin,"GET","/audit")).map(x=>x.action);for(const a of["USER_UPDATED","USER_ACTIVE","USER_PASSWORD_RESET"])assert.ok(log.includes(a),a)});

test("catalogue gros, achat et réception FEFO",async()=>{
  S.p=(await ok(T.stock_manager,"POST","/products",{name:"Amoxicilline 500mg",form:"Boîte de 10",cost:5,price:10,wholesalePrice:8,packSize:10,minStock:20})).id;
  await bad(400,T.stock_manager,"POST","/products",{name:"X",cost:1,price:2,packSize:0});
  S.sup=(await ok(T.stock_manager,"POST","/suppliers",{name:"Grossiste Kinshasa"})).id;
  const po=(await ok(T.stock_manager,"POST","/purchase-orders",{supplierId:S.sup,items:[{productId:S.p,qty:150}]})).id;S.po=po;
  await ok(T.stock_manager,"POST",`/purchase-orders/${po}/send`);
  const it=(await ok(T.stock_manager,"GET","/purchase-orders")).find(o=>o.id===po).items[0].id;
  await ok(T.stock_manager,"POST",`/purchase-orders/${po}/receive`,{lines:[{itemId:it,lotNo:"LOT-A",expiry:iso(365),qty:100},{itemId:it,lotNo:"LOT-B",expiry:iso(180),qty:50}]});
  const l=await lots();assert.equal(l.length,2)});

test("clients : crédit réservé au pharmacien, prix spéciaux",async()=>{
  await bad(403,T.stock_manager,"POST","/customers",{name:"Pharmacie Espoir",type:"pharmacy",creditLimit:500});
  S.cash=(await ok(T.stock_manager,"POST","/customers",{name:"Comptoir",type:"other"})).id;
  S.c=(await ok(T.pharmacist,"POST","/customers",{name:"Pharmacie Espoir",type:"pharmacy",creditLimit:500,paymentTermsDays:30})).id;
  await bad(403,T.stock_manager,"PATCH",`/customers/${S.c}`,{creditLimit:99999});
  await bad(403,T.cashier,"POST","/customers",{name:"Nope"});
  await bad(409,T.admin,"POST","/customers",{name:"Pharmacie Espoir"});                                       // nom déjà utilisé
  await ok(T.stock_manager,"PUT",`/customers/${S.c}/prices`,{productId:S.p,price:7.5});
  assert.equal((await ok(T.stock_manager,"GET",`/customers/${S.c}/prices`))[0].price,7.5)});

test("facture : comptant obligatoire sans crédit, FEFO, plafond de crédit",async()=>{
  await bad(409,T.stock_manager,"POST","/invoices",{customerId:S.cash,items:[{productId:S.p,qty:10}]});
  const f=await ok(T.stock_manager,"POST","/invoices",{customerId:S.cash,items:[{productId:S.p,qty:10}],paidNow:80,paymentMethod:"transfer"});
  assert.equal(f.total,80);assert.equal(f.items[0].lot,"LOT-B");              // lot à péremption la plus proche, prix de gros 8
  await bad(403,T.cashier,"POST","/invoices",{customerId:S.c,items:[{productId:S.p,qty:1}]});
  const g=await ok(T.stock_manager,"POST","/invoices",{customerId:S.c,items:[{productId:S.p,qty:20}]});S.inv=g.id;
  assert.equal(g.total,150);                                                      // prix spécial 7,5 x 20
  const a=await bad(409,T.stock_manager,"POST","/invoices",{customerId:S.c,items:[{productId:S.p,qty:50}]});assert.match(a.error,/plafond/);
  await bad(409,T.stock_manager,"POST","/invoices",{customerId:S.c,items:[{productId:S.p,qty:50}],override:true}); // pas le droit de passer outre
  const h=await ok(T.pharmacist,"POST","/invoices",{customerId:S.c,items:[{productId:S.p,qty:50}],override:true});S.inv2=h.id;
  assert.equal(h.total,375);
  const l=await lots(),b=l.find(x=>x.lot_no==="LOT-B"),a2=l.find(x=>x.lot_no==="LOT-A");
  assert.equal(b.qty,0);assert.equal(a2.qty,70);                                  // B (50) vidé d'abord, puis 30 pris sur A
  const sold=l.reduce((n,x)=>n+x.qty,0);assert.equal(sold,150-80)});

test("stock insuffisant : rien n'est enregistré (transaction)",async()=>{
  const before=(await lots()).reduce((n,x)=>n+x.qty,0),n=(await ok(T.admin,"GET","/invoices")).length;
  await bad(409,T.pharmacist,"POST","/invoices",{customerId:S.c,items:[{productId:S.p,qty:5000}],override:true});
  assert.equal((await lots()).reduce((x,y)=>x+y.qty,0),before);assert.equal((await ok(T.admin,"GET","/invoices")).length,n)});

test("paiements : caisse, répartition, dépassement",async()=>{
  const st=await ok(T.accountant,"GET",`/customers/${S.c}/statement`);assert.equal(st.balance,525);
  await bad(409,T.accountant,"POST",`/customers/${S.c}/payments`,{amount:100,method:"cash"});                  // pas de caisse ouverte
  await ok(T.accountant,"POST","/cash/open",{openingFloat:100});
  const r=await ok(T.accountant,"POST",`/customers/${S.c}/payments`,{amount:200,method:"cash",reference:"reçu 1"});
  assert.equal(r.balance,325);assert.deepEqual(r.allocations.map(x=>x.amount),[150,50]);                           // les plus anciennes d'abord
  assert.equal((await ok(T.accountant,"GET","/cash/current")).expected,300);                                       // 100 de fonds + 200 encaissés
  await bad(400,T.accountant,"POST",`/customers/${S.c}/payments`,{amount:9999,method:"transfer"});
  await bad(403,T.stock_manager,"POST",`/customers/${S.c}/payments`,{amount:10,method:"transfer"});
  const inv=(await ok(T.admin,"GET",`/invoices?customer=${S.c}`));assert.equal(inv.find(x=>x.id===S.inv).outstanding,0)});

test("livraison et annulation",async()=>{
  await bad(400,T.stock_manager,"POST",`/invoices/${S.inv}/deliver`,{});
  await ok(T.stock_manager,"POST",`/invoices/${S.inv}/deliver`,{receivedBy:"Mme Kavira"});
  await bad(409,T.stock_manager,"POST",`/invoices/${S.inv}/deliver`,{receivedBy:"x"});
  await bad(409,T.pharmacist,"POST",`/invoices/${S.inv}/cancel`,{reason:"test"});                               // livrée et payée
  const before=(await lots()).reduce((n,x)=>n+x.qty,0);
  const t=await ok(T.pharmacist,"POST","/invoices",{customerId:S.cash,items:[{productId:S.p,qty:5}],paidNow:40,paymentMethod:"transfer"});
  await bad(409,T.pharmacist,"POST",`/invoices/${t.id}/cancel`,{reason:"erreur"});                              // acompte versé
  const u=await ok(T.pharmacist,"POST","/quotes",{customerId:S.c,items:[{productId:S.p,qty:4}]});
  const v=await ok(T.pharmacist,"POST",`/quotes/${u.id}/invoice`,{override:true});
  await bad(403,T.stock_manager,"POST",`/invoices/${v.id}/cancel`,{reason:"erreur"});
  await ok(T.pharmacist,"POST",`/invoices/${v.id}/cancel`,{reason:"saisie erronée"});
  assert.equal((await lots()).reduce((n,x)=>n+x.qty,0),before-5);                                               // les 4 unités de la facture annulée sont revenues
  const d=await ok(T.stock_manager,"GET",`/invoices/${S.inv}`);assert.equal(d.invoice.delivery_status,"delivered");assert.equal(d.items[0].lot_no,"LOT-B")});

test("devis converti au prix du devis, une seule fois",async()=>{
  const q=await ok(T.stock_manager,"POST","/quotes",{customerId:S.cash,items:[{productId:S.p,qty:3}]});assert.equal(q.total,24);
  await ok(T.stock_manager,"PATCH",`/products/${S.p}/wholesale`,{packSize:10,wholesalePrice:9});                  // le prix change après le devis
  const f=await ok(T.stock_manager,"POST",`/quotes/${q.id}/invoice`,{paidNow:24,paymentMethod:"transfer"});assert.equal(f.total,24);
  await bad(409,T.stock_manager,"POST",`/quotes/${q.id}/invoice`,{paidNow:24,paymentMethod:"transfer"});
  await ok(T.stock_manager,"PATCH",`/products/${S.p}/wholesale`,{packSize:10,wholesalePrice:8})});

test("retour client : quarantaine, avoir, contrôle des quantités",async()=>{
  await bad(403,T.stock_manager,"POST","/returns",{invoiceId:S.inv2,reason:"x",items:[{itemId:1,qty:1}],disposition:"restock"});
  const it=(await ok(T.stock_manager,"GET",`/invoices/${S.inv2}`)).items;S.item=it[0];
  await bad(400,T.stock_manager,"POST","/returns",{invoiceId:S.inv2,reason:"Emballage abîmé",items:[{itemId:S.item.id,qty:S.item.qty+1}]});
  const r=await ok(T.stock_manager,"POST","/returns",{invoiceId:S.inv2,reason:"Emballage abîmé",items:[{itemId:S.item.id,qty:2}]});
  assert.equal(r.total,15);assert.equal(r.disposition,"quarantine");
  const l=(await lots()).find(x=>x.lot_no.startsWith("LOT-")&&x.lot_no.includes("-RET"));assert.ok(l);assert.equal(l.status,"quarantine");assert.equal(l.qty,2);
  assert.equal((await ok(T.accountant,"GET",`/customers/${S.c}/statement`)).balance,325-15);                       // l'avoir réduit le solde
  const q=await ok(T.pharmacist,"POST","/returns",{invoiceId:S.inv2,reason:"Erreur de commande",items:[{itemId:S.item.id,qty:1}],disposition:"restock"});assert.equal(q.total,7.5);
  await ok(T.pharmacist,"POST",`/lots/${l.id}/status`,{status:"available",reason:"Contrôle conforme"});
  assert.equal((await lots()).find(x=>x.id===l.id).status,"available")});

test("retour fournisseur et factures fournisseurs",async()=>{
  const l=(await lots()).find(x=>x.lot_no==="LOT-A");
  await ok(T.stock_manager,"POST","/supplier-returns",{supplierId:S.sup,lotId:l.id,qty:3,reason:"Boîtes écrasées",creditAmount:15});
  assert.equal((await lots()).find(x=>x.id===l.id).qty,l.qty-3);
  await bad(400,T.stock_manager,"POST","/supplier-returns",{supplierId:S.sup,lotId:l.id,qty:99999,reason:"x"});
  const f=await ok(T.stock_manager,"POST","/supplier-invoices",{supplierId:S.sup,invoiceNo:"F-001",invoiceDate:iso(-40),dueDate:iso(-10),total:750,poId:S.po});S.sf=f.id;
  await bad(409,T.stock_manager,"POST","/supplier-invoices",{supplierId:S.sup,invoiceNo:"F-001",invoiceDate:iso(0),dueDate:iso(5),total:10});    // doublon
  await bad(403,T.stock_manager,"POST",`/supplier-invoices/${S.sf}/pay`,{amount:100,method:"transfer"});
  await ok(T.accountant,"POST",`/supplier-invoices/${S.sf}/pay`,{amount:300,method:"transfer",reference:"VIR-77"});
  await bad(400,T.accountant,"POST",`/supplier-invoices/${S.sf}/pay`,{amount:999,method:"transfer"});
  await ok(T.accountant,"POST",`/supplier-invoices/${S.sf}/pay`,{amount:50,method:"cash"});
  assert.equal((await ok(T.accountant,"GET","/cash/current")).expected,250);                                       // 300 - 50 payés en espèces
  const p=await ok(T.accountant,"GET","/reports/payables");assert.equal(p.suppliers[0].balance,750-350-15);assert.equal(p.suppliers[0].overdue,400)});

test("rappel de lot : traçabilité, blocage et destruction",async()=>{
  const rep=await ok(T.pharmacist,"GET","/reports/recall?lotNo=lot-b");assert.equal(rep.length,1);
  assert.equal(rep[0].received[0].supplier,"Grossiste Kinshasa");
  assert.ok(rep[0].customers.length>=2);assert.ok(rep[0].customers.every(c=>c.invoice.startsWith("FA-")));
  await bad(403,T.stock_manager,"POST",`/lots/${rep[0].lot.id}/status`,{status:"recalled",reason:"x"});
  const a=(await lots()).find(x=>x.lot_no==="LOT-A");
  await ok(T.pharmacist,"POST",`/lots/${a.id}/status`,{status:"recalled",reason:"Rappel du fabricant"});
  await bad(409,T.pharmacist,"POST","/invoices",{customerId:S.cash,items:[{productId:S.p,qty:4}],paidNow:32,paymentMethod:"transfer"});   // seuls 3 restent vendables hors lot rappelé
  await ok(T.pharmacist,"POST",`/lots/${a.id}/status`,{status:"destroyed",reason:"Destruction après rappel"});
  assert.equal((await lots()).find(x=>x.id===a.id).qty,0);
  await bad(409,T.pharmacist,"POST",`/lots/${a.id}/status`,{status:"available",reason:"x"});
  const mv=await ok(T.admin,"GET","/stock/movements");assert.ok(mv.some(m=>m.type==="destruction"))});

test("rapports : péremptions, créances, valorisation, résultat, dépenses, alertes",async()=>{
  const e=await ok(T.pharmacist,"GET","/reports/expiry?days=400");assert.ok(Array.isArray(e));assert.ok(e.every(x=>x.days_left<=400));
  const rc=await ok(T.accountant,"GET","/reports/receivables");assert.equal(rc.totals.total,302.5);assert.equal(rc.customers[0].name,"Pharmacie Espoir");
  assert.equal((await ok(T.stock_manager,"GET","/reports/valuation")).products.length,1);
  await bad(403,T.cashier,"GET","/reports/valuation");
  await ok(T.accountant,"POST","/expenses",{category:"Transport",amount:30,note:"Livraison Bukavu"});await bad(403,T.stock_manager,"POST","/expenses",{category:"x",amount:1});
  const p=await ok(T.accountant,"GET","/reports/pnl");assert.equal(p.expenses,30);assert.ok(p.revenue>0&&p.cogs>0);
  assert.equal(p.netProfit,Math.round((p.grossProfit-p.losses-30)*100)/100);assert.ok(p.losses>0);                  // lot détruit = perte au coût
  const d=await ok(T.accountant,"GET","/dashboard/depot");assert.equal(d.payables.overdue,400);assert.equal(d.receivables.due,302.5);
  const aud=await ok(T.admin,"GET","/audit");for(const a of["INVOICE_CREATED","CUSTOMER_PAYMENT","RETURN_CUSTOMER","LOT_STATUS","SUPPLIER_PAYMENT"])assert.ok(aud.some(x=>x.action===a),a)});

test("la vente de détail au crédit n'existe plus",async()=>{
  await ok(T.cashier,"POST","/cash/open",{openingFloat:0});
  const r=await ok(T.admin,"POST","/products",{name:"Paracétamol",cost:1,price:2});
  await bad(400,T.cashier,"POST","/sales",{items:[{productId:r.id,qty:1}],paymentMethod:"credit"})});
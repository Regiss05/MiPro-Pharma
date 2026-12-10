const r=require("express").Router(),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken");
const {pool,redis,tx,audit,has,can,auth,err,money,move,fefo}=require("./lib");
const w=f=>(q,s,n)=>f(q,s).catch(n),PAY=["cash","mobile_money","card","transfer","insurance"],ROLES=["admin","pharmacist","cashier","invoicer","stock_manager","accountant"];
const PH="SELECT name,address,logo,color,rate,contact_email,phone,city,tax_id FROM pharmacies WHERE id=";
const SAPH={name:"MiPro-PHARMA",address:"Super administration",logo:null,color:"#0a0a0a",rate:2350};
// identité de la plateforme (modifiable par le super administrateur) : valeurs par défaut si rien n'est enregistré
const platform=async()=>{try{const x=(await pool.query("SELECT value FROM platform_settings WHERE key='branding'")).rows[0];return {...SAPH,...(x?x.value:{})}}catch{return {...SAPH}}};
const hex=c=>/^#[0-9a-f]{6}$/i.test(c)?c:"#0a7a6a",logoOk=l=>!l||(/^data:image\/(png|jpeg);base64,/.test(l)&&l.length<400000);
// ---- public: first-run setup and login
r.get("/auth/status",w(async(q,s)=>{// l'écran de connexion est neutre (MiPro-PHARMA) pour tout le monde ; la pharmacie ne s'affiche qu'après connexion
  const x=(await pool.query("SELECT 1 FROM users LIMIT 1")).rowCount;s.json({setup:!x,pharmacy:null})}));
r.post("/auth/setup",w(async(q,s)=>{const b=q.body;if((await pool.query("SELECT 1 FROM users LIMIT 1")).rowCount)throw err(403,"Déjà configuré");
  if(!b.name||!b.address||!b.adminName||!b.email||!b.password||b.password.length<8||!logoOk(b.logo))throw err(400,"Saisissez le nom, l'adresse, votre nom, votre e-mail et un mot de passe d'au moins 8 caractères");
  await tx(async c=>{const p=(await c.query("INSERT INTO pharmacies(name,address,logo,color) VALUES($1,$2,$3,$4) RETURNING id",[b.name,b.address,b.logo||null,hex(b.color)])).rows[0].id;
    await c.query("INSERT INTO users(pharmacy_id,name,email,pass_hash,role) VALUES($1,$2,$3,$4,'admin')",[p,b.adminName,b.email.toLowerCase(),await bcrypt.hash(b.password,12)])});
  s.status(201).json({ok:true})}));
r.post("/auth/login",w(async(q,s)=>{const email=String(q.body.email||"").toLowerCase(),k="fail:"+email;
  if(+(await redis.get(k))>=5)throw err(429,"Trop de tentatives. Réessayez dans 15 minutes.");
  const u=(await pool.query("SELECT * FROM users WHERE email=$1 AND active",[email])).rows[0];
  if(!u||!await bcrypt.compare(String(q.body.password||""),u.pass_hash)){await redis.multi().incr(k).expire(k,900).exec();throw err(401,"E-mail ou mot de passe incorrect")}
  if(u.role!=="superadmin"){const ph=(await pool.query("SELECT active FROM pharmacies WHERE id=$1",[u.pharmacy_id])).rows[0];if(!ph||!ph.active)throw err(403,"Cette pharmacie est suspendue. Contactez l'administrateur de la plateforme.")}
  await redis.del(k);await audit(null,{user:{ph:u.pharmacy_id,id:u.id},ip:q.ip},"LOGIN","user");
  s.json({token:jwt.sign({id:u.id,ph:u.pharmacy_id,role:u.role,v:u.token_version||0},process.env.JWT_SECRET,{expiresIn:"12h"})})}));
r.use(auth);
r.use(require("./depot"));
r.get("/auth/me",w(async(q,s)=>{const u=(await pool.query("SELECT id,name,email,role FROM users WHERE id=$1 AND active",[q.user.id])).rows[0];if(!u)throw err(401,"Veuillez vous connecter");s.json({user:q.user.sa?{...u,role:"admin",sa:true}:u,pharmacy:u.role==="superadmin"&&!q.user.sa?await platform():(await pool.query(PH+"$1",[q.user.ph])).rows[0]})}));
// ---- mon compte : chaque utilisateur modifie son propre nom, son e-mail et son mot de passe
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,sign=u=>jwt.sign({id:u.id,ph:u.pharmacy_id,role:u.role,v:u.token_version||0},process.env.JWT_SECRET,{expiresIn:"12h"});
const checkPw=async(q,pw)=>{const k="pwfail:"+q.user.id;if(+(await redis.get(k))>=5)throw err(429,"Trop de tentatives. Réessayez dans 15 minutes.");
  const u=(await pool.query("SELECT * FROM users WHERE id=$1 AND active",[q.user.id])).rows[0];
  if(!u||!await bcrypt.compare(String(pw||""),u.pass_hash)){await redis.multi().incr(k).expire(k,900).exec();throw err(403,"Mot de passe actuel incorrect")}
  await redis.del(k);return u};
r.patch("/account",w(async(q,s)=>{const b=q.body,name=b.name===undefined?null:String(b.name).trim(),email=b.email===undefined?null:String(b.email).trim().toLowerCase();
  if(name!==null&&(name.length<2||name.length>80))throw err(400,"Saisissez un nom de 2 à 80 caractères");
  if(email!==null&&(!EMAIL.test(email)||email.length>120))throw err(400,"Adresse e-mail invalide");
  const cur=(await pool.query("SELECT name,email FROM users WHERE id=$1",[q.user.id])).rows[0],emailChanged=email!==null&&email!==cur.email;
  if(emailChanged)await checkPw(q,b.currentPassword);   // changer l'identifiant de connexion demande le mot de passe actuel
  let u;try{u=(await pool.query("UPDATE users SET name=COALESCE($1,name),email=COALESCE($2,email) WHERE id=$3 RETURNING id,name,email,role",[name,email,q.user.id])).rows[0]}
  catch(e){if(e.code==="23505")throw err(409,"Cet e-mail est déjà utilisé");throw e}
  const ch={...(name!==null&&name!==cur.name&&{name:{old:cur.name,new:name}}),...(emailChanged&&{email:{old:cur.email,new:email}})};
  if(Object.keys(ch).length)await audit(null,q,"ACCOUNT_UPDATED","user",ch);s.json(u)}));
r.post("/account/password",w(async(q,s)=>{const {currentPassword,newPassword}=q.body,np=String(newPassword||"");
  if(np.length<8)throw err(400,"Le nouveau mot de passe doit contenir au moins 8 caractères");if(np.length>72)throw err(400,"Le mot de passe ne peut pas dépasser 72 caractères");
  const u=await checkPw(q,currentPassword);if(np===String(currentPassword))throw err(400,"Le nouveau mot de passe doit être différent de l'ancien");
  const nu=(await pool.query("UPDATE users SET pass_hash=$1,token_version=token_version+1 WHERE id=$2 RETURNING id,pharmacy_id,role,token_version",[await bcrypt.hash(np,12),u.id])).rows[0];
  await audit(null,q,"PASSWORD_CHANGED","user",{});
  s.json({token:sign(nu)})}));   // nouveau jeton pour cette session ; les anciens jetons (autres appareils) sont refusés
// ---- settings and users
r.put("/pharmacy",can("settings"),w(async(q,s)=>{const b=q.body;const rate=+b.rate;if(!b.name||!b.address||!logoOk(b.logo))throw err(400,"Informations invalides");if(!(rate>0&&rate<1e7))throw err(400,"Taux de change invalide");
  const old=(await pool.query("SELECT rate,contact_email,phone,city,tax_id FROM pharmacies WHERE id=$1",[q.user.ph])).rows[0];
  const ct={...old,...Object.fromEntries(Object.entries(CONTACT({...old,...b})).filter(([k])=>b[k]!==undefined))};
  await pool.query("UPDATE pharmacies SET name=$1,address=$2,logo=$3,color=$4,rate=$5,contact_email=$7,phone=$8,city=$9,tax_id=$10 WHERE id=$6",[b.name,b.address,b.logo||null,hex(b.color),rate,q.user.ph,ct.contact_email,ct.phone,ct.city,ct.tax_id]);await audit(null,q,"SETTINGS_UPDATE","pharmacy",{name:b.name,rate:old.rate!==rate?{old:old.rate,new:rate}:rate});s.json({ok:true})}));
r.get("/users",can("users"),w(async(q,s)=>s.json((await pool.query("SELECT id,name,email,role,active FROM users WHERE pharmacy_id=$1 ORDER BY id",[q.user.ph])).rows)));
r.post("/users",can("users"),w(async(q,s)=>{const b=q.body;if(!ROLES.includes(b.role)||!b.name||!b.email||String(b.password||"").length<8)throw err(400,"Informations utilisateur invalides");
  const u=(await pool.query("INSERT INTO users(pharmacy_id,name,email,pass_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING id",[q.user.ph,b.name,b.email.toLowerCase(),await bcrypt.hash(b.password,12),b.role])).rows[0];
  await audit(null,q,"USER_CREATED","user",{id:u.id,role:b.role});s.status(201).json(u)}));
r.patch("/users/:id",can("users"),w(async(q,s)=>{const b=q.body,id=+q.params.id,email=b.email===undefined?null:String(b.email).trim().toLowerCase();
  if(id===q.user.id)throw err(400,"Vous ne pouvez pas modifier votre propre compte");
  if(b.role!==undefined&&!ROLES.includes(b.role))throw err(400,"Rôle invalide");
  if(email!==null&&(!EMAIL.test(email)||email.length>120))throw err(400,"Adresse e-mail invalide");
  let x;try{x=(await pool.query("UPDATE users SET active=COALESCE($1,active),role=COALESCE($2,role),name=COALESCE($3,name),email=COALESCE($6,email) WHERE id=$4 AND pharmacy_id=$5 AND role<>'superadmin' RETURNING id",[b.active===undefined?null:!!b.active,b.role||null,String(b.name||"").trim()||null,id,q.user.ph,email])).rows[0]}
  catch(e){if(e.code==="23505")throw err(409,"Cet e-mail est déjà utilisé");throw e}
  if(!x)throw err(404,"Utilisateur inconnu");
  await audit(null,q,b.role===undefined&&b.name===undefined&&email===null?"USER_ACTIVE":"USER_UPDATED","user",{id,...(b.active!==undefined&&{active:!!b.active}),...(b.role&&{role:b.role}),...(b.name&&{name:String(b.name).trim()}),...(email&&{email})});s.json({ok:true})}));
r.post("/users/:id/password",can("users"),w(async(q,s)=>{if(String(q.body.password||"").length<8)throw err(400,"Mot de passe de 8 caractères minimum");
  const x=(await pool.query("UPDATE users SET pass_hash=$1,token_version=token_version+1 WHERE id=$2 AND pharmacy_id=$3 AND role<>'superadmin' RETURNING id",[await bcrypt.hash(q.body.password,12),+q.params.id,q.user.ph])).rows[0];
  if(!x)throw err(404,"Utilisateur inconnu");await audit(null,q,"USER_PASSWORD_RESET","user",{id:x.id});s.json({ok:true})}));
// ---- catalogue
r.get("/products",w(async(q,s)=>{const m=has(q.user.role,"margin"),{rows}=await pool.query("SELECT p.*,(SELECT COALESCE(sum(qty),0) FROM lots WHERE product_id=p.id AND status='available' AND expiry>=CURRENT_DATE)::int AS stock FROM products p WHERE pharmacy_id=$1 AND active ORDER BY name",[q.user.ph]);s.json(rows.map(p=>m?p:{...p,cost:undefined}))}));
r.post("/products",can("product_write"),w(async(q,s)=>{const b=q.body,pack=b.packSize===undefined||b.packSize===""?1:+b.packSize,ws=b.wholesalePrice===undefined||b.wholesalePrice===""||b.wholesalePrice===null?null:+b.wholesalePrice;
  if(!b.name||!(+b.price>=0)||!(+b.cost>=0))throw err(400,"Saisissez un nom, un prix et un coût");if(!Number.isInteger(pack)||pack<1||(ws!==null&&!(ws>=0)))throw err(400,"Conditionnement ou prix de gros invalide");
  const p=(await pool.query("INSERT INTO products(pharmacy_id,name,form,category,barcode,cost,price,min_stock,rx,pack_size,wholesale_price) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id",[q.user.ph,b.name,b.form||null,b.category||null,b.barcode||null,+b.cost,+b.price,+b.minStock||0,!!b.rx,pack,ws])).rows[0];
  await audit(null,q,"PRODUCT_CREATED","product",{id:p.id,name:b.name});s.status(201).json(p)}));
r.patch("/products/:id/price",can("product_write"),w(async(q,s)=>{await tx(async c=>{const o=(await c.query("SELECT price FROM products WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[q.params.id,q.user.ph])).rows[0];if(!o||!(+q.body.price>=0))throw err(400,"Prix invalide");
  await c.query("UPDATE products SET price=$1 WHERE id=$2",[+q.body.price,q.params.id]);await audit(c,q,"PRICE_CHANGED","product",{id:+q.params.id,old:o.price,new:+q.body.price})});s.json({ok:true})}));
r.patch("/products/:id/wholesale",can("product_write"),w(async(q,s)=>{const pack=+q.body.packSize,ws=q.body.wholesalePrice===""||q.body.wholesalePrice===null||q.body.wholesalePrice===undefined?null:+q.body.wholesalePrice;
  if(!Number.isInteger(pack)||pack<1||(ws!==null&&!(ws>=0)))throw err(400,"Conditionnement ou prix de gros invalide");
  await tx(async c=>{const o=(await c.query("SELECT pack_size,wholesale_price FROM products WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[q.params.id,q.user.ph])).rows[0];if(!o)throw err(404,"Produit inconnu");
    await c.query("UPDATE products SET pack_size=$1,wholesale_price=$2 WHERE id=$3",[pack,ws,q.params.id]);await audit(c,q,"WHOLESALE_PRICE","product",{id:+q.params.id,packSize:pack,wholesalePrice:{old:o.wholesale_price,new:ws}})});s.json({ok:true})}));
// ---- stock
r.get("/lots",can("stock_read"),w(async(q,s)=>s.json((await pool.query("SELECT l.*,p.name AS product,(l.expiry-CURRENT_DATE)::int AS days_left FROM lots l JOIN products p ON p.id=l.product_id WHERE l.pharmacy_id=$1 ORDER BY l.expiry",[q.user.ph])).rows)));
r.get("/stock/movements",can("stock_read"),w(async(q,s)=>s.json((await pool.query("SELECT m.*,p.name AS product,l.lot_no FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN lots l ON l.id=m.lot_id WHERE m.pharmacy_id=$1 ORDER BY m.id DESC LIMIT 50",[q.user.ph])).rows)));
r.post("/stock/adjust",can("stock_adjust"),w(async(q,s)=>{const {lotId,delta,reason}=q.body;if(!Number.isInteger(delta)||!delta||!reason)throw err(400,"Saisissez une variation et un motif");
  await tx(async c=>{const l=(await c.query("SELECT * FROM lots WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[lotId,q.user.ph])).rows[0];if(!l||l.qty+delta<0)throw err(400,"Ajustement invalide");
    await c.query("UPDATE lots SET qty=qty+$1 WHERE id=$2",[delta,lotId]);await move(c,q.user.ph,l.product_id,lotId,"adjustment",delta,null,q.user.id,reason);
    await audit(c,q,"STOCK_ADJUSTED","lot",{lot:l.lot_no,old:l.qty,new:l.qty+delta,reason})});s.json({ok:true})}));
// ---- purchasing
r.get("/suppliers",can("buy"),w(async(q,s)=>s.json((await pool.query("SELECT * FROM suppliers WHERE pharmacy_id=$1 ORDER BY name",[q.user.ph])).rows)));
r.post("/suppliers",can("buy"),w(async(q,s)=>{if(!q.body.name)throw err(400,"Saisissez le nom du fournisseur");const x=(await pool.query("INSERT INTO suppliers(pharmacy_id,name,phone,email) VALUES($1,$2,$3,$4) RETURNING id",[q.user.ph,q.body.name,q.body.phone||null,q.body.email||null])).rows[0];await audit(null,q,"SUPPLIER_CREATED","supplier",x);s.status(201).json(x)}));
r.get("/purchase-orders",can("buy"),w(async(q,s)=>s.json((await pool.query("SELECT o.id,o.status,o.created_at,s.name AS supplier,(SELECT json_agg(json_build_object('id',i.id,'productId',i.product_id,'product',p.name,'qty',i.qty,'received',i.received)) FROM po_items i JOIN products p ON p.id=i.product_id WHERE i.po_id=o.id) AS items FROM purchase_orders o JOIN suppliers s ON s.id=o.supplier_id WHERE o.pharmacy_id=$1 ORDER BY o.id DESC",[q.user.ph])).rows)));
r.post("/purchase-orders",can("buy"),w(async(q,s)=>{const {supplierId,items}=q.body;if(!supplierId||!Array.isArray(items)||!items.length)throw err(400,"Choisissez un fournisseur et au moins un produit");
  const id=await tx(async c=>{if(!(await c.query("SELECT 1 FROM suppliers WHERE id=$1 AND pharmacy_id=$2",[supplierId,q.user.ph])).rowCount)throw err(404,"Fournisseur inconnu");
    const o=(await c.query("INSERT INTO purchase_orders(pharmacy_id,supplier_id,created_by) VALUES($1,$2,$3) RETURNING id",[q.user.ph,supplierId,q.user.id])).rows[0].id;
    for(const i of items){if(!(+i.qty>0))throw err(400,"Quantité invalide");await c.query("INSERT INTO po_items(po_id,product_id,qty,unit_cost) VALUES($1,$2,$3,$4)",[o,i.productId,+i.qty,i.unitCost||null])}
    await audit(c,q,"PO_CREATED","purchase_order",{id:o});return o});s.status(201).json({id})}));
r.post("/purchase-orders/:id/send",can("buy"),w(async(q,s)=>{const x=await pool.query("UPDATE purchase_orders SET status='sent' WHERE id=$1 AND pharmacy_id=$2 AND status='draft'",[q.params.id,q.user.ph]);if(!x.rowCount)throw err(409,"Seules les commandes en brouillon peuvent être envoyées");await audit(null,q,"PO_SENT","purchase_order",{id:+q.params.id});s.json({ok:true})}));
// partial receipts: each line creates a lot and a stock movement in one transaction
r.post("/purchase-orders/:id/receive",can("buy"),w(async(q,s)=>{await tx(async c=>{const o=(await c.query("SELECT * FROM purchase_orders WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[q.params.id,q.user.ph])).rows[0];
    if(!o||!["sent","partial"].includes(o.status))throw err(409,"Cette commande ne peut pas recevoir de marchandises");
    for(const l of q.body.lines||[]){const it=(await c.query("SELECT * FROM po_items WHERE id=$1 AND po_id=$2 FOR UPDATE",[l.itemId,o.id])).rows[0],n=+l.qty;
      if(!it||!l.lotNo||!l.expiry||!(n>0)||n>it.qty-it.received)throw err(400,"Vérifiez le numéro de lot, la date de péremption et la quantité");
      const lot=(await c.query("INSERT INTO lots(pharmacy_id,product_id,lot_no,expiry,qty) VALUES($1,$2,$3,$4,$5) ON CONFLICT(product_id,lot_no) DO UPDATE SET qty=lots.qty+EXCLUDED.qty RETURNING id",[q.user.ph,it.product_id,l.lotNo,l.expiry,n])).rows[0];
      await c.query("UPDATE po_items SET received=received+$1 WHERE id=$2",[n,it.id]);await move(c,q.user.ph,it.product_id,lot.id,"receipt",n,"PO-"+o.id,q.user.id)}
    const open=(await c.query("SELECT 1 FROM po_items WHERE po_id=$1 AND received<qty",[o.id])).rowCount;
    await c.query("UPDATE purchase_orders SET status=$1 WHERE id=$2",[open?"partial":"received",o.id]);await audit(c,q,"GOODS_RECEIVED","purchase_order",{id:o.id,lines:q.body.lines})});s.json({ok:true})}));
// ---- cash register
const expected=async(c,sid)=>(await c.query("SELECT s.opening_float+COALESCE((SELECT sum(total) FROM sales WHERE session_id=s.id AND payment_method='cash'),0)+COALESCE((SELECT sum(amount) FROM cash_movements WHERE session_id=s.id AND type='deposit'),0)-COALESCE((SELECT sum(amount) FROM cash_movements WHERE session_id=s.id AND type='payout'),0) AS e FROM cash_sessions s WHERE s.id=$1",[sid])).rows[0].e;
r.get("/cash/current",can("cash"),w(async(q,s)=>{const x=(await pool.query("SELECT * FROM cash_sessions WHERE user_id=$1 AND closed_at IS NULL",[q.user.id])).rows[0];
  s.json(x?{...x,expected:await expected(pool,x.id),byMethod:(await pool.query("SELECT payment_method,sum(total) AS total FROM sales WHERE session_id=$1 GROUP BY 1",[x.id])).rows}:null)}));
r.post("/cash/open",can("cash"),w(async(q,s)=>{if(!(+q.body.openingFloat>=0))throw err(400,"Saisissez le fonds de caisse initial");const x=(await pool.query("INSERT INTO cash_sessions(pharmacy_id,user_id,opening_float) VALUES($1,$2,$3) RETURNING id",[q.user.ph,q.user.id,+q.body.openingFloat])).rows[0];await audit(null,q,"CASH_OPENED","cash_session",x);s.status(201).json(x)}));
r.post("/cash/movement",can("cash"),w(async(q,s)=>{const {type,amount,reason}=q.body;if(!["payout","deposit"].includes(type)||!(+amount>0)||!reason)throw err(400,"Saisissez un montant et un motif");
  const x=(await pool.query("SELECT id FROM cash_sessions WHERE user_id=$1 AND closed_at IS NULL",[q.user.id])).rows[0];if(!x)throw err(409,"Ouvrez d'abord la caisse");
  await pool.query("INSERT INTO cash_movements(session_id,type,amount,reason) VALUES($1,$2,$3,$4)",[x.id,type,+amount,reason]);await audit(null,q,"CASH_"+type.toUpperCase(),"cash_session",{amount:+amount,reason});s.json({ok:true})}));
r.post("/cash/close",can("cash"),w(async(q,s)=>{const out=await tx(async c=>{const x=(await c.query("SELECT id FROM cash_sessions WHERE user_id=$1 AND closed_at IS NULL FOR UPDATE",[q.user.id])).rows[0];if(!x||!(+q.body.counted>=0))throw err(400,"Saisissez les espèces comptées");
    const e=await expected(c,x.id);await c.query("UPDATE cash_sessions SET closed_at=now(),expected=$1,counted=$2 WHERE id=$3",[e,+q.body.counted,x.id]);
    const o={expected:e,counted:+q.body.counted,difference:money(+q.body.counted-e)};await audit(c,q,"CASH_CLOSED","cash_session",o);return o});s.json(out)}));
// ---- sales (server-side prices, FEFO allocation, stock + sale + audit in one transaction)
r.post("/sales",can("sell"),w(async(q,s)=>{const {items,paymentMethod,rxChecked}=q.body,d=+(q.body.discountPct||0),{ph,id,role}=q.user;
  if(!Array.isArray(items)||!items.length)throw err(400,"Le panier est vide");if(!PAY.includes(paymentMethod))throw err(400,"Choisissez un mode de paiement");
  if(!(d>=0&&d<=100))throw err(400,"Remise invalide");if(d>10&&!has(role,"discount_big"))throw err(403,"Les remises supérieures à 10 % nécessitent l'accord du pharmacien");
  s.status(201).json(await tx(async c=>{const se=(await c.query("SELECT id FROM cash_sessions WHERE user_id=$1 AND closed_at IS NULL",[id])).rows[0];if(!se)throw err(409,"Ouvrez d'abord votre caisse");
    const lines=[];let sub=0;for(const it of items){const n=+it.qty;if(!Number.isInteger(n)||n<1)throw err(400,"Quantité invalide");
      const p=(await c.query("SELECT * FROM products WHERE id=$1 AND pharmacy_id=$2 AND active",[it.productId,ph])).rows[0];if(!p)throw err(404,"Produit inconnu");
      if(p.rx&&!rxChecked)throw err(422,"Le pharmacien doit confirmer l'ordonnance pour "+p.name);lines.push({p,n});sub+=p.price*n}
    const total=money(sub*(1-d/100)),sale=(await c.query("INSERT INTO sales(pharmacy_id,user_id,session_id,subtotal,discount_pct,total,payment_method) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,created_at",[ph,id,se.id,money(sub),d,total,paymentMethod])).rows[0],out=[];
    for(const {p,n} of lines)for(const a of await fefo(c,ph,p.id,n,"S-"+sale.id,id)){await c.query("INSERT INTO sale_items(sale_id,product_id,lot_id,qty,price,cost) VALUES($1,$2,$3,$4,$5,$6)",[sale.id,p.id,a.lotId,a.qty,p.price,p.cost]);out.push({product:p.name,lot:a.lotNo,qty:a.qty,price:p.price})}
    await audit(c,q,"SALE","sale",{id:sale.id,total,paymentMethod,discountPct:d});return {id:sale.id,at:sale.created_at,subtotal:money(sub),discountPct:d,total,paymentMethod,items:out}}))}));
r.get("/sales",can("dashboard"),w(async(q,s)=>s.json((await pool.query("SELECT s.id,s.total,s.payment_method,s.created_at,u.name AS cashier FROM sales s JOIN users u ON u.id=s.user_id WHERE s.pharmacy_id=$1 ORDER BY s.id DESC LIMIT 30",[q.user.ph])).rows)));
// ---- dashboard and audit
r.get("/dashboard",can("dashboard"),w(async(q,s)=>{const ph=q.user.ph,one=async(sql)=>(await pool.query(sql,[ph])).rows;const [t]=await one("SELECT COALESCE(sum(total),0) AS total,count(*)::int AS n FROM sales WHERE pharmacy_id=$1 AND created_at>=CURRENT_DATE");
  const [v]=await one("SELECT COALESCE(sum(l.qty*p.cost),0) AS v FROM lots l JOIN products p ON p.id=l.product_id WHERE l.pharmacy_id=$1 AND l.status='available' AND l.expiry>=CURRENT_DATE"),m=has(q.user.role,"margin");
  const [g]=m?await one("SELECT COALESCE(sum(si.qty*(si.price-si.cost)),0) AS g FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.pharmacy_id=$1 AND s.created_at>=CURRENT_DATE"):[null];
  s.json({salesToday:t.total,salesCount:t.n,stockValue:m?v.v:null,grossProfit:g&&g.g,
    low:await one("SELECT p.name,p.min_stock,COALESCE(sum(l.qty) FILTER(WHERE l.status='available' AND l.expiry>=CURRENT_DATE),0)::int AS stock FROM products p LEFT JOIN lots l ON l.product_id=p.id WHERE p.pharmacy_id=$1 AND p.active GROUP BY p.id HAVING COALESCE(sum(l.qty) FILTER(WHERE l.status='available' AND l.expiry>=CURRENT_DATE),0)<=p.min_stock"),
    expiring:await one("SELECT p.name,l.lot_no,l.qty,(l.expiry-CURRENT_DATE)::int AS days_left FROM lots l JOIN products p ON p.id=l.product_id WHERE l.pharmacy_id=$1 AND l.qty>0 AND l.expiry<=CURRENT_DATE+30 ORDER BY l.expiry")})}));
r.get("/audit",can("audit"),w(async(q,s)=>s.json((await pool.query("SELECT a.id,a.action,a.entity,a.detail,a.created_at,u.name AS user FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.pharmacy_id=$1 ORDER BY a.id DESC LIMIT 100",[q.user.ph])).rows)));
// ---- mon activité : chaque utilisateur voit tout ce qu'il a lui-même fait (jamais les actions des autres)
const ownUser=async(q,uid)=>{if(!(await pool.query("SELECT 1 FROM users WHERE id=$1 AND pharmacy_id=$2 AND role<>'superadmin'",[uid,q.user.ph])).rows[0])throw err(404,"Utilisateur inconnu")};
const activityOf=async(q,s,id)=>{const {ph}=q.user,D=/^\d{4}-\d{2}-\d{2}$/,from=D.test(q.query.from||"")?q.query.from:null,to=D.test(q.query.to||"")?q.query.to:null,before=+q.query.before>0?+q.query.before:null;
  const rows=(await pool.query("SELECT id,action,entity,detail,ip,created_at FROM audit_log WHERE pharmacy_id=$1 AND user_id=$2 AND ($3::date IS NULL OR created_at>=$3::date) AND ($4::date IS NULL OR created_at<$4::date+1) AND ($5::bigint IS NULL OR id<$5) ORDER BY id DESC LIMIT 201",[ph,id,from,to,before])).rows;
  const [st]=(await pool.query("SELECT count(*) FILTER(WHERE created_at>=CURRENT_DATE)::int AS today,count(*) FILTER(WHERE created_at>=date_trunc('week',now()))::int AS week,count(*)::int AS total FROM audit_log WHERE pharmacy_id=$1 AND user_id=$2 AND action<>'LOGIN'",[ph,id])).rows;
  const [sl]=(await pool.query("SELECT count(*)::int AS n,COALESCE(sum(total),0) AS total FROM sales WHERE pharmacy_id=$1 AND user_id=$2 AND created_at>=CURRENT_DATE",[ph,id])).rows;
  s.json({stats:{...st,salesToday:sl.n,salesTodayTotal:sl.total},items:rows.slice(0,200),more:rows.length>200})};
r.get("/me/activity",w((q,s)=>activityOf(q,s,q.user.id)));
// activité d'un membre du personnel (administrateur de la pharmacie, ou super administrateur qui a ouvert la pharmacie)
r.get("/users/:id/activity",can("users"),w(async(q,s)=>{await ownUser(q,+q.params.id);return activityOf(q,s,+q.params.id)}));
// détail d'une de mes ventes (lignes, lots, remise) : réservé à la personne qui a fait la vente
const saleOf=async(q,s,id)=>{const {ph}=q.user,sale=(await pool.query("SELECT id,subtotal,discount_pct,total,payment_method,created_at FROM sales WHERE id=$1 AND pharmacy_id=$2 AND user_id=$3",[+q.params.id||0,ph,id])).rows[0];
  if(!sale)throw err(404,"Vente introuvable");
  const items=(await pool.query("SELECT p.name,l.lot_no,l.expiry::text AS expiry,si.qty,si.price FROM sale_items si JOIN products p ON p.id=si.product_id JOIN lots l ON l.id=si.lot_id WHERE si.sale_id=$1 ORDER BY si.id",[sale.id])).rows;
  s.json({...sale,items})};
r.get("/me/sales/:id",w((q,s)=>saleOf(q,s,q.user.id)));
r.get("/users/:uid/sales/:id",can("users"),w(async(q,s)=>{await ownUser(q,+q.params.uid);return saleOf(q,s,+q.params.uid)}));
// ---- super administrateur : vue et contrôle de toutes les pharmacies
const sa=can("sa"),ADM=(q,pid)=>({user:{ph:pid,id:q.user.id},ip:q.ip}),PF=q=>q.query.pharmacy?+q.query.pharmacy:null;
const PSTAT="SELECT p.id,p.name,p.address,p.logo,p.color,p.rate,p.active,p.created_at,p.contact_email,p.phone,p.city,p.tax_id,"+
  "(SELECT u.email FROM users u WHERE u.pharmacy_id=p.id AND u.role='admin' ORDER BY u.id LIMIT 1) AS admin_email,"+
  "(SELECT u.name FROM users u WHERE u.pharmacy_id=p.id AND u.role='admin' ORDER BY u.id LIMIT 1) AS admin_name,"+
  "(SELECT count(*) FROM users u WHERE u.pharmacy_id=p.id AND u.active) AS users,"+
  "(SELECT COALESCE(sum(total),0) FROM sales s WHERE s.pharmacy_id=p.id AND s.created_at>=CURRENT_DATE) AS sales_today,"+
  "(SELECT count(*) FROM sales s WHERE s.pharmacy_id=p.id AND s.created_at>=CURRENT_DATE) AS count_today,"+
  "(SELECT COALESCE(sum(total),0) FROM sales s WHERE s.pharmacy_id=p.id) AS sales_total,"+
  "(SELECT count(*) FROM sales s WHERE s.pharmacy_id=p.id) AS sales_count,"+
  "(SELECT COALESCE(sum(si.qty*(si.price-si.cost)),0) FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.pharmacy_id=p.id) AS profit_total,"+
  "(SELECT COALESCE(sum(l.qty*pr.cost),0) FROM lots l JOIN products pr ON pr.id=l.product_id WHERE l.pharmacy_id=p.id AND l.status='available' AND l.expiry>=CURRENT_DATE) AS stock_value,"+
  "(SELECT count(*) FROM products WHERE pharmacy_id=p.id AND active) AS products,"+
  // Solde : espèces en caisse (sessions ouvertes), créances clients (gros), dettes fournisseurs, dépenses
  "(SELECT COALESCE(sum(c.opening_float+COALESCE((SELECT sum(total) FROM sales WHERE session_id=c.id AND payment_method='cash'),0)+COALESCE((SELECT sum(amount) FROM cash_movements WHERE session_id=c.id AND type='deposit'),0)-COALESCE((SELECT sum(amount) FROM cash_movements WHERE session_id=c.id AND type='payout'),0)),0) FROM cash_sessions c WHERE c.pharmacy_id=p.id AND c.closed_at IS NULL) AS cash_now,"+
  "(SELECT COALESCE(sum(GREATEST(0,i.total-i.credited-i.paid)),0) FROM invoices i WHERE i.pharmacy_id=p.id AND i.status='issued') AS receivables,"+
  "(SELECT COALESCE(sum(GREATEST(0,i.total-i.credited-i.paid)),0) FROM invoices i WHERE i.pharmacy_id=p.id AND i.status='issued' AND i.due_date<CURRENT_DATE) AS receivables_overdue,"+
  "(SELECT COALESCE(sum(total-paid),0) FROM supplier_invoices WHERE pharmacy_id=p.id) AS payables,"+
  "(SELECT COALESCE(sum(total),0) FROM invoices WHERE pharmacy_id=p.id AND status='issued') AS wholesale_total,"+
  "(SELECT COALESCE(sum(amount),0) FROM expenses WHERE pharmacy_id=p.id) AS expenses_total,"+
  "(SELECT count(*) FROM customers WHERE pharmacy_id=p.id AND active) AS customers,"+
  "(SELECT max(created_at) FROM sales WHERE pharmacy_id=p.id) AS last_sale FROM pharmacies p";
r.get("/admin/pharmacies",sa,w(async(q,s)=>s.json((await pool.query(PSTAT+" ORDER BY p.name")).rows)));
const CONTACT=b=>{const t=k=>String(b[k]??"").trim()||null,e=t("contact_email");if(e&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))throw err(400,"E-mail de la pharmacie invalide");return{contact_email:e&&e.toLowerCase(),phone:t("phone"),city:t("city"),tax_id:t("tax_id")}};
r.post("/admin/pharmacies",sa,w(async(q,s)=>{const b=q.body,rate=+(b.rate||(await platform()).rate),ct=CONTACT(b);
  if(!b.name||!b.address||!b.adminName||!b.email||String(b.password||"").length<8||!(rate>0&&rate<1e7))throw err(400,"Saisissez le nom, l'adresse, le taux, le nom de l'administrateur, son e-mail et un mot de passe d'au moins 8 caractères");
  const id=await tx(async c=>{const p=(await c.query("INSERT INTO pharmacies(name,address,color,rate,logo,contact_email,phone,city,tax_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",[b.name,b.address,hex(b.color),rate,b.logo||null,ct.contact_email,ct.phone,ct.city,ct.tax_id])).rows[0].id;
    await c.query("INSERT INTO users(pharmacy_id,name,email,pass_hash,role) VALUES($1,$2,$3,$4,'admin')",[p,b.adminName,b.email.toLowerCase(),await bcrypt.hash(b.password,12)]);
    await audit(c,ADM(q,p),"PHARMACY_CREATED","pharmacy",{name:b.name});return p});s.status(201).json({id})}));
r.patch("/admin/pharmacies/:id",sa,w(async(q,s)=>{const b=q.body,id=+q.params.id,rate=b.rate===undefined?null:+b.rate;
  if(rate!==null&&!(rate>0&&rate<1e7))throw err(400,"Taux de change invalide");
  const old=(await pool.query("SELECT name,rate,active,contact_email,phone,city,tax_id FROM pharmacies WHERE id=$1",[id])).rows[0];if(!old)throw err(404,"Pharmacie inconnue");
  if(b.logo!==undefined&&!logoOk(b.logo))throw err(400,"Logo invalide");
  const ct={...old,...Object.fromEntries(Object.entries(CONTACT({...old,...b})).filter(([k])=>b[k]!==undefined))};
  await pool.query("UPDATE pharmacies SET active=COALESCE($1,active),rate=COALESCE($2,rate),name=COALESCE($3,name),address=COALESCE($4,address),contact_email=$6,phone=$7,city=$8,tax_id=$9,logo=CASE WHEN $10::boolean THEN $11 ELSE logo END WHERE id=$5",[b.active===undefined?null:!!b.active,rate,b.name||null,b.address||null,id,ct.contact_email,ct.phone,ct.city,ct.tax_id,b.logo!==undefined,b.logo||null]);
  if(b.active!==undefined&&!!b.active!==old.active)await audit(null,ADM(q,id),b.active?"PHARMACY_ACTIVATED":"PHARMACY_SUSPENDED","pharmacy",{name:old.name});
  if(rate!==null&&rate!==old.rate)await audit(null,ADM(q,id),"PHARMACY_UPDATED","pharmacy",{rate:{old:old.rate,new:rate}});
  s.json({ok:true})}));
r.get("/admin/pharmacies/:id",sa,w(async(q,s)=>{const id=+q.params.id,one=async sql=>(await pool.query(sql,[id])).rows,[p]=await one(PSTAT+" WHERE p.id=$1");if(!p)throw err(404,"Pharmacie inconnue");
  s.json({pharmacy:p,
    users:await one("SELECT id,name,email,role,active FROM users WHERE pharmacy_id=$1 ORDER BY id"),
    sales:await one("SELECT s.id,s.total,s.payment_method,s.discount_pct,s.created_at,u.name AS cashier FROM sales s JOIN users u ON u.id=s.user_id WHERE s.pharmacy_id=$1 ORDER BY s.id DESC LIMIT 30"),
    low:await one("SELECT p.name,p.min_stock,COALESCE(sum(l.qty) FILTER(WHERE l.status='available' AND l.expiry>=CURRENT_DATE),0)::int AS stock FROM products p LEFT JOIN lots l ON l.product_id=p.id WHERE p.pharmacy_id=$1 AND p.active GROUP BY p.id HAVING COALESCE(sum(l.qty) FILTER(WHERE l.status='available' AND l.expiry>=CURRENT_DATE),0)<=p.min_stock"),
    expiring:await one("SELECT p.name,l.lot_no,l.qty,(l.expiry-CURRENT_DATE)::int AS days_left FROM lots l JOIN products p ON p.id=l.product_id WHERE l.pharmacy_id=$1 AND l.qty>0 AND l.expiry<=CURRENT_DATE+30 ORDER BY l.expiry"),
    customers:await one("SELECT c.id,c.name,c.type,c.credit_limit,COALESCE((SELECT sum(GREATEST(0,i.total-i.credited-i.paid)) FROM invoices i WHERE i.customer_id=c.id AND i.status='issued'),0) AS balance,COALESCE((SELECT sum(GREATEST(0,i.total-i.credited-i.paid)) FROM invoices i WHERE i.customer_id=c.id AND i.status='issued' AND i.due_date<CURRENT_DATE),0) AS overdue FROM customers c WHERE c.pharmacy_id=$1 AND c.active ORDER BY balance DESC, c.name"),
    invoices:await one("SELECT i.id,i.number,i.status,i.total,i.paid,i.credited,i.due_date::text AS due_date,i.created_at,c.name AS customer FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.pharmacy_id=$1 ORDER BY i.id DESC LIMIT 30"),
    supplier_debts:await one("SELECT i.id,i.invoice_no,i.total,i.paid,i.total-i.paid AS outstanding,i.due_date::text AS due_date,(i.due_date<CURRENT_DATE) AS overdue,s.name AS supplier FROM supplier_invoices i JOIN suppliers s ON s.id=i.supplier_id WHERE i.pharmacy_id=$1 AND i.total>i.paid ORDER BY i.due_date"),
    expenses:await one("SELECT e.id,e.category,e.amount,e.note,e.spent_on::text AS spent_on,u.name AS user FROM expenses e JOIN users u ON u.id=e.user_id WHERE e.pharmacy_id=$1 ORDER BY e.spent_on DESC,e.id DESC LIMIT 20"),
    by_method:await one("SELECT payment_method,count(*)::int AS n,sum(total) AS total FROM sales WHERE pharmacy_id=$1 GROUP BY 1 ORDER BY 3 DESC"),
    sessions:await one("SELECT c.id,u.name AS cashier,c.opened_at,c.closed_at,c.opening_float,c.expected,c.counted FROM cash_sessions c JOIN users u ON u.id=c.user_id WHERE c.pharmacy_id=$1 ORDER BY c.id DESC LIMIT 10"),
    audit:await one("SELECT a.id,a.action,a.detail,a.created_at,u.name AS user FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.pharmacy_id=$1 ORDER BY a.id DESC LIMIT 30")})}));
r.patch("/admin/users/:id",sa,w(async(q,s)=>{const b=q.body,email=b.email===undefined?null:String(b.email).trim().toLowerCase();
  if(b.role!==undefined&&!ROLES.includes(b.role))throw err(400,"Rôle invalide");
  if(email!==null&&(!EMAIL.test(email)||email.length>120))throw err(400,"Adresse e-mail invalide");
  if(b.name!==undefined&&String(b.name).trim().length<2)throw err(400,"Nom trop court");
  let x;try{x=(await pool.query("UPDATE users SET active=COALESCE($1,active),role=COALESCE($2,role),name=COALESCE($3,name),email=COALESCE($4,email) WHERE id=$5 AND role<>'superadmin' RETURNING pharmacy_id",[b.active===undefined?null:!!b.active,b.role||null,b.name===undefined?null:String(b.name).trim(),email,q.params.id])).rows[0]}
  catch(e){if(e.code==="23505")throw err(409,"Cet e-mail est déjà utilisé");throw e}
  if(!x)throw err(404,"Utilisateur inconnu");
  const only=b.role===undefined&&b.name===undefined&&email===null;
  await audit(null,ADM(q,x.pharmacy_id),only?"ADMIN_USER_ACTIVE":"ADMIN_USER_UPDATED","user",{id:+q.params.id,...(b.active!==undefined&&{active:!!b.active}),...(b.role&&{role:b.role}),...(b.name&&{name:String(b.name).trim()}),...(email&&{email})});s.json({ok:true})}));
r.post("/admin/users/:id/password",sa,w(async(q,s)=>{if(String(q.body.password||"").length<8)throw err(400,"Mot de passe de 8 caractères minimum");
  const x=(await pool.query("UPDATE users SET pass_hash=$1,token_version=token_version+1 WHERE id=$2 AND role<>'superadmin' RETURNING pharmacy_id",[await bcrypt.hash(q.body.password,12),q.params.id])).rows[0];if(!x)throw err(404,"Utilisateur inconnu");
  await audit(null,ADM(q,x.pharmacy_id),"ADMIN_PASSWORD_RESET","user",{id:+q.params.id});s.json({ok:true})}));
r.get("/admin/sales",sa,w(async(q,s)=>s.json((await pool.query("SELECT s.id,s.total,s.subtotal,s.discount_pct,s.payment_method,s.created_at,p.id AS pharmacy_id,p.name AS pharmacy,p.rate,u.name AS cashier,(SELECT json_agg(json_build_object('product',pr.name,'qty',i.qty,'price',i.price)) FROM sale_items i JOIN products pr ON pr.id=i.product_id WHERE i.sale_id=s.id) AS items FROM sales s JOIN pharmacies p ON p.id=s.pharmacy_id JOIN users u ON u.id=s.user_id WHERE ($1::int IS NULL OR s.pharmacy_id=$1) ORDER BY s.id DESC LIMIT 200",[PF(q)])).rows)));
r.get("/admin/audit",sa,w(async(q,s)=>s.json((await pool.query("SELECT a.id,a.action,a.detail,a.created_at,p.name AS pharmacy,p.rate,u.name AS user FROM audit_log a LEFT JOIN pharmacies p ON p.id=a.pharmacy_id LEFT JOIN users u ON u.id=a.user_id WHERE ($1::int IS NULL OR a.pharmacy_id=$1) ORDER BY a.id DESC LIMIT 200",[PF(q)])).rows)));
r.get("/admin/platform",sa,w(async(q,s)=>s.json(await platform())));
r.put("/admin/platform",sa,w(async(q,s)=>{const b=q.body,name=String(b.name||"").trim(),address=String(b.address||"").trim(),rate=+b.rate;
  if(!name||name.length>60)throw err(400,"Saisissez le nom de la plateforme (60 caractères maximum)");
  if(address.length>120)throw err(400,"Le sous-titre est trop long (120 caractères maximum)");
  if(!(rate>0&&rate<1e7))throw err(400,"Taux de change invalide");if(!logoOk(b.logo))throw err(400,"Logo invalide (PNG ou JPEG, 300 Ko maximum)");
  const old=await platform(),v={name,address:address||SAPH.address,logo:b.logo||null,color:hex(b.color),rate};
  await pool.query("INSERT INTO platform_settings(key,value) VALUES('branding',$1) ON CONFLICT(key) DO UPDATE SET value=$1,updated_at=now()",[v]);
  const ch=Object.fromEntries(Object.keys(v).filter(k=>k!=="logo"&&v[k]!==old[k]).map(k=>[k,{old:old[k],new:v[k]}]));if(v.logo!==old.logo)ch.logo="modifié";
  if(Object.keys(ch).length)await audit(null,q,"PLATFORM_UPDATED","platform",ch);s.json(v)}));
module.exports=r;
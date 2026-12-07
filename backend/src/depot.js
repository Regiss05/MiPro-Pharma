// Modules dépôt pharmaceutique : clients et crédit, devis, factures de gros, bons de livraison, retours,
// factures fournisseurs, rappels de lots, péremptions, âge des créances, dépenses et résultat.
const r=require("express").Router();
const {pool,tx,audit,has,can,canAny,err,money,move,fefo}=require("./lib");
const w=f=>(q,s,n)=>f(q,s).catch(n);
const PAYM=["cash","mobile_money","card","transfer","cheque"],SUPM=["cash","mobile_money","transfer","cheque"],CT=["pharmacy","hospital","clinic","depot","other"];
const LOTST=["available","quarantine","blocked","recalled","destroyed"];
const pad=(p,n)=>p+String(n).padStart(5,"0");
const date=x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x||""))?x:null;
const FA="('FA-'||lpad(i.number::text,5,'0'))";

// numérotation continue par pharmacie (la ligne de la pharmacie est verrouillée le temps de la transaction)
const nextNo=async(c,ph,table)=>{await c.query("SELECT id FROM pharmacies WHERE id=$1 FOR UPDATE",[ph]);
  return (await c.query(`SELECT COALESCE(max(number),0)+1 AS n FROM ${table==="quotes"?"quotes":"invoices"} WHERE pharmacy_id=$1`,[ph])).rows[0].n};
// solde client = factures émises moins avoirs moins paiements (négatif = le client est créditeur)
const bal=async(c,cid)=>(await c.query("SELECT COALESCE((SELECT sum(total-credited) FROM invoices WHERE customer_id=$1 AND status='issued'),0)-COALESCE((SELECT sum(amount) FROM customer_payments WHERE customer_id=$1),0) AS b",[cid])).rows[0].b;
const overdue=async(c,cid)=>(await c.query("SELECT COALESCE(sum(GREATEST(0,total-credited-paid)),0) AS x FROM invoices WHERE customer_id=$1 AND status='issued' AND due_date<CURRENT_DATE",[cid])).rows[0].x;
// un paiement en espèces passe par la caisse ouverte de l'utilisateur (entrée) ; un paiement fournisseur en espèces en est une sortie
const cashMove=async(c,q,type,amount,reason)=>{const x=(await c.query("SELECT id FROM cash_sessions WHERE user_id=$1 AND closed_at IS NULL",[q.user.id])).rows[0];
  if(!x)throw err(409,"Ouvrez d'abord votre caisse pour un paiement en espèces");await c.query("INSERT INTO cash_movements(session_id,type,amount,reason) VALUES($1,$2,$3,$4)",[x.id,type,amount,reason])};
const priceOf=async(c,ph,cid,pid)=>{const p=(await c.query("SELECT p.*,cp.price AS cprice FROM products p LEFT JOIN customer_prices cp ON cp.product_id=p.id AND cp.customer_id=$3 WHERE p.id=$1 AND p.pharmacy_id=$2 AND p.active",[pid,ph,cid])).rows[0];
  if(!p)throw err(404,"Produit inconnu");return {p,price:+(p.cprice??p.wholesale_price??p.price)}};
const discountOf=(q,cu,v)=>{const d=v===undefined||v===null||v===""?+cu.discount_pct:+v;if(!(d>=0&&d<=100))throw err(400,"Remise invalide");
  if(d>Math.max(10,+cu.discount_pct)&&!has(q.user.role,"discount_big"))throw err(403,"Les remises supérieures à 10 % nécessitent l'accord du pharmacien");return d};
const getCustomer=async(c,ph,id,lock)=>{const cu=(await c.query("SELECT * FROM customers WHERE id=$1 AND pharmacy_id=$2"+(lock?" FOR UPDATE":""),[id,ph])).rows[0];
  if(!cu||!cu.active)throw err(404,"Client inconnu ou inactif");return cu};

// ---- clients
const CUSTQ="SELECT c.*,COALESCE(i.due,0)-COALESCE(pm.p,0) AS balance,COALESCE(i.od,0) AS overdue FROM customers c "+
  "LEFT JOIN(SELECT customer_id,sum(total-credited) due,sum(GREATEST(0,total-credited-paid)) FILTER(WHERE due_date<CURRENT_DATE) od FROM invoices WHERE pharmacy_id=$1 AND status='issued' GROUP BY 1) i ON i.customer_id=c.id "+
  "LEFT JOIN(SELECT customer_id,sum(amount) p FROM customer_payments WHERE pharmacy_id=$1 GROUP BY 1) pm ON pm.customer_id=c.id WHERE c.pharmacy_id=$1";
r.get("/customers",canAny("wholesale","receivables"),w(async(q,s)=>s.json((await pool.query(CUSTQ+" ORDER BY c.name",[q.user.ph])).rows)));
r.post("/customers",can("wholesale"),w(async(q,s)=>{const b=q.body,lim=+(b.creditLimit||0),terms=b.paymentTermsDays===undefined||b.paymentTermsDays===""?30:+b.paymentTermsDays,disc=+(b.discountPct||0);
  if(!b.name||!CT.includes(b.type||"pharmacy"))throw err(400,"Saisissez le nom et le type du client");
  if(!(lim>=0)||!Number.isInteger(terms)||terms<0||terms>365||!(disc>=0&&disc<=100))throw err(400,"Plafond, délai de paiement ou remise invalide");
  if((lim>0||disc>0)&&!has(q.user.role,"credit_override"))throw err(403,"Seul le pharmacien ou l'administrateur peut accorder un crédit ou une remise permanente");
  const x=(await pool.query("INSERT INTO customers(pharmacy_id,name,type,phone,email,address,tax_id,credit_limit,payment_terms_days,discount_pct) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
    [q.user.ph,b.name,b.type||"pharmacy",b.phone||null,b.email||null,b.address||null,b.taxId||null,lim,terms,disc])).rows[0];
  await audit(null,q,"CUSTOMER_CREATED","customer",{id:x.id,name:b.name,creditLimit:lim});s.status(201).json(x)}));
r.patch("/customers/:id",can("wholesale"),w(async(q,s)=>{const b=q.body,id=+q.params.id;await tx(async c=>{
  const o=(await c.query("SELECT * FROM customers WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[id,q.user.ph])).rows[0];if(!o)throw err(404,"Client inconnu");
  const money_=["creditLimit","paymentTermsDays","discountPct"].some(k=>b[k]!==undefined);if(money_&&!has(q.user.role,"credit_override"))throw err(403,"Seul le pharmacien ou l'administrateur peut modifier le crédit, le délai ou la remise");
  const lim=b.creditLimit===undefined?+o.credit_limit:+b.creditLimit,terms=b.paymentTermsDays===undefined?o.payment_terms_days:+b.paymentTermsDays,disc=b.discountPct===undefined?+o.discount_pct:+b.discountPct;
  if(!(lim>=0)||!Number.isInteger(terms)||terms<0||terms>365||!(disc>=0&&disc<=100))throw err(400,"Plafond, délai de paiement ou remise invalide");
  if(b.type!==undefined&&!CT.includes(b.type))throw err(400,"Type de client invalide");
  await c.query("UPDATE customers SET name=$1,type=$2,phone=$3,email=$4,address=$5,tax_id=$6,credit_limit=$7,payment_terms_days=$8,discount_pct=$9,active=$10 WHERE id=$11",
    [b.name||o.name,b.type||o.type,b.phone===undefined?o.phone:b.phone,b.email===undefined?o.email:b.email,b.address===undefined?o.address:b.address,b.taxId===undefined?o.tax_id:b.taxId,lim,terms,disc,b.active===undefined?o.active:!!b.active,id]);
  await audit(c,q,"CUSTOMER_UPDATED","customer",{id,creditLimit:lim!==+o.credit_limit?{old:+o.credit_limit,new:lim}:lim,paymentTermsDays:terms,discountPct:disc,active:b.active===undefined?o.active:!!b.active})});s.json({ok:true})}));
r.get("/customers/:id/prices",canAny("wholesale","receivables"),w(async(q,s)=>s.json((await pool.query("SELECT p.id AS product_id,p.name,p.price AS list_price,p.wholesale_price,cp.price FROM customer_prices cp JOIN products p ON p.id=cp.product_id JOIN customers c ON c.id=cp.customer_id WHERE cp.customer_id=$1 AND c.pharmacy_id=$2 ORDER BY p.name",[q.params.id,q.user.ph])).rows)));
r.put("/customers/:id/prices",can("product_write"),w(async(q,s)=>{const {productId,price}=q.body,id=+q.params.id;
  if(!(await pool.query("SELECT 1 FROM customers WHERE id=$1 AND pharmacy_id=$2",[id,q.user.ph])).rowCount||!(await pool.query("SELECT 1 FROM products WHERE id=$1 AND pharmacy_id=$2",[productId,q.user.ph])).rowCount)throw err(404,"Client ou produit inconnu");
  if(price===null||price===""||price===undefined)await pool.query("DELETE FROM customer_prices WHERE customer_id=$1 AND product_id=$2",[id,productId]);
  else{if(!(+price>=0))throw err(400,"Prix invalide");await pool.query("INSERT INTO customer_prices(customer_id,product_id,price) VALUES($1,$2,$3) ON CONFLICT(customer_id,product_id) DO UPDATE SET price=EXCLUDED.price",[id,productId,+price])}
  await audit(null,q,"CUSTOMER_PRICE","customer",{id,productId,price:price===""?null:price});s.json({ok:true})}));
r.get("/customers/:id/statement",canAny("wholesale","receivables"),w(async(q,s)=>{const id=+q.params.id,ph=q.user.ph;
  const cu=(await pool.query(CUSTQ+" AND c.id=$2",[ph,id])).rows[0];if(!cu)throw err(404,"Client inconnu");
  const inv=(await pool.query("SELECT i.id,i.created_at,"+FA+" AS ref,i.total AS debit,0 AS credit,NULL AS note FROM invoices i WHERE i.customer_id=$1 AND i.status='issued'",[id])).rows.map(x=>({...x,kind:"invoice"}));
  const cn=(await pool.query("SELECT id,created_at,'AV-'||lpad(id::text,5,'0') AS ref,0 AS debit,total AS credit,reason AS note FROM customer_returns WHERE customer_id=$1",[id])).rows.map(x=>({...x,kind:"credit_note"}));
  const pay=(await pool.query("SELECT p.id,p.created_at,'PAY-'||p.id AS ref,0 AS debit,p.amount AS credit,p.method||COALESCE(' '||p.reference,'') AS note FROM customer_payments p WHERE p.customer_id=$1",[id])).rows.map(x=>({...x,kind:"payment"}));
  let run=0;const lines=[...inv,...cn,...pay].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)||a.kind.localeCompare(b.kind)).map(l=>({...l,balance:money(run+=l.debit-l.credit)}));
  s.json({customer:cu,balance:cu.balance,lines})}));
// encaissement : sur une facture précise ou réparti sur les plus anciennes échéances
r.post("/customers/:id/payments",can("receivables"),w(async(q,s)=>{const amount=money(+q.body.amount),{method,reference,invoiceId}=q.body;
  if(!(amount>0)||!PAYM.includes(method))throw err(400,"Saisissez un montant et un mode de paiement valides");
  const out=await tx(async c=>{const cu=await getCustomer(c,q.user.ph,+q.params.id,true),b=await bal(c,cu.id);
    if(amount>money(b)+0.005)throw err(400,"Le montant dépasse le solde dû ("+money(b)+" $)");
    const invs=invoiceId?(await c.query("SELECT * FROM invoices WHERE id=$1 AND customer_id=$2 AND status='issued' FOR UPDATE",[invoiceId,cu.id])).rows
      :(await c.query("SELECT * FROM invoices WHERE customer_id=$1 AND status='issued' AND total-credited-paid>0 ORDER BY due_date,id FOR UPDATE",[cu.id])).rows;
    if(invoiceId&&!invs.length)throw err(404,"Facture inconnue");
    if(method==="cash")await cashMove(c,q,"deposit",amount,"Encaissement client "+cu.name);
    let left=amount;const done=[];
    for(const i of invs){const o=money(i.total-i.credited-i.paid);if(o<=0)continue;const k=Math.min(left,o);
      await c.query("INSERT INTO customer_payments(pharmacy_id,customer_id,invoice_id,amount,method,reference,user_id) VALUES($1,$2,$3,$4,$5,$6,$7)",[q.user.ph,cu.id,i.id,k,method,reference||null,q.user.id]);
      await c.query("UPDATE invoices SET paid=paid+$1 WHERE id=$2",[k,i.id]);done.push({invoice:pad("FA-",i.number),amount:k});left=money(left-k);if(left<=0)break}
    if(left>0.005)throw err(400,"Le montant dépasse le solde de la facture");
    await audit(c,q,"CUSTOMER_PAYMENT","customer",{id:cu.id,customer:cu.name,amount,method,allocations:done});return {balance:money(b-amount),allocations:done}});s.json(out)}));

// ---- devis
r.get("/quotes",can("wholesale"),w(async(q,s)=>s.json((await pool.query("SELECT z.id,'DV-'||lpad(z.number::text,5,'0') AS ref,z.status,z.total,z.valid_until::text AS valid_until,z.created_at,c.name AS customer,(z.status='open' AND z.valid_until<CURRENT_DATE) AS expired,(SELECT json_agg(json_build_object('product',p.name,'qty',i.qty,'price',i.price)) FROM quote_items i JOIN products p ON p.id=i.product_id WHERE i.quote_id=z.id) AS items FROM quotes z JOIN customers c ON c.id=z.customer_id WHERE z.pharmacy_id=$1 ORDER BY z.id DESC LIMIT 100",[q.user.ph])).rows)));
r.post("/quotes",can("wholesale"),w(async(q,s)=>{const {customerId,items}=q.body,days=q.body.validDays===undefined||q.body.validDays===""?15:+q.body.validDays;
  if(!Array.isArray(items)||!items.length||!Number.isInteger(days)||days<1||days>365)throw err(400,"Choisissez un client, au moins un produit et une validité valide");
  s.status(201).json(await tx(async c=>{const cu=await getCustomer(c,q.user.ph,customerId),d=discountOf(q,cu,q.body.discountPct);let sub=0;const lines=[];
    for(const it of items){const n=+it.qty;if(!Number.isInteger(n)||n<1)throw err(400,"Quantité invalide");const {p,price}=await priceOf(c,q.user.ph,cu.id,it.productId);lines.push({p,n,price});sub+=price*n}
    const total=money(sub*(1-d/100)),no=await nextNo(c,q.user.ph,"quotes"),z=(await c.query("INSERT INTO quotes(pharmacy_id,number,customer_id,user_id,subtotal,discount_pct,total,valid_until) VALUES($1,$2,$3,$4,$5,$6,$7,CURRENT_DATE+$8::int) RETURNING id",[q.user.ph,no,cu.id,q.user.id,money(sub),d,total,days])).rows[0];
    for(const l of lines)await c.query("INSERT INTO quote_items(quote_id,product_id,qty,price) VALUES($1,$2,$3,$4)",[z.id,l.p.id,l.n,l.price]);
    await audit(c,q,"QUOTE_CREATED","quote",{id:z.id,number:pad("DV-",no),customer:cu.name,total});return {id:z.id,ref:pad("DV-",no),total}}))}));
r.post("/quotes/:id/cancel",can("wholesale"),w(async(q,s)=>{const x=await pool.query("UPDATE quotes SET status='cancelled' WHERE id=$1 AND pharmacy_id=$2 AND status='open'",[q.params.id,q.user.ph]);if(!x.rowCount)throw err(409,"Seuls les devis ouverts peuvent être annulés");await audit(null,q,"QUOTE_CANCELLED","quote",{id:+q.params.id});s.json({ok:true})}));

// ---- factures de gros : le stock est prélevé FEFO à l'émission, avec contrôle du crédit client
async function createInvoice(c,q,o){const {ph,id,role}=q.user,cu=await getCustomer(c,ph,o.customerId,true);
  if(!Array.isArray(o.items)||!o.items.length)throw err(400,"Ajoutez au moins un produit");
  const d=discountOf(q,cu,o.discountPct),lines=[];let sub=0;
  for(const it of o.items){const n=+it.qty;if(!Number.isInteger(n)||n<1)throw err(400,"Quantité invalide");const {p,price}=await priceOf(c,ph,cu.id,it.productId);const pr=it.price!==undefined?+it.price:price;lines.push({p,n,price:pr});sub+=pr*n}
  const total=money(sub*(1-d/100)),paidNow=money(+o.paidNow||0),unpaid=money(total-paidNow),due=o.dueDays===undefined||o.dueDays===""?cu.payment_terms_days:+o.dueDays;
  if(!(paidNow>=0&&paidNow<=total))throw err(400,"Montant payé invalide");if(paidNow>0&&!PAYM.includes(o.paymentMethod))throw err(400,"Choisissez le mode de paiement de l'acompte");
  if(!Number.isInteger(due)||due<0||due>365)throw err(400,"Délai de paiement invalide");
  let overridden=null;
  if(unpaid>0){const b=await bal(c,cu.id),od=await overdue(c,cu.id),why=[];
    if(b+unpaid>+cu.credit_limit+0.005)why.push(+cu.credit_limit>0?`Le plafond de crédit (${money(cu.credit_limit)} $) serait dépassé : solde actuel ${money(b)} $, nouveau crédit ${unpaid} $`:"Ce client n'a pas de crédit autorisé : le paiement comptant est requis");
    if(od>0)why.push(`Le client a ${money(od)} $ de factures échues`);
    if(why.length){if(!(o.override&&has(role,"credit_override")))throw err(409,why.join(". ")+(has(role,"credit_override")?". Cochez « Autoriser malgré le blocage » pour passer outre.":". L'accord du pharmacien ou de l'administrateur est nécessaire."));overridden=why}}
  const no=await nextNo(c,ph,"invoices"),ref=pad("FA-",no),inv=(await c.query("INSERT INTO invoices(pharmacy_id,number,customer_id,user_id,quote_id,subtotal,discount_pct,total,due_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_DATE+$9::int) RETURNING id,created_at,due_date::text AS due_date",[ph,no,cu.id,id,o.quoteId||null,money(sub),d,total,due])).rows[0],items=[];
  for(const {p,n,price} of lines)for(const a of await fefo(c,ph,p.id,n,ref,id,"invoice")){await c.query("INSERT INTO invoice_items(invoice_id,product_id,lot_id,qty,price,cost) VALUES($1,$2,$3,$4,$5,$6)",[inv.id,p.id,a.lotId,a.qty,price,p.cost]);items.push({product:p.name,lot:a.lotNo,qty:a.qty,price})}
  if(paidNow>0){if(o.paymentMethod==="cash")await cashMove(c,q,"deposit",paidNow,"Encaissement client "+cu.name+" ("+ref+")");
    await c.query("INSERT INTO customer_payments(pharmacy_id,customer_id,invoice_id,amount,method,reference,user_id) VALUES($1,$2,$3,$4,$5,$6,$7)",[ph,cu.id,inv.id,paidNow,o.paymentMethod,o.reference||null,id]);await c.query("UPDATE invoices SET paid=$1 WHERE id=$2",[paidNow,inv.id])}
  await audit(c,q,"INVOICE_CREATED","invoice",{id:inv.id,ref,customer:cu.name,total,paid:paidNow,...(overridden?{override:overridden}:{})});
  return {id:inv.id,ref,total,paid:paidNow,dueDate:inv.due_date,items}}
r.post("/invoices",can("wholesale"),w(async(q,s)=>{const b=q.body;s.status(201).json(await tx(c=>createInvoice(c,q,{customerId:b.customerId,items:(b.items||[]).map(i=>({productId:i.productId,qty:i.qty})),discountPct:b.discountPct,dueDays:b.dueDays,paidNow:b.paidNow,paymentMethod:b.paymentMethod,reference:b.reference,override:!!b.override})))}));
r.post("/quotes/:id/invoice",can("wholesale"),w(async(q,s)=>{const b=q.body;s.status(201).json(await tx(async c=>{
  const z=(await c.query("SELECT * FROM quotes WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[q.params.id,q.user.ph])).rows[0];if(!z||z.status!=="open")throw err(409,"Ce devis n'est plus ouvert");
  if((await c.query("SELECT 1 FROM quotes WHERE id=$1 AND valid_until<CURRENT_DATE",[z.id])).rowCount)throw err(409,"Ce devis a expiré : créez-en un nouveau pour actualiser les prix");
  const items=(await c.query("SELECT product_id,qty,price FROM quote_items WHERE quote_id=$1 ORDER BY id",[z.id])).rows.map(i=>({productId:i.product_id,qty:i.qty,price:i.price}));
  const out=await createInvoice(c,q,{customerId:z.customer_id,items,discountPct:z.discount_pct,dueDays:b.dueDays,paidNow:b.paidNow,paymentMethod:b.paymentMethod,reference:b.reference,override:!!b.override,quoteId:z.id});
  await c.query("UPDATE quotes SET status='invoiced' WHERE id=$1",[z.id]);return out}))}));
r.get("/invoices",canAny("wholesale","receivables"),w(async(q,s)=>s.json((await pool.query("SELECT i.id,i.number,"+FA+" AS ref,i.status,i.total,i.paid,i.credited,i.due_date::text AS due_date,i.delivery_status,i.created_at,c.id AS customer_id,c.name AS customer,GREATEST(0,i.total-i.credited-i.paid) AS outstanding,(i.status='issued' AND i.due_date<CURRENT_DATE AND i.total-i.credited-i.paid>0) AS overdue FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.pharmacy_id=$1 AND ($2::int IS NULL OR i.customer_id=$2) ORDER BY i.id DESC LIMIT 100",[q.user.ph,q.query.customer?+q.query.customer:null])).rows)));
r.get("/invoices/:id",can("wholesale"),w(async(q,s)=>{const ph=q.user.ph,id=+q.params.id,i=(await pool.query("SELECT i.*,"+FA+" AS ref,i.due_date::text AS due_date,c.name AS customer,c.address AS customer_address,c.phone AS customer_phone,c.tax_id AS customer_tax_id,u.name AS seller FROM invoices i JOIN customers c ON c.id=i.customer_id JOIN users u ON u.id=i.user_id WHERE i.id=$1 AND i.pharmacy_id=$2",[id,ph])).rows[0];if(!i)throw err(404,"Facture inconnue");
  s.json({invoice:i,items:(await pool.query("SELECT ii.id,p.name AS product,p.form,l.lot_no,l.expiry::text AS expiry,ii.qty,ii.price,ii.returned FROM invoice_items ii JOIN products p ON p.id=ii.product_id JOIN lots l ON l.id=ii.lot_id WHERE ii.invoice_id=$1 ORDER BY ii.id",[id])).rows,
    payments:(await pool.query("SELECT amount,method,reference,created_at FROM customer_payments WHERE invoice_id=$1 ORDER BY id",[id])).rows,
    returns:(await pool.query("SELECT 'AV-'||lpad(id::text,5,'0') AS ref,total,reason,created_at FROM customer_returns WHERE invoice_id=$1 ORDER BY id",[id])).rows})}));
r.post("/invoices/:id/deliver",can("wholesale"),w(async(q,s)=>{if(!String(q.body.receivedBy||"").trim())throw err(400,"Saisissez le nom de la personne qui a reçu la marchandise");
  const x=await pool.query("UPDATE invoices SET delivery_status='delivered',delivered_at=now(),received_by=$1 WHERE id=$2 AND pharmacy_id=$3 AND status='issued' AND delivery_status='pending'",[String(q.body.receivedBy).trim(),q.params.id,q.user.ph]);
  if(!x.rowCount)throw err(409,"Cette facture ne peut plus être marquée comme livrée");await audit(null,q,"INVOICE_DELIVERED","invoice",{id:+q.params.id,receivedBy:q.body.receivedBy});s.json({ok:true})}));
// annulation seulement tant que rien n'est payé, retourné ni livré ; ensuite on passe par un retour (avoir)
r.post("/invoices/:id/cancel",can("invoice_cancel"),w(async(q,s)=>{if(!String(q.body.reason||"").trim())throw err(400,"Saisissez le motif de l'annulation");
  await tx(async c=>{const i=(await c.query("SELECT * FROM invoices WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[q.params.id,q.user.ph])).rows[0];
    if(!i||i.status!=="issued"||+i.paid>0||+i.credited>0||i.delivery_status!=="pending")throw err(409,"Cette facture ne peut plus être annulée : utilisez un retour (avoir) si la marchandise est livrée ou payée");
    for(const it of(await c.query("SELECT * FROM invoice_items WHERE invoice_id=$1",[i.id])).rows){await c.query("UPDATE lots SET qty=qty+$1 WHERE id=$2",[it.qty,it.lot_id]);await move(c,q.user.ph,it.product_id,it.lot_id,"invoice_cancel",it.qty,pad("FA-",i.number),q.user.id,q.body.reason)}
    await c.query("UPDATE invoices SET status='cancelled' WHERE id=$1",[i.id]);await audit(c,q,"INVOICE_CANCELLED","invoice",{id:i.id,ref:pad("FA-",i.number),reason:q.body.reason})});s.json({ok:true})}));

// ---- retours clients (avoirs) : la marchandise retournée va dans un lot de quarantaine distinct
r.post("/returns",can("returns"),w(async(q,s)=>{const {invoiceId,reason,items}=q.body,disp=q.body.disposition==="restock"?"restock":"quarantine";
  if(!String(reason||"").trim()||!Array.isArray(items)||!items.length)throw err(400,"Saisissez le motif et au moins une ligne à retourner");
  if(disp==="restock"&&!has(q.user.role,"lot_release"))throw err(403,"Seul le pharmacien peut remettre la marchandise retournée en stock vendable");
  s.status(201).json(await tx(async c=>{const inv=(await c.query("SELECT * FROM invoices WHERE id=$1 AND pharmacy_id=$2 AND status='issued' FOR UPDATE",[invoiceId,q.user.ph])).rows[0];if(!inv)throw err(404,"Facture inconnue");
    const rt=(await c.query("INSERT INTO customer_returns(pharmacy_id,invoice_id,customer_id,user_id,reason,disposition,total) VALUES($1,$2,$3,$4,$5,$6,0) RETURNING id",[q.user.ph,inv.id,inv.customer_id,q.user.id,String(reason).trim(),disp])).rows[0],ref=pad("AV-",rt.id);let total=0;
    for(const it of items){const n=+it.qty,l=(await c.query("SELECT ii.*,l.lot_no,l.expiry,l.status AS lot_status FROM invoice_items ii JOIN lots l ON l.id=ii.lot_id WHERE ii.id=$1 AND ii.invoice_id=$2 FOR UPDATE OF ii",[it.itemId,inv.id])).rows[0];
      if(!l||!Number.isInteger(n)||n<1||n>l.qty-l.returned)throw err(400,"Quantité de retour invalide");
      const amount=money(n*l.price*(1-inv.discount_pct/100));total+=amount;
      await c.query("UPDATE invoice_items SET returned=returned+$1 WHERE id=$2",[n,l.id]);await c.query("INSERT INTO customer_return_items(return_id,invoice_item_id,qty,amount) VALUES($1,$2,$3,$4)",[rt.id,l.id,n,amount]);
      let lotId=l.lot_id;if(disp==="restock"&&l.lot_status==="available")await c.query("UPDATE lots SET qty=qty+$1 WHERE id=$2",[n,l.lot_id]);
      else lotId=(await c.query("INSERT INTO lots(pharmacy_id,product_id,lot_no,expiry,qty,status) VALUES($1,$2,$3,$4,$5,'quarantine') RETURNING id",[q.user.ph,l.product_id,l.lot_no+"-RET"+rt.id,l.expiry,n])).rows[0].id;
      await move(c,q.user.ph,l.product_id,lotId,"customer_return",n,ref,q.user.id,reason)}
    total=money(total);if(+inv.credited+total>+inv.total+0.01)throw err(400,"L'avoir dépasse le montant de la facture");
    await c.query("UPDATE customer_returns SET total=$1 WHERE id=$2",[total,rt.id]);await c.query("UPDATE invoices SET credited=credited+$1 WHERE id=$2",[total,inv.id]);
    await audit(c,q,"RETURN_CUSTOMER","invoice",{id:inv.id,ref,invoice:pad("FA-",inv.number),total,disposition:disp,reason});return {id:rt.id,ref,total,disposition:disp}}))}));
r.get("/returns",canAny("returns","wholesale","receivables"),w(async(q,s)=>s.json((await pool.query("SELECT r.id,'AV-'||lpad(r.id::text,5,'0') AS ref,r.total,r.reason,r.disposition,r.created_at,c.name AS customer,'FA-'||lpad(i.number::text,5,'0') AS invoice,(SELECT json_agg(json_build_object('product',p.name,'qty',x.qty)) FROM customer_return_items x JOIN invoice_items ii ON ii.id=x.invoice_item_id JOIN products p ON p.id=ii.product_id WHERE x.return_id=r.id) AS items FROM customer_returns r JOIN customers c ON c.id=r.customer_id JOIN invoices i ON i.id=r.invoice_id WHERE r.pharmacy_id=$1 ORDER BY r.id DESC LIMIT 100",[q.user.ph])).rows)));
r.post("/supplier-returns",can("buy"),w(async(q,s)=>{const {supplierId,lotId,reason}=q.body,n=+q.body.qty,credit=+(q.body.creditAmount||0);
  if(!String(reason||"").trim()||!Number.isInteger(n)||n<1||!(credit>=0))throw err(400,"Saisissez le lot, la quantité, le motif et l'avoir attendu");
  s.status(201).json(await tx(async c=>{if(!(await c.query("SELECT 1 FROM suppliers WHERE id=$1 AND pharmacy_id=$2",[supplierId,q.user.ph])).rowCount)throw err(404,"Fournisseur inconnu");
    const l=(await c.query("SELECT * FROM lots WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[lotId,q.user.ph])).rows[0];if(!l||l.qty<n)throw err(400,"Lot inconnu ou quantité insuffisante");
    await c.query("UPDATE lots SET qty=qty-$1 WHERE id=$2",[n,l.id]);const x=(await c.query("INSERT INTO supplier_returns(pharmacy_id,supplier_id,product_id,lot_id,qty,credit_amount,reason,user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",[q.user.ph,supplierId,l.product_id,l.id,n,money(credit),String(reason).trim(),q.user.id])).rows[0];
    await move(c,q.user.ph,l.product_id,l.id,"supplier_return",-n,"RF-"+x.id,q.user.id,reason);await audit(c,q,"RETURN_SUPPLIER","lot",{id:x.id,lot:l.lot_no,qty:n,credit:money(credit),reason});return x}))}));
r.get("/supplier-returns",can("buy"),w(async(q,s)=>s.json((await pool.query("SELECT r.id,r.qty,r.credit_amount,r.reason,r.created_at,s.name AS supplier,p.name AS product,l.lot_no FROM supplier_returns r JOIN suppliers s ON s.id=r.supplier_id JOIN products p ON p.id=r.product_id JOIN lots l ON l.id=r.lot_id WHERE r.pharmacy_id=$1 ORDER BY r.id DESC LIMIT 100",[q.user.ph])).rows)));

// ---- statut d'un lot : quarantaine, blocage, rappel, destruction
r.post("/lots/:id/status",can("lot_release"),w(async(q,s)=>{const {status,reason}=q.body;if(!LOTST.includes(status)||!String(reason||"").trim())throw err(400,"Choisissez un statut et saisissez un motif");
  await tx(async c=>{const l=(await c.query("SELECT * FROM lots WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[q.params.id,q.user.ph])).rows[0];if(!l)throw err(404,"Lot inconnu");if(l.status==="destroyed")throw err(409,"Ce lot a déjà été détruit");
    if(status==="destroyed"&&l.qty>0){await c.query("UPDATE lots SET qty=0 WHERE id=$1",[l.id]);await move(c,q.user.ph,l.product_id,l.id,"destruction",-l.qty,null,q.user.id,reason)}
    await c.query("UPDATE lots SET status=$1 WHERE id=$2",[status,l.id]);await audit(c,q,"LOT_STATUS","lot",{lot:l.lot_no,old:l.status,new:status,qty:l.qty,reason})});s.json({ok:true})}));

// ---- factures fournisseurs et dettes
const SINV="SELECT i.id,i.invoice_no,i.invoice_date::text AS invoice_date,i.due_date::text AS due_date,i.total,i.paid,i.total-i.paid AS outstanding,(i.total>i.paid AND i.due_date<CURRENT_DATE) AS overdue,s.id AS supplier_id,s.name AS supplier,i.po_id FROM supplier_invoices i JOIN suppliers s ON s.id=i.supplier_id WHERE i.pharmacy_id=$1";
r.get("/supplier-invoices",can("payables"),w(async(q,s)=>s.json((await pool.query(SINV+" ORDER BY (i.total>i.paid) DESC,i.due_date,i.id DESC LIMIT 200",[q.user.ph])).rows)));
r.post("/supplier-invoices",can("payables"),w(async(q,s)=>{const b=q.body,total=money(+b.total),d1=date(b.invoiceDate),d2=date(b.dueDate);
  if(!b.supplierId||!String(b.invoiceNo||"").trim()||!(total>0)||!d1||!d2)throw err(400,"Saisissez le fournisseur, le numéro de facture, le montant et les dates");
  if(!(await pool.query("SELECT 1 FROM suppliers WHERE id=$1 AND pharmacy_id=$2",[b.supplierId,q.user.ph])).rowCount)throw err(404,"Fournisseur inconnu");
  if(b.poId&&!(await pool.query("SELECT 1 FROM purchase_orders WHERE id=$1 AND pharmacy_id=$2 AND supplier_id=$3",[b.poId,q.user.ph,b.supplierId])).rowCount)throw err(404,"Commande inconnue pour ce fournisseur");
  const x=(await pool.query("INSERT INTO supplier_invoices(pharmacy_id,supplier_id,po_id,invoice_no,invoice_date,due_date,total,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",[q.user.ph,b.supplierId,b.poId||null,String(b.invoiceNo).trim(),d1,d2,total,q.user.id])).rows[0];
  await audit(null,q,"SUPPLIER_INVOICE","supplier_invoice",{id:x.id,invoiceNo:b.invoiceNo,total});s.status(201).json(x)}));
r.post("/supplier-invoices/:id/pay",can("payables_pay"),w(async(q,s)=>{const amount=money(+q.body.amount),{method,reference}=q.body;if(!(amount>0)||!SUPM.includes(method))throw err(400,"Saisissez un montant et un mode de paiement valides");
  await tx(async c=>{const i=(await c.query("SELECT * FROM supplier_invoices WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE",[q.params.id,q.user.ph])).rows[0];if(!i)throw err(404,"Facture inconnue");
    if(amount>money(i.total-i.paid)+0.005)throw err(400,"Le montant dépasse le reste à payer ("+money(i.total-i.paid)+" $)");
    if(method==="cash")await cashMove(c,q,"payout",amount,"Paiement fournisseur, facture "+i.invoice_no);
    await c.query("INSERT INTO supplier_payments(pharmacy_id,supplier_id,invoice_id,amount,method,reference,user_id) VALUES($1,$2,$3,$4,$5,$6,$7)",[q.user.ph,i.supplier_id,i.id,amount,method,reference||null,q.user.id]);
    await c.query("UPDATE supplier_invoices SET paid=paid+$1 WHERE id=$2",[amount,i.id]);await audit(c,q,"SUPPLIER_PAYMENT","supplier_invoice",{id:i.id,invoiceNo:i.invoice_no,amount,method})});s.json({ok:true})}));
r.get("/reports/payables",can("payables"),w(async(q,s)=>{const rows=(await pool.query("SELECT s.id,s.name,COALESCE((SELECT sum(total) FROM supplier_invoices WHERE supplier_id=s.id),0) AS invoiced,COALESCE((SELECT sum(paid) FROM supplier_invoices WHERE supplier_id=s.id),0) AS paid,COALESCE((SELECT sum(credit_amount) FROM supplier_returns WHERE supplier_id=s.id),0) AS credits,COALESCE((SELECT sum(total-paid) FROM supplier_invoices WHERE supplier_id=s.id AND total>paid AND due_date<CURRENT_DATE),0) AS overdue FROM suppliers s WHERE s.pharmacy_id=$1 ORDER BY s.name",[q.user.ph])).rows.map(x=>({...x,balance:money(x.invoiced-x.paid-x.credits)})).filter(x=>x.invoiced>0||x.credits>0);
  s.json({suppliers:rows,total:money(rows.reduce((a,x)=>a+x.balance,0))})}));

// ---- dépenses et résultat
r.get("/expenses",can("expenses"),w(async(q,s)=>s.json((await pool.query("SELECT e.id,e.category,e.amount,e.note,e.spent_on::text AS spent_on,u.name AS user FROM expenses e JOIN users u ON u.id=e.user_id WHERE e.pharmacy_id=$1 AND e.spent_on>=COALESCE($2::date,date_trunc('month',CURRENT_DATE)::date) AND e.spent_on<=COALESCE($3::date,CURRENT_DATE) ORDER BY e.spent_on DESC,e.id DESC",[q.user.ph,date(q.query.from),date(q.query.to)])).rows)));
r.post("/expenses",can("expenses"),w(async(q,s)=>{const b=q.body,amount=money(+b.amount);if(!String(b.category||"").trim()||!(amount>0))throw err(400,"Saisissez une catégorie et un montant");
  const x=(await pool.query("INSERT INTO expenses(pharmacy_id,category,amount,note,spent_on,user_id) VALUES($1,$2,$3,$4,COALESCE($5::date,CURRENT_DATE),$6) RETURNING id",[q.user.ph,String(b.category).trim(),amount,b.note||null,date(b.date),q.user.id])).rows[0];
  await audit(null,q,"EXPENSE","expense",{id:x.id,category:b.category,amount});s.status(201).json(x)}));
r.get("/reports/pnl",can("margin"),w(async(q,s)=>{const a=[q.user.ph,date(q.query.from),date(q.query.to)],R="COALESCE($2::date,date_trunc('month',CURRENT_DATE)::date)",T="(COALESCE($3::date,CURRENT_DATE)+1)",
  one=async sql=>+(await pool.query(sql,a)).rows[0].v;
  const retail=await one(`SELECT COALESCE(sum(total),0) v FROM sales WHERE pharmacy_id=$1 AND created_at>=${R} AND created_at<${T}`),
    retailCost=await one(`SELECT COALESCE(sum(si.qty*si.cost),0) v FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.pharmacy_id=$1 AND s.created_at>=${R} AND s.created_at<${T}`),
    whole=await one(`SELECT COALESCE(sum(total),0) v FROM invoices WHERE pharmacy_id=$1 AND status='issued' AND created_at>=${R} AND created_at<${T}`),
    wholeCost=await one(`SELECT COALESCE(sum(ii.qty*ii.cost),0) v FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE i.pharmacy_id=$1 AND i.status='issued' AND i.created_at>=${R} AND i.created_at<${T}`),
    credits=await one(`SELECT COALESCE(sum(total),0) v FROM customer_returns WHERE pharmacy_id=$1 AND created_at>=${R} AND created_at<${T}`),
    creditCost=await one(`SELECT COALESCE(sum(x.qty*ii.cost),0) v FROM customer_return_items x JOIN invoice_items ii ON ii.id=x.invoice_item_id JOIN customer_returns r ON r.id=x.return_id WHERE r.pharmacy_id=$1 AND r.created_at>=${R} AND r.created_at<${T}`),
    losses=await one(`SELECT COALESCE(sum(abs(m.qty)*p.cost),0) v FROM stock_movements m JOIN products p ON p.id=m.product_id WHERE m.pharmacy_id=$1 AND m.created_at>=${R} AND m.created_at<${T} AND (m.type='destruction' OR (m.type='adjustment' AND m.qty<0))`),
    expenses=await one(`SELECT COALESCE(sum(amount),0) v FROM expenses WHERE pharmacy_id=$1 AND spent_on>=${R} AND spent_on<=COALESCE($3::date,CURRENT_DATE)`);
  const revenue=money(retail+whole-credits),cogs=money(retailCost+wholeCost-creditCost),gross=money(revenue-cogs);
  s.json({retail:money(retail),wholesale:money(whole),credits:money(credits),revenue,cogs,grossProfit:gross,losses:money(losses),expenses:money(expenses),netProfit:money(gross-losses-expenses)})}));

// ---- péremptions, rappels, créances, valorisation, alertes
r.get("/reports/expiry",can("reports"),w(async(q,s)=>{const days=Math.min(Math.max(parseInt(q.query.days)||90,1),730),m=has(q.user.role,"margin");
  s.json((await pool.query("SELECT l.id,p.name AS product,l.lot_no,l.expiry::text AS expiry,(l.expiry-CURRENT_DATE)::int AS days_left,l.qty,l.status,p.cost FROM lots l JOIN products p ON p.id=l.product_id WHERE l.pharmacy_id=$1 AND l.qty>0 AND l.status<>'destroyed' AND l.expiry<=CURRENT_DATE+$2::int ORDER BY l.expiry,p.name",[q.user.ph,days])).rows.map(x=>m?{...x,value:money(x.qty*x.cost)}:{...x,cost:undefined}))}));
// rappel : pour un numéro de lot, qui l'a livré, à qui il a été vendu, ce qu'il en reste
r.get("/reports/recall",can("reports"),w(async(q,s)=>{const lotNo=String(q.query.lotNo||"").trim(),lotId=q.query.lotId?+q.query.lotId:null;if(!lotNo&&!lotId)throw err(400,"Saisissez un numéro de lot");
  const lots=(await pool.query("SELECT l.id,l.lot_no,l.expiry::text AS expiry,l.qty,l.status,p.id AS product_id,p.name AS product FROM lots l JOIN products p ON p.id=l.product_id WHERE l.pharmacy_id=$1 AND ($2::int IS NULL OR l.id=$2) AND ($3::text='' OR lower(l.lot_no)=lower($3)) ORDER BY p.name,l.id",[q.user.ph,lotId,lotNo])).rows,out=[];
  for(const l of lots)out.push({lot:l,
    received:(await pool.query("SELECT m.created_at,m.qty,m.ref,s.name AS supplier FROM stock_movements m LEFT JOIN purchase_orders o ON 'PO-'||o.id=m.ref AND o.pharmacy_id=m.pharmacy_id LEFT JOIN suppliers s ON s.id=o.supplier_id WHERE m.lot_id=$1 AND m.type='receipt' ORDER BY m.id",[l.id])).rows,
    customers:(await pool.query("SELECT c.id AS customer_id,c.name AS customer,c.phone,'FA-'||lpad(i.number::text,5,'0') AS invoice,i.created_at,i.delivery_status,ii.qty,ii.returned FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id JOIN customers c ON c.id=i.customer_id WHERE ii.lot_id=$1 AND i.status='issued' ORDER BY i.created_at",[l.id])).rows,
    retail:(await pool.query("SELECT COALESCE(sum(si.qty),0)::int AS qty,count(DISTINCT si.sale_id)::int AS sales,min(s.created_at) AS first,max(s.created_at) AS last FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE si.lot_id=$1",[l.id])).rows[0]});
  s.json(out)}));
r.get("/reports/receivables",canAny("receivables","reports"),w(async(q,s)=>{const rows=(await pool.query("SELECT c.id,c.name,c.phone,sum(o) AS total,COALESCE(sum(o) FILTER(WHERE due_date>=CURRENT_DATE),0) AS cur,COALESCE(sum(o) FILTER(WHERE CURRENT_DATE-due_date BETWEEN 1 AND 30),0) AS d30,COALESCE(sum(o) FILTER(WHERE CURRENT_DATE-due_date BETWEEN 31 AND 60),0) AS d60,COALESCE(sum(o) FILTER(WHERE CURRENT_DATE-due_date BETWEEN 61 AND 90),0) AS d90,COALESCE(sum(o) FILTER(WHERE CURRENT_DATE-due_date>90),0) AS d90p FROM customers c JOIN(SELECT customer_id,due_date,GREATEST(0,total-credited-paid) AS o FROM invoices WHERE pharmacy_id=$1 AND status='issued') i ON i.customer_id=c.id GROUP BY c.id HAVING sum(o)>0 ORDER BY sum(o) DESC",[q.user.ph])).rows;
  const t=k=>money(rows.reduce((a,x)=>a+x[k],0));s.json({customers:rows,totals:{total:t("total"),cur:t("cur"),d30:t("d30"),d60:t("d60"),d90:t("d90"),d90p:t("d90p")}})}));
r.get("/reports/valuation",can("margin"),w(async(q,s)=>{const rows=(await pool.query("SELECT p.id,p.name,p.cost,p.price,COALESCE(sum(l.qty) FILTER(WHERE l.status='available' AND l.expiry>=CURRENT_DATE),0)::int AS qty,COALESCE(sum(l.qty) FILTER(WHERE l.status IN('quarantine','blocked','recalled')),0)::int AS held,COALESCE(sum(l.qty) FILTER(WHERE l.status='available' AND l.expiry<CURRENT_DATE),0)::int AS expired FROM products p LEFT JOIN lots l ON l.product_id=p.id WHERE p.pharmacy_id=$1 AND p.active GROUP BY p.id ORDER BY p.name",[q.user.ph])).rows.map(x=>({...x,cost_value:money(x.qty*x.cost),retail_value:money(x.qty*x.price),loss_risk:money((x.held+x.expired)*x.cost)}));
  s.json({products:rows,costValue:money(rows.reduce((a,x)=>a+x.cost_value,0)),retailValue:money(rows.reduce((a,x)=>a+x.retail_value,0)),atRisk:money(rows.reduce((a,x)=>a+x.loss_risk,0))})}));
// alertes du tableau de bord : créances échues, dettes à régler, lots périmés encore en stock
r.get("/dashboard/depot",can("dashboard"),w(async(q,s)=>{const ph=q.user.ph,one=async(sql,a)=>(await pool.query(sql,a||[ph])).rows,m=has(q.user.role,"margin"),out={};
  const [ex]=await one("SELECT count(*)::int AS n,COALESCE(sum(l.qty*p.cost),0) AS value FROM lots l JOIN products p ON p.id=l.product_id WHERE l.pharmacy_id=$1 AND l.qty>0 AND l.status<>'destroyed' AND l.expiry<CURRENT_DATE");out.expiredLots={n:ex.n,value:m?ex.value:null};
  if(has(q.user.role,"receivables")||has(q.user.role,"wholesale")){const [t]=await one("SELECT COALESCE(sum(GREATEST(0,total-credited-paid)),0) AS due,COALESCE(sum(GREATEST(0,total-credited-paid)) FILTER(WHERE due_date<CURRENT_DATE),0) AS od FROM invoices WHERE pharmacy_id=$1 AND status='issued'");
    out.receivables={due:t.due,overdue:t.od,top:await one("SELECT c.name,sum(GREATEST(0,i.total-i.credited-i.paid)) AS amount,max(CURRENT_DATE-i.due_date)::int AS days FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.pharmacy_id=$1 AND i.status='issued' AND i.due_date<CURRENT_DATE AND i.total-i.credited-i.paid>0 GROUP BY c.id ORDER BY 2 DESC LIMIT 5")}}
  if(has(q.user.role,"payables")){const [t]=await one("SELECT COALESCE(sum(total-paid),0) AS due,COALESCE(sum(total-paid) FILTER(WHERE due_date<CURRENT_DATE),0) AS od FROM supplier_invoices WHERE pharmacy_id=$1 AND total>paid");
    out.payables={due:t.due,overdue:t.od,soon:await one("SELECT s.name AS supplier,i.invoice_no,i.total-i.paid AS amount,i.due_date::text AS due_date FROM supplier_invoices i JOIN suppliers s ON s.id=i.supplier_id WHERE i.pharmacy_id=$1 AND i.total>i.paid AND i.due_date<=CURRENT_DATE+7 ORDER BY i.due_date LIMIT 5")}}
  s.json(out)}));
module.exports=r;

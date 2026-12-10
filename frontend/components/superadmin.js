"use client";
import {useState} from "react";
import {api,money,fmtFc,fcAt,PAY,ROLE,ACT,tr,shrinkLogo} from "../lib/api";
import {useLoad,useAct,Msg,bind,Tbl,det,dt} from "./ui";import {Icon} from "./Icons";import {Account} from "./account";import {Activity} from "./activity";import {Doc} from "./depot";

export const SA_NAV=[{k:"sa_ph",i:"store",t:"Pharmacies",roles:["superadmin"]},{k:"sa_sales",i:"swap",t:"Transactions",roles:["superadmin"]},{k:"sa_audit",i:"shield",t:"Audit global",roles:["superadmin"]},{k:"sa_conf",i:"sliders",t:"Configuration",roles:["superadmin"]}];

// Chaque pharmacie a son propre taux : les totaux en FC sont la somme des montants convertis pharmacie par pharmacie.
const sum=(rows,k)=>rows.reduce((s,r)=>s+(+r[k]||0),0);
const sumFc=(rows,k)=>rows.reduce((s,r)=>s+(+r[k]||0)*(+r.rate>0?+r.rate:2350),0);
const Kpi=({label,main,sub})=><div className="k"><b>{main}</b>{sub&&<div className="mu">{sub}</div>}<span>{label}</span></div>;
const KpiSum=({label,rows,k})=><Kpi label={label} main={money(sum(rows,k))} sub={fmtFc(sumFc(rows,k))}/>;
const KpiAt=({label,n,rate})=><Kpi label={label} main={money(n)} sub={fcAt(n,rate)}/>;
const Badge=({on})=><span className={"badge "+(on?"on":"off")}>{on?"Active":"Suspendue"}</span>;
const Two=({v,rate})=>v==null?"—":<>{money(v)}<div className="mu">{fcAt(v,rate)}</div></>;
const net=p=>(+p.cash_now||0)+(+p.receivables||0)-(+p.payables||0);
const Dash=v=>v||"—";
const Logo=({src,name,size=44})=>src?<img className="logo" src={src} alt="" style={{width:size,height:size}}/>:<span className="logo" style={{width:size,height:size,display:"inline-flex",alignItems:"center",justifyContent:"center",fontWeight:700,color:"var(--mu)"}}>{(name||"?").trim().charAt(0).toUpperCase()}</span>;
const Info=({k,v})=><div className="row"><span className="mu">{k}</span><span style={{textAlign:"right"}}>{v}</span></div>;
const days=s=>s?dt(s):"Aucune";

function Detail({id,back,enter,me}){
  const[d,load]=useLoad("/admin/pharmacies/"+id),[m,act]=useAct(),[rate,setRate]=useState(null),[ed,setEd]=useState(null),[eu,setEu]=useState(null),[au,setAu]=useState(null),[iv,setIv]=useState(null);
  if(!d)return <><button className="btn g sm" onClick={back}>← Retour</button><p>Chargement…</p></>;
  const p=d.pharmacy,R=p.rate,rt=rate??p.rate;
  const toggle=()=>{if(p.active&&!window.confirm(`Suspendre « ${p.name} » ? Ses utilisateurs ne pourront plus se connecter.`))return;
    act(async()=>{await api("/admin/pharmacies/"+id,{method:"PATCH",body:{active:!p.active}});load()},p.active?"Pharmacie suspendue":"Pharmacie réactivée")};
  const toggleUser=u=>act(async()=>{await api("/admin/users/"+u.id,{method:"PATCH",body:{active:!u.active}});load()},u.active?"Utilisateur désactivé":"Utilisateur activé");
  const openInv=async i=>{try{setIv({loading:true,id:i});setIv({id:i,d:await api("/invoices/"+i,{headers:{"X-Pharmacy":String(id)}})});setTimeout(()=>document.getElementById("inv-view")?.scrollIntoView({behavior:"smooth"}),50)}catch(e){setIv(null);window.alert(e.message)}};
  const roles=Object.keys(ROLE).filter(r=>r!=="superadmin"),count=d.users.reduce((a,u)=>{a[u.role]=(a[u.role]||0)+1;return a},{});
  const pw=u=>{const x=window.prompt(`Nouveau mot de passe pour ${u.name} (8 caractères minimum)`);if(x)act(async()=>{await api(`/admin/users/${u.id}/password`,{body:{password:x}})},"Mot de passe réinitialisé")};
  return <>
    <div className="bar"><div className="f"><button className="btn g sm" onClick={back}>← Retour</button><h2>{p.name}</h2><Badge on={p.active}/></div>
      <span className="f" style={{margin:0}}><button className="btn sm" onClick={()=>enter(id)}><Icon n="store" size={15}/> Ouvrir la pharmacie</button><button className={"btn sm"+(p.active?" g":"")} onClick={toggle}>{p.active?"Suspendre la pharmacie":"Réactiver la pharmacie"}</button></span></div>
    <p className="mu" style={{marginTop:-8}}>{p.address} · créée le {new Date(p.created_at).toLocaleDateString("fr-FR")} · dernière vente : {days(p.last_sale)}</p>
    <p className="mu">« Ouvrir la pharmacie » vous donne tous les écrans et tous les droits de son administrateur (ventes, stock, factures, personnel, paramètres). Vos actions sont enregistrées à votre nom.</p>
    <Msg m={m}/>
    <div className="card"><div className="bar" style={{marginBottom:8}}><h3 style={{margin:0}}>Informations de la pharmacie</h3>
        {!ed&&<button className="btn g sm" onClick={()=>setEd({name:p.name,address:p.address,city:p.city||"",phone:p.phone||"",contact_email:p.contact_email||"",tax_id:p.tax_id||""})}>Modifier</button>}</div>
      {ed?<>
        <div className="f"><input placeholder="Nom" {...bind(ed,setEd,"name")}/><input placeholder="Adresse" {...bind(ed,setEd,"address")}/><input placeholder="Ville" {...bind(ed,setEd,"city")}/></div>
        <div className="f"><input placeholder="Téléphone" {...bind(ed,setEd,"phone")}/><input type="email" placeholder="E-mail de la pharmacie" {...bind(ed,setEd,"contact_email")}/><input placeholder="N° d'identification (RCCM / impôt)" {...bind(ed,setEd,"tax_id")}/></div>
        <div className="f"><label className="mu">Logo : <input type="file" accept="image/png,image/jpeg" onChange={e=>e.target.files[0]&&shrinkLogo(e.target.files[0],l=>setEd({...ed,logo:l}))}/></label>
          {ed.logo&&<Logo src={ed.logo} name={ed.name} size={36}/>}
          {p.logo&&ed.logo===undefined&&<button className="btn g sm" onClick={()=>setEd({...ed,logo:""})}>Retirer le logo</button>}</div>
        <div className="f"><button className="btn" onClick={()=>act(async()=>{await api("/admin/pharmacies/"+id,{method:"PATCH",body:ed});setEd(null);load()},"Informations enregistrées")}>Enregistrer</button><button className="btn g" onClick={()=>setEd(null)}>Annuler</button></div></>
      :<div className="two" style={{gridTemplateColumns:"auto 1fr 1fr",gap:24,alignItems:"start"}}>
        <Logo src={p.logo} name={p.name} size={72}/>
        <div><Info k="Nom" v={p.name}/><Info k="Adresse" v={p.address}/><Info k="Ville" v={Dash(p.city)}/><Info k="Téléphone" v={Dash(p.phone)}/><Info k="E-mail de la pharmacie" v={Dash(p.contact_email)}/><Info k="N° d'identification" v={Dash(p.tax_id)}/></div>
        <div><Info k="Administrateur" v={p.admin_name?<>{p.admin_name}<div className="mu">{p.admin_email}</div></>:"—"}/><Info k="Taux de change" v={"1 $ = "+p.rate+" FC"}/><Info k="Statut" v={<Badge on={p.active}/>}/><Info k="Créée le" v={new Date(p.created_at).toLocaleDateString("fr-FR")}/><Info k="Utilisateurs actifs" v={p.users}/><Info k="Identifiant" v={"#"+p.id}/></div></div>}</div>
    <div className="kpis">
      <KpiAt label={`Ventes du jour (${p.count_today} vente${p.count_today>1?"s":""})`} n={p.sales_today} rate={R}/>
      <KpiAt label={`Ventes totales (${p.sales_count})`} n={p.sales_total} rate={R}/>
      <KpiAt label="Marge brute totale" n={p.profit_total} rate={R}/>
      <KpiAt label="Valeur du stock (coût)" n={p.stock_value} rate={R}/>
      <Kpi label="Produits actifs" main={p.products}/><Kpi label="Utilisateurs actifs" main={p.users}/></div>
    <div className="card"><h3>Solde</h3>
      <div className="kpis">
        <KpiAt label="Espèces en caisse (sessions ouvertes)" n={p.cash_now} rate={R}/>
        <KpiAt label={`Créances clients (dont en retard : ${money(p.receivables_overdue)})`} n={p.receivables} rate={R}/>
        <KpiAt label="Dettes fournisseurs" n={p.payables} rate={R}/>
        <KpiAt label="Solde net (caisse + créances − dettes)" n={net(p)} rate={R}/>
        <KpiAt label="Ventes en gros (factures)" n={p.wholesale_total} rate={R}/>
        <KpiAt label="Dépenses totales" n={p.expenses_total} rate={R}/></div></div>
    <div className="card"><h3>Taux de change</h3><div className="f"><label>1 $ = <input type="number" min="1" step="any" style={{width:110}} value={rt} onChange={e=>setRate(e.target.value)}/> FC</label>
      <button className="btn" onClick={()=>act(async()=>{await api("/admin/pharmacies/"+id,{method:"PATCH",body:{rate:+rt}});setRate(null);load()},"Taux enregistré")}>Enregistrer</button></div></div>
    <div className="card"><div className="sec-h"><span className="kt-ic t-violet"><Icon n="users" size={20}/></span><div><h3>Personnel et rôles</h3><p className="mu">{d.users.length} compte{d.users.length>1?"s":""} : {Object.entries(count).map(([r,n])=>n+" "+tr(ROLE,r).toLowerCase()).join(" · ")}</p></div></div>
      <Tbl head={["Nom","E-mail","Rôle","Statut","Actions"]} rows={d.users.map(u=>[u.name,u.email,tr(ROLE,u.role),u.active?"Actif":"Désactivé",
      <span className="f" style={{margin:0}}><button className="btn g sm" onClick={()=>{setEu({id:u.id,name:u.name,email:u.email,role:u.role});setAu(null)}}>Modifier</button><button className="btn g sm" onClick={()=>{setAu(u);setEu(null)}}>Activité</button><button className="btn g sm" onClick={()=>toggleUser(u)}>{u.active?"Désactiver":"Activer"}</button><button className="btn g sm" onClick={()=>pw(u)}>Nouveau mot de passe</button></span>])}/>
      {eu&&<div className="edit-card"><b>Modifier le compte</b><div className="f"><input placeholder="Nom complet" {...bind(eu,setEu,"name")}/><input type="email" placeholder="E-mail de connexion" {...bind(eu,setEu,"email")}/><select {...bind(eu,setEu,"role")}>{roles.map(r=><option key={r} value={r}>{tr(ROLE,r)}</option>)}</select>
        <button className="btn" onClick={()=>act(async()=>{await api("/admin/users/"+eu.id,{method:"PATCH",body:{name:eu.name,email:eu.email,role:eu.role}});setEu(null);load()},"Compte modifié")}>Enregistrer</button><button className="btn g" onClick={()=>setEu(null)}>Annuler</button></div></div>}
      {au&&<div className="edit-card wide"><div className="bar"><b>Activité de {au.name} ({tr(ROLE,au.role)})</b><button className="btn g sm" onClick={()=>setAu(null)}>Fermer</button></div><Activity key={au.id} me={{user:{name:au.name,role:au.role},pharmacy:p}} can={()=>true} uid={au.id} ph={id}/></div>}</div>
    <div className="card"><h3>Dernières ventes</h3>{d.sales.length?<Tbl head={["Facture","Date","Caissier","Paiement","Remise","Total"]} rows={d.sales.map(x=>["S-"+x.id,dt(x.created_at),x.cashier,tr(PAY,x.payment_method),+x.discount_pct?x.discount_pct+" %":"—",<Two v={x.total} rate={R}/>])}/>:<p className="mu">Aucune vente.</p>}</div>
    <div className="card"><h3>Ventes par mode de paiement</h3>{d.by_method.length?<Tbl head={["Mode","Ventes","Total"]} rows={d.by_method.map(x=>[tr(PAY,x.payment_method),x.n,<Two v={x.total} rate={R}/>])}/>:<p className="mu">Aucune vente.</p>}</div>
    <div className="card"><h3>Clients et soldes (vente en gros)</h3>{d.customers.length?<Tbl head={["Client","Type","Limite de crédit","Solde dû","Dont en retard"]} rows={d.customers.map(c=>[c.name,c.type,<Two v={c.credit_limit} rate={R}/>,<Two v={c.balance} rate={R}/>,+c.overdue?<Two v={c.overdue} rate={R}/>:"—"])}/>:<p className="mu">Aucun client.</p>}</div>
    <div className="card"><h3>Dernières factures de gros</h3>{d.invoices.length?<Tbl head={["N°","Date","Client","Statut","Échéance","Total","Payé","Reste",""]} rows={d.invoices.map(i=>["F-"+i.number,dt(i.created_at),i.customer,i.status==="cancelled"?"Annulée":"Émise",i.due_date,<Two v={i.total} rate={R}/>,<Two v={i.paid} rate={R}/>,i.status==="cancelled"?"—":<Two v={Math.max(0,i.total-i.credited-i.paid)} rate={R}/>,<button className="btn g sm" onClick={()=>openInv(i.id)}>Voir</button>])}/>:<p className="mu">Aucune facture.</p>}
      {iv&&<div id="inv-view" className="edit-card wide"><div className="bar"><b>Facture complète</b><button className="btn g sm" onClick={()=>setIv(null)}>Fermer</button></div>{iv.d?<Doc d={iv.d} me={{pharmacy:p}} mode="invoice"/>:<p className="mu">Chargement…</p>}</div>}</div>
    <div className="card"><h3>Dettes fournisseurs à payer</h3>{d.supplier_debts.length?<Tbl head={["Fournisseur","Facture","Échéance","Total","Payé","Reste à payer"]} rows={d.supplier_debts.map(x=>[x.supplier,x.invoice_no,<>{x.due_date}{x.overdue&&<div className="mu">En retard</div>}</>,<Two v={x.total} rate={R}/>,<Two v={x.paid} rate={R}/>,<Two v={x.outstanding} rate={R}/>])}/>:<p className="mu">Aucune dette fournisseur.</p>}</div>
    <div className="card"><h3>Dépenses récentes</h3>{d.expenses.length?<Tbl head={["Date","Catégorie","Note","Saisi par","Montant"]} rows={d.expenses.map(x=>[x.spent_on,x.category,x.note||"—",x.user,<Two v={x.amount} rate={R}/>])}/>:<p className="mu">Aucune dépense.</p>}</div>
    <div className="two"><div className="card"><h3>À réapprovisionner</h3>{d.low.map(x=><div className="row" key={x.name}><span>{x.name}</span><span>{x.stock} restant(s), min {x.min_stock}</span></div>)}{!d.low.length&&<p className="mu">Tous les produits sont au-dessus de leur minimum.</p>}</div>
      <div className="card"><h3>Suivi des péremptions</h3>{d.expiring.map(l=><div className="row" key={l.lot_no+l.name}><span>{l.name} <span className="mu">lot {l.lot_no}, {l.qty} unités</span></span><b>{l.days_left<0?"Expiré":l.days_left+" jours"}</b></div>)}{!d.expiring.length&&<p className="mu">Aucun lot n'expire dans les 30 jours.</p>}</div></div>
    <div className="card"><h3>Sessions de caisse</h3>{d.sessions.length?<Tbl head={["Ouverture","Caissier","Statut","Fonds initial","Attendu","Compté"]} rows={d.sessions.map(c=>[dt(c.opened_at),c.cashier,c.closed_at?"Clôturée":"Ouverte",<Two v={c.opening_float} rate={R}/>,<Two v={c.expected} rate={R}/>,<Two v={c.counted} rate={R}/>])}/>:<p className="mu">Aucune session.</p>}</div>
    <div className="card"><h3>Journal d'audit récent</h3><Tbl head={["Heure","Utilisateur","Action","Détail"]} rows={d.audit.map(x=>[dt(x.created_at),x.user||"—",tr(ACT,x.action),det(x.action,x.detail,R)])}/></div></>}

const Tile=({i,tone,label,main,sub})=><div className={"kt t-"+tone}><span className="kt-ic"><Icon n={i} size={22}/></span><div><b>{main}</b>{sub&&<small>{sub}</small>}<span>{label}</span></div></div>;
const TileSum=({i,tone,label,rows,k})=><Tile i={i} tone={tone} label={label} main={money(sum(rows,k))} sub={fmtFc(sumFc(rows,k))}/>;
const HeroArt=()=><svg className="hero-art" viewBox="0 0 320 180" aria-hidden="true" focusable="false"><circle cx="250" cy="80" r="86" fill="#fff" opacity=".08"/><circle cx="290" cy="150" r="46" fill="#fff" opacity=".07"/>
  <g transform="translate(210 40) rotate(-28)"><rect x="-48" y="-18" width="49" height="36" rx="18" fill="#fff"/><rect x="-1" y="-18" width="49" height="36" rx="18" fill="var(--ac)"/><rect x="-40" y="-11" width="34" height="5" rx="2.5" fill="#000" opacity=".1"/></g>
  <g transform="translate(130 118) rotate(14)"><circle r="24" fill="#fff"/><rect x="-18" y="-1.5" width="36" height="3" rx="1.5" fill="#000" opacity=".14"/></g>
  <g transform="translate(270 118)"><rect x="-30" y="-30" width="60" height="60" rx="14" fill="#fff"/><path d="M0-17v34M-17 0h34" stroke="var(--ac)" strokeWidth="11" strokeLinecap="round"/></g>
  <g transform="translate(180 150) rotate(20)"><rect x="-34" y="-14" width="34" height="28" rx="14" fill="var(--ac)" opacity=".9"/><rect x="0" y="-14" width="34" height="28" rx="14" fill="#fff" opacity=".9"/></g></svg>;
function Pharmacies({me,enter}){
  const[sel,setSel]=useState(null),[ps,load]=useLoad("/admin/pharmacies"),[f,setF]=useState({rate:me.pharmacy.rate||2350}),[q,setQ]=useState(""),[m,act]=useAct();
  if(sel)return <Detail id={sel} back={()=>{setSel(null);load()}} enter={enter} me={me}/>;
  const rows=ps||[],shown=rows.filter(p=>(p.name+" "+(p.city||"")+" "+(p.address||"")).toLowerCase().includes(q.trim().toLowerCase())),
    first=(me?.user?.name||"").split(" ")[0],today=new Date().toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).replace(/^./,c=>c.toUpperCase());
  const toggle=p=>{if(p.active&&!window.confirm(`Suspendre « ${p.name} » ? Ses utilisateurs ne pourront plus se connecter.`))return;
    act(async()=>{await api("/admin/pharmacies/"+p.id,{method:"PATCH",body:{active:!p.active}});load()},p.active?"Pharmacie suspendue":"Pharmacie réactivée")};
  return <>
    <section className="hero"><div className="hero-tx"><span className="hero-date">{today}</span><div className="hero-h">Bonjour{first?", "+first:""}</div>
      <p>Vue d'ensemble de toutes les pharmacies de la plateforme : activité, argent en caisse, créances et dettes.</p>
      <div className="f" style={{marginTop:14}}><button className="btn hero-btn" onClick={()=>document.getElementById("nouvelle")?.scrollIntoView({behavior:"smooth"})}><Icon n="plus" size={16}/> Nouvelle pharmacie</button>
        <span className="hero-pill"><Icon n="store" size={15}/> {rows.filter(p=>p.active).length} active{rows.filter(p=>p.active).length>1?"s":""} sur {rows.length}</span></div></div><HeroArt/></section>
    <div className="kts">
      <TileSum i="trend" tone="green" label="Ventes aujourd'hui" rows={rows} k="sales_today"/><Tile i="receipt" tone="blue" label="Ventes aujourd'hui (nombre)" main={sum(rows,"count_today")}/>
      <TileSum i="coins" tone="violet" label="Ventes totales" rows={rows} k="sales_total"/><TileSum i="chart" tone="green" label="Marge brute totale" rows={rows} k="profit_total"/>
      <TileSum i="wallet" tone="a" label="Espèces en caisse" rows={rows} k="cash_now"/><TileSum i="package" tone="amber" label="Valeur du stock (coût)" rows={rows} k="stock_value"/>
      <TileSum i="inflow" tone="blue" label="Créances clients" rows={rows} k="receivables"/><TileSum i="outflow" tone="red" label="Dettes fournisseurs" rows={rows} k="payables"/>
      <Tile i="users" tone="violet" label="Utilisateurs actifs" main={sum(rows,"users")}/><Tile i="pill" tone="amber" label="Produits actifs" main={sum(rows,"products")}/></div>
    <div className="sec-bar"><div className="sec-h"><span className="kt-ic t-a"><Icon n="store" size={20}/></span><div><h3>Toutes les pharmacies</h3><p className="mu">{shown.length} sur {rows.length}</p></div></div>
      <label className="srch"><Icon n="search" size={16}/><input placeholder="Rechercher une pharmacie" value={q} onChange={e=>setQ(e.target.value)}/></label></div>
    {ps&&!rows.length&&<div className="card"><p className="mu">Aucune pharmacie. Créez la première ci-dessous.</p></div>}
    {rows.length>0&&!shown.length&&<div className="card"><p className="mu">Aucune pharmacie ne correspond à « {q} ».</p></div>}
    <div className="pcs">{shown.map(p=>{const n=net(p);return <article key={p.id} className={"pc"+(p.active?"":" off")}>
      <header><Logo src={p.logo} name={p.name} size={48}/><div className="pc-t"><h3>{p.name}</h3><div className="mu"><Icon n="pin" size={13}/> {[p.address,p.city].filter(Boolean).join(", ")||"—"}</div></div><Badge on={p.active}/></header>
      <ul className="pc-info">{p.phone&&<li><Icon n="phone" size={14}/>{p.phone}</li>}{(p.contact_email||p.admin_email)&&<li><Icon n="mail" size={14}/>{p.contact_email||p.admin_email}</li>}<li><Icon n="users" size={14}/>{p.users} utilisateur{p.users>1?"s":""} · {p.products} produit{p.products>1?"s":""}</li></ul>
      <div className="pc-stats"><div><span>Aujourd'hui</span><b>{money(p.sales_today)}</b><small>{p.count_today} vente{p.count_today>1?"s":""}</small></div>
        <div><span>Stock (coût)</span><b>{money(p.stock_value)}</b><small>{fcAt(p.stock_value,p.rate)}</small></div>
        <div className={n<0?"neg":"pos"}><span>Solde</span><b>{money(n)}</b><small>{fcAt(n,p.rate)}</small></div></div>
      <div className="pc-line"><span><Icon n="wallet" size={13}/> Caisse {money(p.cash_now)}</span><span><Icon n="inflow" size={13}/> Créances {money(p.receivables)}</span><span><Icon n="outflow" size={13}/> Dettes {money(p.payables)}</span></div>
      <footer><span className="mu"><Icon n="clock" size={13}/> Dernière vente : {days(p.last_sale)}</span><span className="f" style={{margin:0}}><button className="btn sm" onClick={()=>enter(p.id)}>Ouvrir</button><button className="btn g sm" onClick={()=>setSel(p.id)}>Détails</button><button className="btn g sm" onClick={()=>toggle(p)}>{p.active?"Suspendre":"Réactiver"}</button></span></footer></article>})}</div>
    <Msg m={m}/>
    <div className="card" id="nouvelle"><div className="sec-h"><span className="kt-ic t-a"><Icon n="plus" size={20}/></span><div><h3>Nouvelle pharmacie</h3><p className="mu">Crée la pharmacie et son compte administrateur. L'administrateur pourra ensuite ajouter son personnel.</p></div></div>
      <div className="f"><input placeholder="Nom de la pharmacie" {...bind(f,setF,"name")}/><input placeholder="Adresse" {...bind(f,setF,"address")}/>
        <label>1 $ = <input type="number" min="1" step="any" style={{width:100}} {...bind(f,setF,"rate")}/> FC</label></div>
      <div className="f"><input placeholder="Ville" {...bind(f,setF,"city")}/><input placeholder="Téléphone" {...bind(f,setF,"phone")}/><input type="email" placeholder="E-mail de la pharmacie (facultatif)" {...bind(f,setF,"contact_email")}/><input placeholder="N° d'identification (RCCM / impôt)" {...bind(f,setF,"tax_id")}/></div>
      <div className="f"><label className="mu">Logo (facultatif) : <input type="file" accept="image/png,image/jpeg" onChange={e=>e.target.files[0]&&shrinkLogo(e.target.files[0],l=>setF({...f,logo:l}))}/></label></div>
      <div className="f"><input placeholder="Nom de l'administrateur" {...bind(f,setF,"adminName")}/><input type="email" placeholder="E-mail de l'administrateur" {...bind(f,setF,"email")}/><input type="password" placeholder="Mot de passe (8+)" {...bind(f,setF,"password")}/>
        <button className="btn" onClick={()=>act(async()=>{await api("/admin/pharmacies",{body:f});setF({rate:me.pharmacy.rate||2350});load()},"Pharmacie créée")}>Créer la pharmacie</button></div></div></>}
function PharmacyFilter({value,onChange}){const[ps]=useLoad("/admin/pharmacies");
  return <select value={value} onChange={e=>onChange(e.target.value)}><option value="">Toutes les pharmacies</option>{(ps||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}

function Sales(){
  const[ph,setPh]=useState(""),[rows]=useLoad("/admin/sales"+(ph?"?pharmacy="+ph:"")),list=rows||[];
  return <><div className="bar"><PharmacyFilter value={ph} onChange={setPh}/><span className="mu">Les 200 dernières ventes</span></div>
    <div className="kpis"><Kpi label="Ventes affichées" main={list.length}/><KpiSum label="Montant total" rows={list} k="total"/></div>
    <div className="card">{rows&&!list.length?<p className="mu">Aucune vente.</p>:<Tbl head={["Heure","Pharmacie","Facture","Caissier","Paiement","Remise","Total","Articles"]} rows={list.map(x=>[dt(x.created_at),x.pharmacy,"S-"+x.id,x.cashier,tr(PAY,x.payment_method),+x.discount_pct?x.discount_pct+" %":"—",<Two v={x.total} rate={x.rate}/>,<span className="mu">{(x.items||[]).map(i=>i.qty+" × "+i.product).join(", ")}</span>])}/>}</div></>}

function Audit(){
  const[ph,setPh]=useState(""),[rows]=useLoad("/admin/audit"+(ph?"?pharmacy="+ph:""));
  return <><div className="bar"><PharmacyFilter value={ph} onChange={setPh}/><span className="mu">Les 200 dernières actions</span></div>
    <div className="card"><Tbl head={["Heure","Pharmacie","Utilisateur","Action","Détail"]} rows={(rows||[]).map(x=>[dt(x.created_at),x.pharmacy||"Plateforme",x.user||"—",tr(ACT,x.action),det(x.action,x.detail,x.rate)])}/></div></>}

export const SA_VIEWS={sa_ph:Pharmacies,sa_sales:Sales,sa_audit:Audit,sa_conf:Account};
"use client";
import {useState} from "react";
import {api,money,fmtFc,fcAt,PAY,ROLE,ACT,tr,shrinkLogo} from "../lib/api";
import {useLoad,useAct,Msg,bind,Tbl,det,dt} from "./ui";

export const SA_NAV=[{k:"sa_ph",t:"Pharmacies",roles:["superadmin"]},{k:"sa_sales",t:"Transactions",roles:["superadmin"]},{k:"sa_audit",t:"Audit global",roles:["superadmin"]}];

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

function Detail({id,back}){
  const[d,load]=useLoad("/admin/pharmacies/"+id),[m,act]=useAct(),[rate,setRate]=useState(null),[ed,setEd]=useState(null);
  if(!d)return <><button className="btn g sm" onClick={back}>← Retour</button><p>Chargement…</p></>;
  const p=d.pharmacy,R=p.rate,rt=rate??p.rate;
  const toggle=()=>{if(p.active&&!window.confirm(`Suspendre « ${p.name} » ? Ses utilisateurs ne pourront plus se connecter.`))return;
    act(async()=>{await api("/admin/pharmacies/"+id,{method:"PATCH",body:{active:!p.active}});load()},p.active?"Pharmacie suspendue":"Pharmacie réactivée")};
  const toggleUser=u=>act(async()=>{await api("/admin/users/"+u.id,{method:"PATCH",body:{active:!u.active}});load()},u.active?"Utilisateur désactivé":"Utilisateur activé");
  const pw=u=>{const x=window.prompt(`Nouveau mot de passe pour ${u.name} (8 caractères minimum)`);if(x)act(async()=>{await api(`/admin/users/${u.id}/password`,{body:{password:x}})},"Mot de passe réinitialisé")};
  return <>
    <div className="bar"><div className="f"><button className="btn g sm" onClick={back}>← Retour</button><h2>{p.name}</h2><Badge on={p.active}/></div>
      <button className={"btn sm"+(p.active?" g":"")} onClick={toggle}>{p.active?"Suspendre la pharmacie":"Réactiver la pharmacie"}</button></div>
    <p className="mu" style={{marginTop:-8}}>{p.address} · créée le {new Date(p.created_at).toLocaleDateString("fr-FR")} · dernière vente : {days(p.last_sale)}</p>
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
    <div className="card"><h3>Personnel</h3><Tbl head={["Nom","E-mail","Rôle","Statut","Actions"]} rows={d.users.map(u=>[u.name,u.email,tr(ROLE,u.role),u.active?"Actif":"Désactivé",
      <span className="f" style={{margin:0}}><button className="btn g sm" onClick={()=>toggleUser(u)}>{u.active?"Désactiver":"Activer"}</button><button className="btn g sm" onClick={()=>pw(u)}>Nouveau mot de passe</button></span>])}/></div>
    <div className="card"><h3>Dernières ventes</h3>{d.sales.length?<Tbl head={["Facture","Date","Caissier","Paiement","Remise","Total"]} rows={d.sales.map(x=>["S-"+x.id,dt(x.created_at),x.cashier,tr(PAY,x.payment_method),+x.discount_pct?x.discount_pct+" %":"—",<Two v={x.total} rate={R}/>])}/>:<p className="mu">Aucune vente.</p>}</div>
    <div className="card"><h3>Ventes par mode de paiement</h3>{d.by_method.length?<Tbl head={["Mode","Ventes","Total"]} rows={d.by_method.map(x=>[tr(PAY,x.payment_method),x.n,<Two v={x.total} rate={R}/>])}/>:<p className="mu">Aucune vente.</p>}</div>
    <div className="card"><h3>Clients et soldes (vente en gros)</h3>{d.customers.length?<Tbl head={["Client","Type","Limite de crédit","Solde dû","Dont en retard"]} rows={d.customers.map(c=>[c.name,c.type,<Two v={c.credit_limit} rate={R}/>,<Two v={c.balance} rate={R}/>,+c.overdue?<Two v={c.overdue} rate={R}/>:"—"])}/>:<p className="mu">Aucun client.</p>}</div>
    <div className="card"><h3>Dernières factures de gros</h3>{d.invoices.length?<Tbl head={["N°","Date","Client","Statut","Échéance","Total","Payé","Reste"]} rows={d.invoices.map(i=>["F-"+i.number,dt(i.created_at),i.customer,i.status==="cancelled"?"Annulée":"Émise",i.due_date,<Two v={i.total} rate={R}/>,<Two v={i.paid} rate={R}/>,i.status==="cancelled"?"—":<Two v={Math.max(0,i.total-i.credited-i.paid)} rate={R}/>])}/>:<p className="mu">Aucune facture.</p>}</div>
    <div className="card"><h3>Dettes fournisseurs à payer</h3>{d.supplier_debts.length?<Tbl head={["Fournisseur","Facture","Échéance","Total","Payé","Reste à payer"]} rows={d.supplier_debts.map(x=>[x.supplier,x.invoice_no,<>{x.due_date}{x.overdue&&<div className="mu">En retard</div>}</>,<Two v={x.total} rate={R}/>,<Two v={x.paid} rate={R}/>,<Two v={x.outstanding} rate={R}/>])}/>:<p className="mu">Aucune dette fournisseur.</p>}</div>
    <div className="card"><h3>Dépenses récentes</h3>{d.expenses.length?<Tbl head={["Date","Catégorie","Note","Saisi par","Montant"]} rows={d.expenses.map(x=>[x.spent_on,x.category,x.note||"—",x.user,<Two v={x.amount} rate={R}/>])}/>:<p className="mu">Aucune dépense.</p>}</div>
    <div className="two"><div className="card"><h3>À réapprovisionner</h3>{d.low.map(x=><div className="row" key={x.name}><span>{x.name}</span><span>{x.stock} restant(s), min {x.min_stock}</span></div>)}{!d.low.length&&<p className="mu">Tous les produits sont au-dessus de leur minimum.</p>}</div>
      <div className="card"><h3>Suivi des péremptions</h3>{d.expiring.map(l=><div className="row" key={l.lot_no+l.name}><span>{l.name} <span className="mu">lot {l.lot_no}, {l.qty} unités</span></span><b>{l.days_left<0?"Expiré":l.days_left+" jours"}</b></div>)}{!d.expiring.length&&<p className="mu">Aucun lot n'expire dans les 30 jours.</p>}</div></div>
    <div className="card"><h3>Sessions de caisse</h3>{d.sessions.length?<Tbl head={["Ouverture","Caissier","Statut","Fonds initial","Attendu","Compté"]} rows={d.sessions.map(c=>[dt(c.opened_at),c.cashier,c.closed_at?"Clôturée":"Ouverte",<Two v={c.opening_float} rate={R}/>,<Two v={c.expected} rate={R}/>,<Two v={c.counted} rate={R}/>])}/>:<p className="mu">Aucune session.</p>}</div>
    <div className="card"><h3>Journal d'audit récent</h3><Tbl head={["Heure","Utilisateur","Action","Détail"]} rows={d.audit.map(x=>[dt(x.created_at),x.user||"—",tr(ACT,x.action),det(x.action,x.detail,R)])}/></div></>}

function Pharmacies(){
  const[sel,setSel]=useState(null),[ps,load]=useLoad("/admin/pharmacies"),[f,setF]=useState({rate:2350}),[m,act]=useAct();
  if(sel)return <Detail id={sel} back={()=>{setSel(null);load()}}/>;
  const rows=ps||[];
  const toggle=p=>{if(p.active&&!window.confirm(`Suspendre « ${p.name} » ? Ses utilisateurs ne pourront plus se connecter.`))return;
    act(async()=>{await api("/admin/pharmacies/"+p.id,{method:"PATCH",body:{active:!p.active}});load()},p.active?"Pharmacie suspendue":"Pharmacie réactivée")};
  return <>
    <div className="kpis"><Kpi label="Pharmacies actives" main={rows.filter(p=>p.active).length+" / "+rows.length}/>
      <KpiSum label="Ventes aujourd'hui" rows={rows} k="sales_today"/><Kpi label="Nombre de ventes aujourd'hui" main={sum(rows,"count_today")}/>
      <KpiSum label="Ventes totales" rows={rows} k="sales_total"/><KpiSum label="Marge brute totale" rows={rows} k="profit_total"/>
      <KpiSum label="Valeur du stock (coût)" rows={rows} k="stock_value"/><Kpi label="Utilisateurs actifs" main={sum(rows,"users")}/>
      <KpiSum label="Espèces en caisse" rows={rows} k="cash_now"/><KpiSum label="Créances clients" rows={rows} k="receivables"/><KpiSum label="Dettes fournisseurs" rows={rows} k="payables"/></div>
    <div className="card"><h3>Toutes les pharmacies</h3>{ps&&!rows.length&&<p className="mu">Aucune pharmacie. Créez la première ci-dessous.</p>}
      {rows.length>0&&<Tbl head={["Pharmacie","Statut","Aujourd'hui","Ventes totales","Stock (coût)","Solde","Dernière vente","Actions"]} rows={rows.map(p=>[
        <span className="f" style={{margin:0,flexWrap:"nowrap"}}><Logo src={p.logo} name={p.name} size={34}/><span><b>{p.name}</b><div className="mu">{[p.address,p.city].filter(Boolean).join(", ")}</div><div className="mu">{[p.phone,p.contact_email||p.admin_email].filter(Boolean).join(" · ")}</div></span></span>,<Badge on={p.active}/>,
        <><Two v={p.sales_today} rate={p.rate}/><div className="mu">{p.count_today} vente(s)</div></>,
        <><Two v={p.sales_total} rate={p.rate}/><div className="mu">{p.sales_count} vente(s)</div></>,
        <Two v={p.stock_value} rate={p.rate}/>,
        <><Two v={net(p)} rate={p.rate}/><div className="mu">Caisse {money(p.cash_now)} · Créances {money(p.receivables)} · Dettes {money(p.payables)}</div></>,days(p.last_sale),
        <span className="f" style={{margin:0}}><button className="btn sm" onClick={()=>setSel(p.id)}>Détails</button><button className="btn g sm" onClick={()=>toggle(p)}>{p.active?"Suspendre":"Réactiver"}</button></span>])}/>}
      <Msg m={m}/></div>
    <div className="card"><h3>Nouvelle pharmacie</h3><p className="mu">Crée la pharmacie et son compte administrateur. L'administrateur pourra ensuite ajouter son personnel.</p>
      <div className="f"><input placeholder="Nom de la pharmacie" {...bind(f,setF,"name")}/><input placeholder="Adresse" {...bind(f,setF,"address")}/>
        <label>1 $ = <input type="number" min="1" step="any" style={{width:100}} {...bind(f,setF,"rate")}/> FC</label></div>
      <div className="f"><input placeholder="Ville" {...bind(f,setF,"city")}/><input placeholder="Téléphone" {...bind(f,setF,"phone")}/><input type="email" placeholder="E-mail de la pharmacie (facultatif)" {...bind(f,setF,"contact_email")}/><input placeholder="N° d'identification (RCCM / impôt)" {...bind(f,setF,"tax_id")}/></div>
      <div className="f"><label className="mu">Logo (facultatif) : <input type="file" accept="image/png,image/jpeg" onChange={e=>e.target.files[0]&&shrinkLogo(e.target.files[0],l=>setF({...f,logo:l}))}/></label></div>
      <div className="f"><input placeholder="Nom de l'administrateur" {...bind(f,setF,"adminName")}/><input type="email" placeholder="E-mail de l'administrateur" {...bind(f,setF,"email")}/><input type="password" placeholder="Mot de passe (8+)" {...bind(f,setF,"password")}/>
        <button className="btn" onClick={()=>act(async()=>{await api("/admin/pharmacies",{body:f});setF({rate:2350});load()},"Pharmacie créée")}>Créer la pharmacie</button></div></div></>}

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

export const SA_VIEWS={sa_ph:Pharmacies,sa_sales:Sales,sa_audit:Audit};
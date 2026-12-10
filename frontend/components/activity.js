"use client";
import {useEffect,useMemo,useState} from "react";
import {api,both,money,fc,tr,ACT,PAY,ROLE} from "../lib/api";
import {Tbl,MK,dt} from "./ui";
import {Icon} from "./Icons";
import {Tile,Sec,Empty,Skeleton} from "./Hero";
import {Doc} from "./depot";

// Catégories : pictogramme, couleur et actions concernées
const CATS=[
  {k:"sale",t:"Ventes",i:"cart",tone:"green",re:/^SALE$/},
  {k:"wholesale",t:"Gros et devis",i:"truck",tone:"blue",re:/^(QUOTE_|INVOICE_)/},
  {k:"money",t:"Argent et caisse",i:"wallet",tone:"amber",re:/^(CUSTOMER_PAYMENT|SUPPLIER_PAYMENT|SUPPLIER_INVOICE|CASH_|EXPENSE)/},
  {k:"returns",t:"Retours",i:"undo",tone:"red",re:/^RETURN_/},
  {k:"stock",t:"Stock et achats",i:"package",tone:"violet",re:/^(STOCK_|GOODS_|LOT_|PO_|SUPPLIER_CREATED)/},
  {k:"data",t:"Produits et clients",i:"pill",tone:"a",re:/^(PRODUCT_|PRICE_|WHOLESALE_PRICE|CUSTOMER_)/},
  {k:"admin",t:"Administration",i:"sliders",tone:"a",re:/^(USER_|SETTINGS_|ACCOUNT_|PASSWORD_|PLATFORM_)/},
  {k:"login",t:"Connexions",i:"id",tone:"a",re:/^LOGIN$/}
];
const catOf=a=>CATS.find(c=>c.re.test(a))||{k:"other",t:"Autre",i:"chart",tone:"a"};

// Libellés français des champs enregistrés
const LBL={via:"Fait par",id:"N°",total:"Total",amount:"Montant",paid:"Payé",paymentMethod:"Mode de paiement",method:"Mode de paiement",discountPct:"Remise (%)",customer:"Client",supplier:"Fournisseur",
  ref:"Référence",number:"Numéro",invoiceNo:"N° de facture fournisseur",invoice:"Facture",reason:"Motif",qty:"Quantité",lot:"Lot",old:"Avant",new:"Après",name:"Nom",category:"Catégorie",
  expected:"Attendu en caisse",counted:"Compté",difference:"Écart",disposition:"Sort des produits",credit:"Crédit",allocations:"Répartition",override:"Dérogation",role:"Rôle",active:"Actif",
  email:"E-mail",address:"Sous-titre",color:"Couleur",logo:"Logo",creditLimit:"Plafond de crédit",paymentTermsDays:"Délai de paiement (jours)",productId:"Produit n°",price:"Prix",receivedBy:"Reçu par",rate:"Taux",lines:"Lignes"};
const SUM=["customer","supplier","number","ref","invoiceNo","name","lot","category","paymentMethod","method"];
const fmt=(a,k,v)=>v===true?"Oui":v===false?"Non":v===null||v===undefined?"-":
  typeof v==="number"&&(MK[a]||[]).includes(k)?both(v):
  k==="paymentMethod"||k==="method"?tr(PAY,v):
  typeof v==="object"?(v&&"old" in v&&"new" in v?v.old+" → "+v.new:JSON.stringify(v)):String(v);
const amountOf=x=>{const d=x.detail||{};return d.total??d.amount??d.credit??null};
const summary=x=>{const d=x.detail||{};return SUM.map(k=>[k,d[k]]).filter(([,v])=>v!==undefined&&v!==null&&v!==""&&typeof v!=="object").map(([k,v])=>k==="paymentMethod"||k==="method"?tr(PAY,v):String(v)).slice(0,3).join(" · ")};
const dayKey=s=>new Date(s).toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).replace(/^./,c=>c.toUpperCase());
const hm=s=>new Date(s).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"});

// Détail complet d'une action : champs enregistrés + document lié (vente, facture)
function Detail({x,me,can,uid,ph}){
  const d=x.detail||{},keys=Object.keys(d),saleId=x.action==="SALE"?d.id:null,invId=/^INVOICE_|^RETURN_CUSTOMER$/.test(x.action)&&d.id&&can("whole")?d.id:null,[sale,setSale]=useState(null),[inv,setInv]=useState(null),[err,setErr]=useState(""),o=ph?{headers:{"X-Pharmacy":String(ph)}}:{};
  useEffect(()=>{if(saleId)api(uid?`/users/${uid}/sales/${saleId}`:"/me/sales/"+saleId,o).then(setSale).catch(e=>setErr(e.message))},[saleId]);
  return <div className="act-det">
    <div className="act-grid">
      <div><span>Action</span><b>{tr(ACT,x.action)}</b></div>
      <div><span>Date et heure</span><b>{dt(x.created_at)}</b></div>
      <div><span>N° d'opération</span><b>{x.id}</b></div>
      {x.ip&&<div><span>Adresse IP</span><b>{x.ip}</b></div>}
      {keys.map(k=><div key={k}><span>{LBL[k]||k}</span><b>{fmt(x.action,k,d[k])}</b></div>)}
    </div>
    {saleId&&<div className="act-doc"><Sec i="receipt" tone="green" t={"Vente n° "+saleId} sub="Lignes vendues, lots utilisés et totaux"/>
      {err&&<p className="err">{err}</p>}{!sale&&!err&&<Skeleton n={1}/>}
      {sale&&<><Tbl head={["Produit","Lot","Péremption","Qté","Prix","Montant"]} rows={sale.items.map(l=>[l.name,l.lot_no,l.expiry,l.qty,both(l.price),both(l.price*l.qty)])}/>
        <div className="act-tot"><div className="row"><span>Sous-total</span><b>{both(sale.subtotal)}</b></div>{+sale.discount_pct>0&&<div className="row"><span>Remise ({sale.discount_pct} %)</span><b>-{both(sale.subtotal-sale.total)}</b></div>}
          <div className="row"><span>Total</span><b>{both(sale.total)}</b></div><div className="row"><span>Paiement</span><b>{tr(PAY,sale.payment_method)}</b></div></div></>}</div>}
    {invId&&<div className="act-doc">{!inv?<button className="btn g" onClick={()=>api("/invoices/"+invId,o).then(setInv).catch(e=>setErr(e.message))}><Icon n="receipt" size={16}/> Voir la facture complète</button>
      :<><Doc d={inv} me={me} mode="invoice"/><button className="btn g" style={{marginTop:10}} onClick={()=>setInv(null)}>Masquer la facture</button></>}{err&&<p className="err">{err}</p>}</div>}
  </div>;
}

export function Activity({me,can,uid,ph}){
  const[from,setFrom]=useState(""),[to,setTo]=useState(""),[cat,setCat]=useState("all"),[q,setQ]=useState(""),[open,setOpen]=useState(null),
    [items,setItems]=useState(null),[more,setMore]=useState(false),[stats,setStats]=useState(null),[busy,setBusy]=useState(false),[err,setErr]=useState("");
  const o=ph?{headers:{"X-Pharmacy":String(ph)}}:{},qs=extra=>(uid?`/users/${uid}/activity`:"/me/activity")+"?"+new URLSearchParams({...(from&&{from}),...(to&&{to}),...extra}).toString();
  useEffect(()=>{setItems(null);setOpen(null);api(qs({}),o).then(r=>{setItems(r.items);setMore(r.more);setStats(r.stats)}).catch(e=>setErr(e.message))},[from,to,uid,ph]);
  const loadMore=async()=>{setBusy(true);try{const r=await api(qs({before:items[items.length-1].id}),o);setItems([...items,...r.items]);setMore(r.more)}catch(e){setErr(e.message)}setBusy(false)};
  const list=useMemo(()=>(items||[]).filter(x=>(cat==="all"||catOf(x.action).k===cat)&&(!q.trim()||(tr(ACT,x.action)+" "+JSON.stringify(x.detail||{})).toLowerCase().includes(q.trim().toLowerCase()))),[items,cat,q]);
  const counts=useMemo(()=>{const c={};(items||[]).forEach(x=>{const k=catOf(x.action).k;c[k]=(c[k]||0)+1});return c},[items]);
  const groups=[];list.forEach(x=>{const k=dayKey(x.created_at),g=groups[groups.length-1];g&&g.k===k?g.rows.push(x):groups.push({k,rows:[x]})});
  const exportCsv=()=>{const esc=v=>'"'+String(v??"").replace(/"/g,'""')+'"',rows=[["Date","Action","Détail","Montant ($)"],...list.map(x=>[dt(x.created_at),tr(ACT,x.action),Object.entries(x.detail||{}).map(([k,v])=>(LBL[k]||k)+": "+(typeof v==="object"?JSON.stringify(v):v)).join(" | "),amountOf(x)??""])];
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+rows.map(r=>r.map(esc).join(";")).join("\n")],{type:"text/csv;charset=utf-8"}));a.download="mon-activite-"+new Date().toISOString().slice(0,10)+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
  return <>
    {stats?<div className="kts">
      <Tile i="clock" tone="a" label="Mes actions aujourd'hui" main={stats.today}/>
      <Tile i="chart" tone="blue" label="Cette semaine" main={stats.week}/>
      <Tile i="receipt" tone="violet" label="Depuis le début" main={stats.total}/>
      {(can("pos")||stats.salesToday>0)&&<Tile i="trend" tone="green" label={"Mes ventes du jour ("+stats.salesToday+")"} main={money(stats.salesTodayTotal)} sub={fc(stats.salesTodayTotal)}/>}
    </div>:!err&&<Skeleton n={4}/>}
    <div className="card">
      <div className="sec-bar"><Sec i="id" t={"Historique de "+me.user.name} sub={tr(ROLE,me.user.role)+" · seules vos propres actions sont affichées"}/>
        <div className="f"><button className="btn g sm" onClick={exportCsv} disabled={!list.length}><Icon n="arrow" size={14}/> Exporter en CSV</button></div></div>
      <div className="act-filters">
        <label className="srch"><Icon n="search" size={16}/><input placeholder="Rechercher (client, référence, produit…)" value={q} onChange={e=>setQ(e.target.value)}/></label>
        <label className="act-date"><span>Du</span><input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label>
        <label className="act-date"><span>Au</span><input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label>
        {(from||to)&&<button className="btn g sm" onClick={()=>{setFrom("");setTo("")}}>Effacer les dates</button>}
      </div>
      <div className="chips"><button className={"chip"+(cat==="all"?" on":"")} onClick={()=>setCat("all")}>Tout <i>{(items||[]).length}</i></button>
        {CATS.filter(c=>counts[c.k]).map(c=><button key={c.k} className={"chip"+(cat===c.k?" on":"")} onClick={()=>setCat(c.k)}><Icon n={c.i} size={14}/> {c.t} <i>{counts[c.k]}</i></button>)}</div>
      {err&&<p className="err">{err}</p>}
      {!items&&!err&&<Skeleton n={3}/>}
      {items&&!list.length&&<Empty i="search" tone="a">{items.length?"Aucune action ne correspond à ce filtre.":"Aucune action enregistrée sur cette période."}</Empty>}
      {groups.map(g=><div key={g.k} className="act-day"><h4>{g.k}</h4>
        {g.rows.map(x=>{const c=catOf(x.action),a=amountOf(x),sm=summary(x),on=open===x.id;
          return <div key={x.id} className={"act-row"+(on?" on":"")}>
            <button className="act-main" onClick={()=>setOpen(on?null:x.id)} aria-expanded={on}>
              <span className={"kt-ic t-"+c.tone}><Icon n={c.i} size={18}/></span>
              <span className="act-tx"><b>{tr(ACT,x.action)}</b><small>{sm||c.t}</small></span>
              <span className="act-am">{a!==null&&typeof a==="number"&&<b>{money(a)}</b>}<small>{hm(x.created_at)}</small></span>
              <span className="act-chev"><Icon n="arrow" size={14}/></span></button>
            {on&&<Detail x={x} me={me} can={can} uid={uid} ph={ph}/>}</div>})}
      </div>)}
      {more&&<div style={{textAlign:"center",marginTop:14}}><button className="btn g" onClick={loadMore} disabled={busy}>{busy?"Chargement…":"Charger les actions plus anciennes"}</button></div>}
    </div></>;
}
export {Detail,catOf,summary,amountOf};
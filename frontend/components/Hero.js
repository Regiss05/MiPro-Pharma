"use client";
import {Icon} from "./Icons";
import {tr,ROLE} from "../lib/api";

// Bannière illustrée (même illustration que l'accueil du super administrateur)
export const HeroArt=()=><svg className="hero-art" viewBox="0 0 320 180" aria-hidden="true" focusable="false"><circle cx="250" cy="80" r="86" fill="#fff" opacity=".08"/><circle cx="290" cy="150" r="46" fill="#fff" opacity=".07"/>
  <g transform="translate(210 40) rotate(-28)"><rect x="-48" y="-18" width="49" height="36" rx="18" fill="#fff"/><rect x="-1" y="-18" width="49" height="36" rx="18" fill="var(--ac)"/><rect x="-40" y="-11" width="34" height="5" rx="2.5" fill="#000" opacity=".1"/></g>
  <g transform="translate(130 118) rotate(14)"><circle r="24" fill="#fff"/><rect x="-18" y="-1.5" width="36" height="3" rx="1.5" fill="#000" opacity=".14"/></g>
  <g transform="translate(270 118)"><rect x="-30" y="-30" width="60" height="60" rx="14" fill="#fff"/><path d="M0-17v34M-17 0h34" stroke="var(--ac)" strokeWidth="11" strokeLinecap="round"/></g>
  <g transform="translate(180 150) rotate(20)"><rect x="-34" y="-14" width="34" height="28" rx="14" fill="var(--ac)" opacity=".9"/><rect x="0" y="-14" width="34" height="28" rx="14" fill="#fff" opacity=".9"/></g></svg>;

// Texte d'aide affiché sous le titre de chaque page
export const DESC={
  dash:"L'essentiel de la journée : ventes, stock à surveiller, créances et dettes.",
  pos:"Cherchez un produit, ajoutez-le au panier et encaissez en quelques secondes.",
  whole:"Créez des factures de gros, des devis et suivez les livraisons.",
  cust:"Fiches clients, plafonds de crédit, soldes et paiements.",
  cat:"Tous les produits, leurs prix de détail et de gros, et leur stock minimum.",
  stock:"Stock par lot, dates de péremption, ajustements et mouvements.",
  buy:"Fournisseurs, commandes d'achat et réception des marchandises.",
  pay:"Factures reçues, échéances et paiements aux fournisseurs.",
  ret:"Retours clients et fournisseurs, avoirs et historique.",
  cash:"Ouverture, mouvements et clôture de la caisse.",
  rep:"Péremptions, créances, valeur du stock, résultat et dépenses.",
  mine:"Toutes vos opérations : ventes, factures, paiements, stock… avec le détail de chacune.",
  audit:"Qui a fait quoi, et quand : toutes les actions sensibles sont tracées.",
  set:"Identité de la pharmacie, taux de change et personnel.",
  sa_sales:"Les dernières ventes de toutes les pharmacies de la plateforme.",
  sa_audit:"Les dernières actions sur toute la plateforme.",
  sa_conf:"Votre profil, votre mot de passe et l'identité de la plateforme."
};
const today=()=>new Date().toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).replace(/^./,c=>c.toUpperCase());

// Bannière de page : grande sur le tableau de bord, compacte ailleurs.
// actions : [{k, t, i, primary}] raccourcis (affichés seulement si le rôle y a accès)
export function PageHero({cur,me,can,go}){
  const first=(me.user.name||"").split(" ")[0];
  if(cur.k==="dash"){
    const acts=[["pos","Nouvelle vente","cart"],["whole","Facture de gros","truck"],["stock","Stock et lots","package"]].filter(a=>can(a[0])).slice(0,2);
    return <section className="hero"><div className="hero-tx"><span className="hero-date">{today()}</span><div className="hero-h">Bonjour{first?", "+first:""}</div>
      <p>{DESC.dash}</p>
      <div className="f" style={{marginTop:14}}>{acts.map((a,n)=><button key={a[0]} className={"btn hero-btn"+(n?" ghost":"")} onClick={()=>go(a[0])}><Icon n={a[2]} size={16}/> {a[1]}</button>)}
        <span className="hero-pill"><Icon n="users" size={15}/> {tr(ROLE,me.user.role)}</span></div></div><HeroArt/></section>;
  }
  return <section className="hero sm"><div className="hero-tx"><span className="hero-date">{today()}</span>
    <h2 className="hero-h"><span className="hero-ic"><Icon n={cur.i} size={22}/></span>{cur.t}</h2>{DESC[cur.k]&&<p>{DESC[cur.k]}</p>}</div><HeroArt/></section>;
}

// Tuile de chiffre clé (cliquable si onClick est fourni)
export const Tile=({i,tone="a",label,main,sub,onClick})=>{
  const B=onClick?"button":"div";
  return <B type={onClick?"button":undefined} className={"kt t-"+tone+(onClick?" clk":"")} onClick={onClick}><span className="kt-ic"><Icon n={i} size={22}/></span><div><b>{main}</b>{sub&&<small>{sub}</small>}<span>{label}</span></div></B>;
};

// Titre de carte avec pastille d'icône
export const Sec=({i,t,sub,tone="a"})=><div className="sec-h"><span className={"kt-ic t-"+tone}><Icon n={i} size={20}/></span><div><h3>{t}</h3>{sub&&<p className="mu">{sub}</p>}</div></div>;

// Message « rien à signaler » ou « aucune donnée »
export const Empty=({i="shield",tone="green",children})=><div className="empty"><span className={"kt-ic t-"+tone}><Icon n={i} size={22}/></span><span>{children}</span></div>;

// Chargement : blocs gris animés à la place d'un simple texte
export const Skeleton=({n=6})=><div className="skls">{Array.from({length:n},(_,k)=><div className="skl" key={k}/>)}</div>;
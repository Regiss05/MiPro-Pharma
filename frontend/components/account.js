"use client";
import {useState} from "react";
import {api,shrinkLogo,ROLE,tr} from "../lib/api";
import {useAct,Msg} from "./ui";
import {Icon} from "./Icons";
import {Sec} from "./Hero";

// Force du mot de passe : 1 (faible) à 4 (très bon)
const LEVELS=["","Faible","Moyen","Bon","Très bon"];
const strength=p=>{if(!p)return 0;let n=0;if(p.length>=8)n++;if(p.length>=12)n++;if(/[a-z]/.test(p)&&/[A-Z]/.test(p))n++;if(/\d/.test(p))n++;if(/[^A-Za-z0-9]/.test(p))n++;return n<=1?1:n===2?2:n===3?3:4};
const initials=n=>(n||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
const Fld=({label,hint,children})=><label className="fld"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
const Rule=({ok,children})=><li className={ok?"ok":""}><i>{ok?"✓":"○"}</i>{children}</li>;

// Page « Configuration » : compte de la personne connectée (nom, e-mail, mot de passe) et identité de la plateforme (super administrateur)
export function Account({me,refreshMe}){
  const isSA=me.user.role==="superadmin",
    [prof,setProf]=useState({name:me.user.name,email:me.user.email,pw:""}),[pw,setPw]=useState({cur:"",next:"",again:""}),[show,setShow]=useState(false),
    [pl,setPl]=useState({name:me.pharmacy.name,address:me.pharmacy.address||"",color:me.pharmacy.color||"#0a0a0a",logo:me.pharmacy.logo||"",rate:me.pharmacy.rate||2350}),
    [m1,act1]=useAct(),[m2,act2]=useAct(),[m3,act3]=useAct();
  const emailChanged=prof.email.trim().toLowerCase()!==me.user.email,dirty=emailChanged||prof.name.trim()!==me.user.name,
    profOk=dirty&&prof.name.trim().length>=2&&/^\S+@\S+\.\S{2,}$/.test(prof.email.trim())&&(!emailChanged||prof.pw),
    lv=strength(pw.next),r8=pw.next.length>=8,rDiff=!!pw.next&&pw.next!==pw.cur,rSame=!!pw.again&&pw.next===pw.again,pwOk=!!pw.cur&&r8&&rDiff&&rSame,
    ty=show?"text":"password";
  return <>
  <div className="two">
    <div className="card">
      <Sec i="id" t="Mon profil" sub="Le nom affiché et l'adresse e-mail de connexion"/>
      <div className="acc-head"><span className="avatar">{initials(prof.name)}</span><div><b>{me.user.name}</b><small>{me.user.email}</small><span className="sa-tag" style={{marginTop:6}}>{tr(ROLE,me.user.role)}</span></div></div>
      <div className="fgrid">
        <Fld label="Nom complet"><input value={prof.name} maxLength={80} onChange={e=>setProf({...prof,name:e.target.value})} autoComplete="name"/></Fld>
        <Fld label="E-mail de connexion"><input type="email" value={prof.email} maxLength={120} onChange={e=>setProf({...prof,email:e.target.value})} autoComplete="email"/></Fld>
        {emailChanged&&<Fld label="Mot de passe actuel" hint="Requis pour changer l'e-mail de connexion."><input type="password" value={prof.pw} onChange={e=>setProf({...prof,pw:e.target.value})} autoComplete="current-password"/></Fld>}
      </div>
      <div className="f" style={{marginTop:14}}><button className="btn" disabled={!profOk} onClick={()=>act1(async()=>{await api("/account",{method:"PATCH",body:{name:prof.name,email:prof.email,...(emailChanged&&{currentPassword:prof.pw})}});setProf(p=>({...p,pw:""}));await refreshMe()},"Profil enregistré")}>Enregistrer le profil</button>
        {dirty&&<button className="btn g" onClick={()=>setProf({name:me.user.name,email:me.user.email,pw:""})}>Annuler</button>}</div>
      <Msg m={m1}/>
    </div>

    <div className="card">
      <Sec i="shield" tone="violet" t="Mot de passe" sub="Choisissez un mot de passe long et unique"/>
      <div className="fgrid">
        <Fld label="Mot de passe actuel"><input type={ty} value={pw.cur} onChange={e=>setPw({...pw,cur:e.target.value})} autoComplete="current-password"/></Fld>
        <Fld label="Nouveau mot de passe"><input type={ty} value={pw.next} maxLength={72} onChange={e=>setPw({...pw,next:e.target.value})} autoComplete="new-password"/></Fld>
        <div className={"pw-meter l"+lv} aria-live="polite"><div><i/><i/><i/><i/></div><span>{lv?"Force : "+LEVELS[lv]:"Force du mot de passe"}</span></div>
        <Fld label="Confirmer le nouveau mot de passe"><input type={ty} value={pw.again} maxLength={72} onChange={e=>setPw({...pw,again:e.target.value})} autoComplete="new-password"/></Fld>
      </div>
      <ul className="rules"><Rule ok={r8}>8 caractères minimum (idéal : 12 avec majuscules, chiffres et symboles)</Rule><Rule ok={rDiff}>Différent du mot de passe actuel</Rule><Rule ok={rSame}>Les deux saisies sont identiques</Rule></ul>
      <div className="f" style={{marginTop:6}}><button className="btn" disabled={!pwOk} onClick={()=>act2(async()=>{const r=await api("/account/password",{body:{currentPassword:pw.cur,newPassword:pw.next}});localStorage.setItem("tok",r.token);setPw({cur:"",next:"",again:""})},"Mot de passe modifié. Vos autres appareils ont été déconnectés.")}>Changer le mot de passe</button>
        <button className="btn g" type="button" onClick={()=>setShow(!show)}>{show?"Masquer":"Afficher"} les mots de passe</button></div>
      <Msg m={m2}/>
      <p className="mu" style={{marginTop:10}}>Après un changement, les sessions ouvertes ailleurs sont fermées. Cette session reste connectée.</p>
    </div>
  </div>

  {isSA&&<div className="card">
    <Sec i="sliders" tone="blue" t="Identité de la plateforme" sub="Nom, couleur et logo de l'espace super administrateur, et taux par défaut des nouvelles pharmacies"/>
    <div className="plat">
      <div className="plat-form fgrid">
        <Fld label="Nom de la plateforme"><input value={pl.name} maxLength={60} onChange={e=>setPl({...pl,name:e.target.value})}/></Fld>
        <Fld label="Sous-titre"><input value={pl.address} maxLength={120} onChange={e=>setPl({...pl,address:e.target.value})}/></Fld>
        <div className="fld-row">
          <Fld label="Couleur"><input type="color" value={pl.color} onChange={e=>setPl({...pl,color:e.target.value})}/></Fld>
          <Fld label="Logo (PNG ou JPEG)"><input type="file" accept="image/png,image/jpeg" onChange={e=>e.target.files[0]&&shrinkLogo(e.target.files[0],l=>setPl({...pl,logo:l}))}/></Fld>
        </div>
        {pl.logo&&<button className="btn g sm" type="button" style={{justifySelf:"start"}} onClick={()=>setPl({...pl,logo:""})}>Retirer le logo</button>}
        <Fld label="Taux de change par défaut (1 $ = … FC)" hint={"Proposé à la création d'une pharmacie ; chacune garde son propre taux. Exemple : 10 $ = "+Math.round(10*(+pl.rate||0)).toLocaleString("fr-FR")+" FC"}><input type="number" min="1" step="any" value={pl.rate} onChange={e=>setPl({...pl,rate:e.target.value})}/></Fld>
      </div>
      <div className="plat-prev" style={{"--pc":pl.color}}><span className="mu">Aperçu</span>
        <div className="plat-side">{pl.logo?<img src={pl.logo} alt=""/>:<span className="avatar" style={{background:pl.color}}>{initials(pl.name)}</span>}<b>{pl.name||"Nom"}</b><small>{pl.address}</small><em>Super admin</em></div></div>
    </div>
    <div className="f" style={{marginTop:14}}><button className="btn" disabled={!pl.name.trim()||!(+pl.rate>0)} onClick={()=>act3(async()=>{await api("/admin/platform",{method:"PUT",body:pl});await refreshMe()},"Paramètres de la plateforme enregistrés")}>Enregistrer la plateforme</button></div>
    <Msg m={m3}/>
  </div>}
  </>;
}

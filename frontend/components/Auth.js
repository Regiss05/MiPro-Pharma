"use client";
import {useEffect,useState} from "react";import {api,applyBrand,shrinkLogo} from "../lib/api";import {ThemePicker} from "./ThemePicker";import {AuthArt} from "./AuthArt";import {BRAND} from "./brand";
export function Auth({onDone}){const[st,setSt]=useState(null),[f,setF]=useState({color:"#0a7a6a"}),[e,setE]=useState(""),[logo,setLogo]=useState(""),[show,setShow]=useState(false);
  useEffect(()=>{document.title="MiPro-PHARMA";api("/auth/status").then(s=>{setSt(s);if(s.pharmacy)applyBrand(s.pharmacy)})},[]);
  const set=k=>({value:f[k]||"",onChange:x=>setF({...f,[k]:x.target.value})});
  const login=async(email,password)=>{const {token}=await api("/auth/login",{body:{email,password}});localStorage.setItem("tok",token);onDone(await api("/auth/me"))};
  const go=async()=>{setE("");try{if(st.setup)await api("/auth/setup",{body:{name:f.name,address:f.address,logo,color:f.color,adminName:f.adminName,email:f.email,password:f.password}});await login(f.email,f.password)}catch(x){setE(x.message)}};
  if(!st)return null;
  const ph=st.pharmacy;
  return <div className="auth">
    <section className="au-art">
      <div className="au-copy"><div className="au-brand"><img src={BRAND.logoWhite} alt="MiPro, Millennium Project"/></div>
        <h1>Votre pharmacie,<br/>simplement.</h1>
        <p className="au-lead">Ventes, stock par lot, caisse, factures de gros et suivi du crédit : tout au même endroit.</p>
        <ul className="au-pts"><li>Point de vente rapide et caisse sécurisée</li><li>Alertes de péremption et stock par lot</li><li>Factures de gros, devis et suivi des clients</li></ul></div>
      <div className="au-scene"><AuthArt/></div></section>
    <section className="au-form"><form className="card" onSubmit={x=>{x.preventDefault();go()}}>
      {ph?.logo?<img className="logo" src={ph.logo} alt=""/>:<img className="logo au-card-mark" src={BRAND.mark} alt=""/>}
      <h2>{st.setup?"Configurez votre pharmacie":(ph?.name||"Bienvenue")}</h2>
      <p className="au-sub">{st.setup?"Ces informations apparaissent dans le menu et sur les factures. Vous pourrez les modifier plus tard dans les Paramètres.":"Connectez-vous à votre espace."}</p>
      {st.setup&&<>
        <input placeholder="Nom de la pharmacie" {...set("name")}/><input placeholder="Adresse" {...set("address")}/>
        <p className="mu">Logo (facultatif)</p><input type="file" accept="image/png,image/jpeg" onChange={x=>x.target.files[0]&&shrinkLogo(x.target.files[0],setLogo)}/>
        <p className="mu">Couleur de la marque</p><input type="color" {...set("color")}/><input placeholder="Votre nom (administrateur)" {...set("adminName")}/></>}
      <input type="email" placeholder="E-mail" autoComplete="username" {...set("email")}/>
      <div className="au-pw"><input type={show?"text":"password"} placeholder={st.setup?"Mot de passe (8 caractères min.)":"Mot de passe"} autoComplete={st.setup?"new-password":"current-password"} {...set("password")}/>
        <button type="button" className="au-eye" onClick={()=>setShow(!show)} aria-label={show?"Masquer le mot de passe":"Afficher le mot de passe"}>{show?"Masquer":"Afficher"}</button></div>
      {e&&<p className="err">{e}</p>}<button className="btn" type="submit">{st.setup?"Créer la pharmacie":"Se connecter"}</button>
      <ThemePicker/><p className="au-powered"><img src={BRAND.mark} alt=""/>Propulsé par <b>MiPro</b> · Millennium Project</p>{!st.setup&&<p className="au-foot">Besoin d'un compte ? Contactez l'administrateur de votre pharmacie.</p>}</form></section></div>}
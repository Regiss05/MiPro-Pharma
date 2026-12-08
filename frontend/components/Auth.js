"use client";
import {useEffect,useState} from "react";import {api,applyBrand,shrinkLogo} from "../lib/api";import {ThemePicker} from "./ThemePicker";
export function Auth({onDone}){const[st,setSt]=useState(null),[f,setF]=useState({color:"#0a7a6a"}),[e,setE]=useState(""),[logo,setLogo]=useState("");
  useEffect(()=>{document.title="MiPro-PHARMA";api("/auth/status").then(s=>{setSt(s);if(s.pharmacy)applyBrand(s.pharmacy)})},[]);
  const set=k=>({value:f[k]||"",onChange:x=>setF({...f,[k]:x.target.value})});
  const login=async(email,password)=>{const {token}=await api("/auth/login",{body:{email,password}});localStorage.setItem("tok",token);onDone(await api("/auth/me"))};
  const go=async()=>{setE("");try{if(st.setup)await api("/auth/setup",{body:{name:f.name,address:f.address,logo,color:f.color,adminName:f.adminName,email:f.email,password:f.password}});await login(f.email,f.password)}catch(x){setE(x.message)}};
  if(!st)return null;
  return <div className="auth"><div className="card">
    {st.pharmacy?.logo&&<img className="logo" src={st.pharmacy.logo} alt=""/>}
    <h2>{st.setup?"Configurez votre pharmacie":(st.pharmacy?.name||"MiPro-PHARMA")}</h2>
    {!st.setup&&<p className="mu" style={{marginTop:-12}}>Connectez-vous à votre espace.</p>}
    {st.setup&&<><p className="mu">Ces informations apparaissent dans le menu et sur les reçus. Vous pourrez les modifier plus tard dans les Paramètres.</p>
      <input placeholder="Nom de la pharmacie" {...set("name")}/><input placeholder="Adresse" {...set("address")}/>
      <p className="mu">Logo (facultatif)</p><input type="file" accept="image/png,image/jpeg" onChange={x=>x.target.files[0]&&shrinkLogo(x.target.files[0],setLogo)}/>
      <p className="mu">Couleur de la marque</p><input type="color" {...set("color")}/><input placeholder="Votre nom (administrateur)" {...set("adminName")}/></>}
    <input type="email" placeholder="E-mail" {...set("email")}/><input type="password" placeholder={st.setup?"Mot de passe (8 caractères minimum)":"Mot de passe"} {...set("password")}/>
    {e&&<p className="err">{e}</p>}<button className="btn" onClick={go}>{st.setup?"Créer la pharmacie":"Se connecter"}</button><ThemePicker/></div></div>}
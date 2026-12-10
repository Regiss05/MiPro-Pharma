"use client";
import {useEffect,useState} from "react";import {api,applyBrand,setRate,setWorkspace,tr,ROLE} from "../lib/api";
import {ThemePicker} from "../components/ThemePicker";import {Icon} from "../components/Icons";import {Auth} from "../components/Auth";import {VIEWS,NAV} from "../components/views";import {PageHero} from "../components/Hero";import {BRAND} from "../components/brand";
export default function Home(){const[me,setMe]=useState(null),[ready,setReady]=useState(false),[view,setView]=useState("dash");
  // espace pharmacie ouvert par le super administrateur : conservé le temps de la session du navigateur
  useEffect(()=>{const ws=sessionStorage.getItem("ws");if(ws)setWorkspace(ws);
    api("/auth/me").catch(e=>{if(!ws)throw e;setWorkspace(null);sessionStorage.removeItem("ws");return api("/auth/me")}).then(setMe).catch(()=>localStorage.removeItem("tok")).finally(()=>setReady(true))},[]);
  const enter=async id=>{setWorkspace(id);sessionStorage.setItem("ws",String(id));try{setMe(await api("/auth/me"));setView("dash");window.scrollTo(0,0)}catch(e){setWorkspace(null);sessionStorage.removeItem("ws");window.alert(e.message)}};
  const leave=async()=>{setWorkspace(null);sessionStorage.removeItem("ws");setMe(await api("/auth/me"));setView("sa_ph");window.scrollTo(0,0)};
  useEffect(()=>{if(me)applyBrand(me.pharmacy)},[me]);
  if(!ready)return null;if(!me)return <Auth onDone={setMe}/>;setRate(me.pharmacy.rate);
  const nav=NAV.filter(n=>n.roles.includes(me.user.role)),cur=nav.find(n=>n.k===view)||nav[0],V=VIEWS[cur.k],can=k=>nav.some(n=>n.k===k),go=k=>{if(can(k)){setView(k);window.scrollTo({top:0,behavior:"smooth"})}};
  return <div className="app"><aside>{me.pharmacy.logo?<img className="logo" src={me.pharmacy.logo} alt=""/>:<img className="logo brand" src={BRAND.markWhite} alt=""/>}<h1>{me.pharmacy.name}</h1><span className="sa-tag">{me.user.sa?"Super admin · mode pharmacie":me.user.role==="superadmin"?"Super admin":tr(ROLE,me.user.role)}</span><small>{me.pharmacy.address}</small>
    {nav.map(n=><button key={n.k} className={n.k===cur.k?"on":""} onClick={()=>setView(n.k)}><Icon n={n.i}/><span>{n.t}</span></button>)}
    <div style={{marginTop:"auto"}}><ThemePicker/></div>
    <div className="powered"><img src={BRAND.markWhite} alt=""/><span>Propulsé par <b>MiPro</b></span></div>
    <button onClick={()=>{localStorage.removeItem("tok");sessionStorage.removeItem("ws");setWorkspace(null);setMe(null)}}><Icon n="logout"/><span>Se déconnecter ({me.user.name})</span></button></aside>
    <main key={cur.k}>{me.user.sa&&<div className="ws-banner"><Icon n="shield" size={16}/><span><b>Mode super administrateur</b> · vous êtes dans « {me.pharmacy.name} » avec les droits de son administrateur. Vos actions sont enregistrées à votre nom.</span><button className="btn sm" onClick={leave}>Quitter la pharmacie</button></div>}{cur.k!=="sa_ph"&&<PageHero cur={cur} me={me} can={can} go={go}/>}<V me={me} can={can} go={go} enter={enter} refreshMe={()=>api("/auth/me").then(setMe)}/></main></div>}
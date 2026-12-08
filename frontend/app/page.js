"use client";
import {useEffect,useState} from "react";import {api,applyBrand,setRate} from "../lib/api";
import {ThemePicker} from "../components/ThemePicker";import {Icon} from "../components/Icons";import {Auth} from "../components/Auth";import {VIEWS,NAV} from "../components/views";
export default function Home(){const[me,setMe]=useState(null),[ready,setReady]=useState(false),[view,setView]=useState("dash");
  useEffect(()=>{api("/auth/me").then(setMe).catch(()=>localStorage.removeItem("tok")).finally(()=>setReady(true))},[]);
  useEffect(()=>{if(me)applyBrand(me.pharmacy)},[me]);
  if(!ready)return null;if(!me)return <Auth onDone={setMe}/>;setRate(me.pharmacy.rate);
  const nav=NAV.filter(n=>n.roles.includes(me.user.role)),cur=nav.find(n=>n.k===view)||nav[0],V=VIEWS[cur.k];
  return <div className="app"><aside>{me.pharmacy.logo&&<img className="logo" src={me.pharmacy.logo} alt=""/>}<h1>{me.pharmacy.name}</h1>{me.user.role==="superadmin"&&<span className="sa-tag">Super admin</span>}<small>{me.pharmacy.address}</small>
    {nav.map(n=><button key={n.k} className={n.k===cur.k?"on":""} onClick={()=>setView(n.k)}><Icon n={n.i}/><span>{n.t}</span></button>)}
    <div style={{marginTop:"auto"}}><ThemePicker/></div>
    <button onClick={()=>{localStorage.removeItem("tok");setMe(null)}}><Icon n="logout"/><span>Se déconnecter ({me.user.name})</span></button></aside>
    <main><h2>{cur.t}</h2><V me={me} refreshMe={()=>api("/auth/me").then(setMe)}/></main></div>}
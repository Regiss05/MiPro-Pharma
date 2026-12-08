"use client";
import {useEffect,useState} from "react";
export const THEMES=[{k:"teal",t:"Teal clinique",c:"#0e8a7d"},{k:"blue",t:"Bleu santé",c:"#1769e0"},{k:"green",t:"Vert pharmacie",c:"#17a05d"},{k:"indigo",t:"Ardoise et indigo",c:"#5b4bdb"},{k:"black",t:"Noir",c:"#0b0b0c"}];
const KEY="theme",ok=k=>THEMES.some(t=>t.k===k);
export const applyTheme=k=>{document.documentElement.dataset.theme=ok(k)?k:"teal"};
export function ThemePicker(){
  const[cur,setCur]=useState("teal");
  useEffect(()=>{let k="teal";try{k=localStorage.getItem(KEY)||"teal"}catch{}setCur(ok(k)?k:"teal")},[]);
  const pick=k=>{setCur(k);applyTheme(k);try{localStorage.setItem(KEY,k)}catch{}};
  return <div className="themes"><span>Thème</span>{THEMES.map(t=><button key={t.k} type="button" className={"sw"+(t.k===cur?" on":"")} style={{"--c":t.c}} title={t.t} aria-label={"Thème "+t.t} aria-pressed={t.k===cur} onClick={()=>pick(t.k)}/>)}</div>}
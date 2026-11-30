export async function api(path,o={}){const t=typeof window!=="undefined"?localStorage.getItem("tok"):null;
  const r=await fetch("/api"+path,{method:o.method||(o.body?"POST":"GET"),headers:{"Content-Type":"application/json",...(t?{Authorization:"Bearer "+t}:{})},body:o.body?JSON.stringify(o.body):undefined});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"Request failed");return j}
export const money=n=>"$"+Number(n||0).toFixed(2);
export function applyBrand(p){const r=document.documentElement,n=parseInt(p.color.slice(1),16),f=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4};
  const L=.2126*f(n>>16)+.7152*f((n>>8)&255)+.0722*f(n&255);r.style.setProperty("--pr",p.color);r.style.setProperty("--pt",L>.4?"#111":"#fff");document.title=p.name}
export function shrinkLogo(file,cb){const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement("canvas"),k=Math.min(1,128/Math.max(im.width,im.height));c.width=im.width*k;c.height=im.height*k;c.getContext("2d").drawImage(im,0,0,c.width,c.height);cb(c.toDataURL("image/png"))};im.src=fr.result};fr.readAsDataURL(file)}

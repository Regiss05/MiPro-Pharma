import "./globals.css";
export const metadata={title:"MiPro-PHARMA",description:"MiPro-PHARMA, la gestion de pharmacie par MiPro (Millennium Project)"};
// Applique le thème enregistré avant l'affichage (évite un flash de couleur)
const THEME_JS=`try{var t=localStorage.getItem("theme");if(["teal","blue","green","indigo","black"].indexOf(t)>-1)document.documentElement.dataset.theme=t}catch(e){}`;
export default function L({children}){return <html lang="fr" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:THEME_JS}}/></head><body>{children}</body></html>}
// Espace pharmacie ouvert par le super administrateur : chaque requête porte l'identifiant de la pharmacie
let WS=null;export const setWorkspace=id=>{WS=id?String(id):null};
export async function api(path,o={}){const t=typeof window!=="undefined"?localStorage.getItem("tok"):null;
  const r=await fetch("/api"+path,{method:o.method||(o.body?"POST":"GET"),headers:{"Content-Type":"application/json",...(t?{Authorization:"Bearer "+t}:{}),...(WS?{"X-Pharmacy":WS}:{}),...(o.headers||{})},body:o.body?JSON.stringify(o.body):undefined});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"Échec de la requête");return j}
export const ROLE={admin:"Administrateur",pharmacist:"Pharmacien",cashier:"Caissier",invoicer:"Facturier",stock_manager:"Gestionnaire de stock",accountant:"Comptable",superadmin:"Super administrateur"};
export const PAY={cash:"espèces",mobile_money:"mobile money",card:"carte",transfer:"virement",insurance:"assurance",cheque:"chèque"};
export const CT={pharmacy:"Pharmacie",hospital:"Hôpital",clinic:"Centre de santé",depot:"Dépôt",other:"Autre"};
export const ACT_KIND={invoice:"Facture",credit_note:"Avoir",payment:"Paiement"};
export const PO={draft:"brouillon",sent:"envoyée",partial:"partielle",received:"reçue",cancelled:"annulée"};
export const LOT={available:"disponible",quarantine:"quarantaine",blocked:"bloqué",recalled:"rappelé",destroyed:"détruit"};
export const MV={sale:"vente",receipt:"réception",adjustment:"ajustement",invoice:"facture de gros",invoice_cancel:"annulation de facture",customer_return:"retour client",supplier_return:"retour fournisseur",destruction:"destruction"};
export const ACT={LOGIN:"Connexion",SETTINGS_UPDATE:"Modification des paramètres",USER_CREATED:"Utilisateur créé",USER_ACTIVE:"Statut utilisateur modifié",USER_UPDATED:"Utilisateur modifié",USER_PASSWORD_RESET:"Mot de passe utilisateur réinitialisé",PRODUCT_CREATED:"Produit créé",PRICE_CHANGED:"Prix modifié",STOCK_ADJUSTED:"Stock ajusté",SUPPLIER_CREATED:"Fournisseur créé",PO_CREATED:"Commande créée",PO_SENT:"Commande envoyée",GOODS_RECEIVED:"Marchandises reçues",CASH_OPENED:"Caisse ouverte",CASH_PAYOUT:"Sortie de caisse",CASH_DEPOSIT:"Entrée de caisse",CASH_CLOSED:"Caisse clôturée",SALE:"Vente",PHARMACY_CREATED:"Pharmacie créée",PHARMACY_UPDATED:"Pharmacie modifiée",PHARMACY_SUSPENDED:"Pharmacie suspendue",PHARMACY_ACTIVATED:"Pharmacie réactivée",ADMIN_USER_ACTIVE:"Statut utilisateur modifié (super admin)",ADMIN_PASSWORD_RESET:"Mot de passe réinitialisé (super admin)",CUSTOMER_CREATED:"Client créé",CUSTOMER_UPDATED:"Client modifié",CUSTOMER_PRICE:"Prix spécial client",CUSTOMER_PAYMENT:"Paiement client",QUOTE_CREATED:"Devis créé",QUOTE_CANCELLED:"Devis annulé",INVOICE_CREATED:"Facture de gros émise",INVOICE_DELIVERED:"Livraison confirmée",INVOICE_CANCELLED:"Facture annulée",RETURN_CUSTOMER:"Retour client (avoir)",RETURN_SUPPLIER:"Retour fournisseur",LOT_STATUS:"Statut de lot modifié",SUPPLIER_INVOICE:"Facture fournisseur",SUPPLIER_PAYMENT:"Paiement fournisseur",EXPENSE:"Dépense",WHOLESALE_PRICE:"Prix de gros modifié",ACCOUNT_UPDATED:"Compte modifié",PASSWORD_CHANGED:"Mot de passe modifié",PLATFORM_UPDATED:"Paramètres de la plateforme modifiés",ADMIN_USER_UPDATED:"Compte modifié par le super administrateur"};
export const tr=(m,k)=>m[k]||k;
let RATE=2350;export const setRate=r=>{RATE=+r>0?+r:2350};
export const money=n=>"$"+Number(n||0).toFixed(2);
export const fmtFc=n=>Math.round(Number(n||0)).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g," ")+" FC";
export const fc=n=>fmtFc(Number(n||0)*RATE);
export const both=n=>money(n)+" · "+fc(n);
// avec un taux précis (vues du super administrateur : chaque pharmacie a son propre taux)
export const fcAt=(n,rate)=>fmtFc(Number(n||0)*(+rate>0?+rate:2350));
export const bothAt=(n,rate)=>money(n)+" · "+fcAt(n,rate);
export function applyBrand(p){const r=document.documentElement,n=parseInt(p.color.slice(1),16),f=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4};
  const L=.2126*f(n>>16)+.7152*f((n>>8)&255)+.0722*f(n&255);r.style.setProperty("--pr",p.color);r.style.setProperty("--pt",L>.4?"#111":"#fff");document.title=p.name}
export function shrinkLogo(file,cb){const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement("canvas"),k=Math.min(1,128/Math.max(im.width,im.height));c.width=im.width*k;c.height=im.height*k;c.getContext("2d").drawImage(im,0,0,c.width,c.height);cb(c.toDataURL("image/png"))};im.src=fr.result};fr.readAsDataURL(file)}
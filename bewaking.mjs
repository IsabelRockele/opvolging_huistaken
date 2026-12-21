import {kies,status} from './regeling.mjs';
import {initializeApp,getApps} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,onSnapshot,doc} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {firebaseConfig} from './config.js';

const sleutel='lindeKlasKeuze';
export function portaal(p,user){
 const keuze=sessionStorage.getItem('lindeExtra_'+user.uid);
 const actief=kies(p,keuze);
 sessionStorage.removeItem(sleutel);
 if(!actief || p.uid!==user.uid)throw Error('Geen toegang');
 if(actief.id && p.extra){
   const ctx={uid:user.uid,id:p.extra.id,jaar:actief.jaar,klas:actief.klas,tot:actief.tot.toMillis()};
   sessionStorage.setItem(sleutel,JSON.stringify(ctx));
   bewaak(ctx);
 }
 if(p.extra && status(p.extra)==='Actief'){
   const label=document.createElement('strong');
   label.textContent=p.rol==='zorgleerkracht'?'Vervanging · zorgleerkracht':actief.bron?'Vervanging · '+actief.klas:'Eigen klas';
   document.querySelector('.banner-account-tekst')?.after(label);
   if(!p.los){
     const knop=document.createElement('button');knop.className='knop-banner';
     knop.textContent=actief.bron?'Naar mijn eigen klas':'Naar vervanging '+p.extra.klas;
     knop.onclick=()=>{
       sessionStorage.setItem('lindeExtra_'+user.uid,actief.bron?'':p.extra.id);
       location.reload();
     };
     label.after(knop);
   }
 }
 return actief;
}
export async function bewaak(ctx){
 if(!ctx)return;
 let gestopt=false;
 const stop=()=>{
   if(gestopt)return;
   gestopt=true;sessionStorage.removeItem(sleutel);
   document.documentElement.replaceChildren();
   location.replace(new URL('./index.html',import.meta.url));
 };
 const controle=()=>{
   if(Date.now()>=ctx.tot || JSON.parse(sessionStorage.getItem(sleutel)||'null')?.id!==ctx.id)stop();
 };
 controle();
 if(gestopt)return;
 addEventListener('pageshow',e=>{if(e.persisted)location.reload();else controle()});
 document.addEventListener('visibilitychange',controle);
 function klok(){
   controle();
   if(!gestopt)setTimeout(klok,Math.min(60000,Math.max(1,ctx.tot-Date.now())));
 }
 klok();
 try{
   const app=getApps().find(a=>a.name==='[DEFAULT]')||initializeApp(firebaseConfig);
   const auth=getAuth(app);await auth.authStateReady();
   const user=auth.currentUser;
   if(user?.uid!==ctx.uid)return stop();
   onSnapshot(doc(getFirestore(app),'schooltoegang',user.email.toLowerCase()),snap=>{
     const p=snap.data(),v=kies(p,ctx.id);
     if(!v || v.uid!==ctx.uid || v.id!==ctx.id || v.klas!==ctx.klas || v.jaar!==ctx.jaar)stop();
   },stop);
 }catch{stop()}
}

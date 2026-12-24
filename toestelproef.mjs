import {proefAccount,proefEinde,schoolcode} from './schoolcode.mjs?v=gsm7a';
import {signOut}
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {doc,getDocFromServer,onSnapshot,setDoc,serverTimestamp}
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const afmelding=(db,user)=>doc(db,'schoolAfmeldingen',user.uid);
const ingetrokken=(snap,t)=>snap.exists()&&snap.data().totEnMet.toMillis()>=t.auth_time*1000;
const datum=ms=>new Date(ms).toLocaleString('nl-BE',{dateStyle:'short',timeStyle:'short'});
function gsm(){
  return navigator.userAgentData?.mobile ?? /Android.*Mobile|iPhone|iPod/i.test(navigator.userAgent);
}

// Alleen na een nieuwe, geslaagde codecontrole en een bevestigde eigen schoolpas.
export async function kiesToestel(auth,db,user,t,pas){
  if(!gsm()||!proefAccount(t)||schoolcode(t)!=='code'||pas.uid!==user.uid||
     pas.rol!=='beheerder'||pas.los||pas.bron||!pas.actief||auth.currentUser!==user)return;
  const einde=Math.min(proefEinde(t),pas.tot?.toMillis()??Infinity);
  const vak=document.createElement('dialog');
  vak.style.cssText='color:#184638;border:1px solid #b5d7c8;border-radius:20px;padding:22px;width:min(92vw,400px);background:#f8fcfa';
  vak.innerHTML=`<form method="dialog"><h2>Je bent aangemeld</h2>
    <label style="display:flex;align-items:center;gap:12px;font-weight:bold">
    <input type="checkbox" autocomplete="off" style="flex:none;margin:0;width:22px;height:22px;accent-color:#286550">
    Alleen Huiswerkklas 7 dagen vertrouwen</label>
    <p>Gebruik dit alleen op je eigen vergrendelde gsm. Wie je gsm opent, kan de aanwezigheden bekijken en invullen.</p>
    <p>Dit geldt tot <strong></strong>. Voor andere schooltools meld je opnieuw aan met je wachtwoord en code.</p>
    <button value="verder">Verder</button></form>`;
  vak.querySelector('strong').textContent=datum(einde);
  document.body.append(vak);
  const klaar=new Promise(ok=>vak.addEventListener('close',ok,{once:true}));
  vak.showModal();
  await klaar;
  const onthouden=vak.returnValue==='verder'&&vak.querySelector('input').checked;
  vak.remove();
  if(auth.currentUser!==user||Date.now()>=einde)throw Error('Aanmelding verlopen');
  if(onthouden){
    const {maakPas}=await import('./huiswerkpas.mjs');
    await maakPas(auth,db,user,t);
  }
}

export async function controleerProef(auth,db,user,t){
  if(!proefAccount(t))return true;
  if((proefEinde(t)<=Date.now())||ingetrokken(await getDocFromServer(afmelding(db,user)),t)){
    if(auth.currentUser===user)await signOut(auth);
    return false;
  }
  return true;
}

export function bewaakProef(auth,db,user,t){
  if(!proefAccount(t)||schoolcode(t)!=='code')return;
  let bezig=false;
  const stop=async()=>{
    if(bezig)return;
    bezig=true;
    document.documentElement.style.visibility='hidden';
    try{if(auth.currentUser===user)await signOut(auth)}
    finally{location.replace(new URL(location.pathname.endsWith('/huiswerkklas.html')&&
      new URLSearchParams(location.search).get('modus')==='gsm'?
      'aanmelden.html?naLogin=huiswerkklas-gsm':'aanmelden.html',import.meta.url))}
  };
  const check=()=>{if(Date.now()>=proefEinde(t))stop()};
  setTimeout(check,Math.max(0,proefEinde(t)-Date.now()+50));
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',check);
  onSnapshot(afmelding(db,user),snap=>{
    if(!snap.metadata.hasPendingWrites&&ingetrokken(snap,t))stop();
  },()=>{if(auth.currentUser===user)stop()});
  const knop=document.getElementById('eigenSessiesStoppen');
  if(!knop)return;
  knop.hidden=false;
  knop.onclick=async()=>{
    if(!confirm('Je eigen schoolaccount op alle toestellen afmelden, ook hier? Bewaar eerst je werk. Je moet daarna opnieuw je wachtwoord en code invoeren.'))return;
    knop.disabled=true;
    try{
      await setDoc(afmelding(db,user),{totEnMet:serverTimestamp()});
      await stop();
    }catch{knop.disabled=false;alert('Afmelden op alle toestellen kon niet worden bevestigd. Controleer je verbinding.')}
  };
}
